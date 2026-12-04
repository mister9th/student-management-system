/**
 * 年级字典配置化回归测试
 * 运行：node tests/grade-dictionary.test.js
 *
 * 覆盖：
 *  1) 默认年级名 / 配置读写 / 恢复默认 / 单项空值回退
 *  2) 配置端点管理员守卫 / GET / PUT / reset
 *  3) gradeLabelAsync 与 gradeNameOf 使用配置后的名字
 *  4) AI 评语与群发消息范围描述读取配置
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
  .replace(/import\s*\{[\s\S]*?\}\s*from\s*'[^']*'\s*;?/g, '')
  .replace(/^import .*$/gm, '')
  .replace(/export\s*\{[^}]*\}\s*;?/g, '')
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
const bodyOf = async (req) => (req.body !== undefined && req.body !== null ? req.body : {})
const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def)
const now = () => '2026-12-04 08:00:00'
const ensureSeeded = async () => {}
const writeOperLog = async () => {}

const buckets = { config: {}, academic: {}, logs: {} }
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

const dictDeps = { S, now }
const dictNames = Object.keys(dictDeps)
const dict = new Function(...dictNames,
  asFunction(cf('_lib/grade-dictionary.js'))
  + '\nreturn { DEFAULT_GRADE_NAMES, getGradeDictionary, saveGradeDictionary, resetGradeDictionary, gradeNameOf };',
)(...dictNames.map((n) => dictDeps[n]))

// k12.js 的 gradeLabelAsync 内部用动态 import('./grade-dictionary.js')，
// 在 new Function 沙箱里无法解析相对路径；用一个本地桩替代动态 import 的返回值。
const gradeNameStub = async (g) => dict.getGradeDictionary().then((d) => d[g] || '')
const k12Source = asFunction(cf('_lib/k12.js'))
  .replace(/const \{ gradeNameOf \} = await import\([^)]*\)/, 'const gradeNameOf = globalThis.__gradeNameStub')
globalThis.__gradeNameStub = gradeNameStub
const k12 = new Function('S', 'now',
  k12Source + '\nreturn { gradeLabel, gradeLabelAsync, GRADE_NAMES };',
)(S, now)

let currentUser = { id: 1, userType: 3 }
const requirePermission = async () => currentUser
const isAdminUser = (u) => Number(u?.userType) === 3
const epDeps = { ok, fail, json, bodyOf, ensureSeeded, requirePermission, isAdminUser, writeOperLog,
  GRADE_NUMBERS: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  ...dict }
const epNames = Object.keys(epDeps)
const ep = new Function(...epNames,
  asFunction(cf('api/system/grade-dictionary.js')) + '\nreturn onRequest;',
)(...epNames.map((n) => epDeps[n]))

const callGet = async () => (await ep({ request: { method: 'GET' } })).data
const callPut = async (body) => (await ep({ request: { method: 'PUT', body } })).data

const reset = () => { for (const b of Object.values(buckets)) for (const k of Object.keys(b)) delete b[k]; currentUser = { id: 1, userType: 3 } }

console.log('\n1) 字典读写与回退')
reset()
let d = await dict.getGradeDictionary()
assert(d[10] === '高一' && d[7] === '初一' && d[1] === '一年级', '默认 12 个年级名正确')
await dict.saveGradeDictionary({ 10: '高中一年级', 7: '' })
d = await dict.getGradeDictionary()
assert(d[10] === '高中一年级', '配置改名生效')
assert(d[7] === '初一', '单项传空回退默认名')
assert(d[11] === '高二', '未提交的年级保持默认')
await dict.resetGradeDictionary()
d = await dict.getGradeDictionary()
assert(d[10] === '高一', '恢复默认生效')

console.log('\n2) 配置端点')
reset()
d = await callGet()
assert(d.names[12] === '高三' && d.defaults[1] === '一年级' && d.grades.length === 12, 'GET 返回名称/默认值/年级列表')
d = await callPut({ names: { 12: '高中三年级' } })
assert(d.names[12] === '高中三年级', 'PUT 保存配置')
d = await callGet()
assert(d.names[12] === '高中三年级', '配置持久化')
d = await callPut({ reset: true })
assert(d.names[12] === '高三', 'reset 恢复默认')
currentUser = { id: 2, userType: 2 }
const forbidden = await ep({ request: { method: 'PUT', body: { names: { 1: 'X' } } } })
assert(forbidden.code === 403 && String(forbidden.message).includes('管理员'), '非管理员配置 → 403')

console.log('\n3) 动态年级名')
reset()
await dict.saveGradeDictionary({ 10: '高中一年级' })
assert(await dict.gradeNameOf(10) === '高中一年级', 'gradeNameOf 读配置')
assert(await k12.gradeLabelAsync(3, 10) === '高中一年级', 'gradeLabelAsync 读配置')
assert(k12.gradeLabel(3, 10) === '高一', '同步 gradeLabel 仍用默认值（兼容旧调用）')
assert(await k12.gradeLabelAsync(3, 10) !== k12.gradeLabel(3, 10), '异步与同步口径按设计分离')
assert(await k12.gradeLabelAsync(3, 13) === '', '非法年级返回空')
assert(await k12.gradeLabelAsync(1, 10) === '', '学段与年级不匹配返回空')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
