<script setup lang="ts">
/**
 * 工作台 v2 整改
 *  P0：真实登录/活跃指标（后端已改为日志与业务数据驱动）
 *  P1：待我处理（待批改/待审批/未读）、风险分级、学期环比、口径标注
 *  P2：数据截至时间、错误态、视觉层级、欢迎语兜底、AI 预警下钻
 */
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/store/auth'
import { NCard, NGrid, NGi, NStatistic, NButton, NSpace, NTag, NIcon, NTimeline, NTimelineItem, NEmpty, NSpin, NAlert } from 'naive-ui'
import { useThemeStore } from '@/store/theme'
import { aiRiskWarning } from '@/api/ai'
import request from '@/utils/request'
import './workbench.tokens.css'
import type { RiskWarningVO } from '@/types/api'
import {
  PeopleOutline, PersonOutline, BookOutline, SchoolOutline, AnalyticsOutline,
  AlertCircleOutline, ListOutline, CheckmarkCircleOutline, TrendingUpOutline,
  RefreshOutline,
} from '@vicons/ionicons5'

const router = useRouter()
const authStore = useAuthStore()
const themeStore = useThemeStore()
const riskData = ref<RiskWarningVO | null>(null)
const riskError = ref(false)
const riskLoading = ref(false)

const stats = ref<any>({})
const statsError = ref(false)
const statsLoading = ref(false)
const activities = ref<any[]>([])
const activitiesError = ref(false)

const studentCount = computed(() => Number(stats.value.studentCount || 0))
const teacherCount = computed(() => Number(stats.value.teacherCount || 0))
const courseCount = computed(() => Number(stats.value.courseCount || 0))
const classCount = computed(() => Number(stats.value.classCount || 0))
const pendingTotal = computed(() =>
  Number(stats.value.pendingGrading || 0) + Number(stats.value.pendingMoral || 0) + Number(stats.value.unreadMessages || 0))
// 风险分级：正常 = 可见学生数 - 高 - 中（真实字段推导，非编造）
const riskNormalCount = computed(() => Math.max(0,
  studentCount.value - Number(stats.value.riskHigh || 0) - Number(stats.value.riskMedium || 0)))

const displayName = computed(() => authStore.userInfo?.realName || authStore.userInfo?.username || '用户')
const deltaClass = (v: number) => (v > 0 ? 'text-red-500' : v < 0 ? 'text-green-500' : 'text-gray-400')
const deltaText = (v: number, unit = '') => `${v > 0 ? '▲ +' : v < 0 ? '▼ ' : '— '}${v}${unit}`

const loadStats = async () => {
  statsLoading.value = true
  statsError.value = false
  try {
    stats.value = await request.get('/user/dashboard/stats') || {}
  } catch { statsError.value = true }
  finally { statsLoading.value = false }
}

const loadActivities = async () => {
  activitiesError.value = false
  try {
    activities.value = await request.get('/user/dashboard/activities') || []
  } catch { activitiesError.value = true }
}

const loadRisk = async () => {
  riskLoading.value = true
  try {
    riskData.value = await aiRiskWarning()
    riskError.value = false
  } catch { riskError.value = true }
  finally { riskLoading.value = false }
}

const reloadAll = async () => {
  await Promise.all([loadStats(), loadActivities(), loadRisk()])
}

onMounted(reloadAll)
</script>

<template>
  <div class="workbench">
    <!-- 欢迎区 + 时间/口径说明 -->
    <div class="mb-6 flex items-start justify-between flex-wrap gap-3">
      <div>
        <h2 class="text-2xl font-bold">{{ displayName }}，欢迎回来！</h2>
        <p class="text-gray-500 mt-1">
          今天是 {{ new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }) }}
          <span class="mx-2 opacity-50">·</span>
          数据截至：{{ stats.dataAsOf || '暂无成绩数据' }}
        </p>
      </div>
      <n-button size="small" quaternary :loading="statsLoading" @click="reloadAll">
        <template #icon><n-icon><refresh-outline /></n-icon></template>
        刷新
      </n-button>
    </div>

    <n-alert v-if="statsError" type="error" :bordered="false" class="mb-4">
      统计数据加载失败，当前显示可能为旧值。　<n-button size="tiny" quaternary @click="loadStats">重试</n-button>
    </n-alert>

    <!-- 主视觉 KPI：待办优先，其次基础计数 -->
    <n-grid :cols="4" :x-gap="16" :y-gap="16" class="mb-6">
      <n-gi>
        <n-card class="kpi-focus cursor-pointer transition-shadow" @click="router.push('/homework')">
          <div class="flex items-center justify-between">
            <div>
              <n-statistic title="待我处理" :value="pendingTotal" />
              <div class="flex items-center gap-2 mt-1">
                <span class="kpi-badge">需关注</span>
                <span class="text-xs text-gray-400">作业 {{ stats.pendingGrading || 0 }} · 德育 {{ stats.pendingMoral || 0 }} · 消息 {{ stats.unreadMessages || 0 }}</span>
              </div>
            </div>
            <n-icon size="36" color="#D03050"><alert-circle-outline /></n-icon>
          </div>
        </n-card>
      </n-gi>
      <n-gi>
        <n-card class="kpi-secondary cursor-pointer transition-shadow" @click="router.push('/student')">
          <div class="flex items-center justify-between">
            <div><n-statistic title="学生总数" :value="studentCount.toLocaleString()" /></div>
            <n-icon size="36" color="#2080F0"><people-outline /></n-icon>
          </div>
        </n-card>
      </n-gi>
      <n-gi>
        <n-card class="kpi-secondary cursor-pointer transition-shadow" @click="router.push('/teacher')">
          <div class="flex items-center justify-between">
            <div><n-statistic title="教师总数" :value="teacherCount.toLocaleString()" /></div>
            <n-icon size="36" color="#18A058"><person-outline /></n-icon>
          </div>
        </n-card>
      </n-gi>
      <n-gi>
        <n-card class="kpi-secondary cursor-pointer transition-shadow" @click="router.push('/class')">
          <div class="flex items-center justify-between">
            <div><n-statistic title="班级数量" :value="classCount.toLocaleString()" /></div>
            <n-icon size="36" color="#F0A020"><school-outline /></n-icon>
          </div>
        </n-card>
      </n-gi>
    </n-grid>

    <n-grid :cols="2" :x-gap="16">
      <n-gi>
        <!-- 真实活跃指标 + 环比 -->
        <n-card class="mb-4">
          <template #header>
            <div class="flex items-center gap-2">
              <n-icon size="20" color="#2080F0"><analytics-outline /></n-icon>
              <span class="font-semibold">运行概览</span>
              <span class="text-xs text-gray-400 ml-2">近 7 天 / 今日</span>
            </div>
          </template>
          <div class="grid grid-cols-2 gap-4">
            <div class="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 cursor-pointer" @click="router.push('/oper-log')">
              <div class="text-sm text-gray-500">今日登录</div>
              <div class="text-2xl font-bold text-blue-600">{{ Number(stats.todayLogins || 0).toLocaleString() }}</div>
              <div class="text-xs text-gray-400 mt-1">{{ stats.lastLoginTime ? `最近 ${stats.lastLoginTime}` : '暂无登录记录' }}</div>
            </div>
            <div class="bg-green-50 dark:bg-green-900/20 rounded-xl p-4">
              <div class="text-sm text-gray-500">活跃教师（7天）</div>
              <div class="text-2xl font-bold text-green-600">{{ Number(stats.activeTeachers || 0).toLocaleString() }}</div>
              <div class="text-xs text-gray-400 mt-1">共 {{ teacherCount }} 位教师</div>
            </div>
            <div class="bg-orange-50 dark:bg-orange-900/20 rounded-xl p-4">
              <div class="text-sm text-gray-500">活跃学生（7天）</div>
              <div class="text-2xl font-bold text-orange-600">{{ Number(stats.activeStudents || 0).toLocaleString() }}</div>
              <div class="text-xs text-gray-400 mt-1">有成绩或作业提交记录</div>
            </div>
            <div class="bg-red-50 dark:bg-red-900/20 rounded-xl p-4">
              <div class="text-sm text-gray-500">学业风险分级</div>
              <div class="flex items-baseline gap-3 mt-1">
                <span class="text-xl font-bold risk-high">高 {{ stats.riskHigh || 0 }}</span>
                <span class="text-xl font-bold risk-medium">中 {{ stats.riskMedium || 0 }}</span>
              </div>
              <div class="text-xs text-gray-400 mt-1">
                正常 <span class="risk-normal font-semibold">{{ riskNormalCount }}</span> · 共 {{ studentCount }} 人
              </div>
            </div>
          </div>
          <div v-if="stats.mom" class="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center gap-4 text-sm">
            <span class="text-gray-500">{{ stats.mom.fromSemester }} → {{ stats.mom.toSemester }}</span>
            <span :class="deltaClass(stats.mom.passRateDelta)">及格率 {{ deltaText(stats.mom.passRateDelta, 'pp') }}</span>
            <span :class="deltaClass(stats.mom.avgScoreDelta)">均分 {{ deltaText(stats.mom.avgScoreDelta, '分') }}</span>
          </div>
          <div v-else class="mt-4 pt-3 border-t border-gray-100 dark:border-gray-700 text-xs text-gray-400">
            暂无可对比学期
          </div>
        </n-card>

        <!-- AI 风险预警 -->
        <n-card v-if="riskLoading" class="mb-4">
          <template #header>
            <div class="flex items-center gap-2">
              <n-icon size="20" color="#D03050"><alert-circle-outline /></n-icon>
              <span class="font-semibold">AI 风险预警</span>
            </div>
          </template>
          <div class="flex items-center gap-3 py-4">
            <n-spin size="small" />
            <span class="text-gray-500">AI 正在分析学生数据，请稍候...</span>
          </div>
        </n-card>
        <n-card v-else-if="riskError" class="mb-4">
          <template #header>
            <div class="flex items-center gap-2">
              <n-icon size="20" color="#D03050"><alert-circle-outline /></n-icon>
              <span class="font-semibold">AI 风险预警</span>
            </div>
          </template>
          <n-empty description="AI 服务暂不可用，请检查 ai-service 是否已启动" />
        </n-card>
        <n-card v-else class="mb-4">
          <template #header>
            <div class="flex items-center gap-2">
              <n-icon size="20" color="#D03050"><alert-circle-outline /></n-icon>
              <span class="font-semibold">AI 风险预警</span>
              <n-tag v-if="riskData" size="small" :type="(riskData.highRiskCount || 0) > 0 ? 'error' : 'success'" class="ml-1">
                高 {{ riskData.highRiskCount || 0 }} · 中 {{ riskData.mediumRiskCount || 0 }} · 低 {{ riskData.lowRiskCount || 0 }}
              </n-tag>
            </div>
          </template>
          <template v-if="riskData && riskData.totalRisks > 0">
            <div v-for="item in riskData.riskItems.slice(0, 3)" :key="item.studentId"
              class="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-700 last:border-0 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800"
              @click="router.push(`/student?studentId=${item.studentId}`)">
              <div>
                <span class="font-medium">{{ item.studentName }}</span>
                <span class="text-sm text-gray-500 ml-2">{{ item.className }}</span>
              </div>
              <n-tag :type="item.riskLevel === 'high' ? 'error' : item.riskLevel === 'medium' ? 'warning' : 'info'" size="small">
                {{ item.riskType }}
              </n-tag>
            </div>
            <div class="text-xs text-gray-400 mt-2">点击学生可查看详情 · 共 {{ riskData.totalRisks }} 条</div>
          </template>
          <n-empty v-else description="暂无风险预警，所有学生学习情况良好" />
        </n-card>
      </n-gi>

      <n-gi>
        <n-card>
          <template #header>
            <div class="flex items-center gap-2">
              <n-icon size="20" color="#18A058"><list-outline /></n-icon>
              <span class="font-semibold">最近动态</span>
            </div>
          </template>
          <n-alert v-if="activitiesError" type="error" :bordered="false" class="mb-3">
            动态加载失败。　<n-button size="tiny" quaternary @click="loadActivities">重试</n-button>
          </n-alert>
          <n-timeline v-if="activities.length">
            <n-timeline-item v-for="act in activities" :key="act.content + act.time" :time="act.time" :type="act.type as any">
              {{ act.content }}
            </n-timeline-item>
          </n-timeline>
          <n-empty v-else-if="!activitiesError" description="暂无动态" />
        </n-card>
      </n-gi>
    </n-grid>
  </div>
</template>
