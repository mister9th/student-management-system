/**
 * AI 连通性测试端点回归
 * 运行：node tests/ai-test-connection.test.js
 *
 * 覆盖：
 *  1) probeAI 用 aiConfig 的合并结果（留空走环境变量、自定义覆盖）
 *  2) 各失败分类：no-key / no-url / auth / model-or-url / http / empty / timeout / network
 *  3) 端点回包白名单：绝不回传密钥、URL、模型名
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

const ENV = { AI_GATEWAY_API_KEY: 'env-secret-key', AI_GATEWAY_BASE_URL: 'https://env.example.com/v1', AI_GATEWAY_MODEL: 'env-model' }
const buckets = { config: {} }
const save = (v) => { buckets.config['settings.json'] = v }
const reset = () => { for (const k of Object.keys(buckets.config)) delete buckets.config[k] }

const S = {
  config: () => ({
    async get(key) { const v = buckets.config[key]; return v === undefined ? null : JSON.parse(JSON.stringify(v)) },
  }),
}

let fetchImpl = null
let lastFetchUrl = ''
let lastFetchBody = ''
const fetchMock = async (url, opts) => { lastFetchUrl = String(url); lastFetchBody = String(opts.body || ''); return fetchImpl(url, opts) }

// 从 _shared.js 提取 aiConfig 与 probeAI 两个函数
const src = asFunction(read('api/ai/_shared.js'))
const start = src.indexOf('async function aiConfig')
const aiCfgSrc = src.slice(start, src.indexOf('/**', start))
const probeStart = src.indexOf('async function probeAI')
const probeSrc = src.slice(probeStart, src.indexOf('/**', src.indexOf('*/', probeStart) + 2))
const { aiConfig, probeAI } = new Function('S', 'fetch', 'AbortSignal',
  aiCfgSrc + '\n' + probeSrc + '\nreturn { aiConfig, probeAI };',
)(S, fetchMock, { timeout: () => 'mock-signal' })

const ok = (data) => ({ code: 200, data })
const fail = (message, code = 500) => ({ code, message })
const json = (body) => body
const requirePermission = async () => ({ id: 1, userType: 3 })
const endpointNames = ['ok', 'fail', 'json', 'requirePermission', 'probeAI']
const endpointDeps = { ok, fail, json, requirePermission, probeAI }
const endpoint = new Function(...endpointNames,
  asFunction(read('api/ai/test-connection.js')) + '\nreturn onRequest;',
)(...endpointNames.map((n) => endpointDeps[n]))

const jsonRes = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body })
const successRes = () => jsonRes(200, { choices: [{ message: { role: 'assistant', content: 'pong' } }] })

console.log('\n1) 配置合并：测的是实际生效配置')
reset()
fetchImpl = async () => successRes()
let r = await probeAI(ENV)
assert(r.ok === true, '留空配置时用环境变量 → 成功')
assert(lastFetchUrl === 'https://env.example.com/v1/chat/completions', '请求发往环境变量的 URL')
assert(lastFetchBody.includes('env-model'), '请求用环境变量的模型名')
save({ aiApiKey: 'custom-key', aiApiUrl: 'https://custom.example.com/v1/', aiModel: 'custom-model' })
r = await probeAI(ENV)
assert(lastFetchUrl === 'https://custom.example.com/v1/chat/completions', '自定义 URL 覆盖环境变量（尾斜杠规范化）')
assert(lastFetchBody.includes('custom-model'), '自定义模型名覆盖环境变量')
assert(r.ok === true, '自定义配置连通成功')
save({ aiModel: 'partial-model' })
await probeAI(ENV)
assert(lastFetchUrl === 'https://env.example.com/v1/chat/completions' && lastFetchBody.includes('partial-model'),
  '部分自定义：只覆盖有值字段，其余走环境变量')

console.log('\n2) 失败分类')
reset()
r = await probeAI({})
assert(!r.ok && r.reason === 'no-key', '无密钥 → no-key')
r = await probeAI({ AI_GATEWAY_API_KEY: 'k' })
assert(!r.ok && r.reason === 'no-url', '无地址 → no-url')
save({ aiApiKey: 'k', aiApiUrl: 'https://x.example.com/v1' })
for (const [status, reason] of [[401, 'auth'], [403, 'auth'], [404, 'model-or-url'], [500, 'http'], [429, 'http']]) {
  fetchImpl = async () => jsonRes(status, {})
  r = await probeAI(ENV)
  assert(!r.ok && r.reason === reason && r.status === status, `HTTP ${status} → ${reason}`)
}
fetchImpl = async () => jsonRes(200, { choices: [] })
r = await probeAI(ENV)
assert(!r.ok && r.reason === 'empty', '200 但无内容 → empty')
fetchImpl = async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }) }
r = await probeAI(ENV)
assert(!r.ok && r.reason === 'timeout', '超时 → timeout')
fetchImpl = async () => { throw new Error('ECONNREFUSED') }
r = await probeAI(ENV)
assert(!r.ok && r.reason === 'network', '网络错误 → network')

console.log('\n3) 端点回包白名单（密钥绝不回显）')
reset()
save({ aiApiKey: 'TOP-SECRET-KEY', aiApiUrl: 'https://secret.example.com/v1', aiModel: 'secret-model' })
fetchImpl = async () => successRes()
const epRes = await endpoint({ request: { method: 'POST' }, env: ENV })
const raw = JSON.stringify(epRes)
assert(!raw.includes('TOP-SECRET-KEY') && !raw.includes('secret.example.com') && !raw.includes('secret-model'),
  '成功回包不含密钥/URL/模型名')
assert(epRes.data.ok === true && epRes.data.reason === 'ok', '成功回包字段正确')
fetchImpl = async () => jsonRes(401, {})
const epFail = await endpoint({ request: { method: 'POST' }, env: ENV })
assert(!JSON.stringify(epFail).includes('TOP-SECRET-KEY'), '失败回包也不含密钥')
assert(epFail.data.reason === 'auth' && epFail.data.status === 401, '失败回包带可诊断原因与状态码')
const badMethod = await endpoint({ request: { method: 'GET' }, env: ENV })
assert(badMethod.code === 405, '非 POST → 405')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
