import request from '@/utils/request'

export const getMoralRules = (params: any) => request.get('/moral/rules', { params }) as any
export const createMoralRule = (data: any) => request.post('/moral/rules', data) as any
export const updateMoralRule = (id: number, data: any) => request.put(`/moral/rules/${id}`, data) as any
export const deleteMoralRule = (id: number) => request.delete(`/moral/rules/${id}`) as any

export const getMoralRecords = (params: any) => request.get('/moral/records', { params }) as any
export const createMoralRecord = (data: any) => request.post('/moral/records', data) as any
export const deleteMoralRecord = (id: number) => request.delete(`/moral/records/${id}`) as any
export const approveMoralRecord = (id: number, action: string) => request.post('/moral/records/approve', { id, action }) as any

// ---- 小组管理（groups） ----
export const getGroupSchemes = (params: any) => request.get('/moral/groups/schemes', { params }) as any
export const createGroupScheme = (data: any) => request.post('/moral/groups/schemes', data) as any
export const updateGroupScheme = (id: number, data: any) => request.put(`/moral/groups/schemes/${id}`, data) as any
export const deleteGroupScheme = (id: number) => request.delete(`/moral/groups/schemes/${id}`) as any
export const getGroupBoard = (params: any) => request.get('/moral/groups/board', { params }) as any
export const createGroup = (data: any) => request.post('/moral/groups/groups', data) as any
export const updateGroup = (id: number, data: any) => request.put(`/moral/groups/groups/${id}`, data) as any
export const deleteGroup = (id: number) => request.delete(`/moral/groups/groups/${id}`) as any
export const assignGroupMember = (data: any) => request.post('/moral/groups/members', data) as any
export const removeGroupMember = (studentId: number, schemeId: number) =>
  request.delete(`/moral/groups/members/${studentId}`, { params: { schemeId } }) as any

// ---- 班级检查（inspections） ----
export const getInspections = (params: any) => request.get('/moral/inspections', { params }) as any
export const createInspection = (data: any) => request.post('/moral/inspections', data) as any
export const updateInspection = (id: number, data: any) => request.put(`/moral/inspections/${id}`, data) as any
export const deleteInspection = (id: number) => request.delete(`/moral/inspections/${id}`) as any
export const getInspectionItems = (params: any) => request.get('/moral/inspections/items', { params }) as any
export const createInspectionItem = (data: any) => request.post('/moral/inspections/items', data) as any
export const updateInspectionItem = (id: number, data: any) => request.put(`/moral/inspections/items/${id}`, data) as any
export const deleteInspectionItem = (id: number) => request.delete(`/moral/inspections/items/${id}`) as any

// ---- 流动红旗（redflag） ----
export const getRedflagRankings = (params: any) => request.get('/moral/redflag/rankings', { params }) as any
export const getRedflagAwards = (params: any) => request.get('/moral/redflag/awards', { params }) as any
export const getRedflagScores = (params: any) => request.get('/moral/redflag/scores', { params }) as any
export const createRedflagScore = (data: any) => request.post('/moral/redflag/scores', data) as any
export const deleteRedflagScore = (id: number) => request.delete(`/moral/redflag/scores/${id}`) as any
export const getRedflagDimensions = () => request.get('/moral/redflag/dimensions') as any
export const createRedflagDimension = (data: any) => request.post('/moral/redflag/dimensions', data) as any
export const updateRedflagDimension = (id: number, data: any) => request.put(`/moral/redflag/dimensions/${id}`, data) as any
export const deleteRedflagDimension = (id: number) => request.delete(`/moral/redflag/dimensions/${id}`) as any
export const createRedflagRule = (data: any) => request.post('/moral/redflag/rules', data) as any
export const updateRedflagRule = (id: number, data: any) => request.put(`/moral/redflag/rules/${id}`, data) as any
export const deleteRedflagRule = (id: number) => request.delete(`/moral/redflag/rules/${id}`) as any
export const getRedflagSettings = () => request.get('/moral/redflag/settings') as any
export const saveRedflagSettings = (settings: { settingKey: string; settingValue: string }[]) =>
  request.post('/moral/redflag/settings', { settings }) as any
export const calculateRedflag = (data: any) => request.post('/moral/redflag/calculate', data) as any

// ---- 年段工作（grade） ----
export const getGradeGoals = (params: any) => request.get('/moral/grade/goals', { params }) as any
export const createGradeGoal = (data: any) => request.post('/moral/grade/goals', data) as any
export const updateGradeGoal = (id: number, data: any) => request.put(`/moral/grade/goals/${id}`, data) as any
export const deleteGradeGoal = (id: number) => request.delete(`/moral/grade/goals/${id}`) as any
export const getGradeSummaries = (params: any) => request.get('/moral/grade/summaries', { params }) as any
export const createGradeSummary = (data: any) => request.post('/moral/grade/summaries', data) as any
export const updateGradeSummary = (id: number, data: any) => request.put(`/moral/grade/summaries/${id}`, data) as any
export const deleteGradeSummary = (id: number) => request.delete(`/moral/grade/summaries/${id}`) as any
export const getGradePlans = (params: any) => request.get('/moral/grade/plans', { params }) as any
export const createGradePlan = (data: any) => request.post('/moral/grade/plans', data) as any
export const updateGradePlan = (id: number, data: any) => request.put(`/moral/grade/plans/${id}`, data) as any
export const deleteGradePlan = (id: number) => request.delete(`/moral/grade/plans/${id}`) as any

// ---- 五育综评（fiveedu） ----
export const getFiveEduPage = (params: any) => request.get('/moral/fiveedu/page', { params }) as any
export const getFiveEduSummary = (params: any) => request.get('/moral/fiveedu/summary', { params }) as any
export const createFiveEdu = (data: any) => request.post('/moral/fiveedu', data) as any
export const updateFiveEdu = (id: number, data: any) => request.put(`/moral/fiveedu/${id}`, data) as any
export const deleteFiveEdu = (id: number) => request.delete(`/moral/fiveedu/${id}`) as any
