<script setup lang="ts">
import { computed, h } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useThemeStore } from '@/store/theme'
import { useAuthStore } from '@/store/auth'
import {
  NIcon,
  NLayout,
  NLayoutSider,
  NLayoutHeader,
  NLayoutContent,
  NMenu,
  NButton,
  NBreadcrumb,
  NDropdown,
  NSpace,
  NAvatar,
  NTooltip,
} from 'naive-ui'
import {
  GridOutline,
  BarChartOutline,
  PeopleOutline,
  PersonOutline,
  SchoolOutline,
  BookOutline,
  DocumentTextOutline,
  SparklesOutline,
  ChatbubblesOutline,
  NotificationsOutline,
  FolderOutline,
  SettingsOutline,
  MoonOutline,
  SunnyOutline,
  MenuOutline,
  LogOutOutline,
  PersonCircleOutline,
  SchoolSharp,
  FlagOutline,
  RocketOutline,
  CalendarOutline,
  TimeOutline,
} from '@vicons/ionicons5'

const router = useRouter()
const route = useRoute()
const themeStore = useThemeStore()
const authStore = useAuthStore()

const menuOptions = computed(() => [
  { label: '工作台', key: '/dashboard', icon: () => h(GridOutline), show: authStore.hasPermission('dashboard') },
  { label: '数据大屏', key: '/dashboard/data-screen', icon: () => h(BarChartOutline), show: authStore.hasPermission('dashboard:screen') },
  // 学生角色虽被后端授予 student:list（历史遗留），但不应看到"学生管理"教师页
  { label: '学生管理', key: '/student', icon: () => h(PeopleOutline), show: authStore.hasPermission('student:list') && !isStudent.value },
  // 教师管理恢复为顶级叶子项
  { label: '教师管理', key: '/teacher', icon: () => h(PersonOutline), show: authStore.hasPermission('teacher:list') },
  { label: '班级管理', key: '/class', icon: () => h(SchoolOutline), show: authStore.hasPermission('class:list') },
  { label: '课程管理', key: '/course', icon: () => h(BookOutline), show: authStore.hasPermission('course:list') },
  { label: '考试管理', key: '/exam', icon: () => h(CalendarOutline), show: authStore.hasPermission('exam:list') },
  // P3 作业：教师/管理员的「我的作业」是「作业管理」下的二级菜单；学生无作业管理权限，
  // 单独把「我的作业」提升为一级入口。父项 key 用 homework-group 避免与叶子 /homework 重复导致高亮错乱。
  {
    label: '作业管理', key: 'homework-group', icon: () => h(DocumentTextOutline),
    show: authStore.hasPermission('homework:list') && !isStudent.value,
    children: [
      { label: '作业管理', key: '/homework', icon: () => h(DocumentTextOutline),
        show: authStore.hasPermission('homework:list') },
      { label: '我的作业', key: '/homework/mine', icon: () => h(DocumentTextOutline),
        show: authStore.hasPermission('homework:list') },
    ],
  },
  {
    label: '我的作业', key: '/homework/mine', icon: () => h(DocumentTextOutline),
    show: authStore.hasPermission('homework:list') && isStudent.value,
  },
  // P3 课表管理：顶级菜单 key 取路由 path；学生同样有 timetable:list（服务端只读本班）
  {
    label: '课表管理', key: '/timetable', icon: () => h(TimeOutline),
    show: authStore.hasPermission('timetable:list'),
  },
  { label: '成绩管理', key: '/score', icon: () => h(DocumentTextOutline), show: authStore.hasPermission('score:list') },
  // P3 选科走班：父项 key 用 selection-group（不能与子项 /selection 重复，否则选中态高亮会错乱）；
  // 子项按角色兜底：学生填意愿，教师看统计/赋分，管理员两者都可见便于验收。
  {
    label: '选科走班', key: 'selection-group', icon: () => h(BookOutline),
    show: ['selection:list', 'assign-score'].some(p => authStore.hasPermission(p)),
    children: [
      {
        label: '选科意愿', key: '/selection', icon: () => h(SparklesOutline),
        show: authStore.hasPermission('selection:list') && (isStudent.value || isAdmin.value),
      },
      {
        label: '组合统计', key: '/selection/combos', icon: () => h(BarChartOutline),
        show: authStore.hasPermission('selection:list') && !isStudent.value,
      },
      {
        label: '赋分管理', key: '/selection/assign-score', icon: () => h(DocumentTextOutline),
        show: authStore.hasPermission('assign-score'),
      },
    ],
  },
  {
    // 德育管理聚合为子菜单：德育记录 / 评分规则 / 小组管理 / 班级检查 / 流动红旗 / 五育综评。
    // 年段工作已提升为一级菜单（见下方），不再计入本分组的显隐并集。
    // 父项 key 用 moral-group（不能与子项 /moral 重复，否则选中态高亮会错乱）。
    label: '德育管理', key: 'moral-group', icon: () => h(SparklesOutline),
    show: ['moral:list', 'group:list', 'inspection:list', 'redflag:list', 'fiveedu:list'].some(p => authStore.hasPermission(p)),
    children: [
      { label: '德育记录', key: '/moral', icon: () => h(SparklesOutline), show: authStore.hasPermission('moral:list') },
      { label: '评分规则', key: '/moral/rules', icon: () => h(DocumentTextOutline), show: authStore.hasPermission('moral:list') },
      { label: '小组管理', key: '/moral/groups', icon: () => h(PeopleOutline), show: authStore.hasPermission('group:list') },
      { label: '班级检查', key: '/moral/inspections', icon: () => h(SchoolOutline), show: authStore.hasPermission('inspection:list') },
      { label: '流动红旗', key: '/moral/redflag', icon: () => h(FlagOutline), show: authStore.hasPermission('redflag:list') },
      { label: '五育综评', key: '/moral/fiveedu', icon: () => h(SparklesOutline), show: authStore.hasPermission('fiveedu:list') },
    ],
  },
  // 年段工作作为一级菜单，仍沿用 grade:list 权限；路由从 /moral/grade 迁到 /grade 并保留旧地址重定向
  { label: '年段工作', key: '/grade', icon: () => h(RocketOutline), show: authStore.hasPermission('grade:list') },
  {
    label: 'AI 智能中心', key: 'ai-group', icon: () => h(SparklesOutline),
    show: ['ai', 'ai:chat', 'termcomment:list'].some(p => authStore.hasPermission(p)),
    children: [
      { label: 'AI 对话', key: '/ai/chat', icon: () => h(ChatbubblesOutline), show: authStore.hasPermission('ai:chat') },
      { label: 'AI 分析', key: '/ai', icon: () => h(SparklesOutline) },
      { label: '学期评语', key: '/ai/term-comment', icon: () => h(DocumentTextOutline), show: authStore.hasPermission('termcomment:list') },
    ],
  },
  // 菜单权限码与后端端点实际守卫保持一致：公告端点用 notice，操作日志端点用 system:config
  { label: '公告管理', key: '/notice', icon: () => h(NotificationsOutline), show: authStore.hasPermission('notice') },
  { label: '操作日志', key: '/oper-log', icon: () => h(DocumentTextOutline), show: authStore.hasPermission('system:config') },
  { label: '消息通知', key: '/message', icon: () => h(NotificationsOutline), show: authStore.hasPermission('message:list') },
  { label: '文件管理', key: '/file', icon: () => h(FolderOutline), show: authStore.hasPermission('file:list') },
  // 权限管理为一级分组（父项不可点），下含两个二级功能：原「权限管理」（角色权限）与「用户授权」。
  // 位置移到系统设置上一行；父项 key 用 permission-group，不能与任一子项 path 重复，否则选中态高亮错乱。
  {
    label: '权限管理', key: 'permission-group', icon: () => h(SettingsOutline),
    show: authStore.hasPermission('permission:manage'),
    children: [
      { label: '权限管理', key: '/teacher/permission', icon: () => h(SettingsOutline),
        show: authStore.hasPermission('permission:manage') },
      { label: '用户授权', key: '/teacher/user-permission', icon: () => h(PersonCircleOutline),
        show: authStore.hasPermission('permission:manage') },
    ],
  },
  // 基础字典分组：年级名称等可配置字典，父项不可点
  {
    label: '基础字典', key: 'dictionary-group', icon: () => h(BookOutline),
    show: authStore.hasPermission('system:config'),
    children: [
      { label: '年级字典', key: '/system/grade-dictionary', icon: () => h(SchoolOutline),
        show: authStore.hasPermission('system:config') },
    ],
  },
  { label: '系统设置', key: '/system', icon: () => h(SettingsOutline), show: authStore.hasPermission('system:config') },
].map(m => m.children ? { ...m, children: m.children.filter(c => c.show !== false) } : m).filter(m => m.show !== false))

const userRole = computed(() => {
  const roles = authStore.userInfo?.roles
  if (!roles || roles.length === 0) return '用户'
  if (roles.includes('ROLE_ADMIN')) return '管理员'
  if (roles.includes('ROLE_GRADE_LEADER')) return '年级组长'
  if (roles.includes('ROLE_TEACHER')) return '教师'
  if (roles.includes('ROLE_STUDENT')) return '学生'
  return roles[0]
})

const isStudent = computed(() => authStore.roles.includes('ROLE_STUDENT'))
const isAdmin = computed(() => authStore.roles.includes('ROLE_ADMIN'))

const isDark = () => themeStore.darkMode

const itemStyle = (color: string) => ({
  display: 'flex', alignItems: 'center', gap: '10px',
  padding: '8px 12px', borderRadius: '8px',
  cursor: 'pointer', color, fontWeight: 500, fontSize: '14px',
  transition: 'all 0.15s',
})

const renderItem = (label: string, key: string, icon: any, color: string) => ({
  key,
  type: 'render' as const,
  render: () => h('div', {
    style: itemStyle(color),
    onClick: () => handleDropdownSelect(key),
    onMouseenter: (e: any) => { e.currentTarget.style.background = isDark() ? '#2a2a3e' : '#f0f0f0' },
    onMouseleave: (e: any) => { e.currentTarget.style.background = 'transparent' },
  }, [
    h('div', {
      style: {
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: '28px', height: '28px', borderRadius: '8px',
        background: isDark() ? '#2a2a3e' : (color === '#d03050' ? '#fff1f0' : '#f0f5ff'),
        fontSize: '16px', color,
      },
    }, [h(icon)]),
    h('span', null, label),
  ]),
})

const dropdownOptions = computed(() => [
  {
    key: 'header',
    type: 'render' as const,
    render: () => h('div', {
      style: {
        display: 'flex', alignItems: 'center', gap: '12px',
        padding: '12px 14px 14px', borderBottom: `1px solid ${isDark() ? '#333' : '#efefef'}`,
        minWidth: '200px',
      },
    }, [
      h(NAvatar, {
        round: true,
        size: 44,
        src: authStore.userInfo?.avatar,
        'fallback-src': `https://api.dicebear.com/7.x/avataaars/svg?seed=${authStore.userInfo?.username}`,
      }),
      h('div', { style: { lineHeight: 1.4 } }, [
        h('div', {
          style: { fontWeight: 600, fontSize: '15px', color: isDark() ? '#e0e0e0' : '#333' },
        }, authStore.userInfo?.realName || authStore.userInfo?.username),
        h('div', {
          style: { fontSize: '12px', opacity: 0.5, marginTop: '1px', color: isDark() ? '#aaa' : '#666' },
        }, userRole.value),
      ]),
    ]),
  },
  { type: 'divider' as const, key: 'd1', style: { margin: '4px 0' } },
  renderItem('个人信息', 'profile', PersonCircleOutline, '#2080f0'),
  { type: 'divider' as const, key: 'd2', style: { margin: '4px 0' } },
  renderItem('退出登录', 'logout', LogOutOutline, '#d03050'),
])

const handleMenuSelect = (key: string) => {
  router.push(key)
}

const handleDropdownSelect = (key: string) => {
  if (key === 'profile') {
    router.push('/profile')
  } else if (key === 'logout') {
    authStore.logout()
    router.push('/login')
  }
}

const breadcrumbItems = computed(() => {
  const path = route.path
  const items = [{ label: '首页', key: '/dashboard' }]
  if (path.includes('student')) items.push({ label: '学生管理', key: 'student' })
  else if (path === '/teacher' || path.includes('/teacher/')) {
    // 权限管理从教师管理独立出来：教师管理只保留自身；权限管理带二级「用户授权」
    if (path.includes('user-permission')) {
      items.push({ label: '权限管理', key: '/teacher/permission' })
      items.push({ label: '用户授权', key: path })
    } else if (path.includes('permission')) {
      items.push({ label: '权限管理', key: path })
    } else {
      items.push({ label: '教师管理', key: '/teacher' })
    }
  }
  else if (path.includes('class')) items.push({ label: '班级管理', key: 'class' })
  else if (path.includes('course')) items.push({ label: '课程管理', key: 'course' })
  else if (path.includes('exam')) items.push({ label: '考试管理', key: 'exam' })
  // 选科走班必须放在 score 分支之前：/selection/assign-score 含 'score' 子串，否则会被成绩管理抢先匹配
  else if (path.includes('selection')) {
    items.push({ label: '选科走班', key: 'selection' })
    if (path.includes('combos')) items.push({ label: '组合统计', key: path })
    else if (path.includes('assign-score')) items.push({ label: '赋分管理', key: path })
    else items.push({ label: '选科意愿', key: path })
  }
  else if (path.includes('score')) items.push({ label: '成绩管理', key: 'score' })
  else if (path.includes('homework')) {
    if (path.includes('mine')) items.push({ label: '我的作业', key: path })
    else items.push({ label: '作业管理', key: path })
  }
  else if (path.includes('timetable')) items.push({ label: '课表管理', key: path })
  // 年段工作已独立为一级菜单，面包屑不再挂到德育管理下
  else if (path === '/grade' || path === '/moral/grade') items.push({ label: '年段工作', key: '/grade' })
  else if (path.includes('moral')) {
    // 德育管理子菜单面包屑：父级 + 子页名（/moral 本身即德育记录页，无需二级）
    items.push({ label: '德育管理', key: 'moral' })
    const moralSub: Record<string, string> = {
      '/moral/rules': '评分规则',
      '/moral/groups': '小组管理',
      '/moral/inspections': '班级检查',
      '/moral/redflag': '流动红旗',
      '/moral/fiveedu': '五育综评',
    }
    if (moralSub[path]) items.push({ label: moralSub[path], key: path })
  }
  else if (path.includes('ai/chat')) items.push({ label: 'AI 对话', key: 'ai-chat' })
  else if (path.includes('ai/term-comment')) items.push({ label: '学期评语', key: 'ai-term-comment' })
  else if (path.includes('ai')) items.push({ label: 'AI 智能中心', key: 'ai' })
  else if (path.includes('notice')) items.push({ label: '公告管理', key: 'notice' })
  else if (path.includes('oper-log')) items.push({ label: '操作日志', key: 'oper-log' })
  else if (path.includes('message')) items.push({ label: '消息通知', key: 'message' })
  // profile 含 'file' 子串，必须放在 file 分支之前，否则个人中心被误判为文件管理
  else if (path.includes('profile')) items.push({ label: '个人中心', key: 'profile' })
  else if (path.includes('file')) items.push({ label: '文件管理', key: 'file' })
  else if (path.includes('grade-dictionary')) items.push({ label: '年级字典', key: 'grade-dictionary' })
  else if (path.includes('system')) items.push({ label: '系统设置', key: 'system' })
  else if (path.includes('data-screen')) items.push({ label: '数据大屏', key: 'data-screen' })
  return items
})
</script>

<template>
  <n-layout position="absolute" has-sider>
    <n-layout-sider
      :collapsed="themeStore.collapsed"
      collapse-mode="width"
      :collapsed-width="64"
      :width="176"
      :native-scrollbar="false"
      bordered
      :style="{ background: 'var(--n-color)' }"
    >
      <div class="flex items-center justify-center h-16 border-b border-gray-200/20">
        <n-icon size="28" color="#2080F0" v-if="!themeStore.collapsed">
          <school-sharp />
        </n-icon>
        <span v-if="!themeStore.collapsed" class="text-xl font-bold ml-2" style="color:#2080F0">智慧学生管理</span>
        <n-icon size="24" color="#2080F0" v-else>
          <school-sharp />
        </n-icon>
      </div>
      <n-menu
        :options="menuOptions"
        :collapsed="themeStore.collapsed"
        :collapsed-width="64"
        :collapsed-icon-size="22"
        :value="route.path"
        @update:value="handleMenuSelect"
      />
    </n-layout-sider>

    <n-layout>
      <n-layout-header bordered class="h-16 flex items-center justify-between px-4">
        <div class="flex items-center gap-3">
          <n-button tertiary circle @click="themeStore.toggleCollapsed">
            <template #icon><n-icon><menu-outline /></n-icon></template>
          </n-button>
          <n-breadcrumb>
            <n-breadcrumb-item v-for="item in breadcrumbItems" :key="item.key">
              {{ item.label }}
            </n-breadcrumb-item>
          </n-breadcrumb>
        </div>

        <n-space align="center" size="large">
          <n-tooltip trigger="hover">
            <template #trigger>
              <n-button tertiary circle @click="themeStore.toggleDark">
                <template #icon>
                  <n-icon><moon-outline v-if="!themeStore.darkMode" /><sunny-outline v-else /></n-icon>
                </template>
              </n-button>
            </template>
            {{ themeStore.darkMode ? '浅色模式' : '深色模式' }}
          </n-tooltip>

          <n-dropdown :options="dropdownOptions" @select="handleDropdownSelect" placement="bottom-end" trigger="click">
            <div class="flex items-center gap-2.5 cursor-pointer px-3 py-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-all duration-200 border border-transparent hover:border-gray-200 dark:hover:border-gray-600 group">
              <n-avatar
                :src="authStore.userInfo?.avatar"
                round
                size="small"
                :fallback-src="`https://api.dicebear.com/7.x/avataaars/svg?seed=${authStore.userInfo?.username}`"
                class="ring-2 ring-transparent group-hover:ring-blue-400 transition-all duration-200"
              />
              <div class="flex flex-col leading-tight">
                <span class="text-sm font-semibold">{{ authStore.userInfo?.realName || authStore.userInfo?.username }}</span>
                <span class="text-xs text-gray-400">{{ userRole }}</span>
              </div>
              <n-icon size="14" color="#999" class="ml-0.5 transition-transform duration-200 group-hover:rotate-180">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9" /></svg>
              </n-icon>
            </div>
          </n-dropdown>
        </n-space>
      </n-layout-header>

      <n-layout-content
        :native-scrollbar="false"
        class="p-6"
        :style="{ minHeight: 'calc(100vh - 64px)', background: themeStore.darkMode ? '#1a1a2e' : '#f5f7fa' }"
      >
        <router-view />
      </n-layout-content>
    </n-layout>
  </n-layout>
</template>
