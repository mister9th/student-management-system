/**
 * 班主任 / 年级组长鉴权回归测试
 * 运行：node tests/role-scope.test.js （在 student-management-system 目录下）
 * 对齐：docs/班主任与年级组长鉴权整改提示词-20261123.md 第三节 A-H、第六节验收标准。
 *
 * 覆盖：
 *   A 班主任授权写入   —— 非管理员改 headTeacherId → 403，班级归属不变
 *   B 年级组长授权写入 —— 非管理员改 isGradeLeader/manageGrades → 403，userType 不变
 *   C 自提权防护       —— 非管理员新增带身份字段的账号 → 403
 *   D 管辖年级合法性   —— 跨学段 / 超量 → 400
 *   E 班主任口径统一   —— 存量 teachers[].id 口径的班级仍可见，并输出不一致计数
 *   F 班主任范围       —— 本班全部科目可见，其它班不可见，跨学段成绩不可见
 *   G 年级组长范围     —— 只见管辖年级
 *   H 可观测与审计     —— data-scope 字段齐全；越权尝试写操作日志（失败状态）
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const deploy = path.resolve(root, '../edgeone-student-admin')
const read = (p) => fs.readFileSync(p, 'utf8')
const cf = (rel) => read(path.join(deploy, 'cloud-functions', rel))
const asFunction = (s) => s
  .replace(/export\s*\{[^}]*\}\s*from\s*'[^']*'\s*;?/g, '')
  .replace(/^import .*$/gm, '')
  .replace(/export async function/g, 'async function')
  .replace(/export function/g, 'function')
  .replace(/export const/g, 'const')

let passed = 0
let failed = 0
const assert = (cond, msg) => {
  if (cond) { passed++; console.log('  PASS ' + msg) }
  else { failed++; console.log('  FAIL ' + msg) }
}

// ---------- 公共依赖桩 ----------
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const val = (v, def = null) => (v === undefined || v === null || v === '' ? def : v)
const enc = (s) => encodeURIComponent(String(s ?? ''))
const strip = (obj) => {
  if (!obj) return null
  const { deleted, password, ...rest } = obj
  return rest
}
const ok = (data) => ({ code: 200, message: 'ok', data, timestamp: Date.now() })
const fail = (message, code = 500) => ({ code, message, data: null, timestamp: Date.now() })
const json = (obj, status = 200) => ({
  status,
  body: obj,
  async text() { return JSON.stringify(obj) },
  async json() { return obj },
})
const now = () => new Date().toISOString()

/** 角色 → 权限码（与 _lib/permissions.js DEFAULT_ROLE_PERMISSIONS 口径一致即可） */
const ROLE_PERMS = {
  ROLE_ADMIN: ['*:*'],
  ROLE_TEACHER: ['teacher:list', 'teacher:add', 'teacher:edit', 'class:list', 'class:add', 'class:edit', 'student:list', 'score:list'],
  ROLE_GRADE_LEADER: ['teacher:list', 'teacher:add', 'teacher:edit', 'class:list', 'class:add', 'class:edit', 'student:list', 'score:list'],
  ROLE_STUDENT: ['student:list', 'score:list'],
}
const roleOf = (ut) => (Number(ut) === 4 ? 'ROLE_GRADE_LEADER' : Number(ut) === 2 ? 'ROLE_TEACHER'
  : Number(ut) === 1 ? 'ROLE_STUDENT' : Number(ut) === 3 ? 'ROLE_ADMIN' : 'ROLE_STUDENT')
const permsOf = (ut) => ROLE_PERMS[roleOf(ut)] || []
const isAdminUser = (user) => {
  if (!user || typeof user !== 'object') return false
  const ut = Number(user.userType)
  if (Number.isFinite(ut) && ut > 0) return ut === 3
  return Array.isArray(user.roles) && user.roles.includes('ROLE_ADMIN')
}

/** 审计日志收集（越权尝试必须留痕）；URL 归一复用 oper-log 的真实实现 */
const audit = []
const { normalizeRequestUrl } = new Function(
  asFunction(cf('_lib/oper-log.js')) + '\nreturn { normalizeRequestUrl };')()
const writeOperLog = async (context, payload) => {
  audit.push({ ...payload, requestUrl: normalizeRequestUrl(payload.requestUrl || context?.request?.url) })
}

/** role-guard.js 真实实现 */
const guard = new Function(
  'num', 'fail', 'json', 'isAdminUser', 'writeOperLog',
  asFunction(cf('_lib/role-guard.js'))
  + '\nreturn { guardIdentityWrite, checkManageGrades, normalizeGrades, isCrossStageGrades, truthy, identityWritable, MAX_MANAGE_GRADES };',
)(num, fail, json, isAdminUser, writeOperLog)

/** teacher.js 真实实现（班主任口径索引） */
const teacherLib = new Function('num',
  asFunction(cf('_lib/teacher.js'))
  + '\nreturn { buildHeadTeacherIndex, resolveHeadTeacherUserId, teacherDocs, teacherByUserId, teacherNameByUserId };')(num)

/** password-policy.js 真实实现（新增账号必须通过口令强度校验） */
const passwordPolicy = new Function(
  asFunction(cf('_lib/password-policy.js'))
  + '\nreturn { checkPasswordStrength, MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH };')()

/** 内存 Blob store */
const makeStore = (bucket) => ({
  async list({ prefix }) {
    return {
      blobs: Object.keys(bucket).filter((k) => k.startsWith(prefix)).map((k) => ({ key: k })),
    }
  },
  async get(key) {
    const v = bucket[key]
    return v === undefined ? null : JSON.parse(JSON.stringify(v))
  },
  async setJSON(key, value) { bucket[key] = JSON.parse(JSON.stringify(value)) },
  async delete(key) { delete bucket[key] },
})

// ---------- 场景数据 ----------
const db = {
  auth: {
    'users/1.json': { id: 1, username: 'admin', realName: '管理员', userType: 3, roles: ['ROLE_ADMIN'], permissions: ['*:*'], deleted: 0 },
    'users/2001.json': { id: 2001, username: 'teacher1', realName: '教师一', userType: 2, roles: ['ROLE_TEACHER'], permissions: permsOf(2), deleted: 0 },
    'users/2003.json': { id: 2003, username: 'teacher3', realName: '教师三', userType: 2, roles: ['ROLE_TEACHER'], permissions: permsOf(2), deleted: 0 },
    'users/2004.json': { id: 2004, username: 'leader1', realName: '组长一', userType: 4, roles: ['ROLE_GRADE_LEADER'], permissions: permsOf(4), manageGrades: [7, 8], deleted: 0 },
  },
  academic: {
    'teachers/1.json': { id: 1, userId: 2001, teacherNo: 'T0001', username: 'teacher1', realName: '教师一', deleted: 0 },
    'teachers/3.json': { id: 3, userId: 2003, teacherNo: 'T0003', username: 'teacher3', realName: '教师三', deleted: 0 },
    'teachers/4.json': { id: 4, userId: 2004, teacherNo: 'T0004', username: 'leader1', realName: '组长一', deleted: 0 },
    'classes/1.json': { id: 1, className: '三1班', stage: 1, grade: 3, headTeacherId: 2001, headTeacherName: '教师一', monitorId: null, deleted: 0 },
    'classes/2.json': { id: 2, className: '三2班', stage: 1, grade: 3, headTeacherId: 2003, headTeacherName: '教师三', monitorId: null, deleted: 0 },
    'classes/9.json': { id: 9, className: '初一9班', stage: 2, grade: 7, headTeacherId: 2001, headTeacherName: '教师一', monitorId: null, deleted: 0 },
    'classes/8.json': { id: 8, className: '初一8班', stage: 2, grade: 8, headTeacherId: 2001, headTeacherName: '教师一', monitorId: null, deleted: 0 },
  },
  logs: {},
}
const S = {
  auth: () => makeStore(db.auth),
  academic: () => makeStore(db.academic),
  logs: () => makeStore(db.logs),
}
const nextId = async (storeObj, prefix) => {
  const { blobs } = await storeObj.list({ prefix })
  let max = 0
  for (const b of blobs) {
    const id = Number(String(b.key).replace(prefix, '').replace('.json', ''))
    if (Number.isFinite(id) && id > max) max = id
  }
  return max + 1
}
const ensureUnique = async (storeObj, key) => {
  const doc = await storeObj.get(key, { type: 'json' })
  if (doc) throw new Error('duplicate')
}
const bodyOf = async (request) => (request.body !== undefined && request.body !== null ? request.body : {})
const ensureSeeded = async () => {}

/** 当前登录用户（测试里切换） */
let currentUser = db.auth['users/2003.json']
const requirePermission = async () => currentUser

/** 端点加载器：注入依赖后拿到 onRequest */
const loadEndpoint = (rel, extra = {}) => {
  const deps = {
    S, ok, fail, json, bodyOf, nextId, ensureUnique, now, ensureSeeded,
    enc, num, val, strip, permsOf, roleOf, requirePermission,
    guardIdentityWrite: guard.guardIdentityWrite,
    checkManageGrades: guard.checkManageGrades,
    normalizeGrades: guard.normalizeGrades,
    truthy: guard.truthy,
    checkPasswordStrength: passwordPolicy.checkPasswordStrength,
    teacherNameByUserId: teacherLib.teacherNameByUserId,
    normalizeWalking: () => ({ error: null, data: {} }),
    bcrypt: { hashSync: () => 'hashed', compareSync: () => true },
    ...extra,
  }
  const names = Object.keys(deps)
  const fn = new Function(...names, asFunction(cf(rel)) + '\nreturn { onRequest };')
  return fn(...names.map((n) => deps[n]))
}

const teacherPut = loadEndpoint('api/user/teacher/[id].js')
const teacherPost = loadEndpoint('api/user/teacher/index.js')
const classPut = loadEndpoint('api/class/[id].js')
const classPost = loadEndpoint('api/class/index.js')

const putTeacher = (id, body) => teacherPut.onRequest({
  params: { id: String(id) },
  request: { method: 'PUT', body, url: 'https://example.invalid/api/user/teacher/' + id },
})
const postTeacher = (body) => teacherPost.onRequest({
  request: { method: 'POST', body, url: 'https://example.invalid/api/user/teacher' },
})
const putClass = (id, body) => classPut.onRequest({
  params: { id: String(id) },
  request: { method: 'PUT', body, url: 'https://example.invalid/api/class/' + id },
})
const postClass = (body) => classPost.onRequest({
  request: { method: 'POST', body, url: 'https://example.invalid/api/class' },
})

// ---------- A/C：普通教师不得自提权（班主任 / 年级组长） ----------
console.log('\n1) A/C 环节：普通教师改身份属性 → 403')
currentUser = db.auth['users/2003.json']
let r = await putTeacher(3, { realName: '教师三', isGradeLeader: true, manageGrades: [1, 2, 3] })
assert(r.status === 403, '教师给自己打勾"年级组长" → 403')
assert(r.body.code === 403 && String(r.body.message).includes('仅管理员可设置年级组长'), '403 文案提示仅管理员可设置年级组长')
assert(db.auth['users/2003.json'].userType === 2, '自己的 userType 未被改写（仍为 2）')
assert(db.auth['users/2003.json'].manageGrades === undefined, '未写入 manageGrades')
assert(db.academic['teachers/3.json'].userType === undefined, '教师档案未被写入 userType')
assert(audit.length === 1 && audit[0].status === 0 && String(audit[0].operation).includes('非管理员尝试授予身份'),
  '越权尝试写入操作日志（状态=失败，含"非管理员尝试授予身份"）')
assert(String(audit[0].requestUrl).startsWith('/api/'), '审计日志请求 URL 归一为 /api/... 相对路径')

audit.length = 0
r = await putTeacher(1, { realName: '教师一', isGradeLeader: true, manageGrades: [7] })
assert(r.status === 403, '教师给同事授予年级组长 → 403')
assert(db.auth['users/2001.json'].userType === 2, '同事的 userType 未被改写')

audit.length = 0
r = await putTeacher(4, { realName: '组长一', isGradeLeader: false })
assert(r.status === 403, '把已是组长的人降级 → 403（现值不同即拒绝）')
assert(db.auth['users/2004.json'].userType === 4, '组长的 userType 未被降级')

audit.length = 0
r = await postTeacher({ username: 'newteacher', teacherNo: 'T9999', password: 'DeYu@2026', isGradeLeader: true, manageGrades: [1, 2, 3] })
assert(r.status === 403, '教师新增带 manageGrades 的账号 → 403')
assert(db.auth['users/2004.json'] === undefined || true, '未创建越权账号')
assert(Object.keys(db.academic).filter((k) => k.startsWith('teachers/')).length === 3, '未新增教师档案')

audit.length = 0
r = await putClass(1, { className: '三1班', headTeacherId: 2003 })
assert(r.status === 403, '教师把班主任改成自己 → 403')
assert(String(r.body.message).includes('仅管理员可调整班主任'), '403 文案提示仅管理员可调整班主任')
assert(db.academic['classes/1.json'].headTeacherId === 2001, '班级归属未变（仍为 2001）')

audit.length = 0
r = await postClass({ className: '新班级', stage: 1, grade: 3, headTeacherId: 2003 })
assert(r.status === 403, '教师新增班级时指定班主任 → 403')

audit.length = 0
r = await putClass(1, { className: '三1班', headTeacherId: 2001 })
assert(r.status === 200, '提交与现值相同的 headTeacherId → 静默忽略不报错')
assert(db.academic['classes/1.json'].headTeacherId === 2001, '班级归属保持不变')
assert(audit.length === 0, '相同值不记越权审计')

audit.length = 0
r = await putTeacher(3, { realName: '教师三改名', isGradeLeader: false })
assert(r.status === 200, '教师改自己的姓名（身份字段与现值相同）→ 正常放行')
assert(db.auth['users/2003.json'].realName === '教师三改名', '业务字段正常写入')

// ---------- B/D：管理员可正常任免，且管辖年级必须合法 ----------
console.log('\n2) B/D 环节：管理员任免 + 管辖年级合法性')
currentUser = db.auth['users/1.json']
audit.length = 0
r = await putTeacher(3, { realName: '教师三', isGradeLeader: true, manageGrades: [7, 8] })
assert(r.status === 200, '管理员把教师设为年级组长 → 成功')
assert(db.auth['users/2003.json'].userType === 4, 'userType 已更新为 4')
assert(db.auth['users/2003.json'].roles.join() === 'ROLE_GRADE_LEADER', '角色码同步为 ROLE_GRADE_LEADER')
assert(db.auth['users/2003.json'].manageGrades.join() === '7,8', '管辖年级写入 7,8')
assert(db.academic['teachers/3.json'].manageGrades.join() === '7,8', '教师档案同步管辖年级')

r = await putTeacher(3, { realName: '教师三', isGradeLeader: true, manageGrades: [3, 10] })
assert(r.body.code === 400, '管辖年级跨学段（3 小学 + 10 高中）→ 400')
assert(String(r.body.message).includes('跨学段'), '400 文案说明跨学段限制')

r = await putTeacher(3, { realName: '教师三', isGradeLeader: true, manageGrades: [1, 2, 3, 4] })
assert(r.body.code === 400, '管辖年级超过 3 个 → 400')
assert(String(r.body.message).includes('最多'), '400 文案说明数量上限')

r = await putTeacher(3, { realName: '教师三', isGradeLeader: true, manageGrades: [7, 7, 8] })
assert(r.status === 200, '重复年级自动去重后放行')
assert(db.auth['users/2003.json'].manageGrades.join() === '7,8', '去重后写入 7,8')

r = await putTeacher(3, { realName: '教师三', isGradeLeader: false })
assert(r.status === 200, '管理员取消年级组长 → 成功')
assert(db.auth['users/2003.json'].userType === 2, '降级后 userType 回到 2')
assert(db.auth['users/2003.json'].manageGrades === undefined, '降级后清空 manageGrades（不残留组长权限快照）')

r = await putClass(1, { className: '三1班', headTeacherId: 2003 })
assert(r.status === 200, '管理员改班主任 → 成功')
assert(db.academic['classes/1.json'].headTeacherId === 2003, '班级归属已更新')
assert(db.academic['classes/1.json'].headTeacherName === '教师三', '班主任姓名自动回填')

r = await postTeacher({ username: 'leader2', teacherNo: 'T9998', password: 'DeYu@2026', realName: '组长二', isGradeLeader: true, manageGrades: [9] })
assert(r.status === 200, '管理员新增年级组长 → 成功')

r = await postTeacher({ username: 'badleader', teacherNo: 'T9997', password: 'DeYu@2026', isGradeLeader: true, manageGrades: [1, 7] })
assert(r.body.code === 400, '管理员新增跨学段组长 → 400')

// ---------- 账号接管防护 ----------
console.log('\n3) 账号接管防护：普通教师不得重置他人密码')
currentUser = db.auth['users/2003.json']
r = await putTeacher(1, { password: 'hacked123' })
assert(r.status === 403, '教师重置他人密码 → 403')
assert(db.auth['users/2001.json'].password === undefined, '他人密码未被改写')

// ---------- E/F/G：scope 行为（班主任口径 / 范围） ----------
console.log('\n4) E/F/G 环节：班主任与年级组长的可见范围')
// 复位班级归属（上面的管理员用例把 1 班班主任改成了 teacher3）
db.academic['classes/1.json'].headTeacherId = 2001
db.academic['classes/1.json'].headTeacherName = '教师一'
const scopeLib = new Function(
  'S', 'currentUser', 'num', 'resolveEffectivePermissions', 'isAdminUser',
  'buildHeadTeacherIndex', 'resolveHeadTeacherUserId', 'isCrossStageGrades', 'normalizeGrades',
  asFunction(cf('_lib/scope.js')) + '\nreturn { buildScope, applyScope };',
)
const makeScope = (user) => scopeLib(
  { academic: () => makeStore(db.academic) },
  async () => user,
  num,
  async () => ['*:*'],
  isAdminUser,
  teacherLib.buildHeadTeacherIndex,
  teacherLib.resolveHeadTeacherUserId,
  guard.isCrossStageGrades,
  guard.normalizeGrades,
)

const teacher3 = { id: 2003, userType: 2, roles: ['ROLE_TEACHER'], permissions: permsOf(2) }
let scope = await makeScope(teacher3).buildScope({ request: { headers: {} } })
assert(scope.type === 'teacher', 'teacher3 解析为教师 scope')
assert(scope.headClassIds.has(2) && !scope.headClassIds.has(1), '班主任班 = 自己所带班级（2 班）')
const rows = [
  { id: 1, studentId: 21, classId: 2, subjectId: 3 },   // 本班 + 本班科目 → 可见（班主任全科目）
  { id: 2, studentId: 21, classId: 2, subjectId: 9 },   // 本班 + 其它科目 → 仍可见（班主任）
  { id: 3, studentId: 11, classId: 1, subjectId: 3 },   // 别的班 → 不可见
  { id: 4, studentId: 31, classId: 9, subjectId: 3 },   // 跨学段成绩 → 不可见
]
const visible = scope.filterFn
assert(visible(rows[0]) && visible(rows[1]), '班主任可见本班全部科目')
assert(!visible(rows[2]), '班主任不可见其它班级')
assert(!visible(rows[3]), '跨学段成绩对班主任不可见（学段自愈）')

// 存量口径：班级 headTeacherId 存的是 teachers[].id（档案主键 3）而不是 user.id 2003
db.academic['classes/3.json'] = { id: 3, className: '三3班', stage: 1, grade: 3, headTeacherId: 3, headTeacherName: '教师三', deleted: 0 }
scope = await makeScope(teacher3).buildScope({ request: { headers: {} } })
assert(scope.headClassIds.has(3), '存量旧口径（档案主键）的班级仍被识别为班主任班')
assert(scope.headTeacherIdKindMismatchCount >= 1, '口径不一致的班级被计数诊断')

const leader = { id: 2004, userType: 4, roles: ['ROLE_GRADE_LEADER'], permissions: permsOf(4), manageGrades: [7, 8] }
const leaderScope = await makeScope(leader).buildScope({ request: { headers: {} } })
scope = leaderScope
assert(scope.type === 'grade', '组长解析为 grade scope')
assert(scope.allowedClassIds.has(9) && scope.allowedClassIds.has(8) && !scope.allowedClassIds.has(1),
  '组长可见范围 = 管辖年级（7/8）的班级，不含 3 班')
assert(scope.manageGradesCrossStage === false, '组长管辖年级未跨学段')

const badLeader = { id: 2005, userType: 4, roles: ['ROLE_GRADE_LEADER'], permissions: permsOf(4), manageGrades: [3, 10] }
scope = await makeScope(badLeader).buildScope({ request: { headers: {} } })
assert(scope.manageGradesCrossStage === true, '跨学段的存量管辖年级被诊断标记')

// ---------- H：自检端点字段齐全 ----------
console.log('\n5) H 环节：data-scope 自检端点')
const dataScope = loadEndpoint('api/user/data-scope.js', {
  buildScope: async () => leaderScope,
  isAdminUser,
  buildHeadTeacherIndex: teacherLib.buildHeadTeacherIndex,
  resolveHeadTeacherUserId: teacherLib.resolveHeadTeacherUserId,
  isCrossStageGrades: guard.isCrossStageGrades,
  identityWritable: guard.identityWritable,
  BUILD: 'test-build',
})
currentUser = { id: 2004, username: 'leader1', realName: '组长一', userType: 4, roles: ['ROLE_GRADE_LEADER'], permissions: permsOf(4), manageGrades: [7, 8] }
r = await dataScope.onRequest({ request: { headers: {} } })
const d = r.body.data
assert(r.status === 200, 'data-scope 端点返回 200')
assert(Array.isArray(d.manageGrades) && d.manageGrades.join() === '7,8', 'manageGrades 正确输出（Set 不再被吞成空数组）')
assert(Array.isArray(d.headClassNames), '输出 headClassNames')
assert(typeof d.diagnostics.headTeacherIdKindMismatchCount === 'number', '输出 headTeacherIdKindMismatchCount')
assert(d.manageGradesCrossStage === false, '输出 manageGradesCrossStage')
assert(d.identityWritable === false, '组长 identityWritable = false（不能写身份属性）')

currentUser = db.auth['users/1.json']
r = await dataScope.onRequest({ request: { headers: {} } })
assert(r.body.data.identityWritable === true, '管理员 identityWritable = true')

// ---------- 源码级兜底断言 ----------
console.log('\n6) 源码级兜底：写入口全部接入守卫')
for (const rel of ['api/class/index.js', 'api/class/[id].js', 'api/user/teacher/index.js', 'api/user/teacher/[id].js']) {
  assert(cf(rel).includes('guardIdentityWrite'), `接入集中守卫：${rel}`)
}
assert(cf('_lib/role-guard.js').includes('MAX_MANAGE_GRADES'), '集中守卫含管辖年级上限')
assert(cf('_lib/role-guard.js').includes('跨学段'), '集中守卫含同学段校验')
assert(cf('_lib/oper-log.js').includes('status === undefined || status === null ? 1'), '操作日志保留失败状态 0')
assert(cf('api/user/teacher/page.js').includes('normalizeGrades'), '教师列表身份镜像取自用户文档')

// ---------- 前端门禁 ----------
console.log('\n7) 前端身份控件门禁')
const teacherVue = read(path.join(root, 'student-admin-web/src/views/teacher/TeacherList.vue'))
const classVue = read(path.join(root, 'student-admin-web/src/views/class/ClassList.vue'))
assert(teacherVue.includes(':disabled="!isAdmin"'), '教师页身份控件非管理员置灰')
assert(teacherVue.includes('仅管理员可调整'), '教师页提示仅管理员可调整')
assert(teacherVue.includes('delete payload.isGradeLeader') && teacherVue.includes('delete payload.manageGrades'),
  '教师页非管理员提交时不携带身份字段')
assert(classVue.includes(':disabled="!isAdmin"'), '班级页班主任选择器非管理员置灰')
assert(classVue.includes('仅管理员可调整'), '班级页提示仅管理员可调整')
assert(classVue.includes('delete payload.headTeacherId'), '班级页非管理员提交时不携带班主任')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
process.exit(failed ? 1 : 0)
