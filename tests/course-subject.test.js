/**
 * 科目字典管理回归测试
 * 运行：node tests/course-subject.test.js （在 student-management-system 目录下）
 *
 * 覆盖：
 *   1) 新增：必填、学段、同学段去重（跨学段可同名）、enabled 默认、管理员守卫
 *   2) 编辑：改名级联冗余快照、同学段去重、有引用时禁改学段、启用/停用
 *   3) 删除：无引用可删、有引用拒绝并给出明细
 *   4) 下拉列表：按 enabled 过滤，老数据兼容
 *   5) refs 统计端点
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

// ---------- 依赖桩 ----------
const ok = (data) => ({ code: 200, message: 'ok', data, timestamp: Date.now() })
const fail = (message, code = 500) => ({ code, message, data: null, timestamp: Date.now() })
const json = (obj, status = 200) => ({
  status, body: obj,
  async text() { return JSON.stringify(obj) },
  async json() { return obj },
})
const now = () => '2026-12-03 14:00:00'
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const val = (v, def = null) => (v === undefined || v === null ? def : v)
const strip = (o) => { if (!o) return null; const { password, ...rest } = o; return rest }
const bodyOf = async (req) => (req.body !== undefined && req.body !== null ? req.body : {})
const ensureSeeded = async () => {}
const teacherNameByUserId = async () => '张老师'
const writeOperLog = async () => {}
const isAdminUser = (u) => Number(u?.userType) === 3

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

const buckets = {
  auth: {}, academic: {}, homework: {}, exam: {}, config: {}, content: {}, logs: {},
}
const S = {}
for (const [k, b] of Object.entries(buckets)) S[k] = () => makeStore(b)

let nextIdCounter = 100
const nextId = async () => ++nextIdCounter

const admin = { id: 1, userType: 3, username: 'admin' }
const teacher = { id: 2001, userType: 2, username: 'teacher1' }
let currentUser = admin
const requirePermission = async () => currentUser

const refsLib = new Function('S', 'now',
  asFunction(cf('_lib/course-refs.js')) + '\nreturn { countCourseRefs, renameCourseCascade, refHint, countAllCourseRefs };',
)(S, now)

const loadEndpoint = (rel, extra = {}) => {
  const deps = {
    S, ok, fail, json, bodyOf, nextId, now, val, num, strip,
    ensureSeeded, requirePermission, isAdminUser, teacherNameByUserId, writeOperLog,
    countCourseRefs: refsLib.countCourseRefs,
    renameCourseCascade: refsLib.renameCourseCascade,
    refHint: refsLib.refHint,
    countAllCourseRefs: refsLib.countAllCourseRefs,
    ...extra,
  }
  const names = Object.keys(deps)
  const fn = new Function(...names, asFunction(cf(rel)) + '\nreturn { onRequest };')
  return fn(...names.map((n) => deps[n]))
}

const createEp = loadEndpoint('api/course/index.js')
const detailEp = loadEndpoint('api/course/[id].js')
const listEp = loadEndpoint('api/course/list.js')
const refsEp = loadEndpoint('api/course/refs.js')

const post = (body) => createEp.onRequest({ request: { method: 'POST', body, url: 'https://x.invalid/api/course' } })
const put = (id, body) => detailEp.onRequest({
  params: { id: String(id) }, request: { method: 'PUT', body, url: `https://x.invalid/api/course/${id}` },
})
const del = (id) => detailEp.onRequest({
  params: { id: String(id) }, request: { method: 'DELETE', url: `https://x.invalid/api/course/${id}` },
})
const list = () => listEp.onRequest({ request: { method: 'GET', url: 'https://x.invalid/api/course/list' } })
const refs = () => refsEp.onRequest({ request: { method: 'GET', url: 'https://x.invalid/api/course/refs' } })

const reset = () => {
  for (const b of Object.values(buckets)) for (const k of Object.keys(b)) delete b[k]
  currentUser = admin
  nextIdCounter = 100
}

const seedCourse = (over = {}) => ({
  id: 1, courseName: '语文', stage: 1, gradeScope: '1-6年级', teacherId: 2001,
  teacherName: '张老师', semester: '2026-2027-1', enabled: true, status: 0, deleted: 0,
  ...over,
})

// ---------- 1) 新增 ----------
console.log('\n1) 新增科目')
reset()
let r = await post({ courseName: '语文', stage: 1 })
assert(r.body.code === 200, '新增成功')
assert(buckets.academic['courses/101.json']?.enabled === true, 'enabled 默认 true')
assert(buckets.academic['courses/101.json']?.gradeScope === '1-6年级', '年级范围按学段自动填写')

reset()
r = await post({ courseName: '', stage: 1 })
assert(r.body.code === 400 && String(r.body.message).includes('不能为空'), '空科目名 → 400')

reset()
r = await post({ courseName: '物理', stage: 9 })
assert(r.body.code === 400 && String(r.body.message).includes('学段'), '非法学段 → 400')

reset()
buckets.academic['courses/1.json'] = seedCourse()
r = await post({ courseName: '语文', stage: 1 })
assert(r.body.code === 400 && String(r.body.message).includes('同名'), '同学段重名 → 400')

reset()
buckets.academic['courses/1.json'] = seedCourse()
r = await post({ courseName: '语文', stage: 2 })
assert(r.body.code === 200, '不同学段可同名')

reset()
currentUser = teacher
r = await post({ courseName: '物理', stage: 2 })
assert(r.body.code === 403 && String(r.body.message).includes('管理员'), '非管理员新增 → 403')

// ---------- 2) 编辑 ----------
console.log('\n2) 编辑与改名级联')
reset()
buckets.academic['courses/1.json'] = seedCourse()
buckets.academic['scores/1.json'] = { id: 1, subjectId: 1, subjectName: '语文', deleted: 0 }
buckets.academic['teachings/1.json'] = { id: 1, subjectId: 1, subjectName: '语文', deleted: 0 }
buckets.homework['assignments/1.json'] = { id: 1, subjectId: 1, subjectName: '语文', deleted: 0 }
r = await put(1, { courseName: '新语文' })
assert(r.body.code === 200, '改名成功')
assert(buckets.academic['courses/1.json'].courseName === '新语文', '科目字典已更新')
assert(buckets.academic['scores/1.json'].subjectName === '新语文', '成绩冗余名已级联')
assert(buckets.academic['teachings/1.json'].subjectName === '新语文', '授课关系冗余名已级联')
assert(buckets.homework['assignments/1.json'].subjectName === '新语文', '作业冗余名已级联')

reset()
buckets.academic['courses/1.json'] = seedCourse()
r = await put(1, { courseName: '' })
assert(r.body.code === 400 && String(r.body.message).includes('不能为空'), '编辑时清空科目名 → 400')

reset()
buckets.academic['courses/1.json'] = seedCourse()
buckets.academic['courses/2.json'] = seedCourse({ id: 2, courseName: '数学' })
r = await put(1, { courseName: '数学' })
assert(r.body.code === 400 && String(r.body.message).includes('同名'), '编辑为同学段已存在名称 → 400')

reset()
buckets.academic['courses/1.json'] = seedCourse()
buckets.academic['scores/1.json'] = { id: 1, subjectId: 1, subjectName: '语文', deleted: 0 }
r = await put(1, { stage: 2 })
assert(r.body.code === 400 && String(r.body.message).includes('学段'), '有引用时改学段 → 400')

reset()
buckets.academic['courses/1.json'] = seedCourse()
r = await put(1, { enabled: false })
assert(r.body.code === 200 && buckets.academic['courses/1.json'].enabled === false, '停用成功')
r = await put(1, { enabled: true })
assert(buckets.academic['courses/1.json'].enabled === true, '重新启用成功')

reset()
buckets.academic['courses/1.json'] = seedCourse()
currentUser = teacher
r = await put(1, { courseName: '语文2' })
assert(r.body.code === 403, '非管理员编辑 → 403')

// ---------- 3) 删除 ----------
console.log('\n3) 删除引用检查')
reset()
buckets.academic['courses/1.json'] = seedCourse()
r = await del(1)
assert(r.body.code === 200 && buckets.academic['courses/1.json'].deleted === 1, '无引用科目可删除')

reset()
buckets.academic['courses/1.json'] = seedCourse()
buckets.academic['scores/1.json'] = { id: 1, subjectId: 1, subjectName: '语文', deleted: 0 }
buckets.academic['teachings/1.json'] = { id: 1, subjectId: 1, subjectName: '语文', deleted: 0 }
buckets.exam['exams/1.json'] = { id: 1, subjectScope: [1], deleted: 0 }
r = await del(1)
assert(r.body.code === 400 && String(r.body.message).includes('停用'), '有引用科目删除被拒并提示停用')
assert(String(r.body.message).includes('成绩') && String(r.body.message).includes('授课关系')
  && String(r.body.message).includes('考试范围'), '错误信息列出各类引用明细')
assert(buckets.academic['courses/1.json'].deleted === 0, '被拒时科目未被删除')

// ---------- 4) 下拉过滤 ----------
console.log('\n4) 下拉列表过滤')
reset()
buckets.academic['courses/1.json'] = seedCourse()
buckets.academic['courses/2.json'] = seedCourse({ id: 2, courseName: '停用科', enabled: false })
buckets.academic['courses/3.json'] = seedCourse({ id: 3, courseName: '老数据', enabled: undefined })
buckets.academic['courses/4.json'] = seedCourse({ id: 4, courseName: '已删', deleted: 1 })
r = await list()
const names = (r.body.data || []).map((c) => c.courseName)
assert(names.includes('语文') && !names.includes('停用科') && !names.includes('已删'),
  '停用与已删除科目不出现在下拉')
assert(names.includes('老数据'), '无 enabled 字段的老数据按启用处理')

// ---------- 5) 引用统计 ----------
console.log('\n5) 引用统计端点')
reset()
buckets.academic['courses/1.json'] = seedCourse()
buckets.academic['scores/1.json'] = { id: 1, subjectId: 1, subjectName: '语文', deleted: 0 }
buckets.academic['scores/2.json'] = { id: 2, subjectId: 1, subjectName: '语文', deleted: 1 }
buckets.academic['slots/1.json'] = { id: 1, subjectId: 1, subjectName: '语文', deleted: 0 }
r = await refs()
assert(r.body.code === 200, '引用统计接口返回 200')
assert(r.body.data[1]?.total === 2, '统计条数正确（软删记录不计）')
assert(r.body.data[1]?.detail['成绩'] === 1 && r.body.data[1]?.detail['课表'] === 1, '按来源分类统计正确')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
