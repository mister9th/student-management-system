import request from '@/utils/request'
import type {
  HomeworkVO,
  SubmissionVO,
  HomeworkStatsVO,
  PageResult,
} from '@/types/api'

// ---- 作业管理（§1.5） ----
export const getHomeworkPage = (params: any): Promise<PageResult<HomeworkVO>> =>
  request.get('/homework/page', { params }) as any

export const getHomework = (id: number): Promise<HomeworkVO> =>
  request.get(`/homework/${id}`) as any

export const createHomework = (data: any): Promise<{ id: number }> =>
  request.post('/homework', data) as any

export const updateHomework = (id: number, data: any): Promise<any> =>
  request.put(`/homework/${id}`, data) as any

/** 撤回作业（status=0），复用 PUT /homework/{id} */
export const withdrawHomework = (id: number): Promise<any> =>
  request.put(`/homework/${id}`, { status: 0 }) as any

export const deleteHomework = (id: number): Promise<any> =>
  request.delete(`/homework/${id}`) as any

/** 我的作业：服务端强制过滤本人班级；返回分页对象 { records, total, ... } */
export const getMyHomework = (params?: any): Promise<PageResult<HomeworkVO>> =>
  request.get('/homework/my', { params }) as any

/** 学生提交作业（同一作业覆盖写） */
export const submitHomework = (data: {
  assignmentId: number
  content: string
  attachments: string[]
}): Promise<any> => request.post('/homework/submit', data) as any

/** 教师批改：score 0-100，服务端算 k12GradeOf */
export const gradeSubmission = (submissionId: number, data: { score: number; comment?: string }): Promise<any> =>
  request.put(`/homework/grade/${submissionId}`, data) as any

/** 某作业的全部提交：返回分页对象 { records, total, ... } */
export const getSubmissions = (assignmentId: number): Promise<PageResult<SubmissionVO>> =>
  request.get('/homework/submissions', { params: { assignmentId } }) as any

/** 作业统计 + 双减时长汇总 */
export const getHomeworkStats = (params?: any): Promise<HomeworkStatsVO> =>
  request.get('/homework/stats', { params }) as any

/** 双减时长阈值配置：{ defaultMinutes, updateTime? } */
export const getHomeworkConfig = (): Promise<{ defaultMinutes: number; updateTime?: string }> =>
  request.get('/homework/config') as any

export const saveHomeworkConfig = (data: { defaultMinutes: number }): Promise<{ defaultMinutes: number; updateTime?: string }> =>
  request.put('/homework/config', data) as any
