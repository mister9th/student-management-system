/**
 * 系统配置接线回归测试
 * 运行：node tests/system-config.test.js
 *
 * 覆盖：
 *  1) aiConfig 环境变量底座 + settings.json 自定义覆盖 + 读失败回退
 *  2) /auth/config：GET 不回明文 + configuredSource；PUT 空 Key 保留原值
 *  3) 风险点：保存其它配置不清空已配置的 API Key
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

const ok = (data) => ({ code: 200, data })
const fail = (message, code = 500) => ({ code, message })
const json = (body) => body
const bodyOf = async (req) => (req?.body ?? {})
const now = () => '2026-12-13 00:00:00'

const buckets = { config: {} }
const makeStore = (b) => ({
  async get(key) { const v = b[key]; return v === undefined ? null : JSON.parse(JSON.stringify(v)) },
  async setJSON(key, v) { b[key] = JSON.parse(JSON.stringify(v)) },
  async list() { return { blobs: [] } },
  async delete(key) { delete b[key] },
})
const S = { config: () => makeStore(buckets.config) }

// _shared.js 的 aiConfig 部分（只需要 S 与 now）
const sharedSrc = asFunction(read('api/ai/_shared.js'))
const aiStart = sharedSrc.indexOf('async function aiConfig')
const aiConfigSrc = sharedSrc.slice(aiStart, sharedSrc.indexOf('/**', aiStart))
const aiConfig = new Function('S', 'now', aiConfigSrc + '\nreturn aiConfig;')(S, now)

const configDeps = { S, ok, fail, json, bodyOf, now, ensureSeeded: async () => {}, requirePermission: async () => ({ id: 1, userType: 3 }) }
const names = Object.keys(configDeps)
const configHandler = new Function(...names,
  asFunction(read('api/auth/config.js')) + '\nreturn onRequest;',
)(...names.map((n) => configDeps[n]))

const GET = async () => (await configHandler({ request: { method: 'GET' } })).data
const PUT = async (body) => (await configHandler({ request: { method: 'PUT', body } })).data
const reset = () => { for (const k of Object.keys(buckets.config)) delete buckets.config[k] }

const ENV = { AI_GATEWAY_API_KEY: 'env-key', AI_GATEWAY_BASE_URL: 'https://env.example.com/v1', AI_GATEWAY_MODEL: 'env-model' }

console.log('\n1) aiConfig：环境变量底座 + 自定义覆盖')
reset()
let cfg = await aiConfig(ENV)
assert(cfg.apiKey === 'env-key' && cfg.baseURL === 'https://env.example.com/v1' && cfg.model === 'env-model',
  '无自定义配置时完全走环境变量')
buckets.config['settings.json'] = { aiApiKey: 'custom-key', aiApiUrl: 'https://custom.example.com/v1', aiModel: 'custom-model' }
cfg = await aiConfig(ENV)
assert(cfg.apiKey === 'custom-key' && cfg.baseURL === 'https://custom.example.com/v1' && cfg.model === 'custom-model',
  '自定义 AI 配置覆盖环境变量')
buckets.config['settings.json'] = { aiModel: 'only-model' }
cfg = await aiConfig(ENV)
assert(cfg.apiKey === 'env-key' && cfg.baseURL === 'https://env.example.com/v1' && cfg.model === 'only-model',
  '部分自定义：只覆盖有值的字段，其余走环境变量')

console.log('\n2) /auth/config：GET 安全')
reset()
buckets.config['settings.json'] = { aiApiKey: 'secret-key', siteName: '测试站点' }
let data = await GET()
assert(!('aiApiKey' in data), 'GET 不回传 API Key 明文')
assert(data.hasApiKey === true, 'GET 返回 hasApiKey 标识')
assert(data.aiConfiguredSource === 'custom', '有自定义 Key 时来源标为 custom')
buckets.config['settings.json'] = { siteName: '测试站点' }
data = await GET()
assert(data.hasApiKey === false && data.aiConfiguredSource === 'env', '无自定义 Key 时来源标为 env')

console.log('\n3) 风险点：PUT 空 Key 不清空原值')
reset()
buckets.config['settings.json'] = { aiApiKey: 'secret-key', siteName: '旧站点' }
data = await PUT({ siteName: '新站点', aiApiKey: '' })
assert(data.siteName === '新站点', '其它配置正常保存')
assert(data.hasApiKey === true && !('aiApiKey' in data), '回包不回明文且标识 Key 仍在')
const saved = buckets.config['settings.json']
assert(saved.aiApiKey === 'secret-key', '空字符串 Key 未清空原值（核心风险点）')
data = await PUT({ enableRegistration: false })
assert(buckets.config['settings.json'].aiApiKey === 'secret-key', '再次保存其它配置，Key 仍保留')
assert(buckets.config['settings.json'].enableRegistration === false, '布尔开关正常写入')

console.log('\n4) 新 Key 写入与非法字段')
data = await PUT({ aiApiKey: 'new-key' })
assert(buckets.config['settings.json'].aiApiKey === 'new-key', '非空新 Key 正常写入')
assert(data.hasApiKey === true, '写入后标识更新')
data = await PUT({ unknownField: 'x' })
assert(!('unknownField' in buckets.config['settings.json']), '未知字段被忽略')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1

console.log("\n5) 开关接线：源码级验证（复杂依赖端点）")
const storeSrc = read("_lib/store.js")
const signFn = storeSrc.slice(storeSrc.indexOf("export async function signToken"), storeSrc.indexOf("/** 校验 Bearer"))
assert(signFn.includes("sessionTimeout") && signFn.includes("S.config()"), "signToken 读 sessionTimeout 配置")
assert(signFn.includes("expiresIn: ttl"), "expiresIn 用配置值而非固定 7d")
assert(!signFn.includes("jwt.verify"), "风险点：signToken 不碰 verify，旧 token 不受影响")
const uploadSrc = read("api/file/get-upload-url.js")
assert(uploadSrc.includes("maxUploadSize") && uploadSrc.includes("413"), "get-upload-url 校验 maxUploadSize 并 413")
assert(uploadSrc.indexOf("maxUploadSize") < uploadSrc.indexOf("createUploadUrl"), "校验发生在生成预签名 URL 之前")
const riskSrc = read("api/ai/risk-warning.js")
assert(riskSrc.includes("enableRiskWarning === false") && riskSrc.includes("disabled: true"), "risk-warning 关闭时返回空预警+标识")

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
console.log("\n6) 公开品牌端点（登录页用）")
reset()
buckets.config["settings.json"] = { siteName: "我的学校", logo: "https://x/logo.png", aiApiKey: "secret" }
const PUBLIC = async () => (await configHandler({ request: { method: "GET", query: { public: "1" } } })).data
let pub = await PUBLIC()
assert(pub.siteName === "我的学校" && pub.logo === "https://x/logo.png", "公开端点返回站点名与 Logo")
assert(!("aiApiKey" in pub) && !("hasApiKey" in pub), "公开端点不含任何敏感配置")
assert(!("sessionTimeout" in pub) && !("enableRegistration" in pub), "公开端点只给品牌字段")

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
