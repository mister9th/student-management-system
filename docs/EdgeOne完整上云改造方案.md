# AI 智慧学生管理系统 — EdgeOne Makers 完整上云改造方案

> 文档版本：v1.0 ｜ 编写日期：2026-11-19 ｜ 适用仓库：`student-management-system`（Apache 2.0）
>
> 本文所有结论均基于仓库内真实代码与 EdgeOne Makers 平台能力。凡标注「需确认」处，均为代码中无法判定或依赖平台控制台当前规则的事项，不做臆断。

---

## 0. 结论摘要（先看这里）

**一句话结论**：前端可以 1:1 搬上 EdgeOne；后端 10 个 Java 微服务**无法直接运行**（平台无 Java 运行时），必须整体重写为 Node.js 云函数；MySQL 的 20 张表需要用 Blob 重新建模，**复杂联表查询、跨表事务、Milvus 向量检索、真正的异步消息这四类能力无法 1:1 复刻**。

| 维度 | 能否上 EdgeOne | 说明 |
|------|---------------|------|
| Vue 3 前端（22 页） | ✅ 直接搬 | `npm run build` 产出 `dist`，framework 填 `vite` |
| 10 个 Spring Boot 微服务 | ❌ 做不到 → 必须重写 | 平台只跑 Node.js / Go / Python / V8，无 JVM |
| MySQL 8（20 表） | ⚠️ 改造+降级 | 无托管数据库；Blob 建模，见第 4 节 |
| Redis 7（会话/缓存） | ⚠️ 改造 | JWT + Blob/KV 替代，见第 5 节 |
| RabbitMQ / Nacos / Sentinel | ❌ 做不到 1:1 | 同步化 / 环境变量 / 中间件简易限流 |
| MinIO 文件存储 | ✅ 改造可达成 | Blob + `createUploadUrl` 预签名直传，见第 7 节 |
| LangChain4j 六大 AI 能力 | ⚠️ 大部分保留 | AI Gateway + `agents/`，RAG 与排课降级，见第 6 节 |
| Prometheus/Grafana/SkyWalking | ❌ 做不到 1:1 | 平台日志 + 第三方 APM |
| Sa-Token RBAC 三角色 | ✅ 改造可达成 | 中间件 + JWT + 权限声明，见第 5 节 |

**最大风险点（架构师判断）**：不是"能不能跑起来"，而是**数据一致性**。成绩查询 `ScoreInfoMapper.selectScoreVOList` 依赖 4 表 LEFT JOIN + 计算列（`score-service/.../ScoreInfoMapper.java:15-26`），选课/成绩/班级人数又依赖事务与计数器；Blob 没有 JOIN、没有事务、没有唯一索引，这部分改造会改变业务语义，必须由用户签字确认取舍（详见第 9 节）。

---

## 1. 现状与目标

### 1.1 当前架构（基于代码事实）

- **后端**：10 个 Spring Boot 3.2.5 微服务，网关 8080、认证 8081、用户 8082、课程 8083、成绩 8084、班级 8085、AI 8086、文件 8087、消息 8088、监控 8089（`README.md:233-245`）。
- **中间件**（`docker/docker-compose.yml`）：MySQL 8、Redis 7、RabbitMQ 3.12、MinIO、Nacos 2.3.1、Ollama、Milvus + etcd、Prometheus + Grafana。
- **数据**：`sql/init.sql` 共 20 张表，含 5 张系统权限表、5 张教学核心表、3 张 AI 记录表及日志/消息/文件/配置表。
- **认证**：Sa-Token `StpLogicJwtForSimple`（`auth-service/src/main/resources/application.yml:32-34`），JWT secret 硬编码在配置里；登录时把 `roles`/`permissions` 塞进 token extra（`AuthServiceImpl.java:57-64`），`StpInterfaceImpl` 从 `StpUtil.getExtra` 读取（`StpInterfaceImpl.java:15-29`）。
- **AI**：LangChain4j 0.33，`AiChatServiceImpl.getDynamicModel()` 运行时从 `sys_config` 读 `api_key/model/base_url` 构造 `OpenAiChatModel`（`AiChatServiceImpl.java:42-76`）；20 条消息窗口记忆（同文件 `:99-102`）；RAG 为 Milvus 向量检索 + MySQL 全文检索兜底（`RagService.java:32-66`）；Agent 的 4 个 `@Tool` 目前全是硬编码 mock（`StudentAiAgent.java:16-37`）。
- **前端**：Vite dev 代理 `/api` → `http://localhost:8080` 并去掉 `/api` 前缀（`vite.config.ts:27-36`）；`request.ts` 从 localStorage 取 token 原样塞进 `Authorization`（无 `Bearer` 前缀），约定 `code===200` 才返回 `data`（`request.ts:12-34`）。

### 1.2 EdgeOne 能力边界逐条对照

平台提供：云函数（Node.js 20 / Go / Python，文件系统路由）、边缘函数（V8）、KV（仅边缘函数，≤25MB）、Blob（云函数，对象存储兼数据库）、中间件（V8 请求拦截）、AI Gateway（免密钥大模型）、Web 静态托管（`makers-storage/SKILL.md:16-44`、`makers-cloud-functions/references/node-functions.md:18-20`）。

| 现有组件 | 判定 | 依据 / 落地方式 |
|---------|------|----------------|
| Vue 3 + Vite 静态资源 | 直接搬 | `edgeone.json`: `buildCommand: npm run build`, `outputDirectory: dist`, `framework: vite` |
| Spring Cloud Gateway 路由 | 改造 | 用云函数文件系统路由 `cloud-functions/api/<模块>/...` + 中间件 `rewrite` 承接；`/api` 前缀天然对应 `api/` 目录 |
| Java 21 / Spring Boot 运行时 | **做不到** | 平台无 JVM；10 个服务全部重写为 `onRequest(context)` 形态的 Node.js 函数 |
| MySQL 8 / MyBatis-Flex | 改造+降级 | 无托管 DB；20 表 → Blob key 前缀，见第 4 节 |
| Redis（Sa-Token 会话、缓存） | 改造 | JWT 无状态 + Blob 存刷新态/黑名单，见第 5 节 |
| RabbitMQ（异步） | **做不到 1:1** | 改同步写 + 定时触发；注：`MessageServiceImpl` 实际就是同步 DB 插入（`MessageServiceImpl.java:82-112`），影响有限 |
| Nacos 注册/配置中心 | 改造 | 服务发现不再需要；配置改 `context.env` + Blob `config/settings.json` |
| Sentinel 熔断降级 | **做不到 1:1** | 中间件可做粗粒度限流/拦截，无精细熔断规则 |
| MinIO | 改造可达成 | Blob + `createUploadUrl`，见第 7 节 |
| Milvus / Ollama | **做不到** | 无向量库、无 GPU/常驻进程；RAG 降级见第 6 节 |
| LangChain4j / 第三方模型 Key | 改造 | AI Gateway：`@makers/deepseek-v4-flash`，见第 6 节 |
| Knife4j / Actuator / Prometheus | **做不到 1:1** | 接口文档改静态 markdown；可观测性用平台日志 + 第三方 APM |
| 平台硬限制 | — | 单函数代码包 128MB、请求体 **6MB**、单请求 120s；Blob 免费额度 1GB；项目数上限 40（以控制台为准） |

---

## 2. 目标架构

```mermaid
flowchart TB
    U[浏览器 / 22 个 Vue 页面] -->|静态资源| CDN[EdgeOne 边缘 CDN<br/>dist 静态托管]
    U -->|/api/* JSON| MW[middleware.js（V8）<br/>JWT 验签 + RBAC 粗校验<br/>白名单放行 / 注入用户上下文]

    MW --> CF[云函数 Node.js 20<br/>cloud-functions/api/**<br/>文件系统路由]

    subgraph 云函数内部
        CF --> AUTH[auth/* 登录签发 JWT]
        CF --> CRUD[user/course/score/class/<br/>message/file/config CRUD]
        CF --> AG[agents/* AI 推理<br/>SSE 流式]
    end

    CRUD --> BLOB[(Blob strong 一致性<br/>多 store：用户/教学/内容/日志/AI)]
    AUTH --> BLOB
    CRUD --> KV[(KV<br/>计数器/轻量缓存<br/>仅边缘函数可用)]
    AG --> GW[AI Gateway<br/>@makers/deepseek-v4-flash<br/>免密钥]
    AG --> BLOB

    BLOB -.数据迁移.-> ETL[一次性 ETL 脚本<br/>MySQL → Blob JSON]
    ETL -.输入.-> MYSQL[(源 MySQL 8<br/>sql/init.sql 20 表)]
```

**分层原则**（对应平台推荐的项目结构）：

```
student-admin-web/            # 前端源码（保留，构建到 dist）
middleware.js                 # 边缘鉴权 / 白名单 / 头注入
cloud-functions/
  api/
    auth/login.js             # 登录，签发 JWT
    auth/me.js
    user/student/page.js      # 分页
    user/student/[id].js      # 详情/编辑/删除
    score/page.js
    file/get-upload-url.js    # 预签名直传
    ...
  _lib/blob.js                # getStore({consistency:"strong"}) 统一封装
  _lib/jwt.js                 # JWT 签发/校验
  _lib/result.js              # 统一 Result{code,message,data,timestamp}
agents/
  chat/index.ts               # AI 问答（SSE）
  predict/index.ts            # 成绩预测
  ...
.env.example                  # 必须声明 AI_GATEWAY_*，见 6.1
edgeone.json                  # buildCommand / outputDirectory / agents.framework
```

> 关键约束：所有 `getStore` 必须写成 `getStore({ name: "X", consistency: "strong" })`，字符串形式默认最终一致性，会导致"写完读不到"（`makers-storage/references/blob.md:18-20`）。

---

## 3. API 映射表

前端请求统一带 `/api` 前缀（如 `/api/auth/login`），对应 `cloud-functions/api/auth/login.js`。所有函数沿用 `Result{code:200,message:"success",data,timestamp}` 结构，以兼容 `request.ts:26-33`。`[id]` 表示动态路由文件（如 `[id].js` → `context.params.id`）。

### 3.1 认证 `/auth/*` 与系统配置

| 方法 | 原路径 | EdgeOne 云函数文件 | 改造 | 改造要点 |
|------|--------|-------------------|------|---------|
| POST | /auth/login | `api/auth/login.js` | 重写 | BCrypt 校验（用 `bcryptjs`）→ 读用户 JSON → 装配 roles/permissions/menus → 签发 JWT |
| POST | /auth/register | `api/auth/register.js` | 重写 | 原两步写 `sys_user`+`sys_user_role`（`AuthServiceImpl.java:83-108`）合并为一个用户文档；哨兵键保证用户名唯一 |
| POST | /auth/logout | `api/auth/logout.js` | 简化 | JWT 无状态，服务端仅记黑名单/前端删 token，见 5.3 |
| POST | /auth/refresh | `api/auth/refresh.js` | 重写 | `StpUtil.renewTimeout(1800)` → 重签 JWT |
| GET | /auth/me | `api/auth/me.js` | 重写 | 从 JWT claims 读基本信息（原 `getUserInfo` 还回查 DB，`AuthServiceImpl.java:144-163`） |
| PUT | /auth/profile | `api/auth/profile.js` | 重写 | 更新 `users/<uid>.json` |
| PUT | /auth/password | `api/auth/password.js` | 重写 | BCrypt 重新 hash 并写回用户文档 |
| GET | /auth/config | `api/auth/config.js` | 重写 | 读 Blob `config/settings.json`（原 `SysConfigController.java:24`） |
| PUT | /auth/config | `api/auth/config.js` | 重写 | 写回配置文档；注意平台无 Nacos 动态刷新 |

### 3.2 用户管理 `/user/*`

| 方法 | 原路径 | EdgeOne 云函数文件 | 改造 | 改造要点 |
|------|--------|-------------------|------|---------|
| GET | /user/student/page | `api/user/student/page.js` | 重写 | Blob `list({prefix:"students/"})` + 内存分页；姓名/班级过滤需冗余字段或全量扫 |
| GET | /user/student/{id} | `api/user/student/[id].js` | 重写 | 直接 `get(students/<id>.json)` |
| POST | /user/student | `api/user/student/index.js` | 重写 | 同时写 `users/<uid>.json` + `students/<id>.json`；学号唯一哨兵键 |
| PUT/DELETE | /user/student/{id} | `api/user/student/[id].js` | 重写 | 删除为逻辑删（`deleted=1`），需在文档中保留字段 |
| GET | /user/student/list | `api/user/student/list.js` | 重写 | 下拉选项，可缓存快照 |
| GET | /user/teacher/page | `api/user/teacher/page.js` | 重写 | 同学生分页 |
| GET/POST/PUT/DELETE | /user/teacher/{id} | `api/user/teacher/[id].js`、`index.js` | 重写 | 同上 |
| GET | /user/notice/page | `api/user/notice/page.js` | 重写 | `list({prefix:"notices/"})` 按 publish_time 排序 |
| GET/POST/PUT/DELETE | /user/notice/{id} | `api/user/notice/[id].js`、`index.js` | 重写 | 公告文档 + `target_type` 过滤在内存完成 |
| GET | /user/oper-log/page | `api/user/oper-log/page.js` | 重写 | 日志按天分 key `logs/oper/YYYY-MM-DD/<id>.json`，按月查询需遍历多前缀（需确认保留时长） |
| GET | /user/dashboard/stats | `api/user/dashboard/stats.js` | 重写+降级 | 原 7 条 SQL（`DashboardController.java:32-47`）→ 读预计算快照 `stats/summary.json` |
| GET | /user/dashboard/activities | `api/user/dashboard/activities.js` | 重写+降级 | 原 3 段 JOIN+UNION 式查询（`:64-75`）→ 写操作时追加事件到 `stats/activities/<ts>.json` |
| GET | /user/dashboard/screen | `api/user/dashboard/screen.js` | 重写+降级 | 原 `CASE WHEN`/`GROUP BY`/`DATE_FORMAT` 聚合（`:107-128`）→ 快照 + 月度预聚合；详见 4.3 |

### 3.3 教学核心 `/course/*`、`/score/*`、`/class/*`

| 方法 | 原路径 | EdgeOne 云函数文件 | 改造 | 改造要点 |
|------|--------|-------------------|------|---------|
| GET | /course/page | `api/course/page.js` | 重写 | 分页 + category_id/teacher_id/semester 过滤 |
| GET | /course/list | `api/course/list.js` | 重写 | 课程下拉列表 |
| GET/POST/PUT/DELETE | /course/{id} | `api/course/[id].js`、`index.js` | 重写 | `selected_count` 用强一致计数器 `counts/course/<id>.json` |
| GET | /score/page | `api/score/page.js` | 重写+降级 | 原 `ScoreInfoMapper` 4 表 JOIN + CASE 计算列（`:15-48`）→ 写入时冗余 `studentName/courseName/totalScore/gradePoint/gradeLevel`，查询直接读文档 |
| GET/POST/PUT/DELETE | /score/{id} | `api/score/[id].js`、`index.js` | 重写 | 总评公式 `平时*0.2+期中*0.3+期末*0.5` 保留（`ScoreServiceImpl.java:67`）；绩点/等级云函数本地算 |
| GET | /class/page | `api/class/page.js` | 重写 | 班级文档含 `student_count` |
| GET/POST/PUT/DELETE | /class/{id} | `api/class/[id].js`、`index.js` | 重写 | `head_teacher_id`/`monitor_id` 存 ID，展示时读关联文档（无 JOIN） |

> `/course/*`、`/class/*` 的 controller 分别见 `CourseController.java:17-59`、`ClassController.java:17-51`；`/score/*` 见 `ScoreController.java:17-51`。

### 3.4 AI `/ai/*`（全部迁到 `agents/`）

| 方法 | 原路径 | EdgeOne 入口 | 改造 | 改造要点 |
|------|--------|--------------|------|---------|
| POST | /ai/chat | `agents/chat/index.ts` | 重写 | AI Gateway + `context.store` 会话记忆替代 20 条窗口 + `ai_chat_record`；SSE 流式；前端需带 `makers-conversation-id` |
| POST | /ai/predict | `agents/predict/index.ts` | 重写 | 数据从 Blob 聚合，prompt/正则解析/规则兜底沿用 `ScorePredictionServiceImpl.java:83-149` |
| POST | /ai/comment | `agents/comment/index.ts` | 重写 | 纯 prompt + 成绩数据；落 `ai/comments/<uid>/<id>.json` |
| POST | /ai/risk-warning | `agents/risk-warning/index.ts` | 重写+简化 | 规则部分（平均分/出勤率阈值）本地算，AI 部分走 Gateway |
| POST | /ai/analysis | `agents/analysis/index.ts` | 重写+降级 | 依赖多表聚合 → 读统计快照 |
| POST | /ai/schedule | `agents/schedule/index.ts` | **降级** | 原 `generateSchedule` 是 mock 文本（`StudentAiAgent.java:33-37`）；只保留"建议文本生成"，**不做真正排课/冲突检测** |
| GET | /ai/history/{sessionId} | `api/ai/history/[sessionId].js` | 重写 | 从 `ai/chats/<sessionId>/` 前缀列出消息 |

> 重要：AI 推理放 `agents/`、数据 CRUD 放 `cloud-functions/`，不要混在一个文件里；`cloud-functions` 上下文的 store 缺少 `langgraphStore`，需要该能力的端点必须放 `agents/`（`makers-agents/SKILL.md:79-83`）。

### 3.5 文件 `/file/*`、消息 `/message/*`、监控 `/monitor/*`

| 方法 | 原路径 | EdgeOne 云函数文件 | 改造 | 改造要点 |
|------|--------|-------------------|------|---------|
| POST | /file/upload | `api/file/get-upload-url.js` + 直传 | **必须改协议** | 原 `MultipartFile` 一步上传（`FileController.java:25-28`）受 6MB body 限制，改为两步预签名直传，见第 7 节 |
| POST | /file/upload/avatar | `api/file/get-upload-url.js` | 必须改 | `business_type=avatar`，key 用 `avatars/<uid>.<ext>` 覆盖写 |
| DELETE | /file/{id} | `api/file/[id].js` | 重写 | 同时删 Blob 字节 + `files/<id>.json` 元数据 |
| GET | /file/public/{fileKey} | `api/file/public/[fileKey].js` | 重写 | 代理返回 Blob 内容并透传 Content-Type（原返回 URL，`FileController.java:43-47`） |
| GET | /file/page | `api/file/page.js` | 重写 | 读 `files/` 元数据文档分页 |
| GET | /message/page | `api/message/page.js` | 重写 | 按 receiver 分区 `messages/<uid>/<id>.json`，分页 |
| GET | /message/unread-count | `api/message/unread-count.js` | 重写 | 计数可用强一致 counter 或分区 list |
| PUT | /message/read/{id} | `api/message/read/[id].js` | 重写 | 改 JSON 的 `is_read`/`read_time` |
| PUT | /message/read-all | `api/message/read-all.js` | 重写 | 遍历该用户分区批量改写 |
| POST | /message | `api/message/index.js` | 重写 | 写接收人分区；无 RabbitMQ，改同步 |
| POST | /message/send-all | `api/message/send-all.js` | 重写+降级 | 原循环插入所有用户（`MessageServiceImpl.java:83-98`）改为批量写；用户量大时受 120s 超时约束，需分批 |
| DELETE | /message/{id} | `api/message/[id].js` | 重写 | 逻辑/物理删均可 |
| GET | /monitor/health | `api/monitor/health.js` | 新增 | Sa-Token 白名单里有 `/monitor/health`（`SaTokenConfig.java:38`），但仓库中**未见对应 Controller（需确认**是否为 Actuator 映射或遗留配置）；建议新增轻量健康检查函数 |

---

## 4. 数据层迁移方案

### 4.1 总体建模

平台**没有托管数据库**——Blob 就是数据库，key 命名方案就是 schema（`makers-storage/SKILL.md:18`）。建议按域拆多个 store（均 `consistency:"strong"`），避免单一 store 过热：`edu-auth`、`edu-academic`、`edu-content`、`edu-logs`、`edu-ai`、`edu-config`。

四种模式对照平台定义（`makers-storage/references/blob.md:60-184`）：
1. **合集 one-file-per-record**：`xxx/<id>.json`，适合增长/并发追加的数据；
2. **按人 single-record**：`xxx/<uid>.json`，一次 `get` 一次 `setJSON`；
3. **计数 strong-consistency**：`counts/<key>.json`，读改写必须强一致；
4. **文件+元数据**：字节 `uploads/<id>.<ext>` + 元数据 `files/<id>.json`。

### 4.2 20 张表 → Blob key 方案

| # | 表（字段示例来自 `sql/init.sql`） | Blob key / store | 模式 | 迁移要点 |
|---|----------------------------------|------------------|------|---------|
| 1 | sys_user (`username`,`password`,`user_type`,`status`) | `edu-auth/users/<id>.json` | 2 | 含 BCrypt hash；`user_type` 1/2/3 区分学生/教师/管理员 |
| 2 | sys_role (`role_code`: ROLE_ADMIN/TEACHER/STUDENT) | `edu-config/rbac.json` 内嵌 | 2 | 三角色固定，合入单文档 |
| 3 | sys_user_role (`user_id`,`role_id`) | **合并进 users 文档的 `roles[]`** | 2 | 原多对多关系冗余为用户内嵌数组 |
| 4 | sys_permission (`permission`,`type`,`parent_id`,`path`) | `edu-config/rbac.json` 内嵌 `permissions[]` | 2 | 菜单树在登录时构建并写进 JWT claims |
| 5 | sys_role_permission | **合并进 rbac.json 的 role→permission 映射** | 2 | 不再单表 |
| 6 | student_info (`student_no`,`class_id`,`user_id`) | `edu-academic/students/<id>.json` | 2 | `student_no` 唯一 → 哨兵键 `idx/student-no-<no>.json` |
| 7 | teacher_info (`teacher_no`,`department`) | `edu-academic/teachers/<id>.json` | 2 | 同上，`teacher_no` 哨兵键 |
| 8 | class_info (`student_count`,`head_teacher_id`,`monitor_id`) | `edu-academic/classes/<id>.json` | 2 + 3 | 人数用 `edu-academic/counts/class/<id>.json` |
| 9 | course_category (`parent_id`,`sort_order`) | `edu-config/course-categories.json` | 2 | 单文档数组 |
| 10 | course_info (`course_code`,`selected_count`,`semester`) | `edu-academic/courses/<id>.json` | 2 + 3 | `selected_count` 用计数器；`course_code` 哨兵键 |
| 11 | course_selection (`course_id`,`student_id`,`status`) | `edu-academic/selections/<courseId>/<studentId>.json` | 1/2 混合 | 复合主键即 key；可考虑并入成绩文档 |
| 12 | score_info (`usual_score`,`midterm_score`,`final_score`,`total_score`,`grade_point`,`ranking`) | `edu-academic/scores/<studentId>/<courseId>.json` | 2 | **写入时冗余** `studentName`/`courseName`/`gradePoint`/`gradeLevel`；`ranking` 需批处理后回填 |
| 13 | sys_config (`config_key`,`config_value`) | `edu-config/settings.json` | 2 | 单文档；注意原表里其实**没有** ai_api_key/ai_model/ai_api_url 的种子数据，但 `SysConfigMapper.selectAiApiKey()` 会读，需确认这几个 key 的实际来源 |
| 14 | sys_notice (`title`,`target_type`,`publish_time`) | `edu-content/notices/<id>.json` | 1 | 按时间倒序需 key 前缀加可排序时间戳 |
| 15 | sys_oper_log (`module`,`operation`,`create_time`) | `edu-logs/oper/<YYYY-MM-DD>/<id>.json` | 1 | 只追加；保留期需确认 |
| 16 | sys_message (`receiver_id`,`is_read`,`create_time`) | `edu-content/messages/<receiverId>/<id>.json` | 1 | 按接收人分区，天然支撑「我的消息」查询 |
| 17 | sys_file (`file_key`,`file_url`,`bucket_name`) | `edu-content/files/<id>.json` + `edu-content/uploads/<id>.<ext>` | 4 | `bucket_name` 改为 store 名；`file_url` 改为 Blob key 或签名 URL |
| 18 | ai_chat_record (`session_id`,`role`,`content`,`tokens`) | `edu-ai/chats/<sessionId>/<ts>-<seq>.json` | 1 | 会话内按时间排序；也可用 `context.store` 直接托管会话状态 |
| 19 | ai_score_prediction (`student_id`,`risk_level`) | `edu-ai/predictions/<studentId>/<id>.json` | 1 | 按学生分区 |
| 20 | ai_comment_record (`student_id`,`comment_type`,`status`) | `edu-ai/comments/<studentId>/<id>.json` | 1 | 同上 |

### 4.3 关系型查询退化清单（必须让用户知情）

| 原 SQL / 能力（代码位置） | Blob 下的退化 | 折中方案 |
|--------------------------|--------------|---------|
| `ScoreInfoMapper.selectScoreVOList`：4 表 LEFT JOIN + `CASE WHEN`/`ROUND`/`IFNULL` 计算列（`ScoreInfoMapper.java:15-26,37-48`） | **无 JOIN、无 SQL 计算** | 写入成绩时冗余学生姓名/课程名并本地计算 totalScore/gradePoint/gradeLevel，读时一次 `get`；代价是改姓名/课程名要回填历史成绩 |
| `DashboardController.screen()`：`GROUP BY`、`ORDER BY FIELD`、`DATE_FORMAT`、`JOIN`（`DashboardController.java:107-128`） | **无聚合、无分组** | 写时/定时维护 `stats/summary.json` 和 `stats/monthly/<YYYY-MM>.json`；数据是"最终一致"的快照，非实时 |
| 分页 `LIMIT offset,size`（`ScoreServiceImpl.java:37`） | `list()` 只返回 key 列表，需逐条 `get` 后在内存切片 | 小数据量（千级）可行；数据量上万后延迟与请求数线性上升，需在 Phase 0 评估数据量（需确认） |
| 唯一索引 `uk_username`/`uk_student_no`/`uk_course_code` | Blob 无唯一约束 | `idx/<type>-<value>.json` 哨兵键 + `setJSON(...,{onlyIfNew:true})`；并发下仍有极小竞争窗口，不适合作为金融级约束 |
| `@Transactional` 多表写入（注册、发消息、成绩录入） | **无跨 key 事务** | 合并为单文档原子写；跨文档用「先写主记录、后写索引/计数器」+ 幂等补偿；失败时可能短暂不一致 |
| 计数 `student_count`/`selected_count` | 无 `UPDATE ... SET count=count+1` | 强一致计数器（模式 3），读改写有极小竞态窗口；班级/课程规模小可接受 |

### 4.4 适合合并/冗余的表（降低 JOIN 需求）

1. **sys_user + sys_user_role + student_info/teacher_info** → 一个用户文档（按 `user_type` 内嵌不同档案字段），登录时一次读取。
2. **sys_role + sys_permission + sys_role_permission** → 一个 `rbac.json`，登录时一次性把 `roles[]`/`permissions[]`/`menus[]` 写入 JWT claims（现有 `AuthServiceImpl.login` 已经这么装配了，天然契合）。
3. **score_info 冗余计算列**：`ScoreInfoMapper` 里 `totalScore`/`gradePoint`/`gradeLevel` 本来就是 SQL 计算值，改在写入时算好存进 JSON。
4. **course_selection + score_info** → 合并为 `scores/<studentId>/<courseId>.json`（选课状态作为字段），消除一对多关联。
5. **sys_file + 字节** → 模式 4 元数据与文件分离，但用同一个 id 关联。

---

## 5. 认证改造

### 5.1 现状

- Sa-Token JWT 简单模式，secret 写死在 `application.yml:34`；登录把 `userId/username/realName/userType/roles/permissions` 写进 token extra（`AuthServiceImpl.java:57-64`）。
- `SaServletFilter` 白名单含 `/auth/login`、`/auth/register`、`/auth/refresh`、`/file/public/**`、`/ai/chat/stream`、`/monitor/health`（`SaTokenConfig.java:30-43`）。
- 前端把 token 原样放 `Authorization`（`request.ts:14-17`），**不带 `Bearer ` 前缀**；`code===401` 时清 token 跳登录（`:29-32`）。

### 5.2 目标方案：中间件 + JWT + Blob

1. **签发**：`api/auth/login.js` 用 Web Crypto / `jose` 签发 HS256 JWT，claims 沿用现有字段：`sub`, `userId`, `userType`, `roles: ["ROLE_ADMIN"|...]`, `permissions: ["student:add",...]`, `iat`, `exp`（2h）。密钥 `JWT_SECRET` 通过 `edgeone makers env set JWT_SECRET <value>` 手动设置，**不要**写进 `.env.example` 明文。
2. **边缘拦截**：`middleware.js` 只匹配 `/api/:path*`，白名单直接 `next()`；其余校验签名/过期，失败返回 `Result` 形态的 401；成功用 `context.next({headers:{...}})` 注入 `x-user-id`、`x-user-type`、`x-roles`、`x-permissions` 给云函数（V8 环境用 Web Crypto 验签，`makers-middleware/SKILL.md:47-65,122-139`）。
3. **细粒度校验**：云函数 `_lib/requirePermission.js` 从注入头读取 `permissions`，按 `module:action` 校验（对应原 `authStore.hasPermission('xxx:xxx')` 后端校验），无权限返回 403。
4. **会话与登出**：JWT 无状态 → 服务端无法即时失效。折中：短 exp + refresh token 存 `edu-auth/sessions/<uid>.json`（含 `tokenVersion`），修改密码/禁用时递增版本号；`logout` 前端删 localStorage 即视为登出，服务端仅将 jti 写入短期黑名单 `edu-auth/blacklist/<jti>.json`（需确认是否接受"登出后旧 token 在黑名单过期前仍可用"的窗口）。
5. **前端配合点**：若中间件统一要求 `Bearer <token>`，需前端把 `Authorization` 改为带前缀（当前是裸 token）——这是前端改造点，需与 fe-builder 协调；`code===200`/`401` 的响应约定保持不变，前端逻辑无需大改。

### 5.3 RBAC 三角色落地

| 角色（`sys_role.role_code` / `user_type`） | 权限范围 | 落地方式 |
|-------------------------------------------|---------|---------|
| 超级管理员 `ROLE_ADMIN` / 3 | 全部权限 | JWT `permissions` 含全部菜单；中间件只验登录，云函数不做业务拦截 |
| 教师 `ROLE_TEACHER` / 2 | 教学管理（增改，无删除） | 注入 `roles` 后，云函数在 DELETE 类操作上检查角色；学生列表/成绩录入放行 |
| 学生 `ROLE_STUDENT` / 1 | 仅查看 | 云函数统一 `requirePermission("xxx:list")`，写操作直接 403；个人数据按 `userId` 过滤 |

权限标识格式 `module:action`（`README.md:346`）保持不变；动态菜单由 `rbac.json` + JWT claims 提供，前端不再依赖后端实时返回菜单树。

---

## 6. AI 能力改造

### 6.1 AI Gateway 接入（强制项）

- 平台通过 `context.env.AI_GATEWAY_API_KEY` 与 `AI_GATEWAY_BASE_URL` 自动注入大模型凭据（免密钥调用），默认模型 `@makers/deepseek-v4-flash`，可选 `AI_GATEWAY_MODEL`（`makers-agents/references/platform/env-and-model.md:9-12,18`）。
- **⚠️ `.env.example` 必须存在且声明这两个变量**，否则部署后变量不会被注入，Agent 运行时因缺少 API Key 报 500（`makers-agents/SKILL.md:295-303`）：

```env
# .env.example（必须提交到仓库）
AI_GATEWAY_API_KEY=
AI_GATEWAY_BASE_URL=
```

- 代码里**禁止** `process.env`/`os.environ`，只能用 `context.env`；`context.request.headers` 是普通对象，用 `['makers-conversation-id']` 取值，不是 `.get()`（`makers-agents/SKILL.md:66-75,99-101`）。
- 流式响应用 SSE，推荐事件 `ai_response`/`error_message`/`ping`，以 `data: [DONE]\n\n` 结束；每 5s 发心跳，响应头带 `X-Accel-Buffering: no`（`makers-agents/SKILL.md:74-76`）。现有 `chatStream` 只是占位实现（`"stream-"+sessionId`，`AiChatServiceImpl.java:147-150`），可借机实现真流式。
- 对话端点前端必须带 `makers-conversation-id` 请求头（用于会话状态路由，`makers-agents/SKILL.md:72`）——这是前端改造点，需与 fe-builder 协调。

### 6.2 六大功能保留/简化判定

| 功能 | 判定 | 改造要点 |
|------|------|---------|
| 智能问答 `/ai/chat` | ✅ 保留（改造最大） | system prompt 复用 `AiChatServiceImpl.SYSTEM_PROMPT`（`:78-90`）；会话记忆用 `context.store` 或 Blob `ai/chats/<sessionId>/`（替代 `MessageWindowChatMemory` 20 条窗口）；`sessionId` 生成逻辑保留（`:94-97`） |
| 成绩预测 `/ai/predict` | ✅ 保留 | 数据源从 `predictionMapper.selectStudentPredictionData`（`ScorePredictionServiceImpl.java:71`）改为读 Blob 聚合；prompt、正则解析 `extractScore/extractRiskLevel`（`:153-179`）、规则兜底 75 分（`:117`）全部保留 |
| 评语生成 `/ai/comment` | ✅ 保留 | 纯 prompt + 成绩数据；落 `edu-ai/comments/<uid>/<id>.json` |
| 风险预警 `/ai/risk-warning` | ✅ 保留但简化 | 规则兜底（平均分/出勤率阈值）在云函数本地算；AI 部分走 Gateway；原 VO 结构保持不变 |
| 学习分析 `/ai/analysis` | ⚠️ 保留但降级 | 原依赖成绩/课程/出勤多表聚合（`LearningAnalysisServiceImpl`），改为读第 4.3 节的预计算统计快照，实时性下降 |
| 智能排课 `/ai/schedule` | ❌ 降级 | 原 `StudentAiAgent.generateSchedule` 返回硬编码文本（`:33-37`），AI Gateway 也只能生成"建议文本"；**明确告知用户：无法做真实排课、无冲突检测、无课表优化算法** |

### 6.3 RAG 知识库替代方案

代码里 RAG 有两条路径：Milvus 向量检索（`RagService.java:37-53`，阈值 score>0.7，top3）与 MySQL 全文检索兜底（`:58-66`）。EdgeOne 无 Milvus、无 embedding 服务：

- **方案 A（推荐，对应现有兜底路径）**：把 `sql/ai_knowledge_base.sql` 的知识条目切块写入 Blob `edu-ai/kb/<chunkId>.json`，云函数做关键词/TF-IDF 粗排 top3，拼进 system prompt。语义相似度检索能力**丢失**，但关键词命中场景可用。
- **方案 B**：若知识库总量小且 Gateway 上下文窗口允许，把全文直接放进 system prompt（token 成本需评估，**需确认** Gateway 的上下文上限与计费）。
- **明确不可 1:1**：Milvus 向量召回、`EmbeddingModel`、`EmbeddingStore` 都无法在平台复刻；`score>0.7` 的相似度阈值语义不复存在。
- Agent 工具：`StudentAiAgent` 的 4 个 `@Tool` 目前都是 mock（`StudentAiAgent.java:16-37`）。迁移时可选择：(a) 接成真实数据查询（调用 `cloud-functions` 的 API），(b) 保留 mock（**需确认**用户期望）。

---

## 7. 文件存储改造

### 7.1 现状与限制

- MinIO `student-files` 桶（`sql/init.sql:347`）；`/file/upload` 接 `MultipartFile`（`FileController.java:25-28`）；`sys_config.maxUploadSize=100`（MB，`init.sql:432`）。
- 云函数请求体上限 **6MB**，100MB 文件不可能穿过函数 → **必须改上传协议**。

### 7.2 改造要点

1. **字节直传**：新增 `api/file/get-upload-url.js`，用 `store.createUploadUrl("uploads/<id>.<ext>", {expireSeconds:3600, contentType})` 返回预签名 URL（`makers-storage/references/blob.md:370-394,419-467`）。
2. **前端两步上传**：先 `POST /api/file/get-upload-url` 拿 `{url,key}`，再浏览器 `PUT url` 直传 Blob，最后 `POST /api/file/confirm` 写元数据。——注意这改变了现有 `ai.ts`/文件 API 的调用契约，需与 fe-builder 协调前端改造。
3. **文件+元数据（模式 4）**：字节放 `uploads/<id>.<ext>`，元数据 `edu-content/files/<id>.json`，字段映射：`file_name`/`file_size`/`mime_type`/`upload_by`/`business_type` 原样保留；`file_url` 改为签名访问 URL 或走 `api/file/public/[fileKey].js` 代理；`bucket_name` 改为 store 名（`makers-storage/references/blob.md:160-174`）。
4. **头像**：`business_type=avatar`，key `avatars/<uid>.<ext>`，覆盖写（同一用户只留最新）。
5. **删除**：`store.delete(bytesKey)` + `store.delete(metadataKey)`。
6. **2 个坑**：
   - 预签名 URL 的 `Content-Type` 必须与客户端 PUT 时一致，否则 403（`blob.md:527-530`）；
   - Blob 免费额度仅 **1GB**（账号级，`blob.md:512-518`），按原 100MB 上限，10 个文件就满了——**必须让用户确认实际文件规模**，必要时把大小限制下调（如 10MB）或走外部 COS。

---

## 8. 分阶段实施路线

> 估算为**单人**人天；多人并行可压缩。每阶段验收不通过则不进入下一阶段。

| 阶段 | 目标 | 产出 | 验收标准 | 人天 |
|------|------|------|---------|------|
| **Phase 0** 决策与基线 | 锁定范围、额度、外部依赖 | 取舍签字单；数据量评估；域名备案与 API Token 确认清单 | 用户书面确认第 9 节降级项、Blob 容量、是否保留外部 MySQL | 1–2 |
| **Phase 1** 前端静态托管 + 骨架 | 页面先跑起来 | `dist` 部署；`middleware.js` 骨架；`_lib/result.js`；`edgeone.json` | 22 个页面静态可访问；`/api/health` 返回统一 Result | 2–3 |
| **Phase 2** 认证与 RBAC | 三角色能登录 | `auth/*` 全部函数；users/rbac Blob 文档；JWT + 中间件；401/403 回归 | admin/教师/学生三账号登录、权限拦截、菜单正确 | 4–6 |
| **Phase 3** 核心 CRUD | 教学数据可管 | student/teacher/class/course/score/message/notice 全部函数；冗余字段与计数器；哨兵键 | 原接口文档中的 CRUD/分页逐条回归通过；成绩总评/绩点/等级与原 SQL 一致 | 8–12 |
| **Phase 4** 仪表盘统计 | 大屏有数 | `stats/summary.json`、月度预聚合、活动流事件收集 | `stats`/`activities`/`screen` 三项数值与旧系统误差可解释 | 3–4 |
| **Phase 5** 文件存储 | 上传下载可用 | `get-upload-url.js`、`confirm.js`、public 代理、元数据迁移 | 头像/附件上传、下载、删除端到端通过；前端两步上传改造完成 | 2–3 |
| **Phase 6** AI 能力 | 六大功能上线 | `agents/*` 六个端点；`.env.example`；RAG 关键词版；SSE | 六个接口可调用；AI Gateway 凭据注入成功；排课降级说明已展示 | 6–10 |
| **Phase 7** 回归与上线 | 生产就绪 | 全量回归报告；额度监控；灰度/回滚预案 | UAT 通过；无硬编码密钥；域名与备案就绪 | 3–5 |
| **合计** | | | | **29–45 人天** |

---

## 9. 风险与取舍

### 9.1 会降级或无法 1:1 复刻的功能

| 能力 | 降级表现 | 折中方案 |
|------|---------|---------|
| 复杂联表查询 | `ScoreInfoMapper` 4 表 JOIN、仪表盘 `GROUP BY`/`CASE WHEN` 消失 | 写入时冗余 + 预计算快照；大数据量分页性能下降 |
| 微服务事务 `@Transactional` | 无跨 key/跨服务事务 | 合并单文档 + 幂等补偿；接受短暂不一致 |
| RabbitMQ 异步 | 无消息队列 | 同步写 + 定时触发；好在消息服务本身已是同步插入 |
| Milvus 向量检索 | 语义召回消失 | Blob 关键词/TF-IDF 粗排；或长上下文直塞（需确认） |
| Redis 会话/缓存 | 无即时失效、无服务端缓存 | JWT + refresh 版本号/黑名单 |
| Nacos 动态配置 | 改配置需重新部署 | `context.env` + Blob `settings.json` |
| Sentinel 熔断限流 | 无精细规则 | 中间件粗粒度拦截/限流 |
| Prometheus/Grafana/SkyWalking | 可观测性下降 | 平台日志 + 第三方 APM |
| 100MB 文件上传 | 6MB body 限制 | 预签名直传（必须改前端） |
| Ollama 本地模型 | 无 GPU/常驻进程 | 全部改走 AI Gateway |
| 智能排课算法 | 原实现本就是 mock | 只生成建议文本，明确标注 |

### 9.2 三种托管方案对比与建议

| 方案 | 做法 | 保真度 | 成本/运维 | 适用 |
|------|------|--------|----------|------|
| **A. 全 EdgeOne 原生** | 本文方案：前端 + 云函数 + Blob + AI Gateway | 低～中（上述降级） | 最低，几乎零运维 | 演示/中小规模、能接受功能降级 |
| **B. 混合（EdgeOne + 外部 MySQL）** | 前端与云函数仍上 EdgeOne，但云函数用 `mysql2` 连接**外部** MySQL（平台提供 mysql-template，云函数可连库，见 `node-functions.md:76-95,274`）；SQL 联表与事务得以保留 | 中～高 | 需自购/自维腾讯云 MySQL 或 CVM，且**仍要把 Java 重写成 Node.js**（无 JVM） | 关系复杂、又想用 EdgeOne 分发 |
| **C. 保持原架构另托管** | 10 个 Java 服务原样部署到 CVM/TKE，前端可单独放 EdgeOne；MySQL/Redis/RabbitMQ/MinIO/Milvus 用云产品 | 最高（1:1） | 最高，约按现有部署方案的资源规划（MySQL 8C32G 等，`docs/部署方案.md:29-46`） | 生产核心系统、要求事务与联表保真 |

**建议**：
- 若目标是"用最低成本把系统完整跑在 EdgeOne 上、对外演示" → 选 **A**，但必须先签字确认 9.1 的降级清单。
- 若"成绩/选课的数据关系不能妥协" → 选 **C**（前端可借 EdgeOne 加速），这是唯一能 1:1 复刻 20 张表关系的路径。
- **B 是折中态**：能保住 SQL 能力，但"重写成 Node.js"的工作量并不比 A 少，只是省掉数据层改造与降级——适合已有外部 MySQL 的场景。

### 9.3 最大风险点（架构师判断，按优先级）

1. **数据一致性与查询语义**（最高）：成绩页 4 表 JOIN 改成冗余文档后，学生改名/课程改名需回填历史成绩；`register` 的两步写与班级人数计数器无事务保证。这是"能不能被业务接受"的问题，不是"能不能写完代码"的问题。
2. **上传协议重构**：6MB body 限制强制前后端同时改上传流程；改不彻底会在线上表现为"小文件能传、大文件 413"。
3. **JWT 无状态登出/权限变更**：权限调整无法即时生效，黑名单有窗口期；需用户接受或增加版本号机制。
4. **额度与数据量**：Blob 1GB 免费额度、项目数 40 上限；若历史数据量大，`list()` + 逐条 `get` 的分页模式会明显变慢且增加请求成本。

---

## 10. 成本与额度提示

### 10.1 平台额度（以控制台当前规则为准）

| 项目 | 限制 | 依据 |
|------|------|------|
| Blob 存储（免费） | **1 GB / 账号** | `makers-storage/references/blob.md:512-518` |
| 项目数 | **上限 40**（团队交底；控制台为准，**需确认**） | — |
| 云函数代码包 | 128 MB | `node-functions.md:261-270` |
| 云函数请求体 | **6 MB** | 同上 |
| 云函数单请求超时 | 120 秒 | 同上 |
| KV（边缘函数） | ≤ 25 MB | `makers-storage/SKILL.md:30` |
| AI Gateway | 免密钥调用，但有调用额度/计费规则（**需确认**当前免费额度） | `makers-agents/SKILL.md:293-305` |

> 超出免费额度的 Blob 存储与请求、AI Gateway 调用量，以及方案 B 的外部 MySQL，都会产生费用；上线前应在控制台设置用量告警。

### 10.2 需要用户自行确认的事项（阻塞项）

1. **域名与备案**：自定义域名接入 EdgeOne 是否已完成 ICP 备案（国内访问的硬性要求）——**需确认**。
2. **API Token 安全**：`edgeone` CLI token 与 `JWT_SECRET` 不得提交仓库；`.env.example` 只放占位符，真实值用 `edgeone makers env set`；确认仓库 `.gitignore` 覆盖 `.env`。
3. **数据迁移范围**：20 张表现有数据量、是否需要历史数据全量迁移（Blob ETL 脚本需单独开发，本文未计入人天）。
4. **功能取舍签字**：9.1 的降级清单，尤其智能排课、向量检索、登出即时失效。
5. **AI 知识库**：`sql/ai_knowledge_base.sql` 的实际条目数与 token 成本；Agent 工具要 mock 还是接真实数据。
6. **文件上传规模**：实际文件量是否能在 1GB 内；`maxUploadSize` 是否需要从 100MB 下调。
7. **`sys_config` 中 AI 相关 key 的来源**：代码 `SysConfigMapper.selectAiApiKey/selectAiModel/selectAiApiUrl` 会读这些 key，但 `init.sql` 的种子数据里只有 `aiProvider`/`aiModel`（`init.sql:426-430`），没有 `api_key`/`api_url`——**需确认**是否运行时写入或存在其他初始化脚本。

---

## 附录 A：关键代码引用索引

| 结论 | 代码位置 |
|------|---------|
| 20 张表结构与字段 | `sql/init.sql:16-455` |
| 10 个服务/端口/网关路由 | `README.md:233-259` |
| 六大 AI 功能与模型清单 | `README.md:262-277`；`ai-service/src/main/resources/application.yml:43-63` |
| Sa-Token JWT 与白名单 | `SaTokenConfig.java:19-47`；`auth-service/.../application.yml:32-34` |
| 登录装配 roles/permissions/menus | `AuthServiceImpl.java:38-80,197-229` |
| AI 动态模型读取逻辑 | `AiChatServiceImpl.java:42-76` |
| 20 条消息窗口记忆 | `AiChatServiceImpl.java:99-112` |
| RAG 双路径 | `RagService.java:32-66` |
| Agent mock 工具 | `StudentAiAgent.java:16-37` |
| 成绩总评公式 | `ScoreServiceImpl.java:61-68` |
| 4 表 JOIN + 计算列 | `ScoreInfoMapper.java:15-26,35-49` |
| 仪表盘聚合 SQL | `DashboardController.java:28-135` |
| 前端 `/api` 代理与 token | `vite.config.ts:27-36`；`request.ts:4-34` |

## 附录 B：平台能力参考（本机技能文档）

- `makers-storage/references/blob.md`（Blob 四种模式、强一致、预签名上传、1GB 限制）
- `makers-cloud-functions/references/node-functions.md`（文件系统路由、6MB/128MB/120s 限制、外部 MySQL 示例）
- `makers-middleware/SKILL.md`（`context.next/redirect/rewrite`、鉴权守卫）
- `makers-agents/SKILL.md` 与 `references/platform/env-and-model.md`（AI Gateway 变量、`.env.example`、SSE、`agents/` vs `cloud-functions/`）
