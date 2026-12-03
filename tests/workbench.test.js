/**
 * 工作台 v2 整改回归测试
 * 运行：node tests/workbench.test.js
 *
 * 覆盖：
 *  P0：今日登录/活跃教师/活跃学生基于真实数据，activities 无编造兜底
 *  P1：待办计数、风险分级、学期环比、口径标注
 *  P2：dataAsOf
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
const requirePermission = async () => ({ id: 1, userType: 3 })

const buckets = {
  academic: {}, auth: {}, logs: {}, homework: {}, moral: {}, content: {},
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

const buildScope = async () => ({ filterFn: () => true })
const applyScope = (docs) => docs
const statsDeps = { S, ok, fail, json, num, ensureSeeded, requirePermission, buildScope, applyScope }
const statsNames = Object.keys(statsDeps)
const statsHandler = new Function(...statsNames,
  asFunction(cf('api/user/dashboard/stats.js')) + '\nreturn onRequest;',
)(...statsNames.map((n) => statsDeps[n]))

const activitiesDeps = { S, ok, fail, json, ensureSeeded, requirePermission, buildScope }
const activitiesNames = Object.keys(activitiesDeps)
const activitiesHandler = new Function(...activitiesNames,
  asFunction(cf('api/user/dashboard/activities.js')) + '\nreturn onRequest;',
)(...activitiesNames.map((n) => activitiesDeps[n]))

const callStats = async () => (await statsHandler({ request: { method: 'GET' } })).data
const callActivities = async () => (await activitiesHandler({ request: { method: 'GET' } })).data

const today = new Date().toISOString().slice(0, 10)
const weekAgo = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().slice(0, 10) })()
const old = '2026-01-01 10:00:00'

const seed = () => {
  buckets.academic['students/1.json'] = { id: 1, realName: '甲', deleted: 0 }
  buckets.academic['students/2.json'] = { id: 2, realName: '乙', deleted: 0 }
  buckets.academic['teachers/1.json'] = { id: 1, deleted: 0 }
  buckets.academic['teachers/2.json'] = { id: 2, deleted: 0 }
  buckets.academic['courses/1.json'] = { id: 1, courseName: '语文', deleted: 0 }
  buckets.academic['classes/1.json'] = { id: 1, className: '一班', deleted: 0 }
  buckets.auth['users/1.json'] = { id: 1, userType: 3, deleted: 0 }
  buckets.auth['users/2.json'] = { id: 2, userType: 2, deleted: 0 }
  // 登录日志：2 条今日、1 条旧
  buckets.logs['oper/1.json'] = { id: 1, userId: 1, operation: '登录', createTime: `${today} 09:00:00`, deleted: 0 }
  buckets.logs['oper/2.json'] = { id: 2, userId: 2, operation: '登录', createTime: `${today} 08:00:00`, deleted: 0 }
  buckets.logs['oper/3.json'] = { id: 3, userId: 2, operation: '登录', createTime: old, deleted: 0 }
  // 非登录操作（验证活跃教师只算近 7 天）
  buckets.logs['oper/4.json'] = { id: 4, userId: 2, operation: '更新成绩', createTime: `${weekAgo} 10:00:00`, deleted: 0 }
  // 作业：1 待批改 + 1 已批改
  buckets.homework['assignments/1.json'] = { id: 1, deleted: 0 }
  buckets.homework['submissions/1.json'] = { id: 1, studentId: 1, submitTime: `${weekAgo} 10:00:00`, deleted: 0 }
  buckets.homework['submissions/2.json'] = { id: 2, studentId: 2, gradedBy: 1, submitTime: `${weekAgo} 10:00:00`, deleted: 0 }
  // 德育：1 待审批
  buckets.moral['records/1.json'] = { id: 1, studentId: 1, status: 'Pending', deleted: 0 }
  // 消息：收件人=当前用户 1，1 未读 1 已读
  buckets.content['messages/1.json'] = { id: 1, receiverId: 1, isRead: 0, deleted: 0 }
  buckets.content['messages/2.json'] = { id: 2, receiverId: 1, isRead: 1, deleted: 0 }
  // 成绩：高风险 1、中风险 1；两学期供环比
  const sc = (id, sid, score, sem, ct) => ({ id, studentId: sid, score, semester: sem, createTime: ct, deleted: 0 })
  buckets.academic['scores/1.json'] = sc(1, 1, 50, '2026-2027-1', `${weekAgo} 10:00:00`)
  buckets.academic['scores/2.json'] = sc(2, 2, 70, '2026-2027-1', `${weekAgo} 10:00:00`)
  buckets.academic['scores/3.json'] = sc(3, 1, 90, '2026-2026-2', old)
}

console.log('\n1) P0：真实指标')
const reset = () => { for (const b of Object.values(buckets)) for (const k of Object.keys(b)) delete b[k] }
reset(); seed()
let d = await callStats()
assert(d.todayLogins === 2, '今日登录 = 今日登录日志数（2 条），非启用账号总数')
assert(d.lastLoginTime === `${today} 09:00:00`, '最近登录时间来自真实日志')
assert(d.activeTeachers === 1, '活跃教师 = 近 7 天有操作日志的教师（1 人）')
assert(d.activeTeachers !== d.teacherCount, '活跃教师不再等于教师总数')
assert(d.activeStudents === 2, '活跃学生 = 近 7 天有提交或成绩的学生（2 人）')
assert(!('onlineStudents' in d) || d.onlineStudents === d.activeStudents, '兼容别名与活跃学生一致')

console.log('\n2) P1：待办与风险')
assert(d.pendingGrading === 1, '待批改作业 = 未评分提交（1 条）')
assert(d.pendingMoral === 1, '待审批德育 = Pending（1 条）')
assert(d.unreadMessages === 1, '未读消息 = 当前用户 isRead=0（1 条）')
assert(d.riskHigh === 1 && d.riskMedium === 1, '风险分级统计正确')
assert(d.mom && d.mom.passRateDelta === -50 && d.mom.avgScoreDelta === -30,
  '学期环比：及格率 100→50、均分 90→60')
assert(d.scopeLabel.includes('全校') && d.scopeLabel.includes('当前可见范围'), '口径标注存在')

console.log('\n3) P2：时间与动态')
assert(d.dataAsOf === `${weekAgo} 10:00:00`, 'dataAsOf 取最新成绩时间')
let acts = await callActivities()
assert(Array.isArray(acts) && acts.length === 4, '最近动态来自真实日志（4 条）')
assert(!acts.some((a) => a.content.includes('10分钟前') || a.content.includes('4 条新记录')), '无编造的兜底动态')
assert(acts.some((a) => a.type === 'success'), '非登录操作标记为 success')

console.log('\n4) 空数据健壮性')
reset()
d = await callStats()
assert(d.todayLogins === 0 && d.activeTeachers === 0 && d.activeStudents === 0, '空库真实指标为 0')
assert(d.pendingGrading === 0 && d.pendingMoral === 0 && d.unreadMessages === 0, '空库待办为 0')
assert(d.mom === null, '空库环比为 null')
acts = await callActivities()
assert(Array.isArray(acts) && acts.length === 0, '空库动态为空数组，不编造')

console.log(`\n合计：${passed} PASS / ${failed} FAIL`)
if (failed > 0) process.exitCode = 1
