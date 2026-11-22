# student-admin-web 构建说明

> 当前架构：**Vue3 + Vite 前端 + EdgeOne 云函数全栈版**，所有接口走真实后端 `/api`（Bearer JWT 鉴权）。
> K12（小学~高中）德育成绩管理系统。历史"浏览器 SQLite 单机版"方案已废弃并移除（2026-11-21）。
> 部署与接口详见：`../docs/`（K12-P0/P1 契约、部署方案、接口文档）、`../../edgeone-student-admin/DEPLOY-README.md`。

## 1. 目录与产物

- 源码：`student-admin-web/`（`src/` 为前端源码）
- 构建产物：`student-admin-web/dist/`（含 `index.html` + `assets/` 分目录 chunk）
- 部署：dist 内容放到 EdgeOne 静态托管根目录，`/assets` 与 `index.html` 同级；
  云函数部署在 `../../edgeone-student-admin/cloud-functions/`（正式 Git 部署源）。

## 2. 本地启动

```bash
cd student-admin-web
npm install
npm run dev        # http://localhost:5173（接口走 /api，需后端）
npm run build      # vue-tsc 类型检查 + vite build，产出 dist/
npm run preview    # 预览 dist/，http://localhost:4173
```

接口 baseURL 为 `/api`（见 `src/utils/request.ts`）；开发时如需后端，用 Vite proxy 或接 EdgeOne 预览环境。
鉴权：`localStorage.token` → `Authorization: Bearer <token>`。

## 3. 技术栈

Vue3 + Vite + TypeScript + Naive UI + Pinia（persistedstate）+ vue-router + axios + ECharts + md-editor-v3。
AI 能力经 EdgeOne AI Gateway 转发 DeepSeek 模型（云函数侧，见 `api/ai/_shared.js`）。

## 4. 关键约定

- 学段/年级/等级字典统一在 `src/utils/k12.ts`（stage 1小学/2初中/3高中；grade 1–12 连续编号；等级 85/75/60 四档）。
- 页面权限走 `src/store/auth.ts` 的 `hasPermission()` 精确匹配；菜单显隐在 `src/layouts/AdminLayout.vue`。
- 新增视图/组件名需同步进 `vite.config.ts` 的 `chunkFileNames` 正则，否则构建产物会散落 assets 根目录。
- 云函数改动必须双目录同步（`edgeone-student-admin/cloud-functions` ↔ `edgeone-fullstack/cloud-functions`），否则线上 404。

## 5. 验证记录

- 2026-11-21 K12 第二期：`vue-tsc --noEmit` 0 错误；`npm run build` 成功；CDP 冒烟 8 项全通过。
  详见 `../.workbuddy/memory/2026-11-21.md` 与 `docs/K12-P1契约.md` §9。
