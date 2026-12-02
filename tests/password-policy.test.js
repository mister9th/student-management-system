/**
 * 口令强度策略回归测试
 * 运行：node tests/password-policy.test.js （在 student-management-system 目录下）
 *
 * 覆盖：
 *   1) 策略单元：checkPasswordStrength 的拒绝/放行边界
 *   2) 新增账号（教师 / 学生）与自助注册：缺口令 → 400，弱口令 → 400，合规口令 → 200
 *   3) 自助改密（/api/auth/password）：弱口令 → 400
 *   4) 演示数据重置（seed.resetAll）：保留管理员已轮换的口令哈希
 *
 * 背景：早期实现用「固定弱默认口令」兜底（客户端校验可被直接调用 API 绕过），
 * 等于给每个新账号发一个公开可查的口令，本测试固化「不再兜底」这一行为。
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

// ---------- 通用桩 ----------
const ok = (data) => ({ code: 200, message: 'ok', data, timestamp: Date.now() })
const fail = (message, code = 500) => ({ code, message, data: null, timestamp: Date.now() })
const json = (obj, status = 200) => ({
  status,
  body: obj,
  async text() { return JSON.stringify(obj) },
  async json() { return obj },
})
const now = () => new Date().toISOString()
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const val = (v, def = null) => (v === undefined || v === null || v === '' ? def : v)
const enc = (s) => encodeURIComponent(String(s ?? ''))
const bodyOf = async (request) => (request.body !== undefined && request.body !== null ? request.body : {})
const ensureSeeded = async () => {}
const ensureUnique = async () => {}
const nextId = async () => 9001
const ROLE_PERMS = {
  ROLE_ADMIN: ['*:*'],
  ROLE_TEACHER: ['teacher:add'],
  ROLE_GRADE_LEADER: ['teacher:add'],
  ROLE_STUDENT: [],
}
const roleOf = (ut) => (Number(ut) === 4 ? 'ROLE_GRADE_LEADER' : Number(ut) === 2 ? 'ROLE_TEACHER'
  : Number(ut) === 1 ? 'ROLE_STUDENT' : Number(ut) === 3 ? 'ROLE_ADMIN' : 'ROLE_STUDENT')
const permsOf = (ut) => ROLE_PERMS[roleOf(ut)] || []

/** 内存 store（记录写入，便于断言） */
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
const configBucket = {}
const S = {
  auth: () => makeStore(authBucket),
  academic: () => makeStore(academicBucket),
  config: () => makeStore(configBucket),
}

const adminUser = { id: 1, username: 'admin', userType: 3, roles: ['ROLE_ADMIN'], permissions: ['*:*'] }
const requirePermission = async () => adminUser
const currentUser = async () => adminUser

/** 端点加载器：注入依赖后拿到 onRequest */
const loadEndpoint = (rel, extra = {}) => {
  const deps = {
    S, ok, fail, json, bodyOf, nextId, ensureUnique, now, ensureSeeded,
    enc, num, val, permsOf, roleOf, requirePermission, currentUser,
    guardIdentityWrite: async () => ({ ok: true, admin: true }),
    checkManageGrades: () => ({ ok: true, grades: [] }),
    normalizeGrades: (g) => g,
    truthy: (v) => v === true || v === 1 || v === '1',
    bcrypt: { hashSync: (p) => 'hashed:' + p, compareSync: () => true },
    ...extra,
  }
  const names = Object.keys(deps)
  const fn = new Function(...names, asFunction(cf(rel)) + '\nreturn { onRequest };')
  return fn(...names.map((n) => deps[n]))
}

// ---------- 1) 策略单元 ----------
console.log('\n1) checkPasswordStrength 边界')
const policy = new Function(
  asFunction(cf('_lib/password-policy.js'))
  + '\nreturn { checkPasswordStrength, MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH };')()

assert(policy.checkPasswordStrength('') !== '', '空口令被拒绝')
assert(policy.checkPasswordStrength('abc') !== '', '过短口令被拒绝')
assert(policy.checkPasswordStrength('a'.repeat(policy.MAX_PASSWORD_LENGTH + 1)) !== '', '超长口令被拒绝')
assert(policy.checkPasswordStrength('123456') !== '', '历史公开口令（演示默认）被拒绝')
assert(policy.checkPasswordStrength('123456') !== '', '常见弱口令 123456 被拒绝')
assert(policy.checkPasswordStrength('admin123') !== '', '历史公开口令（管理员旧口令）被拒绝')
assert(policy.checkPasswordStrength('aaaaaaa') !== '', '同字符连续重复被拒绝')
assert(policy.checkPasswordStrength('12345678') !== '', '短纯数字被拒绝')
assert(policy.checkPasswordStrength('DeYu@2026') === '', '合规口令被放行')
assert(policy.checkPasswordStrength('DeYuK12#2026') === '', '合规复杂口令被放行')

// ---------- 2) 新增账号：不再有默认口令兜底 ----------
console.log('\n2) 新增账号 / 自助注册：缺口令与弱口令一律 400')
const teacherPost = loadEndpoint('api/user/teacher/index.js', { checkPasswordStrength: policy.checkPasswordStrength })
const studentPost = loadEndpoint('api/user/student/index.js', { checkPasswordStrength: policy.checkPasswordStrength })
const registerPost = loadEndpoint('api/auth/register.js', { checkPasswordStrength: policy.checkPasswordStrength })

let r = await teacherPost.onRequest({
  request: { method: 'POST', body: { username: 't_nopwd', teacherNo: 'T9001' }, url: 'https://x.invalid/api/user/teacher' },
})
assert(r.body.code === 400 && String(r.body.message).includes('密码'), '新增教师无口令 → 400')

r = await teacherPost.onRequest({
  request: { method: 'POST', body: { username: 't_weak', teacherNo: 'T9002', password: '123456' }, url: 'https://x.invalid/api/user/teacher' },
})
assert(r.body.code === 400 && String(r.body.message).includes('公开'), '新增教师用历史公开口令 → 400')

r = await teacherPost.onRequest({
  request: { method: 'POST', body: { username: 't_ok', teacherNo: 'T9003', password: 'DeYu@2026' }, url: 'https://x.invalid/api/user/teacher' },
})
assert(r.body.code === 200, '新增教师用合规口令 → 200')

r = await studentPost.onRequest({
  request: { method: 'POST', body: { username: 's_nopwd', studentNo: 'S9001' }, url: 'https://x.invalid/api/user/student' },
})
assert(r.body.code === 400 && String(r.body.message).includes('密码'), '新增学生无口令 → 400')

r = await studentPost.onRequest({
  request: { method: 'POST', body: { username: 's_ok', studentNo: 'S9002', password: 'DeYu@2026' }, url: 'https://x.invalid/api/user/student' },
})
assert(r.body.code === 200, '新增学生用合规口令 → 200')

r = await registerPost.onRequest({
  request: { method: 'POST', body: { username: 'r_nopwd' }, url: 'https://x.invalid/api/auth/register' },
})
assert(r.body.code === 400 && String(r.body.message).includes('密码'), '自助注册无口令 → 400')

r = await registerPost.onRequest({
  request: { method: 'POST', body: { username: 'r_ok', password: 'DeYu@2026' }, url: 'https://x.invalid/api/auth/register' },
})
assert(r.body.code === 200, '自助注册用合规口令 → 200')

// ---------- 3) 自助改密同样走强度策略 ----------
console.log('\n3) 自助改密：弱口令被拒')
const passwordPut = loadEndpoint('api/auth/password.js', { checkPasswordStrength: policy.checkPasswordStrength })
authBucket['users/1.json'] = { id: 1, username: 'admin', password: 'hashed:old' }

r = await passwordPut.onRequest({
  request: { method: 'PUT', body: { oldPassword: 'old', newPassword: '123456' }, url: 'https://x.invalid/api/auth/password' },
})
assert(r.body.code === 400 && String(r.body.message).includes('公开'), '改密用历史公开口令 → 400')
assert(authBucket['users/1.json'].password === 'hashed:old', '被拒时口令未被改写')

r = await passwordPut.onRequest({
  request: { method: 'PUT', body: { oldPassword: 'old', newPassword: 'DeYu@2026' }, url: 'https://x.invalid/api/auth/password' },
})
assert(r.body.code === 200, '改密用合规口令 → 200')
assert(authBucket['users/1.json'].password === 'hashed:DeYu@2026', '口令已按新值改写')

// ---------- 4) 重置演示数据不把管理员口令退回默认值 ----------
console.log('\n4) resetAll：保留管理员已轮换的口令')
const seedBucket = {
  auth: { 'users/1.json': { id: 1, username: 'admin', password: 'hashed:rotated' } },
  academic: {}, content: {}, logs: {}, ai: {}, config: {},
}
const seedS = {
  auth: () => makeStore(seedBucket.auth),
  academic: () => makeStore(seedBucket.academic),
  content: () => makeStore(seedBucket.content),
  logs: () => makeStore(seedBucket.logs),
  ai: () => makeStore(seedBucket.ai),
  config: () => makeStore(seedBucket.config),
}
const permsLib = new Function(
  asFunction(cf('_lib/permissions.js'))
  + '\nreturn { ROLE_DEFS, DEFAULT_ROLE_PERMISSIONS, ALL_PERMISSION_CODES, roleOf, permsOf };')()
const k12Lib = new Function(
  asFunction(cf('_lib/k12.js'))
  + '\nreturn { k12GradeOf };')()
const seedLib = new Function(
  'bcrypt', 'S', 'now', 'k12GradeOf',
  'ROLE_DEFS', 'DEFAULT_ROLE_PERMISSIONS', 'ALL_PERMISSION_CODES', 'roleOf', 'permsOf',
  asFunction(cf('_lib/seed.js')) + '\nreturn { resetAll, ensureSeeded };',
)({ hashSync: (p) => 'hashed:' + p }, seedS, now, k12Lib.k12GradeOf,
  permsLib.ROLE_DEFS, permsLib.DEFAULT_ROLE_PERMISSIONS, permsLib.ALL_PERMISSION_CODES,
  permsLib.roleOf, permsLib.permsOf)

await seedLib.resetAll()
assert(seedBucket.auth['users/1.json'] && seedBucket.auth['users/1.json'].password === 'hashed:rotated',
  '重置演示数据后管理员口令仍是已轮换的值')
assert(Object.keys(seedBucket.academic).length > 0, '重置后演示数据确实被重新播种')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
