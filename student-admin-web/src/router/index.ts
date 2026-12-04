import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/store/auth'

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/login/LoginPage.vue'),
    meta: { title: '登录', noAuth: true },
  },
  {
    path: '/',
    component: () => import('@/layouts/AdminLayout.vue'),
    redirect: '/dashboard',
    children: [
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('@/views/dashboard/Workbench.vue'),
        meta: { title: '工作台', icon: 'grid-outline' },
      },
      {
        path: 'dashboard/data-screen',
        name: 'DataScreen',
        component: () => import('@/views/dashboard/DataScreen.vue'),
        meta: { title: '数据大屏', icon: 'bar-chart-outline' },
      },
      {
        path: 'student',
        name: 'Student',
        component: () => import('@/views/student/StudentList.vue'),
        meta: { title: '学生管理', icon: 'people-outline', permission: 'student:list' },
      },
      {
        path: 'teacher',
        name: 'Teacher',
        component: () => import('@/views/teacher/TeacherList.vue'),
        meta: { title: '教师管理', icon: 'person-outline', permission: 'teacher:list' },
      },
      {
        path: 'teacher/permission',
        name: 'TeacherPermission',
        component: () => import('@/views/teacher/PermissionManage.vue'),
        meta: { title: '权限管理', icon: 'settings-outline', permission: 'permission:manage' },
      },
      {
        path: 'teacher/user-permission',
        name: 'TeacherUserPermission',
        component: () => import('@/views/teacher/UserPermissionManage.vue'),
        meta: { title: '用户授权', icon: 'person-circle-outline', permission: 'permission:manage' },
      },
      {
        path: 'class',
        name: 'Class',
        component: () => import('@/views/class/ClassList.vue'),
        meta: { title: '班级管理', icon: 'school-outline', permission: 'class:list' },
      },
      {
        path: 'subject',
        name: 'Subject',
        component: () => import('@/views/course/SubjectList.vue'),
        meta: { title: '科目管理', icon: 'book-outline', permission: 'course:list' },
      },
      {
        path: 'course',
        name: 'Course',
        component: () => import('@/views/course/CourseList.vue'),
        meta: { title: '课程管理', icon: 'book-outline', permission: 'course:list' },
      },
      {
        path: 'exam',
        name: 'Exam',
        component: () => import('@/views/exam/ExamList.vue'),
        meta: { title: '考试管理', icon: 'calendar-outline', permission: 'exam:list' },
      },
      {
        path: 'homework',
        name: 'Homework',
        component: () => import('@/views/homework/HomeworkList.vue'),
        meta: { title: '作业管理', icon: 'document-text-outline', permission: 'homework:list' },
      },
      {
        path: 'homework/mine',
        name: 'MyHomework',
        component: () => import('@/views/homework/MyHomework.vue'),
        meta: { title: '我的作业', icon: 'create-outline', permission: 'homework:list' },
      },
      {
        path: 'timetable',
        name: 'Timetable',
        component: () => import('@/views/timetable/Timetable.vue'),
        meta: { title: '课表管理', icon: 'calendar-outline', permission: 'timetable:list' },
      },
      {
        path: 'score',
        name: 'Score',
        component: () => import('@/views/score/ScoreList.vue'),
        meta: { title: '成绩管理', icon: 'document-text-outline', permission: 'score:list' },
      },
      {
        path: 'selection',
        name: 'SelectionIntent',
        component: () => import('@/views/selection/IntentForm.vue'),
        meta: { title: '选科意愿', icon: 'sparkles-outline', permission: 'selection:list' },
      },
      {
        path: 'selection/combos',
        name: 'SelectionCombos',
        component: () => import('@/views/selection/Combos.vue'),
        meta: { title: '组合统计', icon: 'bar-chart-outline', permission: 'selection:list' },
      },
      {
        path: 'selection/assign-score',
        name: 'AssignScore',
        component: () => import('@/views/selection/AssignScore.vue'),
        meta: { title: '赋分管理', icon: 'analytics-outline', permission: 'assign-score' },
      },
      {
        path: 'ai',
        name: 'AICenter',
        component: () => import('@/views/ai/AICenter.vue'),
        meta: { title: 'AI 智能中心', icon: 'sparkles-outline' },
      },
      {
        path: 'ai/chat',
        name: 'AIChat',
        component: () => import('@/views/ai/AIChat.vue'),
        meta: { title: 'AI 对话', icon: 'chatbubbles-outline' },
      },
      {
        path: 'ai/analysis',
        name: 'LearningAnalysis',
        component: () => import('@/views/ai/LearningAnalysis.vue'),
        meta: { title: 'AI 学习分析', icon: 'analytics-outline' },
      },
      {
        path: 'ai/predict',
        name: 'ScorePredict',
        component: () => import('@/views/ai/PredictPage.vue'),
        meta: { title: 'AI 成绩预测', icon: 'trending-up-outline' },
      },
      {
        path: 'ai/schedule',
        name: 'ScheduleAdvice',
        component: () => import('@/views/ai/ScheduleAdvice.vue'),
        meta: { title: 'AI 智能排课', icon: 'calendar-outline' },
      },
      {
        path: 'ai/comment',
        name: 'AiComment',
        component: () => import('@/views/ai/AiComment.vue'),
        meta: { title: 'AI 评语生成', icon: 'document-text-outline' },
      },
      {
        path: 'ai/term-comment',
        name: 'TermComment',
        component: () => import('@/views/ai/TermComment.vue'),
        meta: { title: '学期评语', icon: 'document-text-outline', permission: 'termcomment:list' },
      },
      {
        path: 'notice',
        name: 'Notice',
        component: () => import('@/views/notice/NoticeList.vue'),
        meta: { title: '公告管理', icon: 'megaphone-outline' },
      },
      {
        path: 'oper-log',
        name: 'OperLog',
        component: () => import('@/views/operlog/OperLogList.vue'),
        meta: { title: '操作日志', icon: 'document-text-outline' },
      },
      {
        path: 'message',
        name: 'Message',
        component: () => import('@/views/message/MessageList.vue'),
        meta: { title: '消息通知', icon: 'notifications-outline' },
      },
      {
        path: 'file',
        name: 'File',
        component: () => import('@/views/file/FileManager.vue'),
        meta: { title: '文件管理', icon: 'folder-outline' },
      },
      {
        path: 'profile',
        name: 'Profile',
        component: () => import('@/views/profile/ProfilePage.vue'),
        meta: { title: '个人中心', icon: 'person-outline' },
      },
      {
        path: 'moral',
        name: 'Moral',
        component: () => import('@/views/moral/MoralRecords.vue'),
        meta: { title: '德育管理', icon: 'sparkles-outline', permission: 'moral:list' },
      },
      {
        path: 'moral/rules',
        name: 'MoralRules',
        component: () => import('@/views/moral/MoralRules.vue'),
        meta: { title: '评分规则', permission: 'moral:list' },
      },
      {
        path: 'moral/groups',
        name: 'MoralGroups',
        component: () => import('@/views/moral/GroupManage.vue'),
        meta: { title: '小组管理', permission: 'group:list' },
      },
      {
        path: 'moral/inspections',
        name: 'MoralInspections',
        component: () => import('@/views/moral/ClassInspection.vue'),
        meta: { title: '班级检查', permission: 'inspection:list' },
      },
      {
        path: 'moral/redflag',
        name: 'MoralRedFlag',
        component: () => import('@/views/moral/RedFlag.vue'),
        meta: { title: '流动红旗', permission: 'redflag:list' },
      },
      {
        // 年段工作提升为一级菜单：新路径 /grade，旧路径 /moral/grade 重定向保持书签/历史链接可用
        path: 'grade',
        name: 'GradeWork',
        component: () => import('@/views/moral/GradeWork.vue'),
        meta: { title: '年段工作', permission: 'grade:list' },
      },
      {
        path: 'moral/grade',
        redirect: '/grade',
      },
      {
        path: 'moral/fiveedu',
        name: 'FiveEdu',
        component: () => import('@/views/moral/FiveEdu.vue'),
        meta: { title: '五育综评', permission: 'fiveedu:list' },
      },
      {
        path: 'system',
        name: 'System',
        component: () => import('@/views/system/SystemConfig.vue'),
        meta: { title: '系统设置', icon: 'settings-outline', permission: 'system:config' },
      },
      {
        path: 'system/grade-dictionary',
        name: 'GradeDictionary',
        component: () => import('@/views/system/GradeDictionary.vue'),
        meta: { title: '年级管理', icon: 'school-outline', permission: 'system:config' },
      },
    ],
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach((to, _from, next) => {
  const token = localStorage.getItem('token')
  if (to.meta.noAuth) {
    next()
  } else if (!token) {
    next('/login')
  } else {
    // UI 层权限兜底：统一委托 authStore.hasPermission（已含 ROLE_ADMIN / *:* 单点短路），
    // 消除此前在路由里独立解析 localStorage 的第二套判定逻辑。
    // 数据仍有后端 requirePermission 兜底；权限快照为空时放行（首次登录/刷新中），避免误拦。
    const perm = to.meta.permission as string | undefined
    if (perm) {
      const authStore = useAuthStore()
      const hasSnapshot = authStore.roles.length > 0 || authStore.permissions.length > 0
      if (hasSnapshot && !authStore.hasPermission(perm)) {
        next('/dashboard')
        return
      }
    }
    next()
  }
})

export default router
