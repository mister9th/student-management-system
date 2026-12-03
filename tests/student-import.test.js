/**
 * 学生批量导入云函数回归测试
 * 运行：node tests/student-import.test.js （在 student-management-system 目录下）
 *
 * 覆盖：
 *   1) 正常导入：用户/学生/两个唯一哨兵都写入，结果逐行统计
 *   2) 校验：学号格式、姓名长度、口令强度、性别、入学年份、班级不存在
 *   3) 去重：文件内重复、库内哨兵重复
 *   4) 数据范围：非管理员只能导入管辖班级
 *   5) dryRun：只校验不写入
 *   6) 部分成功 / 部分失败、行数上限、权限拒绝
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
const now = () => '2026-12-02 12:00:00'
const enc = (s) => encodeURIComponent(String(s ?? ''))
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const bodyOf = async (req) => (req.body !== undefined && req.body !== null ? req.body : {})
const ensureSeeded = async () => {}
const permsOf = () => []
let nextIdCounter = 9000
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

// 两个班级
academicBucket['classes/1.json'] = { id: 1, className: '三年级(1)班', stage: 1, grade: 3, deleted: 0 }
academicBucket['classes/2.json'] = { id: 2, className: '初一(1)班', stage: 2, grade: 7, deleted: 0 }

const admin = { id: 1, userType: 3, username: 'admin', roles: ['ROLE_ADMIN'] }
const teacher = { id: 2001, userType: 2, username: 'teacher1', roles: ['ROLE_TEACHER'] }
let currentIdentity = admin
const requirePermission = async () => currentIdentity
let scope = { isAdmin: true, allowedClassIds: null, filterFn: () => true }
const buildScope = async () => scope
const logs = []
const writeOperLog = async (_ctx, payload) => { logs.push(payload) }

const policy = new Function(
  asFunction(cf('_lib/password-policy.js')) + '\nreturn { checkPasswordStrength };')()

const loadEndpoint = (extra = {}) => {
  const deps = {
    S, ok, fail, json, bodyOf, nextId, now, enc, num, permsOf,
    ensureSeeded, requirePermission, buildScope, writeOperLog,
    bcrypt: { hashSync: (p) => 'hashed:' + p },
    checkPasswordStrength: policy.checkPasswordStrength,
    ...extra,
  }
  const names = Object.keys(deps)
  const fn = new Function(...names, asFunction(cf('api/user/student/batch-import.js')) + '\nreturn { onRequest };')
  return fn(...names.map((n) => deps[n]))
}

const endpoint = loadEndpoint()
const post = (rows, dryRun = false) => endpoint.onRequest({
  request: { method: 'POST', body: { rows, dryRun }, url: 'https://x.invalid/api/user/student/batch-import' },
})

const row = (over = {}) => ({
  row: 2, username: 'stu_a', password: 'DeYu@20260001', realName: '王浩然',
  studentNo: '20260001', className: '三年级(1)班', classId: 1,
  gender: 1, phone: '13800010001', email: 'a@deyu.edu.cn', enrollmentYear: 2026,
  ...over,
})

const reset = () => {
  for (const k of Object.keys(authBucket)) delete authBucket[k]
  for (const k of Object.keys(academicBucket)) {
    if (!k.startsWith('classes/')) delete academicBucket[k]
  }
  academicBucket['classes/1.json'] = { id: 1, className: '三年级(1)班', stage: 1, grade: 3, deleted: 0 }
  academicBucket['classes/2.json'] = { id: 2, className: '初一(1)班', stage: 2, grade: 7, deleted: 0 }
  currentIdentity = admin
  scope = { isAdmin: true, allowedClassIds: null, filterFn: () => true }
  logs.length = 0
}

// ---------- 1) 正常导入 ----------
console.log('\n1) 正常导入')
reset()
let r = await post([row()])
assert(r.body.code === 200, '接口返回 200')
assert(r.body.data.successCount === 1 && r.body.data.failCount === 0, '统计：1 成功 0 失败')
assert(Object.keys(authBucket).some((k) => k.startsWith('users/')), '用户文档已写入')
assert(Object.keys(academicBucket).some((k) => k.startsWith('students/')), '学生档案已写入')
assert(authBucket['username/stu_a'], '登录账号去重哨兵已写入（与单个新增端点同键约定）')
assert(authBucket['user-by-name/stu_a.json'], '按用户名索引文档已写入')
assert(academicBucket['student-no/20260001'], '学号去重哨兵已写入')
const studentDoc = Object.values(academicBucket).find((v) => v && v.studentNo === '20260001' && v.id)
assert(studentDoc?.className === '三年级(1)班' && studentDoc?.stage === 1 && studentDoc?.grade === 3,
  '班级名称 / 学段 / 年级已从班级档案回填')
assert(logs.length === 1 && logs[0].status === 1, '操作审计已记录')

// ---------- 2) 逐行校验 ----------
console.log('\n2) 逐行校验（失败原因写进结果）')
const badCases = [
  ['学号格式', { studentNo: 'abc' }, '学号'],
  ['姓名过短', { realName: '王' }, '姓名'],
  ['弱口令', { password: '123456' }, '密码'],
  ['空口令', { password: '' }, '密码'],
  ['性别留空', { gender: undefined }, '性别'],
  ['入学年份非法', { enrollmentYear: 1999 }, '入学年份'],
  ['班级不存在', { className: '不存在的班', classId: 0 }, '班级'],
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
r = await post([row(), row({ row: 3, username: 'stu_b', studentNo: '20260001', realName: '李欣怡' })])
assert(r.body.data.successCount === 1 && r.body.data.failCount === 1
  && String(r.body.data.failures[0].reason).includes('本文件内重复'), '文件内学号重复 → 后一行失败')

reset()
r = await post([row(), row({ row: 3, username: 'stu_a', studentNo: '20260002', realName: '李欣怡' })])
assert(r.body.data.successCount === 1 && r.body.data.failCount === 1
  && String(r.body.data.failures[0].reason).includes('本文件内重复'), '文件内登录账号重复 → 后一行失败')

reset()
authBucket['username/exists'] = { createdAt: Date.now() }
r = await post([row({ username: 'exists' })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('已存在'), '库内登录账号重复 → 失败')

reset()
academicBucket['student-no/20269999'] = { id: 100, studentNo: '20269999' }
r = await post([row({ studentNo: '20269999' })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('已存在'), '库内学号重复 → 失败')

// ---------- 4) 数据范围 ----------
console.log('\n4) 数据范围（非管理员不得跨班级导入）')
reset()
currentIdentity = teacher
scope = { isAdmin: false, allowedClassIds: new Set([1]), filterFn: () => true }
r = await post([row({ className: '三年级(1)班', classId: 1 })])
assert(r.body.data.successCount === 1, '教师导入管辖班级 → 成功')
reset()
currentIdentity = teacher
scope = { isAdmin: false, allowedClassIds: new Set([1]), filterFn: () => true }
r = await post([row({ className: '初一(1)班', classId: 2 })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('管辖范围'),
  '教师导入非管辖班级 → 失败并说明原因')

// ---------- 5) dryRun ----------
console.log('\n5) dryRun 预览')
reset()
r = await post([row()], true)
assert(r.body.data.dryRun === true && r.body.data.successCount === 1, 'dryRun 返回预览统计')
assert(Object.keys(authBucket).length === 0 && !Object.keys(academicBucket).some((k) => k.startsWith('students/')),
  'dryRun 不写入用户 / 学生数据')

// ---------- 6) 部分成功、上限与权限 ----------
console.log('\n6) 部分成功 / 上限 / 权限')
reset()
r = await post([row(), row({ row: 3, studentNo: 'abc', realName: '李欣怡' }), row({ row: 4, username: 'stu_c', studentNo: '20260003', realName: '张子轩' })])
assert(r.body.data.total === 3 && r.body.data.successCount === 2 && r.body.data.failCount === 1,
  '部分成功：2 成功 1 失败，total 保持 3')
assert(r.body.data.failures[0].row === 3, '失败行号正确（对应 Excel 第 3 行）')

reset()
r = await post(Array.from({ length: 201 }, (_, i) => row({ row: i + 2, username: `u${i}`, studentNo: String(20270000 + i) })))
assert(r.body.code === 400 && String(r.body.message).includes('200'), '超过 200 行 → 400 并提示分批')

reset()
r = await post([])
assert(r.body.code === 400 && String(r.body.message).includes('没有'), '空数据 → 400')

reset()
const denied = loadEndpoint({ requirePermission: async () => new Response('forbidden', { status: 403 }) })
r = await denied.onRequest({ request: { method: 'POST', body: { rows: [row()] }, url: 'https://x.invalid/api/user/student/batch-import' } })
assert(r.status === 403, '无权限 → 403 Response 原样返回')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
