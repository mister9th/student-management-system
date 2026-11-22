import request from '@/utils/request'

export const aiChat = async (message: string, sessionId?: string): Promise<any> => {
  return request.post('/ai/chat', { message, sessionId }) as any
}

export const aiPredict = async (studentId: number, courseId: number): Promise<any> => {
  return request.post('/ai/predict', { studentId, courseId }) as any
}

export const aiGenerateComment = async (studentId: number, commentType: string): Promise<any> => {
  return request.post('/ai/comment', { studentId, commentType }) as any
}

export const aiRiskWarning = async (studentId?: number, classId?: number): Promise<any> => {
  return request.post('/ai/risk-warning', { studentId, classId }) as any
}

export const getChatHistory = async (sessionId: string): Promise<any> => {
  return request.get(`/ai/history/${sessionId}`) as any
}

export const aiAnalysis = async (studentId: number): Promise<any> => {
  return request.post('/ai/analysis', { studentId }) as any
}

/** AI 排课建议（建议型，不落库）：{ grade?, semester?, classId? } */
export const aiSchedule = async (params?: { grade?: number | string; semester?: string; classId?: number }): Promise<any> => {
  return request.post('/ai/schedule', params || {}) as any
}

// ---- 学期评语（term-comment，§6.2） ----
export const getTermComment = async (studentId: number, term: string): Promise<any> => {
  return request.get('/ai/term-comment', { params: { studentId, term } }) as any
}

export const listTermComment = async (params: any): Promise<any> => {
  return request.get('/ai/term-comment/list', { params }) as any
}

export const saveTermComment = async (data: any, editing: boolean): Promise<any> => {
  // 覆盖写用 studentId/term 作为 key（§6.2，同生同学期只有一份）；新建走 POST。
  if (editing) {
    return request.put(`/ai/term-comment/${data.studentId}/${data.term}`, data) as any
  }
  return request.post('/ai/term-comment', data) as any
}

export const deleteTermComment = async (studentId: number, term: string): Promise<any> => {
  return request.delete(`/ai/term-comment/${studentId}/${term}`) as any
}
