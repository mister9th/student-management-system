/**
 * AI 模型列表端点回归
 * 运行：node tests/ai-models.test.js
 * 覆盖：成功拉取/白名单过滤/401/404不支持/空列表/超时/网络失败/无Key/方法限制
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const deploy = path.resolve(here, '../../edgeone-student-admin/cloud-functions')
const read = (p) => fs.readFileSync(path.join(deploy, p), 'utf8')
const asFunction = (s) => s
  .replace(/import\s*\{[\s\S]*?\}\s*from\s*'[^']*'\s*;?/g, '')
  .replace(/^import .*$/gm, '')
  .replace(/export async function/g, 'async function')
  .replace(/export function/g, 'function')
  .replace(/export const/g, 'const')

let passed = 0, failed = 0
const assert = (cond, msg) => {
  if (cond) { passed++; console.log('  PASS ' + msg) }
  else { failed++; console.log('  FAIL ' + msg) }
}

const ENV = { AI_GATEWAY_API_KEY: 'env-secret-key', AI_GATEWAY_BASE_URL: 'https://env.example.com/v1' }
const buckets = { config: {} }
const save = (v) => { buckets.config['settings.json'] = v }
const reset = () => { for (const k of Object.keys(buckets.config)) delete buckets.config[k] }
const S = { config: () => ({ async get(key) { const v = buckets.config[key]; return v === undefined ? null : JSON.parse(JSON.stringify(v)) } }) }

let fetchImpl = null
let lastFetchUrl = ''
let lastFetchHeaders = null
const fetchMock = async (url, opts) => {
  lastFetchUrl = String(url)
  lastFetchHeaders = opts.headers
  return fetchImpl(url, opts)
}

const src = asFunction(read('api/ai/_shared.js'))
const aiStart = src.indexOf('async function aiConfig')
const aiCfgSrc = src.slice(aiStart, src.indexOf('/**', aiStart))
const aiConfig = new Function('S', aiCfgSrc + '\nreturn aiConfig;')(S)

const ok = (data) => ({ code: 200, data })
const fail = (message, code = 500) => ({ code, message })
const json = (body) => body
const bodyOf = async (req) => (req?.body ?? {})
const requirePermission = async () => ({ id: 1, userType: 3 })
const names = ['ok', 'fail', 'json', 'bodyOf', 'requirePermission', 'aiConfig', 'fetch', 'AbortSignal']
const deps = { ok, fail, json, bodyOf, requirePermission, aiConfig, fetch: fetchMock, AbortSignal: { timeout: () => 'mock' } }
const endpoint = new Function(...names,
  asFunction(read('api/ai/models.js')) + '\nreturn onRequest;',
)(...names.map((n) => deps[n]))

const jsonRes = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body })
const GET = async () => (await endpoint({ request: { method: 'GET' }, env: ENV })).data

console.log('\n1) 成功拉取与白名单')
reset()
fetchImpl = async () => jsonRes(200, {
  data: [
    { id: 'deepseek-chat', owned_by: 'deepseek', secret: 'LEAK' },
    { id: 'deepseek-reasoner', owned_by: 'deepseek' },
  ],
})
let r = await GET()
assert(r.ok === true && r.models.length === 2, '成功返回 2 个模型')
assert(lastFetchUrl === 'https://env.example.com/v1/models', '请求发往 /models 端点')
assert(r.models.join(',') === 'deepseek-chat,deepseek-reasoner', '只回传 id 列表')
assert(!JSON.stringify(r).includes('LEAK') && !JSON.stringify(r).includes('owned_by'), '白名单过滤掉其它字段')

console.log('\n2) 安全：密钥只进请求头，不回显')
assert(lastFetchHeaders.Authorization === 'Bearer env-secret-key', '密钥放在 Authorization 头')
assert(!JSON.stringify(r).includes('env-secret-key'), '回包不含密钥')
save({ aiApiKey: 'CUSTOM-SECRET', aiApiUrl: 'https://custom.example.com/v1' })
await GET()
assert(lastFetchHeaders.Authorization === 'Bearer CUSTOM-SECRET', '自定义密钥用于请求头')
r = await GET()
assert(!JSON.stringify(r).includes('CUSTOM-SECRET') && !JSON.stringify(r).includes('custom.example.com'), '回包不含自定义密钥与地址')
assert(lastFetchUrl === 'https://custom.example.com/v1/models', '自定义地址覆盖环境变量')

console.log('\n3) 失败优雅降级')
reset()
for (const [status, reason] of [[401, 'auth'], [403, 'auth'], [404, 'not-supported'], [500, 'http']]) {
  fetchImpl = async () => jsonRes(status, {})
  r = await GET()
  assert(r.ok === false && r.reason === reason, `HTTP ${status} → ${reason}`)
}
assert(r.ok === false && !JSON.stringify(r).includes('env-secret-key'), '失败回包也不含密钥')
fetchImpl = async () => jsonRes(200, { data: [] })
r = await GET()
assert(!r.ok && r.reason === 'empty', '空列表 → empty')
fetchImpl = async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }) }
r = await GET()
assert(!r.ok && r.reason === 'timeout', '超时 → timeout')
fetchImpl = async () => { throw new Error('ECONNREFUSED') }
r = await GET()
assert(!r.ok && r.reason === 'network', '网络失败 → network')

console.log('\n4) 无配置与方法限制')
reset()
r = (await endpoint({ request: { method: 'GET' }, env: {} })).data
assert(!r.ok && r.reason === 'no-key', '无密钥 → no-key')
r = (await endpoint({ request: { method: 'GET' }, env: { AI_GATEWAY_API_KEY: 'k' } })).data
assert(!r.ok && r.reason === 'no-url', '无地址 → no-url')
r = await endpoint({ request: { method: 'PUT' }, env: ENV })
assert(r.code === 405, '非 GET/POST → 405')

console.log('\n5) 异常数据健壮性')
reset()
fetchImpl = async () => jsonRes(200, { data: ['plain-string', null, { id: '' }, { id: 'ok-model' }] })
r = await GET()
assert(r.ok && r.models.join(',') === 'plain-string,ok-model', '混合格式只留合法字符串 id')
fetchImpl = async () => jsonRes(200, { data: { unexpected: 'shape' } })
r = await GET()
assert(!r.ok && r.reason === 'empty', '非数组响应 → empty')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
console.log("\n6) POST 用表单未保存的值拉取（不落库）")
reset()
fetchImpl = async () => jsonRes(200, { data:[{id:"form-model"}] })
const POST = async (body) => (await endpoint({ request: { method:"POST", body }, env: ENV })).data
r = await POST({ baseURL:"https://form.example.com/v1", apiKey:"FORM-SECRET" })
assert(r.ok && r.models[0] === "form-model", "POST 用表单值拉取成功")
assert(lastFetchUrl === "https://form.example.com/v1/models", "请求发往表单填的地址")
assert(lastFetchHeaders.Authorization === "Bearer FORM-SECRET", "请求头用表单填的 Key")
assert(!JSON.stringify(r).includes("FORM-SECRET") && !JSON.stringify(r).includes("form.example.com"), "回包不含表单 Key/地址")
assert(!buckets.config["settings.json"], "拉取不写库（表单值未被保存）")
r = await POST({ baseURL:"", apiKey:"" })
assert(lastFetchUrl === "https://env.example.com/v1/models", "空表单值回退环境变量")

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
