/**
 * 年段工作一级菜单 + 操作日志 URL 归一化回归测试
 * 运行：node tests/menu-log.test.js （在 student-management-system 目录下）
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const deploy = path.resolve(root, '../edgeone-student-admin')
const read = (p) => fs.readFileSync(p, 'utf8')

let passed = 0
let failed = 0
const assert = (cond, msg) => {
  if (cond) { passed++; console.log('  PASS ' + msg) }
  else { failed++; console.log('  FAIL ' + msg) }
}

// ---- 年段工作一级菜单 ----
console.log('\n1) 年段工作一级菜单')
const layout = read(path.join(root, 'student-admin-web/src/layouts/AdminLayout.vue'))
const router = read(path.join(root, 'student-admin-web/src/router/index.ts')).replace(/\r\n/g, '\n')
assert(layout.includes("{ label: '年段工作', key: '/grade'"), '一级菜单 key=/grade')
assert(!layout.includes("{ label: '年段工作', key: '/moral/grade'"), '德育子菜单中已移除年段工作')
assert(!layout.includes("'redflag:list', 'grade:list', 'fiveedu:list'"), '德育分组显隐不再依赖 grade:list')
assert(layout.includes("path === '/grade' || path === '/moral/grade'"), '面包屑识别新旧路径')
assert(!layout.includes("'/moral/grade': '年段工作'"), '德育子页面包屑映射已清理')
assert(router.includes("path: 'grade',"), '路由新路径 /grade')
assert(router.includes("path: 'moral/grade',\n        redirect: '/grade'"), '旧路径 /moral/grade 重定向')
assert(router.includes("permission: 'grade:list'"), '权限口径保持 grade:list')

// ---- 操作日志 URL 归一化（直接执行源码函数） ----
console.log('\n2) 操作日志 URL 归一化')
const src = read(path.join(deploy, 'cloud-functions/_lib/oper-log.js'))
const executable = src
  .replace(/^import .*$/gm, '')
  .replace(/export (async )?function/g, '$1function')
const normalizeRequestUrl = new Function(
  'S', 'nextId', 'now', 'currentUser',
  executable + '\nreturn normalizeRequestUrl;',
)(() => ({}), async () => 1, () => '', async () => null)

const abs = 'http://pages-pro-42-6ab5.pages-scf-gz-pro.qcloudteo.com/api/system/permissions/apply'
assert(normalizeRequestUrl(abs) === '/api/system/permissions/apply', '绝对 URL → /api 相对路径')
assert(normalizeRequestUrl(abs + '?a=1&b=2') === '/api/system/permissions/apply?a=1&b=2', '保留 query')
assert(normalizeRequestUrl('/api/notice') === '/api/notice', '已是相对路径则不变')
assert(normalizeRequestUrl('') === '', '空值返回空串')
assert(src.includes('normalizeRequestUrl(requestUrl || context.request?.url)'), '写入时统一归一化')

const pageSrc = read(path.join(deploy, 'cloud-functions/api/user/oper-log/page.js'))
assert(pageSrc.includes("import { normalizeRequestUrl } from '../../../_lib/oper-log.js'"), '读取端点引入归一化函数')
assert(pageSrc.includes('requestUrl: normalizeRequestUrl(r.requestUrl)'), '存量绝对 URL 读时兼容')

// 双目录一致性
assert(!fs.readdirSync(path.join(deploy, 'cloud-functions')).length === false, '云函数目录存在')

// ---- 操作日志列宽 ----
console.log('\n3) 操作日志列宽')
const logList = read(path.join(root, 'student-admin-web/src/views/operlog/OperLogList.vue'))
const widthOf = (label) => {
  const m = logList.match(new RegExp(`title: '${label}'[^}]*width: (\\d+)`))
  return m ? Number(m[1]) : 0
}
assert(widthOf('用户名') >= 88, '用户名列 ≥88px（teacher2 完整显示）')
assert(widthOf('模块') >= 84, '模块列 ≥84px（四字模块名完整显示）')
assert(widthOf('操作') === 0 && widthOf('请求URL') === 0, '操作/请求URL 为弹性列，吸收释放出的宽度')
assert(widthOf('请求方式') >= 68, '请求方式 ≥68px（POST 不换行）')
assert(widthOf('操作时间') >= 149, '操作时间 ≥149px（时间戳完整显示）')
assert(logList.includes("ellipsis: { tooltip: true }"), '窄列保留 hover 完整内容')

// ---- 权限管理菜单位置 ----
console.log('\n4) 权限管理菜单位置')
const layoutRaw = read(path.join(root, 'student-admin-web/src/layouts/AdminLayout.vue')).replace(/\r\n/g, '\n')
const permissionIdx = layoutRaw.indexOf("key: 'permission-group'")
const systemIdx = layoutRaw.indexOf("key: '/system'")
const teacherIdx = layoutRaw.indexOf("key: '/teacher'")
assert(permissionIdx > teacherIdx, '权限管理已移出教师管理相邻位置')
assert(permissionIdx < systemIdx, '权限管理位于系统设置之前')
assert(/\n  \},\n  \{ label: '系统设置'/.test(layoutRaw.slice(permissionIdx, systemIdx + 40)), '权限管理紧邻系统设置上一行')
assert(layoutRaw.includes("{ label: '用户授权', key: '/teacher/user-permission'"), '子菜单「用户授权」保留')
assert(layoutRaw.includes("{ label: '权限管理', key: '/teacher/permission'"), '子菜单「权限管理」保留')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
process.exit(failed ? 1 : 0)
