import { useAuthStore } from '@/store/auth'

/**
 * 统一权限码表（单一真相源的前端引用入口）。
 * 按模块分组，覆盖当前所有在用权限码；业务代码统一引用此处常量，
 * 避免权限码字符串散落各处导致前后端口径分叉。
 */
export const PERMISSIONS = {
  // 系统 / 超级权限
  SUPER: '*:*',
  PERMISSION_MANAGE: 'permission:manage',
  SYSTEM_CONFIG: 'system:config',
  FILE_LIST: 'file:list',

  // 工作台
  DASHBOARD: 'dashboard',
  DASHBOARD_SCREEN: 'dashboard:screen',

  // 学生管理
  STUDENT_LIST: 'student:list',
  STUDENT_ADD: 'student:add',
  STUDENT_EDIT: 'student:edit',
  STUDENT_DELETE: 'student:delete',

  // 教师管理
  TEACHER_LIST: 'teacher:list',
  TEACHER_ADD: 'teacher:add',
  TEACHER_EDIT: 'teacher:edit',
  TEACHER_DELETE: 'teacher:delete',

  // 班级管理
  CLASS_LIST: 'class:list',
  CLASS_ADD: 'class:add',
  CLASS_EDIT: 'class:edit',
  CLASS_DELETE: 'class:delete',

  // 课程管理
  COURSE_LIST: 'course:list',
  COURSE_ADD: 'course:add',
  COURSE_EDIT: 'course:edit',
  COURSE_DELETE: 'course:delete',

  // 考试管理
  EXAM_LIST: 'exam:list',
  EXAM_ADD: 'exam:add',
  EXAM_EDIT: 'exam:edit',
  EXAM_DELETE: 'exam:delete',

  // 成绩管理
  SCORE_LIST: 'score:list',
  SCORE_ADD: 'score:add',
  SCORE_EDIT: 'score:edit',
  SCORE_DELETE: 'score:delete',
  SCORE_RANKING: 'score:ranking',

  // 德育记录
  MORAL_LIST: 'moral:list',
  MORAL_ADD: 'moral:add',
  MORAL_EDIT: 'moral:edit',
  MORAL_DELETE: 'moral:delete',
  MORAL_APPROVE: 'moral:approve',

  // 小组管理
  GROUP_LIST: 'group:list',
  GROUP_ADD: 'group:add',
  GROUP_EDIT: 'group:edit',
  GROUP_DELETE: 'group:delete',

  // 班级检查
  INSPECTION_LIST: 'inspection:list',
  INSPECTION_ADD: 'inspection:add',
  INSPECTION_EDIT: 'inspection:edit',
  INSPECTION_DELETE: 'inspection:delete',

  // 流动红旗
  REDFLAG_LIST: 'redflag:list',
  REDFLAG_ADD: 'redflag:add',
  REDFLAG_EDIT: 'redflag:edit',

  // 年段工作
  GRADE_LIST: 'grade:list',
  GRADE_ADD: 'grade:add',
  GRADE_EDIT: 'grade:edit',

  // 五育综评
  FIVEEDU_LIST: 'fiveedu:list',
  FIVEEDU_ADD: 'fiveedu:add',
  FIVEEDU_EDIT: 'fiveedu:edit',

  // 作业管理
  HOMEWORK_LIST: 'homework:list',
  HOMEWORK_ADD: 'homework:add',
  HOMEWORK_EDIT: 'homework:edit',
  HOMEWORK_DELETE: 'homework:delete',
  HOMEWORK_GRADE: 'homework:grade',
  HOMEWORK_SUBMIT: 'homework:submit',

  // 选科走班
  SELECTION_LIST: 'selection:list',
  SELECTION_ADD: 'selection:add',
  SELECTION_EDIT: 'selection:edit',
  ASSIGN_SCORE: 'assign-score',

  // 课表管理
  TIMETABLE_LIST: 'timetable:list',
  TIMETABLE_ADD: 'timetable:add',
  TIMETABLE_EDIT: 'timetable:edit',
  TIMETABLE_DELETE: 'timetable:delete',

  // 消息 / 公告
  MESSAGE_LIST: 'message:list',
  NOTICE: 'notice',

  // AI 智能中心
  AI: 'ai',
  AI_CHAT: 'ai:chat',
  TERMCOMMENT_LIST: 'termcomment:list',
  TERMCOMMENT_ADD: 'termcomment:add',
  TERMCOMMENT_EDIT: 'termcomment:edit',
} as const

/** 全部权限码（值集合），供权限树/调试使用 */
export const ALL_PERMISSION_CODES: string[] = Object.values(PERMISSIONS)

/**
 * 统一前端鉴权 composable。
 * 内部统一委托 authStore.hasPermission，避免在组件里重复判定逻辑。
 */
export const usePermission = () => {
  const authStore = useAuthStore()
  const hasPerm = (code: string) => authStore.hasPermission(code)
  const hasAnyPerm = (codes: string[]) => codes.some((code) => authStore.hasPermission(code))
  const isAdmin = () => authStore.roles.includes('ROLE_ADMIN')
  return { hasPerm, hasAnyPerm, isAdmin }
}

/**
 * 便捷鉴权函数（非组件环境可用，如路由守卫 / 普通 TS 模块）。
 * 需在 pinia 已 install 后调用。
 */
export const hasPerm = (code: string) => useAuthStore().hasPermission(code)
