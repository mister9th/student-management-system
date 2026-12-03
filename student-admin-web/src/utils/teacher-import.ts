/**
 * 教师批量导入：Excel / CSV 解析与前端校验
 * ------------------------------------------------------------------
 * 与 student-import.ts 共用 readTableMatrix（CSV/Excel 读取）。
 * 只做体验性校验；权威校验、身份属性守卫与写入在云函数
 * api/user/teacher/batch-import.js 中完成。
 */
import { GRADE_NAMES } from '@/utils/k12'
import { checkPasswordStrength } from '@/utils/password'
import { readTableMatrix } from '@/utils/student-import'

export interface TeacherImportRow {
  row: number
  username: string
  password: string
  realName: string
  teacherNo: string
  department: string
  title: string
  degree: string
  gender: number | null
  phone: string
  email: string
  isGradeLeader: boolean
  manageGrades: number[]
  /** 前端校验发现的问题；有值时该行不会提交 */
  issue?: string
}

export interface TeacherImportParseResult {
  fileName: string
  rows: TeacherImportRow[]
  error?: string
}

const TITLES = ['教授', '副教授', '讲师', '助教']
const DEGREES = ['博士', '硕士', '本科']

/** 表头别名 → 标准字段 */
const HEADER_ALIASES: Record<string, keyof Omit<TeacherImportRow, 'row' | 'isGradeLeader' | 'manageGrades' | 'issue'>> = {
  '姓名': 'realName', '教师姓名': 'realName', '名字': 'realName', 'realname': 'realName', 'name': 'realName',
  '工号': 'teacherNo', '教师工号': 'teacherNo', 'teacherno': 'teacherNo',
  '登录账号': 'username', '用户名': 'username', '账号': 'username', 'username': 'username',
  '密码': 'password', '初始密码': 'password', '登录密码': 'password', 'password': 'password',
  '任教学科': 'department', '学科': 'department', 'department': 'department',
  '职称': 'title', 'title': 'title',
  '学历': 'degree', 'degree': 'degree',
  '性别': 'gender', 'gender': 'gender',
  '手机号': 'phone', '手机': 'phone', '联系电话': 'phone', 'phone': 'phone',
  '邮箱': 'email', '电子邮箱': 'email', 'email': 'email',
}
const LEADER_ALIASES = ['是否年级组长', '年级组长', '角色', 'isgradeleader']
const GRADES_ALIASES = ['管辖年级', '管理年级', 'managegrades']

const REQUIRED_HEADERS = ['realName', 'teacherNo', 'department', 'title', 'degree'] as const

const normalizeHeader = (h: string) => String(h ?? '').replace(/[\s_\-_*（）()：:]/g, '').trim().toLowerCase()
const cellText = (v: any): string => (v === undefined || v === null ? '' : String(v).trim())

function parseGender(v: any): number | null {
  const s = cellText(v)
  if (!s) return 0
  if (/^(男|1|m|male)$/i.test(s)) return 1
  if (/^(女|2|f|female)$/i.test(s)) return 2
  if (/^(未知|0|保密|u|unknown)$/i.test(s)) return 0
  return null
}

function parseLeader(v: any): boolean {
  const s = cellText(v)
  return /^(是|1|true|年级组长|组长|leader|yes|y)$/i.test(s)
}

/** 管辖年级：支持数字、中文年级名、逗号/顿号/空格分隔 */
function parseManageGrades(v: any): number[] {
  const s = cellText(v)
  if (!s) return []
  const gradeByName = new Map<number, string>()
  for (const [n, label] of Object.entries(GRADE_NAMES)) gradeByName.set(Number(n), label)
  const out: number[] = []
  for (const token of s.split(/[,，、;；|/\s]+/)) {
    const t = token.trim()
    if (!t) continue
    const n = Number(t)
    if (Number.isInteger(n) && n >= 1 && n <= 12) { out.push(n); continue }
    const found = [...gradeByName.entries()].find(([, label]) => label === t || label.replace('年级', '') === t)
    if (found) out.push(found[0])
  }
  return Array.from(new Set(out)).sort((a, b) => a - b)
}

/** 管辖年级同学段校验（与后端 checkManageGrades 口径一致） */
const stageOf = (g: number) => (g <= 6 ? 1 : g <= 9 ? 2 : 3)

/** 前端校验（只做体验优化，不作为授权依据） */
export function validateTeacherImportRow(row: TeacherImportRow, isAdmin: boolean): string | undefined {
  if (!row.teacherNo) return '工号不能为空'
  if (!/^T\d{4,10}$/.test(row.teacherNo)) return '工号格式为 T + 4-10 位数字'
  if (!row.username) return '登录账号不能为空'
  if (!row.realName) return '姓名不能为空'
  if (Array.from(row.realName).length < 2 || Array.from(row.realName).length > 20) return '姓名长度须为 2-20 个字符'
  const pwdErr = checkPasswordStrength(row.password)
  if (pwdErr) return `密码：${pwdErr}`
  if (!row.department) return '任教学科不能为空'
  if (!TITLES.includes(row.title)) return `职称只能是：${TITLES.join(' / ')}`
  if (!DEGREES.includes(row.degree)) return `学历只能是：${DEGREES.join(' / ')}`
  if (row.gender === null || ![0, 1, 2].includes(row.gender)) return '性别只能是 男 / 女 / 未知'
  if (row.phone && !/^1[3-9]\d{9}$/.test(row.phone)) return '手机号格式不正确'
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) return '邮箱格式不正确'
  if (!isAdmin && (row.isGradeLeader || row.manageGrades.length)) return '仅管理员可设置年级组长 / 管辖年级'
  if (isAdmin && row.isGradeLeader) {
    if (!row.manageGrades.length) return '年级组长须指定管辖年级'
    if (row.manageGrades.length > 3) return '管辖年级最多 3 个'
    if (new Set(row.manageGrades.map(stageOf)).size > 1) return '管辖年级不可跨学段（1-6 小学 / 7-9 初中 / 10-12 高中）'
  }
  return undefined
}

/**
 * 解析文件为教师导入行。
 * @param isAdmin 当前用户是否管理员（决定能否导入年级组长）
 * @param autoPassword 密码列留空时是否按 `DeYu@工号` 自动生成
 */
export async function parseTeacherFile(
  file: File,
  isAdmin: boolean,
  autoPassword = true,
): Promise<TeacherImportParseResult> {
  const table = await readTableMatrix(file)
  const fileName = table.fileName
  try {
    if (table.error) return { fileName, rows: [], error: table.error }
    const matrix = table.matrix

    const header = matrix[0].map((h) => normalizeHeader(cellText(h)))
    const fieldOf = header.map((h) => HEADER_ALIASES[h] || null)
    const leaderIdx = header.findIndex((h) => LEADER_ALIASES.includes(h))
    const gradesIdx = header.findIndex((h) => GRADES_ALIASES.includes(h))
    const missing = REQUIRED_HEADERS.filter((f) => !fieldOf.includes(f))
    if (missing.length) {
      const labels = missing.map((f) => ({
        realName: '姓名', teacherNo: '工号', department: '任教学科', title: '职称', degree: '学历',
      }[f] || f))
      return { fileName, rows: [], error: `表头缺少必填列：${labels.join('、')}` }
    }

    const rows: TeacherImportRow[] = []
    for (let i = 1; i < matrix.length; i++) {
      const cells = matrix[i]
      const get = (field: string) => {
        const idx = fieldOf.indexOf(field as any)
        return idx >= 0 ? cellText(cells[idx]) : ''
      }
      const teacherNo = get('teacherNo')
      const row: TeacherImportRow = {
        row: i + 1,
        username: get('username') || teacherNo,
        password: get('password'),
        realName: get('realName'),
        teacherNo,
        department: get('department'),
        title: get('title'),
        degree: get('degree'),
        gender: parseGender(get('gender')),
        phone: get('phone'),
        email: get('email'),
        isGradeLeader: leaderIdx >= 0 ? parseLeader(cells[leaderIdx]) : false,
        manageGrades: gradesIdx >= 0 ? parseManageGrades(cells[gradesIdx]) : [],
      }
      if (!row.password && autoPassword && teacherNo) row.password = `DeYu@${teacherNo}`
      row.issue = validateTeacherImportRow(row, isAdmin)
      rows.push(row)
    }
    return { fileName, rows }
  } catch (e: any) {
    return { fileName, rows: [], error: `文件解析失败：${e?.message || '文件格式不正确'}` }
  }
}

/** 下载 CSV 模板（带 BOM，Excel 直接打开不乱码） */
export function downloadTeacherImportTemplate(): void {
  const header = '姓名,工号,登录账号,密码,任教学科,职称,学历,性别,手机号,邮箱,是否年级组长,管辖年级'
  const samples = [
    '张三,T0001,teacher_zhang,DeYu@T0001,数学,讲师,硕士,男,13800001001,zhang@deyu.edu.cn,否,',
    '李娜,T0002,teacher_li,DeYu@T0002,语文,副教授,博士,女,13800001002,li@deyu.edu.cn,是,初一、初二',
  ]
  const tips = [
    '# 列顺序可任意，表头名称须保留；登录账号留空时默认用工号',
    '# 密码留空时按 DeYu@工号 自动生成；密码至少 6 位且不能为纯数字',
    '# 工号格式：T + 4-10 位数字；是否年级组长：是 / 否',
    '# 管辖年级仅管理员可填，支持 7,8 或 初一、初二；最多 3 个且不可跨学段',
  ]
  const csv = '\uFEFF' + [...tips, header, ...samples].join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '教师批量导入模板.csv'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
