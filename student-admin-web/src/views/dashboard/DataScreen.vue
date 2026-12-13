<script setup lang="ts">
/**
 * 数据大屏 v2（三批整改）
 *  第一批：四档成绩分布 / 待提高占比 / 口径标注
 *  第二批：考试、作业德育、班级走班、选科覆盖、学期环比
 *  第三批：时间说明、筛选下钻、空态与错误态、稳定性修复、视觉层级
 */
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { useConfigStore } from '@/store/config'
import { NAlert, NButton, NIcon, NSelect, NSpin, useMessage } from 'naive-ui'
import {
  SchoolSharp, AnalyticsOutline, BookOutline, TrendingUpOutline, WarningOutline,
  PeopleOutline, PersonOutline, LibraryOutline, CalendarOutline, RefreshOutline,
} from '@vicons/ionicons5'
import * as echarts from 'echarts'
import request from '@/utils/request'
import './dashboard.tokens.css'

/**
 * 大屏视觉 Token（与 dashboard.tokens.css 的 semantic 层同值）
 * ECharts 在 canvas 中绘制，读不到 CSS 变量，故此处保留同值常量作为单一真相源；
 * DOM 样式一律走 CSS token 类，ECharts 配置一律走本常量，不再散落硬编码。
 */
const TOKEN = {
  axisText: '#aaa',
  chartLabel: '#cbd5e1',
  primary: '#60A5FA',
  primarySolid: '#2080F0',
  primaryLight: '#4098F7',
  primaryFillTop: 'rgba(32,128,240,.3)',
  primaryFillBottom: 'rgba(32,128,240,0)',
  success: '#18A058',
  warning: '#F0A020',
  danger: '#D03050',
  white: '#fff',
}

const router = useRouter()
const configStore = useConfigStore()
const message = useMessage()

const SCORE_BANDS = ['优秀', '良好', '合格', '待提高']
const loading = ref(true)
const error = ref('')
const data = ref<any>({})
const charts = ref<Record<string, echarts.ECharts>>({})
let resizeTimer: ReturnType<typeof setTimeout>

// 筛选（第三批）
const filters = ref<{ semester: string; grade: number | null; classId: number | null }>({
  semester: '', grade: null, classId: null,
})
const semesterOptions = computed(() => (data.value.availableSemesters || [])
  .map((s: string) => ({ label: s, value: s })))
const gradeOptions = computed(() => (data.value.availableGrades || [])
  .map((g: number) => ({ label: `${g}年级`, value: g })))
const classOptions = computed(() => (data.value.availableClasses || [])
  .map((c: any) => ({ label: c.className || `${c.id}班`, value: c.id })))

const hasScores = computed(() => (data.value.scoreDistribution || [])
  .some((d: any) => Number(d.value) > 0))

const renderCharts = (d: any) => {
  const ids = ['scoreDistChart', 'courseDistChart', 'trendChart', 'riskChart']
  for (const id of ids) {
    const el = document.getElementById(id)
    if (!el) continue
    // 先释放旧实例再重建，避免 resize 时重复 init 报错
    const old = (charts.value as any)[id]
    if (old) { old.dispose(); delete (charts.value as any)[id] }
    const chart = echarts.init(el)
    ;(charts.value as any)[id] = chart

    if (id === 'scoreDistChart') {
      const distMap: Record<string, number> = {}
      ;(d.scoreDistribution || []).forEach((x: any) => { distMap[x.name] = x.value })
      chart.setOption({
        tooltip: { trigger: 'axis', formatter: (p: any) => `${p[0].name}：${p[0].value} 条` },
        xAxis: { type: 'category', data: SCORE_BANDS, axisLabel: { color: TOKEN.axisText } },
        yAxis: { type: 'value', name: '条数', axisLabel: { color: TOKEN.axisText }, nameTextStyle: { color: TOKEN.axisText } },
        series: [{
          type: 'bar', name: '成绩数',
          data: SCORE_BANDS.map((k) => distMap[k] || 0),
          label: { show: true, position: 'top', color: TOKEN.chartLabel, fontSize: 11 },
          itemStyle: { borderRadius: [6, 6, 0, 0], color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: TOKEN.primarySolid }, { offset: 1, color: TOKEN.primaryLight }]) },
        }],
        grid: { top: 36, bottom: 30, left: 54, right: 20 },
      })
      chart.off('click'); chart.on('click', () => { router.push('/score') })
    } else if (id === 'courseDistChart') {
      const rows = d.courseDistribution || []
      chart.setOption({
        tooltip: { trigger: 'item', formatter: (p: any) => `${p.name}：${p.value} 门（${p.percent}%）` },
        legend: { bottom: 0, textStyle: { color: TOKEN.axisText } },
        series: [{
          type: 'pie', radius: ['40%', '65%'], center: ['50%', '45%'],
          data: rows.length ? rows.map((x: any) => ({ value: x.value, name: x.name })) : [{ value: 0, name: '暂无数据' }],
          label: { color: TOKEN.axisText, formatter: '{b}\n{d}%' }, itemStyle: { borderRadius: 4 },
        }],
      })
      chart.off('click'); chart.on('click', () => { router.push('/course') })
    } else if (id === 'trendChart') {
      const months: string[] = d.trendMonths || []
      const map: Record<string, number | null> = {}
      ;(d.avgScores || []).forEach((x: any) => { map[x.month] = x.avg_score })
      chart.setOption({
        tooltip: { trigger: 'axis', valueFormatter: (v: any) => (v == null ? '暂无数据' : `${v} 分`) },
        legend: { data: ['平均分'], textStyle: { color: TOKEN.axisText } },
        xAxis: { type: 'category', data: months, axisLabel: { color: TOKEN.axisText, rotate: months.length > 8 ? 30 : 0 } },
        yAxis: { type: 'value', name: '分', min: 0, max: 100, axisLabel: { color: TOKEN.axisText }, nameTextStyle: { color: TOKEN.axisText } },
        series: [{
          name: '平均分', type: 'line', smooth: true, connectNulls: false,
          data: months.map((m) => map[m] ?? null),
          label: { show: true, color: TOKEN.chartLabel, fontSize: 11, formatter: (p: any) => (p.value == null ? '' : p.value) },
          itemStyle: { color: TOKEN.primarySolid },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: TOKEN.primaryFillTop }, { offset: 1, color: TOKEN.primaryFillBottom }]) },
        }],
        grid: { top: 40, bottom: 40, left: 54, right: 20 },
      })
      chart.off('click'); chart.on('click', () => { router.push('/score') })
    } else if (id === 'riskChart') {
      const rate = Number(d.pendingImprovementRate || 0)
      chart.setOption({
        tooltip: { trigger: 'item', formatter: (p: any) => `待提高占比：${p.value}%` },
        series: [{
          type: 'gauge', startAngle: 220, endAngle: -40, min: 0, max: 100,
          pointer: { show: true },
          progress: { show: true, width: 12 },
          axisLine: { lineStyle: { width: 12, color: [[0.1, TOKEN.success], [0.25, TOKEN.warning], [1, TOKEN.danger]] } },
          axisLabel: { color: TOKEN.axisText, fontSize: 10 },
          data: [{ value: rate, name: '待提高占比' }],
          detail: { formatter: '{value}%', color: TOKEN.white },
          title: { color: TOKEN.axisText },
        }],
      })
    }
  }
}

const loadData = async (silent = false) => {
  if (!silent) loading.value = true
  error.value = ''
  try {
    const params: Record<string, any> = {}
    if (filters.value.semester) params.semester = filters.value.semester
    if (filters.value.grade) params.grade = filters.value.grade
    if (filters.value.classId) params.classId = filters.value.classId
    const res: any = await request.get('/user/dashboard/screen', { params })
    data.value = res || {}
    await nextTick()
    setTimeout(() => renderCharts(data.value), 80)
  } catch (e: any) {
    error.value = e?.message || '大屏数据加载失败'
    data.value = {}
  } finally {
    loading.value = false
  }
}

const onFilterChange = () => loadData(true)
const onResize = () => {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => {
    Object.values(charts.value).forEach((c: any) => c && c.resize())
  }, 250)
}

onMounted(() => {
  loadData()
  window.addEventListener('resize', onResize)
})
onUnmounted(() => {
  window.removeEventListener('resize', onResize)
  clearTimeout(resizeTimer)
  Object.values(charts.value).forEach((c: any) => c && c.dispose())
})

const deltaClass = (v: number) => (v > 0 ? 'text-red-400' : v < 0 ? 'text-green-400' : 'text-gray-400')
const deltaText = (v: number, unit = '') => `${v > 0 ? '▲ +' : v < 0 ? '▼ ' : '— '}${v}${unit}`
</script>

<template>
  <div class="dashboard data-screen p-6 min-h-screen">
    <!-- 标题与时间说明 -->
    <div class="text-center mb-6">
      <div class="flex items-center justify-center gap-3 mb-2">
        <n-icon size="36" class="db-ico-info"><school-sharp /></n-icon>
        <h1 class="text-3xl font-bold text-white tracking-wider">{{ configStore.siteName }} · 数据大屏</h1>
      </div>
      <p class="text-blue-300 mt-2">
        统计学期：{{ data.statisticsSemester || '全部' }}
        <span class="mx-2 opacity-50">·</span>
        数据截至：{{ data.dataAsOf || '暂无成绩数据' }}
        <span class="mx-2 opacity-50">·</span>
        刷新于 {{ new Date().toLocaleString('zh-CN') }}
      </p>
      <p class="text-xs text-gray-500 mt-1">{{ data.scopeLabel }}</p>
    </div>

    <!-- 筛选栏（下钻入口） -->
    <div class="flex items-center justify-center gap-3 mb-5 flex-wrap">
      <n-select v-model:value="filters.semester" :options="semesterOptions" clearable placeholder="学期"
        style="width: 170px" @update:value="onFilterChange" />
      <n-select v-model:value="filters.grade" :options="gradeOptions" clearable placeholder="年级"
        style="width: 130px" @update:value="onFilterChange" />
      <n-select v-model:value="filters.classId" :options="classOptions" clearable placeholder="班级"
        style="width: 150px" @update:value="onFilterChange" />
      <n-button size="small" quaternary :loading="loading" @click="loadData(true)">
        <template #icon><n-icon><refresh-outline /></n-icon></template>
        刷新
      </n-button>
      <span class="text-xs text-gray-500">图表可点击下钻至明细</span>
    </div>

    <n-alert v-if="error" type="error" :bordered="false" class="mb-5">
      {{ error }}　<n-button size="tiny" quaternary @click="loadData(true)">重试</n-button>
    </n-alert>

    <n-spin :show="loading">
      <!-- KPI：及格率主视觉，其余降权 -->
      <div class="grid grid-cols-6 gap-4 mb-6">
        <div class="col-span-2 bg-white/10 backdrop-blur rounded-xl p-5 border border-blue-400/30">
          <div class="flex items-center gap-2 text-blue-300 mb-2">
            <n-icon size="20"><trending-up-outline /></n-icon><span>整体及格率</span>
          </div>
          <div class="text-5xl font-bold text-blue-300">{{ data.passRate ?? 0 }}<span class="text-2xl">%</span></div>
          <div v-if="data.mom" class="text-xs mt-2" :class="deltaClass(data.mom.passRateDelta)">
            {{ data.mom.fromSemester }} → {{ data.mom.toSemester }}：{{ deltaText(data.mom.passRateDelta, ' 个百分点') }}
          </div>
          <div v-else class="text-xs text-gray-500 mt-2">暂无可对比学期</div>
        </div>
        <div class="bg-white/[0.06] backdrop-blur rounded-xl p-4 text-center">
          <n-icon size="22" class="db-ico-info mb-2"><people-outline /></n-icon>
          <div class="text-3xl font-bold text-blue-400">{{ (data.studentCount || 0).toLocaleString() }}</div>
          <div class="text-xs text-gray-400 mt-1">学生数<span class="text-gray-600">（当前范围）</span></div>
        </div>
        <div class="bg-white/[0.06] backdrop-blur rounded-xl p-4 text-center">
          <n-icon size="22" class="db-ico-success mb-2"><person-outline /></n-icon>
          <div class="text-3xl font-bold text-green-400">{{ (data.teacherCount || 0).toLocaleString() }}</div>
          <div class="text-xs text-gray-400 mt-1">教师数<span class="text-gray-600">（全校）</span></div>
        </div>
        <div class="bg-white/[0.06] backdrop-blur rounded-xl p-4 text-center">
          <n-icon size="22" class="db-ico-warning mb-2"><book-outline /></n-icon>
          <div class="text-3xl font-bold text-orange-400">{{ (data.courseCount || 0).toLocaleString() }}</div>
          <div class="text-xs text-gray-400 mt-1">课程数<span class="text-gray-600">（全校）</span></div>
        </div>
        <div class="bg-white/[0.06] backdrop-blur rounded-xl p-4 text-center">
          <n-icon size="22" class="db-ico-danger mb-2"><warning-outline /></n-icon>
          <div class="text-3xl font-bold text-red-400">{{ data.pendingImprovementRate ?? 0 }}<span class="text-lg">%</span></div>
          <div class="text-xs text-gray-400 mt-1">待提高占比</div>
        </div>
      </div>

      <!-- 第二批：业务维度速览 -->
      <div class="grid grid-cols-4 gap-4 mb-6">
        <div class="bg-white/[0.06] rounded-xl p-3 border border-white/10">
          <div class="text-xs text-gray-400 mb-1">最近考试</div>
          <div class="text-sm font-semibold text-white truncate">{{ data.examOverview?.examName || '暂无考试' }}</div>
          <div class="text-xs text-gray-400 mt-1">
            {{ data.examOverview ? `${data.examOverview.candidateCount} 人参考 · 均分 ${data.examOverview.avgScore} · 及格 ${data.examOverview.passRate}%` : `共 ${data.examCount || 0} 场` }}
          </div>
        </div>
        <div class="bg-white/[0.06] rounded-xl p-3 border border-white/10">
          <div class="text-xs text-gray-400 mb-1">作业提交率</div>
          <div class="text-xl font-bold text-white">{{ data.homeworkOverview?.submitRate ?? 0 }}<span class="text-sm">%</span></div>
          <div class="text-xs text-gray-400 mt-1">{{ data.homeworkOverview?.submittedCount || 0 }} / {{ data.homeworkOverview?.assignmentCount || 0 }} 份作业</div>
        </div>
        <div class="bg-white/[0.06] rounded-xl p-3 border border-white/10">
          <div class="text-xs text-gray-400 mb-1">班级 / 走班</div>
          <div class="text-xl font-bold text-white">{{ data.classCount || 0 }} <span class="text-sm text-gray-400">/ {{ data.walkingClassCount || 0 }}</span></div>
          <div class="text-xs text-gray-400 mt-1">选科覆盖率 {{ data.selectionCoverageRate ?? 0 }}%</div>
        </div>
        <div class="bg-white/[0.06] rounded-xl p-3 border border-white/10">
          <div class="text-xs text-gray-400 mb-1">德育待处理 / 预警</div>
          <div class="text-xl font-bold" :class="data.moralAlertCount ? 'text-red-400' : 'text-white'">{{ data.moralAlertCount || 0 }}</div>
          <div class="text-xs text-gray-400 mt-1">德育记录中待审批或负向</div>
        </div>
      </div>

      <!-- 图表区 -->
      <div class="grid grid-cols-2 gap-6 mb-6">
        <div class="bg-white/5 backdrop-blur rounded-xl p-4 border border-white/10">
          <div class="flex items-center justify-between text-gray-300 mb-2">
            <div class="flex items-center gap-2"><n-icon size="20" class="db-ico-info"><analytics-outline /></n-icon><h3>成绩分布</h3></div>
            <span class="text-xs text-gray-500">点击下钻 · 单位：条数</span>
          </div>
          <div class="relative">
            <div id="scoreDistChart" style="height: 280px"></div>
            <div v-if="!hasScores && !loading" class="absolute inset-0 flex items-center justify-center text-gray-500 text-sm">暂无成绩数据</div>
          </div>
        </div>
        <div class="bg-white/5 backdrop-blur rounded-xl p-4 border border-white/10">
          <div class="flex items-center justify-between text-gray-300 mb-2">
            <div class="flex items-center gap-2"><n-icon size="20" class="db-ico-success"><library-outline /></n-icon><h3>科目类别分布</h3></div>
            <span class="text-xs text-gray-500">点击下钻 · 单位：门数</span>
          </div>
          <div id="courseDistChart" style="height: 280px"></div>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-6">
        <div class="bg-white/5 backdrop-blur rounded-xl p-4 border border-white/10">
          <div class="flex items-center justify-between text-gray-300 mb-2">
            <div class="flex items-center gap-2"><n-icon size="20" class="db-ico-warning"><trending-up-outline /></n-icon><h3>成绩趋势</h3></div>
            <span class="text-xs text-gray-500">按月聚合 · 无数据月份留空</span>
          </div>
          <div id="trendChart" style="height: 280px"></div>
        </div>
        <div class="bg-white/5 backdrop-blur rounded-xl p-4 border border-white/10">
          <div class="flex items-center justify-between text-gray-300 mb-2">
            <div class="flex items-center gap-2"><n-icon size="20" class="db-ico-danger"><warning-outline /></n-icon><h3>待提高占比</h3></div>
            <span class="text-xs text-gray-500">低于 60 分成绩占比</span>
          </div>
          <div id="riskChart" style="height: 280px"></div>
          <p class="text-xs text-gray-500 text-center -mt-2">分档：<span class="text-green-400">≤10% 良好</span> · <span class="text-yellow-400">10–25% 关注</span> · <span class="text-red-400">&gt;25% 预警</span></p>
        </div>
      </div>
    </n-spin>
  </div>
</template>

