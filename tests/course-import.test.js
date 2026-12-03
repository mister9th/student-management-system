/**
 * 科目批量导入云函数回归测试
 * 运行：node tests/course-import.test.js
 *
 * 覆盖：正常导入、学段解析、必填校验、同学段去重（文件内/库内）、
 *       dryRun、管理员守卫、部分成功、行数上限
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

const ok = (data) => ({ code: 200, message: 'ok', data, timestamp: Date.now() })
const fail = (message, code = 500) => ({ code, message, data: null, timestamp: Date.now() })
const json = (obj, status = 200) => ({
  status, body: obj,
  async text() { return JSON.stringify(obj) }, async json() { return obj },
})
const now = () => '2026-12-03 15:00:00'
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const bodyOf = async (req) => (req.body !== undefined && req.body !== null ? req.body : {})
const ensureSeeded = async () => {}
const isAdminUser = (u) => Number(u?.userType) === 3
const teacherNameByUserId = async (_store, id, fallback) => fallback || (id ? '张老师' : '')
const writeOperLog = async () => {}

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
const buckets = { academic: {}, auth: {}, logs: {}, config: {} }
const S = {}
for (const [k, b] of Object.entries(buckets)) S[k] = () => makeStore(b)
let nextIdCounter = 200
const nextId = async () => ++nextIdCounter

const admin = { id: 1, userType: 3, username: 'admin' }
const teacher = { id: 2001, userType: 2, username: 'teacher1' }
let currentUser = admin
const requirePermission = async () => currentUser

const ep = (() => {
  const deps = {
    S, ok, fail, json, bodyOf, nextId, now, num, ensureSeeded,
    requirePermission, isAdminUser, teacherNameByUserId, writeOperLog,
  }
  const names = Object.keys(deps)
  const fn = new Function(...names, asFunction(cf('api/course/batch-import.js')) + '\nreturn { onRequest };')
  return fn(...names.map((n) => deps[n]))
})()

const post = (rows, dryRun = false) => ep.onRequest({
  request: { method: 'POST', body: { rows, dryRun }, url: 'https://x.invalid/api/course/batch-import' },
})
const row = (over = {}) => ({
  row: 2, courseName: '语文', stage: 1, gradeScope: '1-6年级',
  teacherName: '', semester: '2026-2027-1', enabled: true, status: 0,
  ...over,
})
const reset = () => {
  for (const b of Object.values(buckets)) for (const k of Object.keys(b)) delete b[k]
  currentUser = admin
  nextIdCounter = 200
}

console.log('\n1) 正常导入')
reset()
let r = await post([row()])
assert(r.body.code === 200 && r.body.data.successCount === 1, '导入成功')
const doc = buckets.academic['courses/201.json']
assert(doc?.courseName === '语文' && doc?.stage === 1 && doc?.enabled === true, '科目文档字段正确')
assert(doc?.gradeScope === '1-6年级', '年级范围自动填写')

console.log('\n2) 校验')
for (const [label, over, keyword] of [
  ['空科目名', { courseName: '' }, '名称'],
  ['非法学段', { stage: 9 }, '学段'],
]) {
  reset()
  r = await post([row(over)])
  assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes(keyword),
    `${label} → 失败并说明原因`)
}

console.log('\n3) 同学段去重')
reset()
r = await post([row(), row({ row: 3, courseName: '语文', stage: 1 })])
assert(r.body.data.successCount === 1 && String(r.body.data.failures[0].reason).includes('重复'),
  '文件内同学段同名 → 后一行失败')

reset()
r = await post([row(), row({ row: 3, courseName: '语文', stage: 2 })])
assert(r.body.data.successCount === 2, '不同学段同名允许')

reset()
buckets.academic['courses/1.json'] = { id: 1, courseName: '数学', stage: 1, deleted: 0 }
r = await post([row({ courseName: '数学' })])
assert(r.body.data.failCount === 1 && String(r.body.data.failures[0].reason).includes('重复'),
  '库内同学段同名 → 失败')

console.log('\n4) dryRun / 权限 / 上限')
reset()
r = await post([row()], true)
assert(r.body.data.dryRun === true && r.body.data.successCount === 1, 'dryRun 返回预览')
assert(Object.keys(buckets.academic).length === 0, 'dryRun 不写入')

reset()
currentUser = teacher
r = await post([row()])
assert(r.body.code === 403 && String(r.body.message).includes('管理员'), '非管理员导入 → 403')

reset()
r = await post(Array.from({ length: 201 }, (_, i) => row({ row: i + 2, courseName: `科${i}` })))
assert(r.body.code === 400 && String(r.body.message).includes('200'), '超过 200 行 → 400')

reset()
r = await post([row(), row({ row: 3, courseName: '', stage: 1 }), row({ row: 4, courseName: '物理', stage: 2 })])
assert(r.body.data.total === 3 && r.body.data.successCount === 2 && r.body.data.failCount === 1,
  '部分成功：2 成功 1 失败')
assert(r.body.data.failures[0].row === 3, '失败行号正确')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
