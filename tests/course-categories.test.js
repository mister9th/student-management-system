/**
 * 科目分类配置回归测试
 * 运行：node tests/course-categories.test.js
 *
 * 覆盖：默认配置、配置读写、科目改名后分类名跟随、选科规则动态生成、组合列表动态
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

const now = () => '2026-12-03 15:00:00'
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const currentSemester = () => '2026-2027-1'
const makeStore = (bucket = {}) => ({
  bucket,
  async list({ prefix = '' } = {}) {
    return { blobs: Object.keys(bucket).filter((k) => k.startsWith(prefix)).map((k) => ({ key: k })) }
  },
  async get(key) { const v = bucket[key]; return v === undefined ? null : JSON.parse(JSON.stringify(v)) },
  async setJSON(key, value) { bucket[key] = JSON.parse(JSON.stringify(value)) },
  async delete(key) { delete bucket[key] },
})
const buckets = { config: {}, academic: {} }
const S = { config: () => makeStore(buckets.config), academic: () => makeStore(buckets.academic) }

const categories = new Function('S', 'now',
  asFunction(cf('_lib/course-categories.js'))
  + '\nreturn { DEFAULT_CATEGORIES, getCourseCategories, saveCourseCategories, courseNameMap, categoryNames, CATEGORY_FIELDS };',
)(S, now)

const selection = new Function('S', 'num', 'currentSemester', 'categoryNames',
  asFunction(cf('api/selection/_shared.js'))
  + '\nreturn { selectionSubjects, combosOf, comboOf, normalizeIntent, DEFAULT_PRIMARY, DEFAULT_SECONDARY };',
)(S, num, currentSemester, categories.categoryNames)

const seedCourses = () => {
  buckets.academic['courses/1.json'] = { id: 1, courseName: '语文', stage: 1, deleted: 0 }
  buckets.academic['courses/7.json'] = { id: 7, courseName: '物理', stage: 2, deleted: 0 }
  buckets.academic['courses/8.json'] = { id: 8, courseName: '化学', stage: 2, deleted: 0 }
  buckets.academic['courses/9.json'] = { id: 9, courseName: '生物学', stage: 3, deleted: 0 }
  buckets.academic['courses/10.json'] = { id: 10, courseName: '历史', stage: 3, deleted: 0 }
  buckets.academic['courses/11.json'] = { id: 11, courseName: '地理', stage: 3, deleted: 0 }
}

console.log('\n1) 默认配置与读写')
let cfg = await categories.getCourseCategories()
assert(JSON.stringify(cfg.primarySubjectIds) === '[7,10]', '默认首选科目为 seed id 7/10')
assert(cfg.nonElectiveSubjectIds.includes(1), '默认语文不参与赋分')
await categories.saveCourseCategories({ primarySubjectIds: [10, 7] })
cfg = await categories.getCourseCategories()
assert(JSON.stringify(cfg.primarySubjectIds) === '[10,7]', '配置保存后按新顺序返回')
assert(cfg.secondarySubjectIds.length === 4, '未提交的分类沿用默认值')

console.log('\n2) 科目名跟随配置（改名不影响分类）')
for (const k of Object.keys(buckets.config)) delete buckets.config[k]
seedCourses()
let names = await categories.categoryNames('primarySubjectIds')
assert(JSON.stringify(names) === '["物理","历史"]', '按 subjectId 解析出当前科目名')
buckets.academic['courses/7.json'].courseName = '物理学'
names = await categories.categoryNames('primarySubjectIds')
assert(names[0] === '物理学', '科目改名后分类名自动跟随')

console.log('\n3) 选科规则动态生成')
const subjects = await selection.selectionSubjects()
assert(subjects.primary.includes('物理学'), '选科首选科目列表来自配置与当前科目名')
await categories.saveCourseCategories({ primarySubjectIds: [10], secondarySubjectIds: [8, 9] })
const subjects2 = await selection.selectionSubjects()
assert(subjects2.primary.length === 1 && subjects2.primary[0] === '历史', '配置改后首选科目随之变化')
const combos = selection.combosOf(subjects2.primary, subjects2.secondary)
assert(combos.length === 1 && combos[0] === '历化生', '组合列表按配置动态生成')

console.log('\n4) normalizeIntent 使用动态科目')
const intent = await selection.normalizeIntent(
  { studentId: 1, grade: 10, primary: '历史', secondary: ['化学', '生物学'] },
  { id: 1, realName: '学生甲' },
)
assert(intent.error === null && intent.data.combo === '历化生', '合法组合按配置通过')
const bad = await selection.normalizeIntent(
  { studentId: 1, grade: 10, primary: '物理学', secondary: ['化学', '生物学'] },
  { id: 1, realName: '学生甲' },
)
assert(bad.error !== null, '不在配置内的科目被拒绝')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
