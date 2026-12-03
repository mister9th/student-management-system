/**
 * 学生批量导入：Excel / CSV 解析与前端校验
 * ------------------------------------------------------------------
 * 只负责「把文件变成结构化行 + 体验性校验」；真正的权威校验、去重和写入
 * 在云函数 api/user/student/batch-import.js 中完成（客户端校验可被绕过）。
 *
 * 支持 .xlsx / .xls / .csv / .txt，UTF-8（含 BOM）。
 */
import { checkPasswordStrength } from '@/utils/password'

export interface StudentImportRow {
  row: number
  username: string
  password: string
  realName: string
  studentNo: string
  className: string
  classId: number | null
  gender: number | null
  phone: string
  email: string
  enrollmentYear: number | null
  /** 前端校验发现的问题；有值时该行不会提交 */
  issue?: string
}

export interface StudentImportParseResult {
  fileName: string
  rows: StudentImportRow[]
  /** 文件级别错误（表头缺列、格式不支持等） */
  error?: string
}

/** 表头别名 → 标准字段 */
const HEADER_ALIASES: Record<string, keyof Omit<StudentImportRow, 'row' | 'classId' | 'issue'>> = {
  '姓名': 'realName', '学生姓名': 'realName', '名字': 'realName', 'realname': 'realName', 'name': 'realName',
  '学号': 'studentNo', 'studentno': 'studentNo',
  '登录账号': 'username', '用户名': 'username', '账号': 'username', 'username': 'username',
  '密码': 'password', '初始密码': 'password', '登录密码': 'password', 'password': 'password',
  '班级': 'className', '班级名称': 'className', 'class': 'className', 'classname': 'className',
  '性别': 'gender', 'gender': 'gender',
  '手机号': 'phone', '手机': 'phone', '联系电话': 'phone', 'phone': 'phone',
  '邮箱': 'email', '电子邮箱': 'email', 'email': 'email',
  '入学年份': 'enrollmentYear', 'enrollmentyear': 'enrollmentYear', '入学年度': 'enrollmentYear',
}

const REQUIRED_HEADERS = ['realName', 'studentNo', 'className'] as const

/** 归一化表头：去空白/下划线/括号，转小写 */
const normalizeHeader = (h: string) => String(h ?? '').replace(/[\s_\-_*（）()：:]/g, '').trim().toLowerCase()

/** 表格读取结果（学生/教师导入共用） */
export interface TableMatrixResult {
  fileName: string
  matrix: any[][]
  error?: string
}

/**
 * 读取 CSV / Excel 为二维数组（表头 + 数据行）。
 * 学生与教师批量导入共用；Excel 解析库按需动态加载。
 */
export async function readTableMatrix(file: File): Promise<TableMatrixResult> {
  const fileName = file.name || '未命名文件'
  try {
    const lower = fileName.toLowerCase()
    const isCsv = /\.(csv|txt)$/.test(lower)
    const isExcel = /\.(xlsx|xls)$/.test(lower)
    if (!isCsv && !isExcel) return { fileName, matrix: [], error: '仅支持 .xlsx / .xls / .csv / .txt 文件' }

    let matrix: any[][] = []
    if (isCsv) {
      matrix = parseCsv(await file.text())
    } else {
      // 按需加载：只有选择 .xlsx/.xls 时才下载，避免拖慢列表页
      const XLSX = await import('xlsx')
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
      const ws = wb.Sheets[wb.SheetNames[0]]
      if (!ws) return { fileName, matrix: [], error: 'Excel 文件中没有可读取的工作表' }
      matrix = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '', raw: false })
    }
    if (matrix.length < 2) return { fileName, matrix: [], error: '文件中没有数据行（第一行须为表头）' }
    return { fileName, matrix }
  } catch (e: any) {
    return { fileName, matrix: [], error: `文件解析失败：${e?.message || '文件格式不正确'}` }
  }
}

/** 简单 CSV 解析器：支持引号包裹、引号内逗号、CRLF、UTF-8 BOM */
export function parseCsv(text: string): string[][] {
  const src = String(text || '').replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++ }
        else inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field); field = ''
    } else if (ch === '\n') {
      row.push(field); rows.push(row); row = []; field = ''
    } else if (ch !== '\r') {
      field += ch
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row) }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''))
}

/** 从任意单元格值取文本（Excel 数字/日期统一转字符串） */
const cellText = (v: any): string => (v === undefined || v === null ? '' : String(v).trim())

/** 性别文字 → 数值；无法识别返回 null */
function parseGender(v: any): number | null {
  const s = cellText(v)
  if (!s) return 0 // 留空按「未知」处理，与后端 0/1/2 口径一致
  if (/^(男|1|m|male)$/i.test(s)) return 1
  if (/^(女|2|f|female)$/i.test(s)) return 2
  if (/^(未知|0|保密|u|unknown)$/i.test(s)) return 0
  return null
}

const parseYear = (v: any): number | null => {
  const s = cellText(v)
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? Math.trunc(n) : null
}

/** 用班级名称解析 classId：先精确，再忽略括号中的学段/年级后缀 */
function resolveClassId(className: string, classMap: Map<string, number>): number | null {
  const name = cellText(className)
  if (!name) return null
  if (classMap.has(name)) return classMap.get(name) ?? null
  const base = name.split(/[（(]/)[0].trim()
  return classMap.get(base) ?? null
}

/**
 * 与后端同口径的前端校验（只做体验优化，不作为授权依据）
 */
export function validateStudentImportRow(row: StudentImportRow): string | undefined {
  if (!row.username) return '登录账号不能为空'
  if (!row.studentNo) return '学号不能为空'
  if (!/^\d{8,12}$/.test(row.studentNo)) return '学号须为 8-12 位数字'
  if (!row.realName) return '姓名不能为空'
  if (Array.from(row.realName).length < 2 || Array.from(row.realName).length > 20) return '姓名长度须为 2-20 个字符'
  const pwdErr = checkPasswordStrength(row.password)
  if (pwdErr) return `密码：${pwdErr}`
  if (row.classId === null || row.classId === undefined) return `班级不存在：${row.className || '未填写'}`
  if (row.gender === null || ![0, 1, 2].includes(row.gender)) return '性别只能是 男 / 女 / 未知'
  if (row.enrollmentYear === null || row.enrollmentYear < 2000 || row.enrollmentYear > 2030) return '入学年份须为 2000-2030'
  if (row.phone && !/^1[3-9]\d{9}$/.test(row.phone)) return '手机号格式不正确'
  if (row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) return '邮箱格式不正确'
  return undefined
}

/**
 * 解析文件为导入行。
 * @param file 用户选择的文件
 * @param classMap 班级名称 → classId 映射（来自 /class/page）
 * @param autoPassword 密码列留空时是否按 `DeYu@学号` 自动生成初始密码
 */
export async function parseStudentFile(
  file: File,
  classMap: Map<string, number>,
  autoPassword = true,
): Promise<StudentImportParseResult> {
  const table = await readTableMatrix(file)
  const fileName = table.fileName
  try {
    if (table.error) return { fileName, rows: [], error: table.error }
    const matrix = table.matrix

    // 表头映射
    const header = matrix[0].map((h) => normalizeHeader(cellText(h)))
    const fieldOf = header.map((h) => HEADER_ALIASES[h] || null)
    const missing = REQUIRED_HEADERS.filter((f) => !fieldOf.includes(f))
    if (missing.length) {
      const labels = missing.map((f) => ({ realName: '姓名', studentNo: '学号', className: '班级' }[f] || f))
      return { fileName, rows: [], error: `表头缺少必填列：${labels.join('、')}` }
    }

    const rows: StudentImportRow[] = []
    for (let i = 1; i < matrix.length; i++) {
      const cells = matrix[i]
      const get = (field: string) => {
        const idx = fieldOf.indexOf(field as any)
        return idx >= 0 ? cellText(cells[idx]) : ''
      }
      const studentNo = get('studentNo')
      const row: StudentImportRow = {
        row: i + 1, // Excel 行号：表头第 1 行
        username: get('username') || studentNo, // 未填登录账号时用学号
        password: get('password'),
        realName: get('realName'),
        studentNo,
        className: get('className'),
        classId: resolveClassId(get('className'), classMap),
        gender: parseGender(get('gender')),
        phone: get('phone'),
        email: get('email'),
        enrollmentYear: parseYear(get('enrollmentYear')),
      }
      // 密码留空时自动生成（结果中回显一次，供管理员分发）
      if (!row.password && autoPassword && studentNo) row.password = `DeYu@${studentNo}`
      row.issue = validateStudentImportRow(row)
      rows.push(row)
    }
    return { fileName, rows }
  } catch (e: any) {
    return { fileName, rows: [], error: `文件解析失败：${e?.message || '文件格式不正确'}` }
  }
}

/** 下载 CSV 模板（带 BOM，Excel 直接打开不乱码） */
export function downloadStudentImportTemplate(classNames: string[] = []): void {
  const header = '姓名,学号,登录账号,密码,班级,性别,手机号,邮箱,入学年份'
  const sample = [
    '张三丰,20260001,stu_zs001,DeYu@20260001,三年级(1)班,男,13800010001,stu001@deyu.edu.cn,2026',
    '李欣怡,20260002,stu_lxy002,DeYu@20260002,初一(1)班,女,13800010002,stu002@deyu.edu.cn,2026',
  ]
  const classNote = classNames.length
    ? `# 可选班级：${classNames.join(' / ')}`
    : '# 班级须与系统中已有班级名称一致'
  const tips = [
    '# 列顺序可任意，表头名称须保留；登录账号留空时默认用学号',
    '# 密码留空时按 DeYu@学号 自动生成；密码至少 6 位且不能为纯数字',
    '# 性别：男 / 女 / 未知（留空按未知）',
    classNote,
  ]
  const csv = '\uFEFF' + [...tips, header, ...sample].join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '学生批量导入模板.csv'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
