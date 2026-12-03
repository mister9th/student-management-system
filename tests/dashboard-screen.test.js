/**
 * 数据大屏 v2 整改回归测试
 * 运行：node tests/dashboard-screen.test.js
 *
 * 覆盖：
 *  第一批：四档成绩分布、待提高占比替代健康指数、无假数据、全校口径标注
 *  第二批：考试/作业德育/班级走班/选科覆盖/学期环比
 *  第三批：dataAsOf、统计学期、筛选项与筛选行为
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

const ok = (data) => ({ code: 200, data })
const fail = (message, code = 500) => ({ code, message })
const json = (body) => body
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const ensureSeeded = async () => {}

const buckets = {
  academic: {}, homework: {}, moral: {}, selection: {}, config: {},
}
const makeStore = (bucket) => ({
  async list({ prefix = '' } = {}) {
    return { blobs: Object.keys(bucket).filter((k) => k.startsWith(prefix)).map((k) => ({ key: k })) }
  },
  async get(key) { const v = bucket[key]; return v === undefined ? null : JSON.parse(JSON.stringify(v)) },
  async setJSON(key, v) { bucket[key] = JSON.parse(JSON.stringify(v)) },
  async delete(key) { delete bucket[key] },
})
const S = {}
for (const [k, b] of Object.entries(buckets)) S[k] = () => makeStore(b)

const scopeFilter = (x) => true
const buildScope = async () => ({ filterFn: scopeFilter })
const applyScope = (docs) => docs
const requirePermission = async () => ({ id: 1, userType: 3 })
const getCourseCategories = async () => DEFAULT_CATS
const DEFAULT_CATS = {
  scienceSubjectIds: [7, 8, 9], liberalSubjectIds: [10, 11, 4],
}

const deps = {
  S, ok, fail, json, num, ensureSeeded, requirePermission, buildScope, applyScope, getCourseCategories,
}
const names = Object.keys(deps)
const handler = new Function(...names,
  asFunction(cf('api/user/dashboard/screen.js')) + '\nreturn onRequest;',
)(...names.map((n) => deps[n]))

const call = async (query = {}) => (await handler({ request: { method: 'GET', query } })).data

const reset = () => {
  for (const b of Object.values(buckets)) for (const k of Object.keys(b)) delete b[k]
}
const seed = () => {
  buckets.academic['students/1.json'] = { id: 1, realName: '甲', grade: 10, classId: 1, deleted: 0 }
  buckets.academic['students/2.json'] = { id: 2, realName: '乙', grade: 11, classId: 2, deleted: 0 }
  buckets.academic['teachers/1.json'] = { id: 1, realName: '张', deleted: 0 }
  buckets.academic['teachers/2.json'] = { id: 2, realName: '李', deleted: 0 }
  buckets.academic['courses/1.json'] = { id: 1, courseName: '语文', deleted: 0 }
  buckets.academic['courses/7.json'] = { id: 7, courseName: '物理', deleted: 0 }
  buckets.academic['classes/1.json'] = { id: 1, className: '高一1班', isWalking: 0, deleted: 0 }
  buckets.academic['classes/2.json'] = { id: 2, className: '高二2班', isWalking: 1, deleted: 0 }
  const score = (id, studentId, score, semester, examName, createTime) => ({
    id, studentId, score, semester, examName, createTime, deleted: 0,
  })
  // 及格线附近各档都有：100/80/70/50
  buckets.academic['scores/1.json'] = score(1, 1, 90, '2026-2027-1', '月考', '2026-09-10 10:00:00')
  buckets.academic['scores/2.json'] = score(2, 2, 80, '2026-2027-1', '月考', '2026-09-10 10:00:00')
  buckets.academic['scores/3.json'] = score(3, 1, 70, '2026-2027-2', '期中', '2026-11-10 10:00:00')
  buckets.academic['scores/4.json'] = score(4, 2, 50, '2026-2027-2', '期中', '2026-11-10 10:00:00')
  buckets.homework['assignments/1.json'] = { id: 1, classId: 1, semester: '2026-2027-1', deleted: 0 }
  buckets.homework['submissions/1.json'] = { id: 1, assignmentId: 1, deleted: 0 }
  buckets.moral['records/1.json'] = { id: 1, status: 'Pending', scoreChange: -2, deleted: 0 }
  buckets.moral['records/2.json'] = { id: 2, status: 'Approved', scoreChange: 1, deleted: 0 }
  buckets.selection['intents/1.json'] = { id: 1, studentId: 1, semester: '2026-2027-1', grade: 10, status: 1, deleted: 0 }
}

console.log('\n1) 第一批：口径与假数据')
reset(); seed()
let d = await call()
assert(d.scoreDistribution.length === 4, '成绩分布固定四档')
assert(d.scoreDistribution.map((x) => x.name).join(',') === '优秀,良好,合格,待提高', '档位名与前端轴一致')
const total = d.scoreDistribution.reduce((a, x) => a + x.value, 0)
assert(total === 4 && d.scoreDistribution.every((x) => x.value > 0), '四档均有真实值且合计等于成绩数')
assert(d.pendingImprovementRate === 25, '待提高占比 = 50 分那条 / 4 = 25%')
assert(d.scopeLabel.includes('全校') && d.scopeLabel.includes('当前可见范围'), 'scopeLabel 明确两种口径')
assert(d.teacherCount === 2 && d.courseCount === 2, '教师/课程为全校口径')
assert(!d.healthIndex && !('avgScoresFallback' in d), '响应不再包含假健康指数')

console.log('\n2) 趋势无假数据')
assert(d.avgScores.every((x) => x.avg_score === null || typeof x.avg_score === 'number'), '趋势值仅为真实数或 null')
assert(d.avgScores.every((x) => ![76, 78, 77, 81, 83, 85].includes(x.avg_score) || x.month === '2026-09'),
  '无数据月份不填 76/78 等兜底常量')
assert(d.avgScores.find((x) => x.month === '2026-09')?.avg_score === 85, '有数据月份取真实均分 (90+80)/2')
assert(d.trendMonths[0] === '2026-09', '趋势按真实年月生成，非硬编码 1-6 月')

console.log('\n3) 第二批：业务维度')
assert(d.examOverview?.examName === '期中' && d.examOverview.candidateCount === 2, '最近考试按学期倒序取最新学期')
assert(d.examCount === 2, '考试场次统计正确')
assert(d.homeworkOverview.assignmentCount === 1 && d.homeworkOverview.submitRate === 100, '作业提交率正确')
assert(d.moralAlertCount === 1, '德育预警数正确（待审批或负向）')
assert(d.classCount === 2 && d.walkingClassCount === 1, '班级/走班班数正确')
assert(d.selectionCoverageRate === 50, '选科覆盖率 = 1 人提交 / 2 名学生')
assert(d.mom && d.mom.passRateDelta === -50 && d.mom.avgScoreDelta === -25,
  '学期环比：及格率 100→50、均分 85→60')

console.log('\n4) 第三批：筛选与时间')
assert(d.dataAsOf === '2026-11-10 10:00:00', 'dataAsOf 取最新成绩时间')
assert(d.statisticsSemester === '2026-2027-2', '统计学期为最新学期')
assert(d.availableSemesters.length === 2 && d.availableGrades.join(',') === '10,11', '筛选项覆盖学期与年级')
assert(d.availableClasses.length === 2, '筛选项包含班级')

const s1 = await call({ semester: '2026-2027-1' })
assert(s1.scoreDistribution.reduce((a, x) => a + x.value, 0) === 2, '按学期筛选后成绩数正确')
assert(s1.statisticsSemester === '2026-2027-1', '统计学期随筛选变化')
assert(s1.studentCount === 2, '未选年级时学生数不变')
const g10 = await call({ grade: 10 })
assert(g10.scoreDistribution.reduce((a, x) => a + x.value, 0) === 2, '按年级筛选后只统计该年级学生成绩')
assert(g10.studentCount === 1 && g10.selectionCoverageRate === 100, '年级筛选影响学生数与选科覆盖率')
const c2 = await call({ classId: 2 })
assert(c2.studentCount === 1 && c2.scoreDistribution.reduce((a, x) => a + x.value, 0) === 2, '按班级筛选生效')

console.log('\n5) 空数据健壮性')
reset()
d = await call()
assert(d.studentCount === 0 && d.passRate === 0 && d.pendingImprovementRate === 0, '空库不报错且指标为 0')
assert(d.scoreDistribution.every((x) => x.value === 0), '空库四档均为 0')
assert(d.trendMonths.length === 6 && d.avgScores.every((x) => x.avg_score === null), '空库趋势为 null 而非假数据')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
