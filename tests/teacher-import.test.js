/**
 * 教师批量导入云函数回归测试
 * 运行：node tests/teacher-import.test.js （在 student-management-system 目录下）
 *
 * 覆盖：
 *   1) 正常导入：用户/教师档案/两个哨兵写入，普通教师 userType=2
 *   2) 逐行校验：工号、姓名、口令、学科、职称、学历、性别、手机
 *   3) 去重：文件内重复、库内账号/工号重复
 *   4) 身份属性：管理员可建年级组长（含年级合法性）；非管理员填身份字段 → 逐行失败
 *   5) dryRun、部分成功、权限、行数上限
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
const ok = (data) => ({ code: 200, message: 'ok', data, timestamp: Date.now() })
const fail = (message, code = 500) => ({ code, message, data: null, timestamp: Date.now() })
const json = (obj, status = 200) => ({
  status, body: obj,
  async text() { return JSON.stringify(obj) },
  async json() { return obj },
})
const now = () => '2026-12-03 08:00:00'
const enc = (s) => encodeURIComponent(String(s ?? ''))
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const bodyOf = async (req) => (req.body !== undefined && req.body !== null ? req.body : {})
const ensureSeeded = async () => {}
const isAdminUser = (u) => Number(u?.userType) === 3
const permsOf = (ut) => (ut === 4 ? ['teacher:add', 'teacher:import'] : ['teacher:add'])
const roleOf = (ut) => (ut === 4 ? 'ROLE_GRADE_LEADER' : 'ROLE_TEACHER')
let nextIdCounter = 8000
const nextId = async () => ++nextIdCounter

const makeStore = (bucket = {}) => ({
  bucket,
  async list({ prefix = '' } = {}) {
    return { blobs: Object.keys(bucket).filter((k) => k.startsWith(prefix)).map((k) => ({ key: k })) }
  },
  async get(key) {
    const v = bucket[key]
    return v === undefined ? null : JSON.parse(JSON.stringify(v))
  },
  async setJSON(key, value) { bucket[key] = JSON.parse(JSON.stringify(value)) },
  async delete(key) { delete bucket[key] },
})

const authBucket = {}
const academicBucket = {}
const S = { auth: () => makeStore(authBucket), academic: () => makeStore(academicBucket) }

const adminUser = { id: 1, userType: 3, username: 'admin', roles: ['ROLE_ADMIN'] }
const teacherUser = { id: 2001, userType: 2, username: 'teacher1', roles: ['ROLE_TEACHER'] }
let currentIdentity = adminUser
let effective = ['*:*']
const currentUser = async () => currentIdentity
const resolveEffectivePermissions = async () => effective
const logs = []
const writeOperLog = async (_ctx, payload) => { logs.push(payload) }

// 真实的 role-guard 校验（管辖年级规则）
const guard = new Function('num', 'fail', 'json', 'isAdminUser', 'writeOperLog',
  asFunction(cf('_lib/role-guard.js')) + '\nreturn { checkManageGrades, truthy };',
)(num, fail, json, isAdminUser, writeOperLog)

const policy = new Function(
  asFunction(cf('_lib/password-policy.js')) + '\nreturn { checkPasswordStrength };')()

const loadEndpoint = (extra = {}) => {
  const deps = {
    S, ok, fail, json, bodyOf, nextId, now, enc, num, permsOf, roleOf,
    ensureSeeded, currentUser, resolveEffectivePermissions, writeOperLog,
    checkManageGrades: guard.checkManageGrades,
    bcrypt: { hashSync: (p) => 'hashed:' + p },
    checkPasswordStrength: policy.checkPasswordStrength,
    ...extra,
  }
  const names = Object.keys(deps)
  const fn = new Function(...names, asFunction(cf('api/user/teacher/batch-import.js')) + '\nreturn { onRequest };')
  return fn(...names.map((n) => deps[n]))
}

const endpoint = loadEndpoint()
const post = (rows, dryRun = false) => endpoint.onRequest({
  request: { method: 'POST', body: { rows, dryRun }, url: 'https://x.invalid/api/user/teacher/batch-import' },
})

const row = (over = {}) => ({
  row: 2, username: 'teacher_zhang', password: 'DeYu@T0001', realName: '张伟',
  teacherNo: 'T0001', department: '数学', title: '讲师', degree: '硕士',
  gender: 1, phone: '13800001001', email: 'zhang@deyu.edu.cn',
  isGradeLeader: false, manageGrades: [],
  ...over,
})

const reset = () => {
  for (const k of Object.keys(authBucket)) delete authBucket[k]
  for (const k of Object.keys(academicBucket)) delete academicBucket[k]
  currentIdentity = adminUser
  effective = ['*:*']
  logs.length = 0
}

// ---------- 1) 正常导入 ----------
console.log('\n1) 正常导入')
reset()
let r = await post([row()])
assert(r.body.code === 200, '接口返回 200')
assert(r.body.data.successCount === 1 && r.body.data.failCount === 0, '统计：1 成功 0 失败')
assert(Object.keys(authBucket).some((k) => k.startsWith('users/')), '用户文档已写入')
const teacherDoc = Object.values(academicBucket).find((v) => v && v.teacherNo === 'T0001' && v.id)
assert(!!teacherDoc, '教师档案已写入')
assert(teacherDoc?.userType === 2 && teacherDoc?.isGradeLeader === false, '普通教师：userType=2，非组长')
assert(authBucket['username/teacher_zhang'], '登录账号去重哨兵已写入（与单个新增端点同键约定）')
assert(authBucket['user-by-name/teacher_zhang.json'], '按用户名索引文档已写入')
assert(academicBucket['teacher-no/T0001'], '工号去重哨兵已写入')
assert(logs.length === 1 && logs[0].status === 1, '操作审计已记录')

// ---------- 2) 逐行校验 ----------
console.log('\n2) 逐行校验')
const badCases = [
  ['工号格式', { teacherNo: '1234' }, '工号格式'],
  ['姓名过短', { realName: '张' }, '姓名'],
  ['弱口令', { password: '123456' }, '密码'],
  ['空口令', { password: '' }, '密码'],
  ['任教学科空', { department: '' }, '任教学科'],
  ['职称非法', { title: '研究员' }, '职称'],
  ['学历非法', { degree: '专科' }, '学历'],
  ['性别空', { gender: undefined }, '性别'],
  ['手机号格式', { phone: '123' }, '手机号'],
]
for (const [label, over, keyword] of badCases) {
  reset()
  r = await post([row(over)])
  assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes(keyword),
    `${label} → 失败且原因包含「${keyword}」`)
}

// ---------- 3) 去重 ----------
console.log('\n3) 去重')
reset()
r = await post([row(), row({ row: 3, username: 'teacher_li', realName: '李娜', teacherNo: 'T0001' })])
assert(r.body.data.successCount === 1 && r.body.data.failCount === 1
  && String(r.body.data.failures[0].reason).includes('本文件内重复'), '文件内工号重复 → 后一行失败')

reset()
r = await post([row(), row({ row: 3, username: 'teacher_zhang', realName: '李娜', teacherNo: 'T0002' })])
assert(r.body.data.successCount === 1 && r.body.data.failCount === 1
  && String(r.body.data.failures[0].reason).includes('本文件内重复'), '文件内登录账号重复 → 后一行失败')

reset()
authBucket['username/exists'] = { createdAt: Date.now() }
r = await post([row({ username: 'exists' })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('已存在'), '库内登录账号重复 → 失败')

reset()
academicBucket['teacher-no/T9999'] = { id: 100 }
r = await post([row({ teacherNo: 'T9999' })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('已存在'), '库内工号重复 → 失败')

// ---------- 4) 身份属性 ----------
console.log('\n4) 身份属性（年级组长 / 管辖年级）')
reset()
r = await post([row({ isGradeLeader: true, manageGrades: [7, 8] })])
assert(r.body.data.successCount === 1, '管理员导入年级组长 → 成功')
const leaderDoc = Object.values(academicBucket).find((v) => v && v.teacherNo === 'T0001' && v.id)
assert(leaderDoc?.userType === 4 && String(leaderDoc?.manageGrades) === '7,8', '组长 userType=4，管辖年级正确')

reset()
r = await post([row({ isGradeLeader: true })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('管辖年级'), '年级组长未填管辖年级 → 失败')

reset()
r = await post([row({ isGradeLeader: true, manageGrades: [1, 7] })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('跨学段'), '管辖年级跨学段 → 失败')

reset()
r = await post([row({ isGradeLeader: true, manageGrades: [1, 2, 3, 4] })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('最多'), '管辖年级超过 3 个 → 失败')

reset()
currentIdentity = teacherUser
effective = ['teacher:add'] // 存量账号：只有 teacher:add
r = await post([row({ isGradeLeader: true, manageGrades: [7] })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('仅管理员'), '非管理员填身份字段 → 逐行失败')

reset()
currentIdentity = teacherUser
effective = ['teacher:add']
r = await post([row()])
assert(r.body.data.successCount === 1, '存量账号持 teacher:add 也能导入普通教师')

// ---------- 5) dryRun / 部分成功 / 权限 / 上限 ----------
console.log('\n5) dryRun / 部分成功 / 权限 / 上限')
reset()
r = await post([row()], true)
assert(r.body.data.dryRun === true && r.body.data.successCount === 1, 'dryRun 返回预览统计')
assert(Object.keys(authBucket).length === 0 && !Object.values(academicBucket).some((v) => v && v.teacherNo === 'T0001'),
  'dryRun 不写入')

reset()
r = await post([row(), row({ row: 3, teacherNo: 'abc', realName: '李娜' }), row({ row: 4, username: 'teacher_wang', realName: '王强', teacherNo: 'T0003' })])
assert(r.body.data.total === 3 && r.body.data.successCount === 2 && r.body.data.failCount === 1,
  '部分成功：2 成功 1 失败')
assert(r.body.data.failures[0].row === 3, '失败行号正确')

reset()
r = await post(Array.from({ length: 201 }, (_, i) => row({ row: i + 2, teacherNo: `T${String(1000 + i)}`, username: `u${i}` })))
assert(r.body.code === 400 && String(r.body.message).includes('200'), '超过 200 行 → 400')

reset()
r = await post([])
assert(r.body.code === 400 && String(r.body.message).includes('没有'), '空数据 → 400')

reset()
const denied = loadEndpoint({
  currentUser: async () => teacherUser,
  resolveEffectivePermissions: async () => ['teacher:list'],
})
r = await denied.onRequest({ request: { method: 'POST', body: { rows: [row()] }, url: 'https://x.invalid/api/user/teacher/batch-import' } })
assert(r.body.code === 403 && r.status === 403, '既无 teacher:import 也无 teacher:add → 403')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
