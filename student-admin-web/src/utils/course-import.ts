/**
 * 科目批量导入：Excel / CSV 解析与前端校验
 * 复用 student-import.ts 的 readTableMatrix；权威校验在 api/course/batch-import.js。
 */
import { STAGES } from '@/utils/k12'
import { readTableMatrix } from '@/utils/student-import'

export interface CourseImportRow {
  row: number
  courseName: string
  stage: number | null
  gradeScope: string
  teacherName: string
  semester: string
  enabled: boolean
  status: number
  issue?: string
}

export interface CourseImportParseResult {
  fileName: string
  rows: CourseImportRow[]
  error?: string
}

const HEADER_ALIASES: Record<string, keyof Omit<CourseImportRow, 'row' | 'enabled' | 'status' | 'issue'>> = {
  '科目': 'courseName', '科目名称': 'courseName', '课程': 'courseName', '名称': 'courseName', 'coursename': 'courseName',
  '学段': 'stage', 'stage': 'stage',
  '年级范围': 'gradeScope', 'gradeScope': 'gradeScope',
  '关联教师': 'teacherName', '教师': 'teacherName', 'teacherName': 'teacherName',
  '学期': 'semester', 'semester': 'semester',
}
const ENABLED_ALIASES = ['启用', '是否启用', 'enabled']
const STATUS_ALIASES = ['进度', '状态', 'status']

const normalizeHeader = (h: string) => String(h ?? '').replace(/[\s_\-_*（）()：:]/g, '').trim().toLowerCase()
const cellText = (v: any): string => (v === undefined || v === null ? '' : String(v).trim())
const gradeScopeOf = (stage: number) => (stage === 1 ? '1-6年级' : stage === 2 ? '7-9年级' : '10-12年级')

function parseStage(v: any): number | null {
  const s = cellText(v)
  if (!s) return null
  const n = Number(s)
  if (Number.isInteger(n) && [1, 2, 3].includes(n)) return n
  const found = STAGES.find((x) => x.label === s || s.includes(x.label))
  return found ? found.value : null
}

function parseEnabled(v: any): boolean {
  const s = cellText(v)
  if (!s) return true
  return !/^(否|0|false|停用|禁用|n|no)$/i.test(s)
}

function parseStatus(v: any): number {
  const s = cellText(v)
  const n = Number(s)
  if (Number.isInteger(n) && [0, 1, 2].includes(n)) return n
  if (/进行|开课/.test(s)) return 1
  if (/结课|结束|完成/.test(s)) return 2
  return 0
}

export function validateCourseImportRow(row: CourseImportRow): string | undefined {
  if (!row.courseName) return '科目名称不能为空'
  if (!row.stage || ![1, 2, 3].includes(row.stage)) return '学段须为 小学 / 初中 / 高中（或 1/2/3）'
  return undefined
}

export async function parseCourseFile(file: File): Promise<CourseImportParseResult> {
  const table = await readTableMatrix(file)
  const fileName = table.fileName
  try {
    if (table.error) return { fileName, rows: [], error: table.error }
    const matrix = table.matrix
    const header = matrix[0].map((h) => normalizeHeader(cellText(h)))
    const fieldOf = header.map((h) => HEADER_ALIASES[h] || null)
    const enabledIdx = header.findIndex((h) => ENABLED_ALIASES.includes(h))
    const statusIdx = header.findIndex((h) => STATUS_ALIASES.includes(h))
    if (!fieldOf.includes('courseName') || !fieldOf.includes('stage')) {
      return { fileName, rows: [], error: '表头缺少必填列：科目名称、学段' }
    }

    const rows: CourseImportRow[] = []
    for (let i = 1; i < matrix.length; i++) {
      const cells = matrix[i]
      const get = (field: string) => {
        const idx = fieldOf.indexOf(field as any)
        return idx >= 0 ? cellText(cells[idx]) : ''
      }
      const stage = parseStage(get('stage'))
      const row: CourseImportRow = {
        row: i + 1,
        courseName: get('courseName'),
        stage,
        gradeScope: get('gradeScope') || (stage ? gradeScopeOf(stage) : ''),
        teacherName: get('teacherName'),
        semester: get('semester'),
        enabled: enabledIdx >= 0 ? parseEnabled(cells[enabledIdx]) : true,
        status: statusIdx >= 0 ? parseStatus(cells[statusIdx]) : 0,
      }
      row.issue = validateCourseImportRow(row)
      rows.push(row)
    }
    return { fileName, rows }
  } catch (e: any) {
    return { fileName, rows: [], error: `文件解析失败：${e?.message || '文件格式不正确'}` }
  }
}

export function downloadCourseImportTemplate(): void {
  const header = '科目名称,学段,年级范围,关联教师,学期,启用,进度'
  const samples = [
    '语文,小学,1-6年级,张伟,2026-2027-1,是,进行中',
    '物理,初中,7-9年级,李娜,2026-2027-1,是,未开始',
  ]
  const tips = [
    '# 表头必填：科目名称、学段；学段可填 小学/初中/高中 或 1/2/3',
    '# 年级范围留空时按学段自动填写；关联教师填系统中已有教师姓名（精确匹配，可留空）',
    '# 启用：是/否；进度：未开始/进行中/已结课',
  ]
  const csv = '\uFEFF' + [...tips, header, ...samples].join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '科目批量导入模板.csv'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
