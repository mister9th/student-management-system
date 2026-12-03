export interface LoginDTO {
  username: string
  password: string
  captcha?: string
  captchaKey?: string
}

export interface LoginVO {
  token: string
  userId: number
  username: string
  realName: string
  avatar: string
  userType: number
  roles: string[]
  permissions: string[]
  menus: MenuVO[]
}

export interface UserInfoVO {
  id: number
  username: string
  realName: string
  email: string
  phone: string
  avatar: string
  gender: number
  userType: number
  roles: string[]
  permissions: string[]
}

export interface MenuVO {
  id: number
  name: string
  permission: string
  type: number
  path: string
  component: string
  icon: string
  sortOrder: number
  visible: number
  children: MenuVO[]
}

export interface PageResult<T> {
  total: number
  records: T[]
  page: number
  pageSize: number
  totalPages: number
}

export interface ClassVO {
  id: number
  className: string
  stage: number
  grade: number
  headTeacherId?: number
  headTeacherName: string
  studentCount: number
  maxStudent: number
  status: number
  enrollmentYear?: number
  createTime?: string
  updateTime?: string
  // ---- P3 选科走班（§2.5）：class 模型增量扩展，行政班为空 ----
  subjectCombo?: string
  isWalking?: number
  baseClassId?: number
}

export interface CourseVO {
  id: number
  courseName: string
  teacherId?: number
  teacherName: string
  stage: number
  gradeScope?: string
  semester?: string
  maxStudent?: number
  status: number
  /** 启用状态（独立于 status 课程进度；老数据缺省视为启用） */
  enabled?: boolean
  createTime?: string
  updateTime?: string
}

// ---- P4 新增：授课关系（§1.2）——某教师在某学期教某班的某科 ----
export interface TeachingVO {
  id: number
  subjectId: number
  subjectName: string
  classId: number
  className: string
  teacherId: number
  teacherName: string
  semester: string
  /** 1=在任 0=停用 */
  status: number
  /** 每周节数 1-10（P5 增量可选字段，默认 2） */
  weeklyPeriods?: number
  createTime?: string
  updateTime?: string
}

export interface StudentVO {
  id: number
  userId: number
  username: string
  realName: string
  studentNo: string
  classId: number
  className: string
  stage: number
  grade: number
  email: string
  phone: string
  gender: number
  avatar: string
  status: number
  enrollmentYear?: number
  createTime: string
}

export interface ScoreVO {
  id: number
  studentId: number
  studentName: string
  classId?: number
  className?: string
  subjectId: number
  subjectName: string
  examId?: number
  examName: string
  examType: number
  examDate: string
  semester?: string
  score: number
  gradeLevel: string
  teacherId?: number
  comment?: string
  createTime?: string
  updateTime?: string
}

export interface PredictionVO {
  studentId: number
  studentName: string
  courseId: number
  courseName: string
  predictedScore: number
  riskLevel: string
  riskReason: string
  confidence: number
  suggestion: string
  historyAvg: number
  attendanceRate: number
}

export interface RiskWarningVO {
  totalRisks: number
  highRiskCount: number
  mediumRiskCount: number
  lowRiskCount: number
  riskItems: RiskItem[]
}

export interface RiskItem {
  studentId: number
  studentName: string
  className: string
  riskType: string
  riskLevel: string
  description: string
  suggestion: string
}

export interface AnalysisVO {
  studentId: number
  studentName: string
  className: string
  avgScore: number
  courseCount: number
  attendanceRate: number
  analysis: string
  strengths: string
  weaknesses: string
  suggestion: string
}

export interface ScheduleVO {
  advice: string
  items: ScheduleItem[]
}

export interface ScheduleItem {
  courseName: string
  teacherName: string
  suggestedTime: string
  suggestedClassroom: string
  reason: string
  // ---- P5 新增：真实匹配结果（建议型，不落库） ----
  day?: number
  period?: number
  classId?: number
  className?: string
  tableId?: number
  subjectId?: number
  subjectName?: string
  teacherId?: number
  classroom?: string
}

// ---- P1 新增：考试管理（§1） ----
export interface ExamVO {
  id: number
  examName: string
  examType: number
  examDate: string
  semester: string
  stage: number
  gradeScope: number[]
  subjectScope: number[]
  status: number
  publishRank: number | null
  scoreCount?: number
  remark?: string
  createTime?: string
  updateTime?: string
}

// ---- P1 新增：五育综评（§3） ----
export interface FiveEduVO {
  id: number
  studentId: number
  studentName: string
  classId?: number
  className: string
  stage: number
  grade: number
  semester: string
  dimension: string
  level: number
  tags: string[]
  note?: string
  teacherId?: number
  teacherName?: string
  createTime?: string
  updateTime?: string
}

export interface FiveEduSummaryVO {
  studentId: number
  studentName?: string
  semester?: string
  fiveEdu: { de: number; zhi: number; ti: number; mei: number; lao: number }
  counts?: Record<string, number>
  dimensionCounts?: Record<string, number>
  recentTags?: string[]
  total?: number
}

// ---- P1 新增：学期评语（§6） ----
export interface TermCommentVO {
  id?: number
  studentId: number
  studentName: string
  classId?: number
  className?: string
  stage?: number
  grade?: number
  term: string
  content: string
  source: 'manual' | 'ai'
  teacherId?: number
  teacherName?: string
  aiDraft?: string
  createTime?: string
  updateTime?: string
}

// ---- P3 新增：作业管理（§1） ----
export interface HomeworkVO {
  id: number
  classId: number
  className: string
  subjectId: number
  subjectName: string
  teacherId?: number
  teacherName?: string
  title: string
  content: string
  /** 'YYYY-MM-DD HH:mm' */
  dueTime: string
  expectedMinutes: number
  attachments: string[]
  /** 1=发布 0=撤回 */
  status: number
  semester?: string
  submittedCount?: number
  totalStudents?: number
  /** 我的作业接口返回：该作业下本人提交记录（字段名兼容 submission / mySubmission） */
  submission?: SubmissionVO | null
  mySubmission?: SubmissionVO | null
  createTime?: string
  updateTime?: string
}

export interface SubmissionVO {
  id: number
  assignmentId: number
  studentId: number
  studentName: string
  classId?: number
  content: string
  attachments: string[]
  submitTime: string
  /** 1=迟交 */
  isLate: number
  status: 'submitted' | 'graded'
  score: number | null
  gradeLevel: string | null
  comment?: string
  gradedBy?: string
  gradedTime?: string
}

export interface HomeworkStatItem {
  id: number
  title?: string
  submittedCount: number
  totalStudents: number
  avgScore: number | null
  onTimeRate: number
  avgExpectedMinutes: number
  avgActualMinutes: number
}

export interface ClassHomeworkStat {
  classId: number
  className: string
  totalExpectedMinutes: number
  avgPerStudent: number
  exceeded: boolean
}

export interface HomeworkStatsVO {
  items?: HomeworkStatItem[]
  classes?: ClassHomeworkStat[]
  /** 双减时长阈值（分钟/天） */
  threshold?: number
}

// ---- P3 新增：选科走班（§2） ----
export interface IntentVO {
  id: number
  studentId: number
  studentName: string
  classId?: number
  className?: string
  grade: number
  semester: string
  primary: '物理' | '历史'
  secondary: string[]
  combo: string
  /** 1=已提交 0=已撤回 */
  status: number
  createTime?: string
  updateTime?: string
}

export interface ComboVO {
  combo: string
  count: number
}

export interface CombosResultVO {
  combos: ComboVO[]
  list?: ComboVO[]
  distribution?: ComboVO[]
  /** 年级学生总数 */
  totalStudents?: number
  /** 已提交人数 */
  submittedCount?: number
  /** 覆盖率（0-1 或 0-100，前端兼容） */
  coverageRate?: number
  coverage?: number
  grade?: number
  semester?: string
}

export interface AssignScoreItem {
  studentId: number
  studentName?: string
  rawScore: number
  /** 0=最高分，1=最低分 */
  rankPercent: number
  /** 非选考科目为 null（只展示原始分） */
  assignedScore: number | null
  level: string
}

export interface AssignScoreVO {
  subjectId: number
  subjectName: string
  /** false=语数英等文化课不赋分 */
  isElective?: boolean
  list: AssignScoreItem[]
}

// ---- P3 新增：课表管理（§3） ----
export interface TimetableVO {
  id: number
  classId: number
  className: string
  semester: string
  /** 行政 / 走班 */
  type: string
  subjectCombo?: string
  /** 1=发布 0=草稿 */
  status: number
  /** 单表覆盖全局默认：每周天数 3-7（缺省用全局设置） */
  days?: number
  /** 单表覆盖全局默认：每天节数 4-12（缺省用全局设置） */
  periods?: number
  /** GET /timetable/{id} 返回的整表 slot（按 day/period 排序） */
  slots?: SlotVO[]
  createTime?: string
  updateTime?: string
}

/** 课表全局默认设置（GET/PUT /timetable/settings） */
export interface TimetableSettingsVO {
  days: number
  periods: number
  dayNames?: string[]
  updateTime?: string
}

export interface SlotVO {
  id?: number
  tableId?: number
  /** 1-5（周一至周五） */
  day: number
  /** 1-8（第 1 至第 8 节） */
  period: number
  subjectId: number | null
  subjectName: string
  teacherId?: number | null
  teacherName?: string
  classroom?: string
  createTime?: string
  updateTime?: string
}

export interface ConflictVO {
  /** teacher=教师冲突 / classroom=教室冲突 / class=班级冲突 */
  type: string
  /** 冲突涉及的 slot（对象或 id，视后端返回） */
  slotA?: SlotVO | number | null
  slotB?: SlotVO | number | null
  day: number
  period: number
  message?: string
}

// ---- P8 新增：统一权限管理（§2.4） ----
/** 角色（GET /system/roles） */
export interface RoleVO {
  roleCode: string
  roleName: string
  userType: number
}

/** 权限树节点（前端 n-tree 使用）：key=权限码，label=中文说明，children=模块子项 */
export interface PermissionNodeVO {
  key: string
  label: string
  children?: PermissionNodeVO[]
}

/** 后端权限分组元数据（GET /system/permissions 的 groups 项） */
export interface PermissionGroupVO {
  group: string
  module: string
  label: string
  codes: string[]
}

/** 权限注册表目录（GET /system/permissions）：由分组 + 完整码表组成，前端据此构造 n-tree */
export interface PermissionCatalogVO {
  groups: PermissionGroupVO[]
  codes: string[]
  unusedCodes?: string[]
}

/** GET /system/permissions 的两种形态：分组目录（前端构造树）或直接树数组（后端直出） */
export type PermissionPayload = PermissionCatalogVO | PermissionNodeVO[]

/** 角色当前权限码（GET /system/roles/{code}/permissions） */
export interface RolePermissionVO {
  roleCode: string
  permissionCodes: string[]
}

// ---- P9 新增：单用户单独授权（§4.2） ----
/** 系统用户（GET /system/users） */
export interface SystemUserVO {
  id?: number
  userId?: string | number
  username: string
  realName: string
  userType: number
  roles?: string[]
  roleCode?: string
  status?: number
  extraPermissions?: string[]
  deniedPermissions?: string[]
}

/** GET /system/users 查询参数 */
export interface SystemUserQuery {
  keyword?: string
  roleCode?: string
  page?: number
  pageSize?: number
}

/** 用户权限回显（GET /system/users/{id}/permissions） */
export interface UserPermissionVO {
  userId: string | number
  roleCodes: string[]
  /** 从角色继承的基线权限码（只读） */
  rolePermissions: string[]
  extraPermissions: string[]
  deniedPermissions: string[]
  effective: string[]
}

/** 用户授权保存载荷（PUT /system/users/{id}/permissions，精确覆盖） */
export interface UserPermissionPayload {
  extraPermissions: string[]
  deniedPermissions: string[]
}
