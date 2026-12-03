import request from '@/utils/request'

/** 科目下拉：只返回启用且未删除的科目 */
export const listCourses = () => request.get('/course/list') as any

/** 科目管理页：分页列表（含停用科目） */
export const pageCourses = (params: any) => request.get('/course/page', { params }) as any

/** 所有科目的引用统计 */
export const getCourseRefs = () => request.get('/course/refs') as any

export const createCourse = (data: any) => request.post('/course', data) as any
export const updateCourse = (id: number, data: any) => request.put(`/course/${id}`, data) as any
export const deleteCourse = (id: number) => request.delete(`/course/${id}`) as any

/** 科目批量导入（三期） */
export const batchImportCourses = (rows: any[], dryRun = false) =>
  request.post('/course/batch-import', { rows, dryRun }) as any
