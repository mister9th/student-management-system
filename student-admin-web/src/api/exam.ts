import request from '@/utils/request'
import type { ExamVO, PageResult } from '@/types/api'

// ---- 考试管理（§1.4） ----
export const getExamPage = (params: any): Promise<PageResult<ExamVO>> =>
  request.get('/exam/page', { params }) as any

export const getExamList = (params?: any): Promise<ExamVO[]> =>
  request.get('/exam/list', { params }) as any

export const getExam = (id: number): Promise<ExamVO> =>
  request.get(`/exam/${id}`) as any

export const createExam = (data: any): Promise<{ id: number }> =>
  request.post('/exam', data) as any

export const updateExam = (id: number, data: any): Promise<any> =>
  request.put(`/exam/${id}`, data) as any

export const archiveExam = (id: number): Promise<any> =>
  request.put(`/exam/${id}`, { status: 0 }) as any

export const deleteExam = (id: number): Promise<any> =>
  request.delete(`/exam/${id}`) as any

// ---- 排名发布策略（§2） ----
export const getExamSettings = (): Promise<any> =>
  request.get('/exam/settings') as any

export const saveExamSettings = (data: any): Promise<any> =>
  request.put('/exam/settings', data) as any

export const getScoreRanking = (params: any): Promise<any> =>
  request.get('/score/ranking', { params }) as any
