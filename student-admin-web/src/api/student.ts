import request from '@/utils/request'
import type { StudentImportRow } from '@/utils/student-import'

/** 逐行失败原因 */
export interface StudentImportFailure {
  row: number
  name: string
  reason: string
}

/** 批量导入结果（对应后端 ok() 解包后的 data） */
export interface StudentImportResultVO {
  total: number
  successCount: number
  failCount: number
  dryRun: boolean
  failures: StudentImportFailure[]
  rows: Array<{ row: number; id?: number; username: string; studentNo: string; realName: string }>
}

/** 提交一批导入行（最多 200 行/批；权威校验在云函数） */
export const batchImportStudents = (
  rows: StudentImportRow[],
  dryRun = false,
): Promise<StudentImportResultVO> => {
  const payload = rows.map((r) => ({
    row: r.row,
    username: r.username,
    password: r.password,
    realName: r.realName,
    studentNo: r.studentNo,
    className: r.className,
    classId: r.classId,
    gender: r.gender,
    phone: r.phone,
    email: r.email,
    enrollmentYear: r.enrollmentYear,
  }))
  return request.post('/user/student/batch-import', { rows: payload, dryRun }) as any
}
