/**
 * 教师成绩可见范围回归测试（teacher3 跨年级查看漏洞）
 * 运行：node tests/score-scope.test.js （在 student-management-system 目录下）
 * 覆盖：scope 五级过滤、赋分端点、作业提交统计，以及各端点接入 scope 的源码断言。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const deploy = path.resolve(root, '../edgeone-student-admin')
const read = (p) => fs.readFileSync(p, 'utf8')
const stripImports = (s) => s.replace(/^import .*$/gm, '')
const asFunction = (s) => stripImports(s)
  .replace(/export async function/g, 'async function')
  .replace(/export function/g, 'function')
  .replace(/export const/g, 'const')

let passed = 0
let failed = 0
const assert = (cond, msg) => {
  if (cond) { passed++; console.log('  PASS ' + msg) }
  else { failed++; console.log('  FAIL ' + msg) }
}

// ---------- 1. 真实 scope.js（注入 Blob stub 直接执行） ----------
console.log('\n1) 五级 scope：teacher3 仅任教班级')
const teacher = { id: 2003, userType: 2, roles: ['ROLE_TEACHER'], permissions: [] }
const classes = [
  { id: 1, grade: 3, headTeacherId: 2001 },
  { id: 2, grade: 3, headTeacherId: 2003 },
  { id: 5, grade: 10, headTeacherId: 2007 },
]
const students = [
  { id: 1, classId: 1 }, { id: 2, classId: 2 }, { id: 9, classId: 5 },
]
const teachings = [
  { id: 1, teacherId: 2003, classId: 1, subjectId: 3, status: 1 },
  { id: 2, teacherId: 2003, classId: 2, subjectId: 3, status: 1 },
]
const byKey = (docs) => Object.fromEntries(docs.map((d) => [String(d.id) + '.json', d]))
const teacherDocs = [{ id: 1, userId: 2001 }, { id: 2, userId: 2002 }, { id: 7, userId: 2007 }]
const collections = {
  'classes/': classes, 'students/': students, 'teachings/': teachings,
  'teachers/': teacherDocs, 'courses/': [],
}
const academicStore = {
  list: async ({ prefix }) => ({
    blobs: (collections[prefix] || []).map((d) => ({ key: `${prefix}${d.id}.json` })),
  }),
  get: async (key) => {
    const p = String(key).split('/')[0] + '/'
    const doc = byKey(collections[p] || [])[String(key).split('/')[1]]
    return doc || null
  },
}
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
// scope.js 新增依赖（班主任口径索引 / 管辖年级诊断），测试里注入真实实现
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
  async () => [],
  (u) => Number(u && u.userType) === 3,
  teacherHelpers.buildHeadTeacherIndex,
  teacherHelpers.resolveHeadTeacherUserId,
  guardHelpers.isCrossStageGrades,
  guardHelpers.normalizeGrades,
)

const scope = await buildScope({ request: { headers: {} } })
const scoreRows = [
  { studentId: 1, classId: 1, subjectId: 3 },
  { studentId: 2, classId: 2, subjectId: 3 },
  { studentId: 2, classId: 2, subjectId: 6 },
  { studentId: 9, classId: 5, subjectId: 3 },
  { studentId: 9, classId: 5, subjectId: 6 },
]
const visible = applyScope(scoreRows, scope)
assert(scope.type === 'teacher', 'teacher3 解析为教师 scope')
assert(scope.allowedClassIds.has(1) && scope.allowedClassIds.has(2) && !scope.allowedClassIds.has(5), '可见班级仅 1/2，不含高一(2)班 5')
assert(scope.filterFn(scoreRows[0]), '任教班 1 + 任教科目 3 放行')
assert(scope.filterFn(scoreRows[2]), '班主任班 2 全科目放行')
assert(!scope.filterFn(scoreRows[3]) && !scope.filterFn(scoreRows[4]), '班级 5 的成绩全部拒绝')
assert(visible.length === 3, 'applyScope 仅返回 3 条可见成绩')

// ---------- 2. 赋分端点行为：不再返回全校成绩 ----------
console.log('\n2) /api/selection/assign-score 行为级 stub')
const scoresForAssign = [
  { id: 1, studentId: 1, studentName: '三1生', classId: 1, subjectId: 3, subjectName: '英语', score: 90, examName: '期末考试', semester: '2024-2025-1', deleted: 0 },
  { id: 2, studentId: 2, studentName: '三2生', classId: 2, subjectId: 3, subjectName: '英语', score: 80, examName: '期末考试', semester: '2024-2025-1', deleted: 0 },
  { id: 3, studentId: 9, studentName: '高一生', classId: 5, subjectId: 3, subjectName: '英语', score: 70, examName: '期末考试', semester: '2024-2025-1', deleted: 0 },
]
const assignAcademic = {
  list: async ({ prefix }) => ({
    blobs: (prefix === 'courses/' ? [] : prefix === 'classes/' ? classes : scoresForAssign)
      .map((d) => ({ key: `${prefix}${d.id}.json` })),
  }),
  get: async (key) => {
    const docs = String(key).startsWith('classes/') ? classes : scoresForAssign
    return docs.find((d) => d.id === num(String(key).split('/')[1].replace('.json', ''), 0)) || null
  },
}
const assignS = { academic: () => assignAcademic, exam: () => ({ get: async () => null }) }
const ok = (data) => ({ code: 200, data })
const fail = (message, code) => ({ code, message })
const json = (body) => body
const buildAssignHandler = () => new Function(
  'S', 'ok', 'fail', 'json', 'bodyOf', 'ensureSeeded', 'requirePermission',
  'num', 'buildScope', 'applyScope', 'rankPercentOf', 'assignDetail', 'getCourseCategories',
  asFunction(read(path.join(deploy, 'cloud-functions/api/selection/assign-score.js'))) + '\nreturn onRequest;',
)(
  assignS, ok, fail, json,
  async () => ({ examName: '期末考试', semester: '2024-2025-1' }),
  async () => {}, async () => teacher, num,
  async () => scope, applyScope,
  (raw, raws) => raws.filter((x) => x > raw).length / raws.length,
  (raw, rp) => ({ rankPercent: rp, assignedScore: raw, level: 'C' }),
  async () => ({ nonElectiveSubjectIds: [1, 2, 3] }),
)
const assignRes = await buildAssignHandler()({ request: { method: 'POST' } })
const assignIds = (assignRes.data || []).flatMap((g) => g.list.map((r) => r.studentId))
assert(assignRes.code === 200, '赋分端点正常返回')
assert(assignIds.includes(1) && assignIds.includes(2), '赋分包含任教班级学生')
assert(!assignIds.includes(9), '赋分不再泄露高一学生成绩')

// ---------- 3. 作业提交统计按 scope 过滤 ----------
console.log('\n3) /api/homework 提交统计行为级 stub')
const subs = [
  { id: 1, assignmentId: 7, studentId: 1, classId: 1, status: 'graded', score: 90, isLate: 0, deleted: 0 },
  { id: 2, assignmentId: 7, studentId: 9, classId: 5, status: 'graded', score: 50, isLate: 0, deleted: 0 },
]
const homeworkStore = {
  list: async () => ({ blobs: subs.map((s) => ({ key: `submissions/${s.id}.json` })) }),
  get: async (key) => subs.find((s) => key.includes(`/${s.id}.json`)) || null,
}
const { submissionStatsOf } = new Function(
  'S', 'nextId', 'now', 'num', 'currentSemester', 'applyScope',
  asFunction(read(path.join(deploy, 'cloud-functions/api/homework/_shared.js'))) + '\nreturn { submissionStatsOf };',
)(
  { homework: () => homeworkStore }, async () => 1, () => '', num, () => '', applyScope,
)
const scopedStats = await submissionStatsOf(homeworkStore, 7, scope)
const allStats = await submissionStatsOf(homeworkStore, 7, null)
assert(scopedStats.submittedCount === 1 && scopedStats.avgScore === 90, '带 scope 只统计任教班提交（90 分）')
assert(allStats.submittedCount === 2 && allStats.avgScore === 70, '不带 scope 仍保留旧行为（兼容管理员内部调用）')

// ---------- 4. 各端点接入 scope 的源码断言 ----------
console.log('\n4) 端点接入断言')
const chatSrc = read(path.join(deploy, 'cloud-functions/api/ai/chat.js'))
assert(chatSrc.includes('scoreStats(applyScope(await allScores(), await buildScope(context)))'), 'AI 问答统计使用当前用户 scope')
const examPage = read(path.join(deploy, 'cloud-functions/api/exam/page.js'))
assert(examPage.includes('scope.filterFn(s)'), '考试页 scoreCount 按可见成绩统计')
const screenSrc = read(path.join(deploy, 'cloud-functions/api/user/dashboard/screen.js'))
assert(screenSrc.includes('applyScope(scoreDocs, scope)'), '数据大屏成绩按 scope 过滤')
const dashStats = read(path.join(deploy, 'cloud-functions/api/user/dashboard/stats.js'))
assert(dashStats.includes("studentField: 'id'") && dashStats.includes("by: 'class'"), '首页统计学生/班级数按 scope 收窄')
const hwDetail = read(path.join(deploy, 'cloud-functions/api/homework/[id].js'))
assert(hwDetail.includes('!scope.filterFn(doc)'), '作业详情拒绝范围外班级')
assert(hwDetail.includes('submissionStatsOf(store, id, scope)'), '作业详情统计使用 scope')
const hwGrade = read(path.join(deploy, 'cloud-functions/api/homework/grade/[id].js'))
assert(hwGrade.includes('scope.filterFn({ ...assignment, studentId: doc.studentId })'), '批改提交反查作业并校验 scope')
const hwSubmit = read(path.join(deploy, 'cloud-functions/api/homework/submit/index.js'))
assert(hwSubmit.includes('scope.filterFn(assignment)'), '提交作业校验作业 scope')
assert(hwSubmit.includes('scope.filterFn({ studentId, classId: profile?.classId ?? null })'), '提交作业校验学生 scope')

// 双目录一致
console.log('\n5) 双目录一致性')
const changed = [
  'api/ai/_shared.js', 'api/ai/chat.js', 'api/exam/page.js', 'api/homework/_shared.js',
  'api/homework/[id].js', 'api/homework/grade/[id].js', 'api/homework/page.js',
  'api/homework/stats.js', 'api/homework/submit/index.js', 'api/selection/assign-score.js',
  'api/user/dashboard/screen.js', 'api/user/dashboard/stats.js',
]
const sourceRoot = path.join(root, 'edgeone-fullstack/cloud-functions')
for (const rel of changed) {
  assert(read(path.join(deploy, 'cloud-functions', rel)) === read(path.join(sourceRoot, rel)), `双目录一致：${rel}`)
}

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
process.exit(failed ? 1 : 0)
