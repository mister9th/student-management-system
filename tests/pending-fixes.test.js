/**
 * 挂起项 A1/A3/A4 回归测试
 * 运行：node tests/pending-fixes.test.js （在 student-management-system 目录下）
 * A1 用行为级 stub 直接执行云函数源码的 onRequest；A3/A4 做源码与部署产物一致性断言。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const deploy = path.resolve(root, '../edgeone-student-admin')

let passed = 0
let failed = 0
const assert = (cond, msg) => {
  if (cond) { passed++; console.log('  PASS ' + msg) }
  else { failed++; console.log('  FAIL ' + msg) }
}
const read = (p) => fs.readFileSync(p, 'utf8')

// ---------- A1：已审核记录 PUT 不得改 studentId / scoreChange ----------
console.log('\nA1) 德育记录 PUT 字段锁定')
const srcPath = path.join(deploy, 'cloud-functions/api/moral/records/[id].js')
const raw = read(srcPath)
const executable = raw
  .replace(/^import .*$/gm, '')
  .replace('export async function onRequest', 'async function onRequest')

const makeStore = (doc) => {
  const saved = { doc: null }
  return {
    saved,
    store: {
      get: async () => doc,
      setJSON: async (_key, next) => { saved.doc = next },
    },
  }
}
const buildHandler = (doc, body) => {
  const { saved, store } = makeStore(doc)
  const academic = {
    get: async (key) => ({ realName: String(key).includes('/2.') ? '李四' : '张三' }),
  }
  const onRequest = new Function(
    'S', 'ok', 'fail', 'json', 'bodyOf', 'now',
    'ensureSeeded', 'requirePermission', 'num', 'strip', 'buildScope',
    executable + '\nreturn onRequest;',
  )(
    { moral: () => store, academic: () => academic },
    (data) => ({ code: 0, data }),
    (message, code) => ({ code, message }),
    (body, status) => ({ body, status }),
    async () => body,
    () => '2026-11-22T00:00:00.000Z',
    async () => {},
    async () => ({ userType: 1 }),
    (v, d) => (v === undefined || v === null || v === '' ? d : Number(v) || d),
    (x) => x,
    async () => ({ filterFn: () => true }),
  )
  return { onRequest, saved }
}

const put = (status, body) => ({
  method: 'PUT',
  params: { id: '7' },
  request: { method: 'PUT' },
  _status: status,
})
const callPut = async (status, body) => {
  const doc = { id: 7, status, studentId: 1, studentName: '张三', scoreChange: 5, category: '德育', note: '旧', date: '2026-11-01' }
  const { onRequest, saved } = buildHandler(doc, body)
  await onRequest(put(status, body))
  return saved.doc
}

const approved = await callPut('Approved', { studentId: 2, scoreChange: 99, note: '补充说明' })
assert(approved.studentId === 1, 'Approved：studentId 保持原值 1')
assert(approved.scoreChange === 5, 'Approved：scoreChange 保持原值 5')
assert(approved.note === '补充说明', 'Approved：note 仍可编辑')
assert(approved.status === 'Approved', 'Approved：status 未被 PUT 改写')

const rejected = await callPut('Rejected', { studentId: 2, scoreChange: 99 })
assert(rejected.studentId === 1 && rejected.scoreChange === 5, 'Rejected：关键字段同样锁定')

const pending = await callPut('Pending', { studentId: 2, scoreChange: 99, note: '待审改分' })
assert(pending.studentId === 2 && pending.scoreChange === 99, 'Pending：仍可正常改 studentId/scoreChange')
assert(pending.studentName === '李四', 'Pending：studentName 随学生同步更新')

// ---------- A3：课表教师下拉按授课关系过滤 ----------
console.log('\nA3) 课表教师下拉')
const tt = read(path.join(root, 'student-admin-web/src/views/timetable/Timetable.vue'))
assert(tt.includes("request.get('/teaching/list'"), '从 /teaching/list 按班级+科目取任课教师')
assert(tt.includes('subjectId, classId: classId.value'), '过滤参数含 subjectId 与 classId')
assert(tt.includes('teacherOptions.value = [...allTeacherOptions.value]'), '无授课关系时回退全量教师')
assert(tt.includes('loadTeachersForCell(editForm.value.subjectId'), '打开编辑格子时按当前科目加载')
assert(tt.includes('watch(() => editForm.value.subjectId'), '弹窗内切换科目联动刷新教师')
assert(tt.includes('teacherNameOf(editForm.value.teacherId)'), '保存时教师名从全量/当前下拉解析')

// ---------- A4：AI 预测独立页与入口 ----------
console.log('\nA4) AI 成绩预测入口')
const routerSrc = read(path.join(root, 'student-admin-web/src/router/index.ts'))
const centerSrc = read(path.join(root, 'student-admin-web/src/views/ai/AICenter.vue'))
const predictSrc = read(path.join(root, 'student-admin-web/src/views/ai/PredictPage.vue'))
assert(routerSrc.includes("path: 'ai/predict'"), '路由 /ai/predict 已注册')
assert(routerSrc.includes('@/views/ai/PredictPage.vue'), '路由指向 PredictPage')
assert(centerSrc.includes("router.push('/ai/predict')"), '预测卡片改跳独立页')
assert(!centerSrc.includes("['schedule', 'analysis', 'predict']"), '教师不再被隐藏预测卡片')
assert(predictSrc.includes('aiPredict(selectedStudent.value, selectedCourse.value)'), '页面调用既有 aiPredict')
assert(predictSrc.includes('riskOf(result.riskLevel).label'), '展示风险等级')

const indexHtml = read(path.join(deploy, 'index.html'))
const entry = (indexHtml.match(/index-[A-Za-z0-9_-]+\.js/) || [])[0]
assert(!!entry && fs.existsSync(path.join(deploy, 'assets', entry)), '部署入口 JS 存在：' + entry)
assert(fs.readdirSync(path.join(deploy, 'assets/views')).some((f) => /^PredictPage-.*\.js$/.test(f)), '部署产物包含 PredictPage chunk')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
process.exit(failed ? 1 : 0)
