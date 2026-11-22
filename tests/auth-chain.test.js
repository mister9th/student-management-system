/**
 * 鉴权链全链路回归测试（对齐 docs/教师数据鉴权全链路整改提示词-20261123.md 第三节 10 环节）
 * 运行：node tests/auth-chain.test.js （在 student-management-system 目录下）
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const deploy = path.resolve(root, '../edgeone-student-admin')
const read = (p) => fs.readFileSync(p, 'utf8')
const asFunction = (s) => s.replace(/export\s*\{[^}]*\}\s*from\s*'[^']*'\s*;?/g, '')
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

// ---------- 环节 3/4/5：角色、权限、管理员判定 ----------
console.log('\n1) 角色与权限解析（权威口径）')
const rbac = {
  ROLE_ADMIN: ['*:*'],
  ROLE_TEACHER: ['dashboard', 'score:list', 'score:add', 'student:list'],
  ROLE_STUDENT: ['dashboard', 'score:list'],
  ROLE_GRADE_LEADER: ['dashboard', 'grade:list'],
}
const permStore = {
  get: async (key) => {
    const code = String(key).replace('rbac/', '').replace('.json', '')
    return rbac[code] ? { roleCode: code, permissionCodes: rbac[code] } : null
  },
  setJSON: async () => {},
}
const perms = new Function(
  'S',
  asFunction(read(path.join(deploy, 'cloud-functions/_lib/permissions.js'))) + '\nreturn { resolveRoleCodes, resolveEffectivePermissions, isAdminUser, roleOf };',
)({ auth: () => permStore })

const teacher = { id: 2003, userType: 2, roles: ['ROLE_TEACHER'], permissions: ['score:list'] }
const teacherWithWildcard = { ...teacher, permissions: ['score:list', '*:*'] }
const teacherWithAdminRole = { ...teacher, roles: ['ROLE_ADMIN'] }
const badType = { id: 9, userType: 9, roles: [], permissions: ['score:list'] }
const admin = { id: 1, userType: 3, roles: ['ROLE_ADMIN'], permissions: ['*:*'] }

assert(perms.isAdminUser(admin) === true, '管理员（userType=3）判定为管理员')
assert(perms.isAdminUser(teacher) === false, '普通教师不是管理员')
assert(perms.isAdminUser(teacherWithWildcard) === false, '快照带 *:* 的教师仍不是管理员')
assert(perms.isAdminUser(teacherWithAdminRole) === false, 'userType=2 即使 roles 写 ROLE_ADMIN 也不是管理员')
assert(perms.isAdminUser(badType) === false, 'userType 非法者不是管理员')
assert(perms.resolveRoleCodes(teacherWithAdminRole).join() === 'ROLE_TEACHER', '角色码与 userType 冲突时按 userType 推导')
assert(perms.resolveRoleCodes(badType).length === 0, 'userType 非法且无角色 → 无角色码')
const effWildcard = await perms.resolveEffectivePermissions(teacherWithWildcard)
assert(!effWildcard.includes('*:*'), '非管理员快照里的 *:* 不再生效')
assert(effWildcard.includes('score:list'), '教师仍保留角色权限')
const effBad = await perms.resolveEffectivePermissions(badType)
assert(effBad.length === 0, 'userType 非法 → effective 为空（fail-closed）')
const effAdmin = await perms.resolveEffectivePermissions(admin)
assert(effAdmin.includes('*:*'), '管理员仍拥有通配权限')

// ---------- 环节 2：身份解析 fail-closed ----------
console.log('\n2) 身份解析：用户文档缺失即未登录')
const utilSrc = asFunction(read(path.join(deploy, 'cloud-functions/_lib/util.js')))
const { currentUser } = new Function(
  'S', 'fail', 'json', 'verifyToken', 'resolveJwtSecret', 'pageOf',
  utilSrc + '\nreturn { currentUser };',
)(
  { auth: () => ({ get: async () => null }) },
  () => ({}), () => ({}),
  async () => ({ id: 2003, userType: 3, roles: ['ROLE_ADMIN'], permissions: ['*:*'] }),
  async () => 'secret',
  () => ({}),
)
const resolved = await currentUser({ request: { headers: { authorization: 'Bearer x' } } })
assert(resolved === null, '用户文档缺失时返回 null（不再用 token claims 兜底身份）')

// ---------- 环节 6/7/8：范围、权威班级、学段自愈 ----------
console.log('\n3) 数据范围：权威班级回填 + 学段自愈')
const classes = [
  { id: 1, grade: 3, stage: 1, headTeacherId: 2001 },
  { id: 2, grade: 3, stage: 1, headTeacherId: 2002 },
  { id: 3, grade: 7, stage: 2, headTeacherId: 2003 },
  { id: 5, grade: 10, stage: 3, headTeacherId: 2005 },
]
const students = [
  { id: 1, classId: 1 }, { id: 2, classId: 2 }, { id: 3, classId: 3 },
  { id: 9, classId: 5 }, { id: 10, classId: 5 },
]
// 科目：1 语文(小学 stage1)、3 英语(小学 stage1)、7 物理(初中 stage2)、9 历史(高中 stage3)
const courses = [
  { id: 1, stage: 1 }, { id: 3, stage: 1 }, { id: 7, stage: 2 }, { id: 9, stage: 3 },
]
const teachings = [
  { id: 1, teacherId: 2003, classId: 1, subjectId: 3, status: 1 },
  { id: 2, teacherId: 2003, classId: 3, subjectId: 7, status: 1 },
  // 历史脏数据：从旧成绩反推出的"高一英语由小学英语老师任教"
  { id: 3, teacherId: 2003, classId: 5, subjectId: 3, status: 1 },
]
const docs = { 'classes/': classes, 'students/': students, 'teachings/': teachings, 'courses/': courses,
  'teachers/': [{ id: 1, userId: 2001 }, { id: 2, userId: 2002 }, { id: 3, userId: 2003 }, { id: 5, userId: 2005 }] }
const academicStore = {
  list: async ({ prefix }) => ({ blobs: (docs[prefix] || []).map((d) => ({ key: `${prefix}${d.id}.json` })) }),
  get: async (key) => {
    const prefix = String(key).split('/')[0] + '/'
    const id = Number(String(key).split('/')[1].replace('.json', ''))
    return (docs[prefix] || []).find((d) => Number(d.id) === id) || null
  },
}
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
// scope.js 现在依赖 teacher.js（班主任口径索引）与 role-guard.js（管辖年级诊断），
// 这两个模块都只依赖纯函数，测试里直接注入真实实现。
const teacherHelpers = new Function('num',
  asFunction(read(path.join(deploy, 'cloud-functions/_lib/teacher.js')))
  + '\nreturn { buildHeadTeacherIndex, resolveHeadTeacherUserId };')(num)
const guardHelpers = new Function(
  asFunction(read(path.join(deploy, 'cloud-functions/_lib/role-guard.js')))
  + '\nreturn { checkManageGrades, normalizeGrades, isCrossStageGrades, stageOfGrade };')()
const { buildScope, applyScope } = new Function(
  'S', 'currentUser', 'num', 'resolveEffectivePermissions', 'isAdminUser',
  'buildHeadTeacherIndex', 'resolveHeadTeacherUserId', 'isCrossStageGrades', 'normalizeGrades',
  asFunction(read(path.join(deploy, 'cloud-functions/_lib/scope.js'))) + '\nreturn { buildScope, applyScope };',
)(
  { academic: () => academicStore },
  async () => teacher,
  num,
  async () => ['score:list'],
  perms.isAdminUser,
  teacherHelpers.buildHeadTeacherIndex,
  teacherHelpers.resolveHeadTeacherUserId,
  guardHelpers.isCrossStageGrades,
  guardHelpers.normalizeGrades,
)
const scope = await buildScope({ request: { headers: {} } })
assert(scope.type === 'teacher', 'teacher3 解析为教师 scope')
assert(scope.allowedClassIds.has(1) && scope.allowedClassIds.has(3) && !scope.allowedClassIds.has(5),
  '可见班级 = 任教班 1 + 班主任班 3，不含高一班 5')
assert(scope.ignoredTeachings.length === 1 && scope.ignoredTeachings[0].classId === 5,
  '跨学段授课关系（5 班英语）被剔除并记录')

const rows = [
  { id: 1, studentId: 1, classId: 1, subjectId: 3 },      // 任教班 + 任教科目 → 可见
  { id: 2, studentId: 3, classId: 3, subjectId: 7 },      // 班主任班 → 可见
  { id: 3, studentId: 9, classId: 5, subjectId: 3 },      // 高一 + 英语（跨学段）→ 不可见
  { id: 4, studentId: 9, classId: 5, subjectId: 9 },      // 高一 + 历史（同学段但非任教）→ 不可见
  { id: 5, studentId: 1, subjectId: 3 },                   // 缺 classId → 按学生档案回填 → 可见
  { id: 6, studentId: 10, subjectId: 3 },                  // 缺 classId 且学生不在范围 → 拒绝
  { id: 7, studentId: 10, classId: 5, subjectId: 1 },     // 跨学段（高一语文）→ 不可见
]
const visibleIds = applyScope(rows, scope).map((r) => r.id)
assert(visibleIds.join() === '1,2,5', `可见记录 = 1,2,5（实际 ${visibleIds.join()}）`)
assert(!visibleIds.includes(3) && !visibleIds.includes(7), '跨学段成绩对教师不可见')

// 管理员不受影响
const { buildScope: buildScopeAdmin } = new Function(
  'S', 'currentUser', 'num', 'resolveEffectivePermissions', 'isAdminUser',
  'buildHeadTeacherIndex', 'resolveHeadTeacherUserId', 'isCrossStageGrades', 'normalizeGrades',
  asFunction(read(path.join(deploy, 'cloud-functions/_lib/scope.js'))) + '\nreturn { buildScope };',
)(
  { academic: () => academicStore },
  async () => admin,
  num,
  async () => ['*:*'],
  perms.isAdminUser,
  teacherHelpers.buildHeadTeacherIndex,
  teacherHelpers.resolveHeadTeacherUserId,
  guardHelpers.isCrossStageGrades,
  guardHelpers.normalizeGrades,
)
const adminScope = await buildScopeAdmin({ request: { headers: {} } })
assert(adminScope.type === 'admin' && adminScope.filterFn(rows[6]) === true, '管理员仍可见全部记录（含跨学段脏数据）')

// ---------- 环节 9：端点覆盖 ----------
console.log('\n4) 端点接入断言')
const cf = (rel) => read(path.join(deploy, 'cloud-functions', rel))
const scorePage = cf('api/score/page.js')
assert(scorePage.includes('scope.filterFn(x)'), '成绩列表接入 scope')
assert(cf('api/selection/assign-score.js').includes('applyScope(matched, scope)'), '赋分端点接入 scope')
assert(cf('api/ai/chat.js').includes('scoreStats(applyScope(await allScores(), await buildScope(context)))'), 'AI 概览注入前过滤')
assert(cf('api/homework/[id].js').includes('!scope.filterFn(doc)'), '作业详情拒绝范围外班级')
assert(cf('api/homework/grade/[id].js').includes('scope.filterFn({ ...assignment, studentId: doc.studentId })'), '批改路径校验 scope')
assert(cf('api/homework/submit/index.js').includes('scope.filterFn(assignment)'), '提交路径校验 scope')
assert(cf('api/exam/page.js').includes('scope.filterFn(s)'), '考试页计数按可见成绩')
assert(cf('api/user/dashboard/screen.js').includes('applyScope(scoreDocs, scope)'), '数据大屏按 scope')
assert(cf('api/user/dashboard/stats.js').includes("studentField: 'id'"), '首页统计按 scope')
assert(cf('api/ai/_tools.js').includes('applyScope'), 'AI 工具层复用 scope')

// 管理端点统一用权威管理员判定
for (const rel of ['api/system/permissions.js', 'api/system/permissions/apply.js', 'api/system/roles.js',
  'api/system/roles/[code]/permissions.js', 'api/system/users.js', 'api/system/users/[userId]/permissions.js']) {
  assert(cf(rel).includes('isAdminUser(guard)'), `管理员判定走权威口径：${rel}`)
}

// ---------- 环节 10：可观测与前端 ----------
console.log('\n5) 自检端点与前端提示')
const scopeApi = cf('api/user/data-scope.js')
assert(scopeApi.includes("request.get") === false && scopeApi.includes('allowedClassIds'), '自检端点返回可见班级集合')
assert(scopeApi.includes('ignoredTeachings') && scopeApi.includes('crossStageScoreCount'), '自检端点输出脏数据诊断')
const report = cf('api/system/report-k12-inconsistency.js')
assert(report.includes('isAdminUser(guard)'), '一致性体检端点仅管理员可用')
assert(report.includes('crossStageScores'), '一致性体检输出跨学段成绩')

const scoreVue = read(path.join(root, 'student-admin-web/src/views/score/ScoreList.vue'))
assert(scoreVue.includes("request.get('/user/data-scope')"), '成绩页调用自检端点')
assert(scoreVue.includes('我的可见范围'), '成绩页展示我的可见范围')
assert(!scoreVue.includes('输入姓名全校搜索'), '去掉"全校搜索"文案')
assert(scoreVue.includes('allVisibleClasses'), '年级下拉按可见班级收窄')
const assignVue = read(path.join(root, 'student-admin-web/src/views/selection/AssignScore.vue'))
assert(!assignVue.includes('[10, 11, 12].map'), '赋分页不再写死高中年级')
assert(assignVue.includes("request.get('/class/page'"), '赋分页年级按可见班级收窄')

// ---------- 环节 1：JWT 密钥 ----------
console.log('\n6) 令牌密钥')
const storeSrc = cf('_lib/store.js')
assert(!storeSrc.includes('student-ai-system-demo-secret'), '不再使用仓库内公开默认密钥')
assert(storeSrc.includes('resolveJwtSecret'), '运行时随机密钥（Blob 持久化）已接入')
assert(cf('api/auth/login.js').includes('resolveJwtSecret(context)'), '登录使用运行时密钥')
assert(cf('api/auth/refresh.js').includes('resolveJwtSecret(context)'), '续期使用运行时密钥')

// ---------- 数据层：seed 修正 ----------
console.log('\n7) 种子数据一致性')
const seedSrc = cf('_lib/seed.js')
assert(seedSrc.includes('subjectIdsOfStage'), '成绩只取本班学段的科目')
assert(seedSrc.includes('teachingTeacherOf.get'), '成绩 teacherId 取自授课关系')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
process.exit(failed ? 1 : 0)
