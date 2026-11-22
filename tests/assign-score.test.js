/**
 * 赋分算法单测（P3 §2.2 验收项 5）
 * 运行：node tests/assign-score.test.js （在 student-management-system 目录下）
 * 覆盖：五等级比例 15/35/35/13/2%、区间内单调、边界值、并列分处理。
 */
import { ASSIGN_LEVELS, assignScore, rankOf, rankPercentOf, levelOf, assignDetail } from '../../edgeone-student-admin/cloud-functions/_lib/assign-score.js'

let passed = 0
let failed = 0
const assert = (cond, msg) => {
  if (cond) { passed++; console.log('  PASS ' + msg) }
  else { failed++; console.log('  FAIL ' + msg) }
}

// ---- 1. 五等级比例（均匀分布 1..100，恰好 15/35/35/13/2）----
const scores = Array.from({ length: 100 }, (_, i) => i + 1)
const counts = { A: 0, B: 0, C: 0, D: 0, E: 0 }
for (const s of scores) {
  const rp = rankPercentOf(s, scores)
  counts[levelOf(rp).level]++
}
console.log('1) 五等级比例（100 人均匀分布）：', counts)
assert(counts.A === 15, 'A 比例 = 15%')
assert(counts.B === 35, 'B 比例 = 35%')
assert(counts.C === 35, 'C 比例 = 35%')
assert(counts.D === 13, 'D 比例 = 13%')
assert(counts.E === 2, 'E 比例 = 2%')

// ---- 2. 赋分区间与单调性 ----
const rangeOf = { A: [86, 100], B: [71, 85], C: [56, 70], D: [41, 55], E: [30, 40] }
let inRange = true
let monotone = true
let prevScore = -1
const details = scores.map((s) => {
  const d = assignDetail(s, rankPercentOf(s, scores))
  const [lo, hi] = rangeOf[d.level]
  if (d.assignedScore < lo || d.assignedScore > hi) inRange = false
  if (d.assignedScore < prevScore) monotone = false
  prevScore = d.assignedScore
  return d
})
console.log('2) 区间/单调：首', details[0], '末', details[details.length - 1])
assert(inRange, '所有赋分落在对应等级区间内')
assert(monotone, '按原始分升序时赋分单调不减')
assert(details[99].assignedScore === 100 && details[99].level === 'A', '最高分 100 -> A 等 100 分')
assert(details[0].level === 'E' && details[0].assignedScore >= 30 && details[0].assignedScore <= 40, '最低分 1 -> E 等区间内')

// ---- 3. 边界值 ----
console.log('3) 边界：')
assert(assignScore(0, 0) === 100, 'rankPercent=0 -> 区间上限 100')
assert(assignScore(0, 0.15) === 85, 'rankPercent=0.15 -> B 等上限 85')
assert(assignScore(0, 0.50) === 70, 'rankPercent=0.50 -> C 等上限 70')
assert(assignScore(0, 0.85) === 55, 'rankPercent=0.85 -> D 等上限 55')
assert(assignScore(0, 1) === 30, 'rankPercent=1 -> E 等下限 30')
assert(assignScore(0, -0.5) === 100 && assignScore(0, 1.5) === 30, 'rankPercent 越界被 clamp')

// ---- 4. rankOf 并列分 ----
console.log('4) 并列分：')
assert(rankOf(5, [5, 5, 5, 5]) === 0.5, '全体并列 -> 0.5')
assert(rankOf(10, [1, 2, 3, 10]) === 0.875, '(0 + 0.5*1)/4 = 0.875')
assert(rankPercentOf(10, [1, 2, 3, 10]) === 0.125, '最高分自上而下 rankPercent = 0.125')

// ---- 5. ASSIGN_LEVELS 常量 ----
console.log('5) 常量：')
assert(ASSIGN_LEVELS.length === 5, 'ASSIGN_LEVELS 共 5 级')
assert(ASSIGN_LEVELS.reduce((a, l) => a + l.ratio, 0).toFixed(2) === '1.00', '比例合计 = 1.00')
assert(ASSIGN_LEVELS[0].min === 86 && ASSIGN_LEVELS[0].max === 100, 'A 区间 [86,100]')
assert(ASSIGN_LEVELS[4].min === 30 && ASSIGN_LEVELS[4].max === 40, 'E 区间 [30,40]')

console.log('\n结果：' + passed + ' passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
