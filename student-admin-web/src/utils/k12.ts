// K12 学段/年级字典（与 backend _lib/k12.js 逻辑一致，见 docs/K12-P0契约.md §1）
// stage: 1=小学(grades 1-6)、2=初中(grades 7-9)、3=高中(grades 10-12)
// 年级显示名支持后台配置：应用启动时从 /api/system/grade-dictionary 拉取一次写入内存，
// 下面所有同步函数（gradeLabel / gradeOptions / GRADE_NAMES 引用）自动使用配置后的名字。

export const STAGES = [
  { value: 1, label: '小学', grades: [1, 2, 3, 4, 5, 6] },
  { value: 2, label: '初中', grades: [7, 8, 9] },
  { value: 3, label: '高中', grades: [10, 11, 12] },
]

const DEFAULT_GRADE_NAMES: Record<number, string> = {
  1: '一年级', 2: '二年级', 3: '三年级',
  4: '四年级', 5: '五年级', 6: '六年级',
  7: '初一', 8: '初二', 9: '初三',
  10: '高一', 11: '高二', 12: '高三',
}

// 运行时字典：初始为默认值，拉取配置后原地更新（保持对象引用稳定，已解构的引用也同步生效）
export const GRADE_NAMES: Record<number, string> = { ...DEFAULT_GRADE_NAMES }

/** 从后端拉取年级字典并更新内存。失败时保持默认值，不影响使用。 */
export async function loadGradeDictionary(request: (url: string) => Promise<any>): Promise<void> {
  try {
    const res: any = await request('/system/grade-dictionary')
    const names = res?.names || res?.data?.names || {}
    for (const n of Object.keys(DEFAULT_GRADE_NAMES)) {
      const v = names[n] ?? names[Number(n)]
      if (v) GRADE_NAMES[Number(n)] = String(v)
    }
  } catch { /* 配置不可用时沿用默认名 */ }
}

/** 恢复内存字典为默认值（管理页恢复默认后调用） */
export function resetGradeNamesInMemory(): void {
  for (const n of Object.keys(DEFAULT_GRADE_NAMES)) GRADE_NAMES[Number(n)] = DEFAULT_GRADE_NAMES[Number(n)]
}

export function gradeLabel(stage: number, grade: number): string {
  void stage
  return GRADE_NAMES[grade] || String(grade)
}

// 等级映射（替代原 A-E）：>=85 优秀 / >=75 良好 / >=60 合格 / 其余 待提高
export function k12GradeOf(score: number): string {
  if (score >= 85) return '优秀'
  if (score >= 75) return '良好'
  if (score >= 60) return '合格'
  return '待提高'
}

export const stageOptions = STAGES.map((s) => ({ label: s.label, value: s.value }))

export function gradeOptions(stage: number | null): { label: string; value: number }[] {
  const grades = stage
    ? (STAGES.find((s) => s.value === stage)?.grades ?? [])
    : Array.from({ length: 12 }, (_, i) => i + 1)
  return grades.map((g) => ({ label: GRADE_NAMES[g], value: g }))
}

export const EXAM_TYPES = [
  { value: 1, label: '单元测' },
  { value: 2, label: '月考' },
  { value: 3, label: '期中' },
  { value: 4, label: '期末' },
  { value: 5, label: '模拟考' },
]

// 按当前学年动态推算近两个学年 × 上下学期，格式 `2025-2026-1`
export function semesterOptions(): { label: string; value: string }[] {
  const now = new Date()
  const y = now.getFullYear()
  // 8 月起算新学年（如 2026 年 9 月 → 2026-2027 学年）
  const start = now.getMonth() + 1 >= 8 ? y : y - 1
  const opts: { label: string; value: string }[] = []
  for (const s of [start - 1, start]) {
    opts.push({ label: `${s}-${s + 1}学年 第一学期`, value: `${s}-${s + 1}-1` })
    opts.push({ label: `${s}-${s + 1}学年 第二学期`, value: `${s}-${s + 1}-2` })
  }
  return opts
}
