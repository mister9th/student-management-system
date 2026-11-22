import request from '@/utils/request'
import type { IntentVO, CombosResultVO, AssignScoreVO, PageResult } from '@/types/api'

// ---- 选科走班（§2.7） ----
/** 返回分页对象 { records, total, ... }；学生端服务端强制本人 */
export const getIntent = (params?: any): Promise<PageResult<IntentVO>> =>
  request.get('/selection/intent', { params }) as any

export const submitIntent = (data: {
  primary: string
  secondary: string[]
  semester: string
}): Promise<any> => request.post('/selection/intent', data) as any

/** 撤回意愿：DELETE /selection/intent/{semester} */
export const withdrawIntent = (semester: string): Promise<any> =>
  request.delete(`/selection/intent/${encodeURIComponent(semester)}`) as any

/** 组合统计 + 覆盖率（计算产物，不落库） */
export const getCombos = (params?: any): Promise<CombosResultVO> =>
  request.get('/selection/combos', { params }) as any

/** 走班班列表：返回 { list, total, countByCombo } */
export const getWalkingClasses = (params?: any): Promise<{ list: any[]; total: number; countByCombo?: Record<string, number> }> =>
  request.get('/selection/walking', { params }) as any

/** 赋分：查询时计算的派生视图，不写回 score 文档 */
export const assignScore = (data: { examId: number; semester?: string; grade?: number }): Promise<AssignScoreVO[]> =>
  request.post('/selection/assign-score', data) as any

// ---- 3+1+2 组合字典（前端唯一来源，供意向页预览 / 组合统计 / 走班班表单复用） ----
export const PRIMARY_OPTIONS = ['物理', '历史'] as const
export const SECONDARY_OPTIONS = ['化学', '生物', '政治', '地理'] as const

/** 12 种合法组合（primary 首字 + 两个 secondary 首字，secondary 排序后拼接） */
export const ALL_COMBOS: string[] = (() => {
  const list: string[] = []
  for (const p of PRIMARY_OPTIONS) {
    for (let i = 0; i < SECONDARY_OPTIONS.length; i++) {
      for (let j = i + 1; j < SECONDARY_OPTIONS.length; j++) {
        const pair = [SECONDARY_OPTIONS[i], SECONDARY_OPTIONS[j]].sort((a, b) =>
          SECONDARY_OPTIONS.indexOf(a) - SECONDARY_OPTIONS.indexOf(b))
        list.push(p.charAt(0) + pair.map((s) => s.charAt(0)).join(''))
      }
    }
  }
  return list
})()

export const COMBO_OPTIONS = ALL_COMBOS.map((c) => ({ label: c, value: c }))

/** 由 primary + secondary 计算组合名（与后端同一口径：secondary 按字典序排序） */
export const comboOf = (primary: string, secondary: string[]): string => {
  if (!primary || secondary.length !== 2) return ''
  const pair = [...secondary].sort((a, b) =>
    SECONDARY_OPTIONS.indexOf(a as any) - SECONDARY_OPTIONS.indexOf(b as any))
  return primary.charAt(0) + pair.map((s) => s.charAt(0)).join('')
}
