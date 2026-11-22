import request from '@/utils/request'
import type { TimetableVO, SlotVO, ConflictVO, PageResult, TimetableSettingsVO } from '@/types/api'

// ---- 课表管理（§3.5） ----
/** 学生端服务端强制本班；返回分页对象 { records, total, ... } */
export const getTimetablePage = (params: any): Promise<PageResult<TimetableVO>> =>
  request.get('/timetable/page', { params }) as any

/** 单表 + 全部 slot（按 day/period 排序） */
export const getTimetable = (id: number): Promise<TimetableVO> =>
  request.get(`/timetable/${id}`) as any

/** 建课表骨架：{ classId, semester, type, subjectCombo? } */
export const createTimetable = (data: any): Promise<{ id: number }> =>
  request.post('/timetable', data) as any

/** 改状态/发布：{ status: 1 } */
export const updateTimetable = (id: number, data: any): Promise<any> =>
  request.put(`/timetable/${id}`, data) as any

/** 发布草稿（PUT /timetable/{id} status=1） */
export const publishTimetable = (id: number): Promise<any> =>
  request.put(`/timetable/${id}`, { status: 1 }) as any

export const deleteTimetable = (id: number): Promise<any> =>
  request.delete(`/timetable/${id}`) as any

/** 整表覆盖写 slot；冲突时后端返回 400 + 冲突详情 */
export const saveTimetableSlots = (id: number, slots: SlotVO[]): Promise<any> =>
  request.put(`/timetable/${id}/slots`, { slots }) as any

/** 实时冲突列表：GET /timetable/conflicts?tableId */
export const getTimetableConflicts = (tableId: number): Promise<ConflictVO[]> =>
  request.get('/timetable/conflicts', { params: { tableId } }) as any

/** 全局课表默认设置：GET /timetable/settings */
export const getTimetableSettings = (): Promise<TimetableSettingsVO> =>
  request.get('/timetable/settings') as any

/** 保存全局课表默认设置：PUT /timetable/settings（需 timetable:edit） */
export const saveTimetableSettings = (data: { days: number; periods: number }): Promise<TimetableSettingsVO> =>
  request.put('/timetable/settings', data) as any
