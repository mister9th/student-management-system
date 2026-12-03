import request from '@/utils/request'
import type { TeacherImportRow } from '@/utils/teacher-import'

export interface TeacherImportFailure {
  row: number
  name: string
  reason: string
}

export interface TeacherImportResultVO {
  total: number
  successCount: number
  failCount: number
  dryRun: boolean
  failures: TeacherImportFailure[]
  rows: Array<{ row: number; id?: number; username: string; teacherNo: string; realName: string }>
}

/** 提交一批教师导入行（最多 200 行/批；权威校验在云函数） */
export const batchImportTeachers = (
  rows: TeacherImportRow[],
  dryRun = false,
): Promise<TeacherImportResultVO> => {
  const payload = rows.map((r) => ({
    row: r.row,
    username: r.username,
    password: r.password,
    realName: r.realName,
    teacherNo: r.teacherNo,
    department: r.department,
    title: r.title,
    degree: r.degree,
    gender: r.gender,
    phone: r.phone,
    email: r.email,
    isGradeLeader: r.isGradeLeader,
    manageGrades: r.manageGrades,
  }))
  return request.post('/user/teacher/batch-import', { rows: payload, dryRun }) as any
}
