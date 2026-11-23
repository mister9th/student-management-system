/**
 * 云函数模块可加载性回归测试
 * 运行：node tests/import-resolve.test.js （在 student-management-system 目录下）
 *
 * 为什么需要这个测试：
 *   `node --check` 只做**语法**检查，不解析 import 路径。
 *   2026-11-23 的线上事故就是如此：上一轮新增的 `api/user/data-scope.js` 与
 *   `api/system/report-k12-inconsistency.js` 位于 `api/<xxx>/`（2 层），
 *   却写成 `../../../_lib/xxx.js`（3 层）→ 路径越界 →
 *   EdgeOne 云端构建 BUILD_ERROR → push 后线上完全不更新。
 *   单测里的 `asFunction()` 会剥离 import，同样查不出这类错误。
 *
 * 本测试做两件事：
 *   1) 静态：解析每个云函数文件里的相对 import，验证目标文件真实存在；
 *   2) 动态：真正 import 每个云函数入口，验证模块能加载（能抓出 MODULE_NOT_FOUND）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const cfRoot = path.resolve(root, '../edgeone-student-admin/cloud-functions')

let passed = 0
let failed = 0
const assert = (cond, msg) => {
  if (cond) { passed++; console.log('  PASS ' + msg) }
  else { failed++; console.log('  FAIL ' + msg) }
}

const jsFiles = []
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (e.name.endsWith('.js')) jsFiles.push(p)
  }
}
walk(cfRoot)

// ---------- 1. 相对 import 路径可解析 ----------
console.log('\n1) 相对 import 路径可解析（防 BUILD_ERROR）')
let importTotal = 0
const broken = []
for (const f of jsFiles) {
  const src = fs.readFileSync(f, 'utf8')
  const re = /from\s+['"](\.[^'"]+)['"]/g
  let m
  while ((m = re.exec(src))) {
    importTotal++
    const target = path.resolve(path.dirname(f), m[1])
    if (!fs.existsSync(target)) broken.push(`${path.relative(cfRoot, f)} -> ${m[1]}`)
  }
}
assert(importTotal > 0, `共扫描 ${importTotal} 条相对 import`)
assert(broken.length === 0, `全部相对 import 均可解析${broken.length ? '（失败：' + broken.join('; ') + '）' : ''}`)

// 深度自检：api/<模块>/<文件>.js 应为 ../../_lib，api/<模块>/<子>/<文件>.js 应为 ../../../_lib
const depthIssues = []
for (const f of jsFiles) {
  const rel = path.relative(cfRoot, f).replace(/\\/g, '/')
  if (!rel.startsWith('api/')) continue
  const src = fs.readFileSync(f, 'utf8')
  const re = /from\s+['"](\.\.\/)+_lib\//g
  let m
  while ((m = re.exec(src))) {
    const up = (m[0].match(/\.\.\//g) || []).length
    // 文件所在目录深度 = 路径中 '/' 的个数
    // api/ai/analysis.js → 2（需 ../../_lib）；api/user/teacher/[id].js → 3（需 ../../../_lib）
    const dirDepth = rel.split('/').length - 1
    if (up !== dirDepth) depthIssues.push(`${rel}: 用了 ${up} 层 ../，实际需要 ${dirDepth} 层`)
  }
}
assert(depthIssues.length === 0, `所有 _lib 引用的 ../ 层数与目录深度一致${depthIssues.length ? '（错：' + depthIssues.slice(0, 3).join('; ') + '）' : ''}`)

// ---------- 2. 每个云函数入口可真实加载 ----------
console.log('\n2) 云函数入口可真实 import（能抓 MODULE_NOT_FOUND）')
// api/ 下每个 .js 都是独立云函数入口（EdgeOne 按目录结构生成路由），
// 不只是 index.js / [param].js —— 像 api/score/page.js 也是入口。
const entries = jsFiles.filter((f) => {
  const rel = path.relative(cfRoot, f).replace(/\\/g, '/')
  return rel.startsWith('api/')
})
const loadErrors = []
for (const f of entries) {
  try {
    await import(pathToFileURL(f).href)
  } catch (e) {
    loadErrors.push(`${path.relative(cfRoot, f)}: ${String(e && e.message || e).split('\n')[0]}`)
  }
}
assert(entries.length > 100, `共 ${entries.length} 个云函数入口待验证`)
assert(loadErrors.length === 0, `全部云函数入口可加载${loadErrors.length ? '（失败：' + loadErrors.slice(0, 5).join(' | ') + '）' : ''}`)

// ---------- 3. 关键可观测端点确实存在 ----------
console.log('\n3) 可观测端点存在性')
const has = (rel) => fs.existsSync(path.join(cfRoot, rel))
assert(has('api/system/version.js'), '存在 /api/system/version（线上自证 build）')
assert(has('api/user/data-scope.js'), '存在 /api/user/data-scope（数据可见范围自检）')
assert(has('api/system/report-k12-inconsistency.js'), '存在 /api/system/report-k12-inconsistency')
assert(has('_lib/role-guard.js'), '存在 _lib/role-guard.js（身份属性写入守卫）')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
process.exit(failed ? 1 : 0)
