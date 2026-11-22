<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NInput, NSelect, NInputNumber,
  NDatePicker, NTabs, NTabPane, NModal, NForm, NFormItem, NFormItemGi, NGrid, NSwitch,
  NStatistic, NPopconfirm, NDivider, NEmpty,
  useMessage,
} from 'naive-ui'
import {
  AddOutline, PencilOutline, TrashOutline, RefreshOutline, FlagOutline,
  CalculatorOutline, TrophyOutline, RibbonOutline, SettingsOutline,
} from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import {
  getRedflagRankings, getRedflagAwards, getRedflagScores, createRedflagScore,
  deleteRedflagScore, getRedflagDimensions, createRedflagDimension,
  updateRedflagDimension, deleteRedflagDimension, createRedflagRule,
  updateRedflagRule, deleteRedflagRule, getRedflagSettings, saveRedflagSettings,
  calculateRedflag,
} from '@/api/moral'

const authStore = useAuthStore()
const message = useMessage()

const activeTab = ref('rankings')

const isEnabled = (val: any) => val === true || val === 1 || val === '1'

// 周号算法与契约一致：Math.ceil((已过天数 + 1月1日.getDay() + 1) / 7)
const getWeekOfYear = (d: Date) => {
  const jan1 = new Date(d.getFullYear(), 0, 1)
  const days = Math.floor((d.getTime() - jan1.getTime()) / 86400000)
  return Math.ceil((days + 1 + jan1.getDay()) / 7)
}

const formatDate = (d: Date) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// ---- 班级下拉 ----
const classOptions = ref<{ label: string; value: number }[]>([])
const loadClasses = async () => {
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 500 } })
    const records: any[] = res?.records || []
    classOptions.value = records.map((c: any) => ({ label: c.className, value: c.id }))
  } catch (e: any) { message.error(e.message) }
}

const toTimestamp = (date?: string | null) => {
  if (!date) return null
  const t = new Date(date).getTime()
  return Number.isNaN(t) ? null : t
}

// ==================== Tab1 榜单 ====================
const periodType = ref<'weekly' | 'monthly'>('weekly')
const periodYear = ref(new Date().getFullYear())
const periodWeek = ref(getWeekOfYear(new Date()))
const periodMonth = ref(new Date().getMonth() + 1)

const rankings = ref<any[]>([])
const rankingsLoading = ref(false)
const awards = ref<any[]>([])
const awardsLoading = ref(false)
const calculating = ref(false)
const showAwardResult = ref(false)
const awardedList = ref<any[]>([])

const loadRankings = async () => {
  rankingsLoading.value = true
  try {
    const params: any = { periodYear: periodYear.value, periodType: periodType.value }
    if (periodType.value === 'weekly') params.periodWeek = periodWeek.value
    else params.periodMonth = periodMonth.value
    const res: any = await getRedflagRankings(params)
    rankings.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) } finally { rankingsLoading.value = false }
}

const loadAwards = async () => {
  awardsLoading.value = true
  try {
    const res: any = await getRedflagAwards({ periodYear: periodYear.value })
    awards.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) } finally { awardsLoading.value = false }
}

const statEvaluated = computed(() => rankings.value.length)
const statTopScore = computed(() => rankings.value.length ? Math.max(...rankings.value.map((r: any) => Number(r.totalScore) || 0)) : 0)
const statRedFlagCount = computed(() => rankings.value.filter((r: any) => r.hasRedFlag === 1 || r.hasRedFlag === true).length)

const handleCalculate = async () => {
  calculating.value = true
  try {
    const body: any = { periodYear: periodYear.value }
    if (periodType.value === 'weekly') body.periodWeek = periodWeek.value
    else body.periodMonth = periodMonth.value
    const res: any = await calculateRedflag(body)
    if (res?.mode === 'monthly') {
      // 月度模式仅重算汇总与排名，不颁奖不加分
      message.success('月度汇总与排名重算完成（月度不颁奖）')
    } else {
      awardedList.value = res?.awarded || []
      showAwardResult.value = true
    }
    await Promise.all([loadRankings(), loadAwards()])
  } catch (e: any) { message.error(e.message) } finally { calculating.value = false }
}

const rankingsColumns: DataTableColumns<any> = [
  {
    title: '名次', key: 'rankPosition', width: 80,
    render: (row) => h(NTag, {
      size: 'small',
      type: row.rankPosition === 1 ? 'success' : row.rankPosition === 2 ? 'info' : row.rankPosition === 3 ? 'warning' : 'default',
    }, { default: () => `第 ${row.rankPosition ?? '-'} 名` }),
  },
  { title: '班级', key: 'className', width: 160 },
  { title: '总分', key: 'totalScore', width: 100 },
  {
    title: '红旗', key: 'hasRedFlag', width: 100,
    render: (row) => h(NTag, {
      size: 'small',
      type: (row.hasRedFlag === 1 || row.hasRedFlag === true) ? 'error' : 'default',
    }, { default: () => (row.hasRedFlag === 1 || row.hasRedFlag === true) ? '获得红旗' : '未获得' }),
  },
]

const awardsColumns: DataTableColumns<any> = [
  { title: '颁奖日期', key: 'awardDate', width: 120 },
  { title: '班级', key: 'className', width: 160 },
  {
    title: '周期', key: 'period', width: 140,
    render: (row) => row.periodType === 'monthly'
      ? `${row.periodYear} 年 ${row.periodMonth} 月`
      : `${row.periodYear} 年第 ${row.periodWeek} 周`,
  },
  { title: '名次', key: 'rankPosition', width: 100, render: (row) => (row.rankPosition ? `第 ${row.rankPosition} 名` : '-') },
  { title: '得分', key: 'score', width: 100 },
]

// ==================== Tab2 评分录入 ====================
const scores = ref<any[]>([])
const scoreTotal = ref(0)
const scorePage = ref(1)
const scorePageSize = ref(10)
const scoresLoading = ref(false)
const searchScoreClass = ref<number | null>(null)
const searchScoreDimension = ref<number | null>(null)
const searchFrom = ref<string | null>(null)
const searchTo = ref<string | null>(null)

const dimensions = ref<any[]>([])
const dimensionsLoading = ref(false)

const loadDimensions = async () => {
  dimensionsLoading.value = true
  try {
    const res: any = await getRedflagDimensions()
    dimensions.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) } finally { dimensionsLoading.value = false }
}

const dimensionOptions = computed(() => dimensions.value.map((d: any) => ({ label: d.name, value: d.id })))

const loadScores = async () => {
  scoresLoading.value = true
  try {
    const res: any = await getRedflagScores({
      page: scorePage.value,
      pageSize: scorePageSize.value,
      classId: searchScoreClass.value,
      dimensionId: searchScoreDimension.value,
      from: searchFrom.value,
      to: searchTo.value,
    })
    scores.value = res?.records || []
    scoreTotal.value = res?.total || 0
  } catch (e: any) { message.error(e.message) } finally { scoresLoading.value = false }
}

const handleSearchFromChange = (value: number | null) => {
  searchFrom.value = value ? formatDate(new Date(value)) : null
}
const handleSearchToChange = (value: number | null) => {
  searchTo.value = value ? formatDate(new Date(value)) : null
}

const scoreColumns: DataTableColumns<any> = [
  { title: '日期', key: 'scoreDate', width: 120 },
  { title: '班级', key: 'className', width: 140 },
  { title: '维度', key: 'dimensionName', width: 140, ellipsis: true },
  { title: '分数', key: 'score', width: 90 },
  {
    title: '周期', key: 'periodWeek', width: 130,
    render: (row) => `${row.periodYear} 年第 ${row.periodWeek} 周`,
  },
  { title: '备注', key: 'note', ellipsis: true },
  {
    title: '操作', key: 'actions', width: 100, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('redflag:edit') ? [
          h(NPopconfirm, { onPositiveClick: () => doScoreDelete(row.id) }, {
            default: () => '确认删除该评分记录？删除后将自动重算当周排名。',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const showScoreModal = ref(false)
const scoreFormRef = ref<FormInst | null>(null)
const scoreForm = ref({
  classId: null as number | null,
  dimensionId: null as number | null,
  score: null as number | null,
  scoreDate: null as string | null,
  note: '',
})
const scoreDateTs = computed(() => toTimestamp(scoreForm.value.scoreDate))

const scoreRules: FormRules = {
  classId: { required: true, type: 'number', message: '请选择班级', trigger: ['change', 'blur'] },
  dimensionId: { required: true, type: 'number', message: '请选择维度', trigger: ['change', 'blur'] },
  score: { required: true, type: 'number', message: '请输入分数', trigger: ['input', 'blur'] },
  scoreDate: { required: true, message: '请选择评分日期', trigger: ['change', 'blur'] },
}

const openScoreAdd = () => {
  scoreForm.value = {
    classId: searchScoreClass.value,
    dimensionId: searchScoreDimension.value,
    score: null,
    scoreDate: formatDate(new Date()),
    note: '',
  }
  showScoreModal.value = true
}

const handleScoreDateChange = (value: number | null) => {
  scoreForm.value.scoreDate = value ? formatDate(new Date(value)) : null
}

const handleScoreSave = async () => {
  try { await scoreFormRef.value?.validate() } catch { return }
  try {
    const cls = classOptions.value.find((c) => c.value === scoreForm.value.classId)
    const dim = dimensions.value.find((d: any) => d.id === scoreForm.value.dimensionId)
    await createRedflagScore({
      classId: scoreForm.value.classId,
      className: cls?.label || '',
      dimensionId: scoreForm.value.dimensionId,
      dimensionName: dim?.name || '',
      score: scoreForm.value.score,
      scoreDate: scoreForm.value.scoreDate,
      note: scoreForm.value.note,
    })
    message.success('录入成功，已自动重算当周排名')
    showScoreModal.value = false
    await loadScores()
  } catch (e: any) { message.error(e.message) }
}

const doScoreDelete = async (id: number) => {
  try {
    await deleteRedflagScore(id)
    message.success('删除成功')
    await loadScores()
  } catch (e: any) { message.error(e.message) }
}

// ==================== Tab3 参数配置 ====================
const showDimensionModal = ref(false)
const editingDimensionId = ref<number | null>(null)
const dimensionFormRef = ref<FormInst | null>(null)
const dimensionForm = ref({
  name: '',
  description: '',
  maxScore: 100,
  weight: 1,
  active: true,
  sortOrder: 0,
})
const dimensionRules: FormRules = {
  name: { required: true, message: '请输入维度名称', trigger: ['input', 'blur'] },
  maxScore: { required: true, type: 'number', message: '请输入满分', trigger: ['input', 'blur'] },
}

const dimensionColumns: DataTableColumns<any> = [
  { title: '维度名称', key: 'name', width: 160, ellipsis: true },
  { title: '说明', key: 'description', ellipsis: true },
  { title: '满分', key: 'maxScore', width: 90 },
  { title: '权重', key: 'weight', width: 90 },
  { title: '细则数', key: 'rulesCount', width: 90, render: (row) => (row.rules || []).length },
  {
    title: '启用状态', key: 'active', width: 100,
    render: (row) => h(NTag, {
      size: 'small',
      type: isEnabled(row.active) ? 'success' : 'default',
    }, { default: () => (isEnabled(row.active) ? '启用' : '停用') }),
  },
  {
    title: '操作', key: 'actions', width: 240, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('redflag:list') ? [
          h(NButton, { size: 'tiny', type: 'info', onClick: () => openRulesModal(row) },
            { default: () => '细则', icon: () => h(RibbonOutline) }),
        ] : []),
        ...(authStore.hasPermission('redflag:edit') ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openDimensionEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
          h(NPopconfirm, { onPositiveClick: () => doDimensionDelete(row) }, {
            default: () => '确认删除该维度？维度下所有细则将一并删除。',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const openDimensionAdd = () => {
  editingDimensionId.value = null
  dimensionForm.value = { name: '', description: '', maxScore: 100, weight: 1, active: true, sortOrder: 0 }
  showDimensionModal.value = true
}

const openDimensionEdit = (row: any) => {
  editingDimensionId.value = row.id
  dimensionForm.value = {
    name: row.name || '',
    description: row.description || '',
    maxScore: row.maxScore ?? 100,
    weight: row.weight ?? 1,
    active: isEnabled(row.active),
    sortOrder: row.sortOrder ?? 0,
  }
  showDimensionModal.value = true
}

const handleDimensionSave = async () => {
  try { await dimensionFormRef.value?.validate() } catch { return }
  try {
    const payload = {
      name: dimensionForm.value.name,
      description: dimensionForm.value.description,
      maxScore: dimensionForm.value.maxScore,
      weight: dimensionForm.value.weight,
      active: dimensionForm.value.active ? 1 : 0,
      sortOrder: dimensionForm.value.sortOrder,
    }
    if (editingDimensionId.value) {
      await updateRedflagDimension(editingDimensionId.value, payload)
      message.success('编辑成功')
    } else {
      await createRedflagDimension(payload)
      message.success('新增成功')
    }
    showDimensionModal.value = false
    await loadDimensions()
  } catch (e: any) { message.error(e.message) }
}

const doDimensionDelete = async (row: any) => {
  try {
    await deleteRedflagDimension(row.id)
    message.success('删除成功')
    await loadDimensions()
  } catch (e: any) { message.error(e.message) }
}

// ---- 细则 ----
const showRulesModal = ref(false)
const currentDimension = ref<any>(null)
const showRuleModal = ref(false)
const editingRuleId = ref<number | null>(null)
const ruleFormRef = ref<FormInst | null>(null)
const ruleForm = ref({
  name: '',
  description: '',
  score: null as number | null,
  ruleType: 'subtract' as 'add' | 'subtract',
  active: true,
})
const ruleRules: FormRules = {
  name: { required: true, message: '请输入细则名称', trigger: ['input', 'blur'] },
  score: { required: true, type: 'number', message: '请输入分值', trigger: ['input', 'blur'] },
}

const currentRules = computed(() => currentDimension.value?.rules || [])

const ruleTypeTag = (t: string) => h(NTag, {
  size: 'small',
  type: t === 'add' ? 'success' : 'error',
}, { default: () => (t === 'add' ? '加分' : '扣分') })

const openRulesModal = (dim: any) => {
  currentDimension.value = dim
  showRulesModal.value = true
}

const openRuleAdd = () => {
  editingRuleId.value = null
  ruleForm.value = { name: '', description: '', score: null, ruleType: 'subtract', active: true }
  showRuleModal.value = true
}

const openRuleEdit = (rule: any) => {
  editingRuleId.value = rule.id
  ruleForm.value = {
    name: rule.name || '',
    description: rule.description || '',
    score: rule.score ?? null,
    ruleType: rule.ruleType === 'add' ? 'add' : 'subtract',
    active: isEnabled(rule.active),
  }
  showRuleModal.value = true
}

const handleRuleSave = async () => {
  try { await ruleFormRef.value?.validate() } catch { return }
  if (!currentDimension.value) return
  try {
    const payload = {
      dimensionId: currentDimension.value.id,
      name: ruleForm.value.name,
      description: ruleForm.value.description,
      score: ruleForm.value.score,
      ruleType: ruleForm.value.ruleType,
      active: ruleForm.value.active ? 1 : 0,
    }
    if (editingRuleId.value) {
      await updateRedflagRule(editingRuleId.value, payload)
      message.success('编辑成功')
    } else {
      await createRedflagRule(payload)
      message.success('新增成功')
    }
    showRuleModal.value = false
    await loadDimensions()
    currentDimension.value = dimensions.value.find((d: any) => d.id === currentDimension.value.id) || null
  } catch (e: any) { message.error(e.message) }
}

const doRuleDelete = async (rule: any) => {
  try {
    await deleteRedflagRule(rule.id)
    message.success('删除成功')
    await loadDimensions()
    currentDimension.value = dimensions.value.find((d: any) => d.id === currentDimension.value?.id) || null
  } catch (e: any) { message.error(e.message) }
}

// ---- 设置 ----
const settingsLoading = ref(false)
const settingsSaving = ref(false)
const settingsForm = ref({
  award_top_n: 3 as number | null,
  min_score_threshold: 60 as number | null,
  moral_bonus_score: 5 as number | null,
})

const loadSettings = async () => {
  settingsLoading.value = true
  try {
    const res: any = await getRedflagSettings()
    const list: any[] = Array.isArray(res) ? res : (res?.records || [])
    for (const s of list) {
      const key = s.settingKey as keyof typeof settingsForm.value
      if (key in settingsForm.value) {
        const num = Number(s.settingValue)
        ;(settingsForm.value as any)[key] = Number.isNaN(num) ? null : num
      }
    }
  } catch (e: any) { message.error(e.message) } finally { settingsLoading.value = false }
}

const handleSettingsSave = async () => {
  settingsSaving.value = true
  try {
    await saveRedflagSettings([
      { settingKey: 'award_top_n', settingValue: String(settingsForm.value.award_top_n ?? 3) },
      { settingKey: 'min_score_threshold', settingValue: String(settingsForm.value.min_score_threshold ?? 60) },
      { settingKey: 'moral_bonus_score', settingValue: String(settingsForm.value.moral_bonus_score ?? 5) },
    ])
    message.success('设置已保存')
  } catch (e: any) { message.error(e.message) } finally { settingsSaving.value = false }
}

const refreshRankingsTab = () => {
  loadRankings()
  loadAwards()
}

onMounted(async () => {
  await Promise.all([loadClasses(), loadDimensions(), loadSettings(), refreshRankingsTab(), loadScores()])
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><flag-outline /></n-icon>
          <h3 class="text-lg font-semibold">流动红旗</h3>
        </div>
        <n-button @click="activeTab === 'rankings' ? refreshRankingsTab() : activeTab === 'scores' ? loadScores() : loadDimensions()">
          <template #icon><n-icon><refresh-outline /></n-icon></template>
          刷新
        </n-button>
      </div>

      <n-tabs v-model:value="activeTab" type="line" animated>
        <!-- Tab1 榜单 -->
        <n-tab-pane name="rankings" tab="榜单">
          <div class="flex items-center gap-3 mb-4 flex-wrap">
            <n-select
              v-model:value="periodType"
              :options="[
                { label: '周排名', value: 'weekly' },
                { label: '月排名', value: 'monthly' },
              ]"
              style="width: 120px"
              @update:value="refreshRankingsTab"
            />
            <n-input-number v-model:value="periodYear" :min="2000" :max="2100" style="width: 130px" @update:value="refreshRankingsTab" />
            <n-input-number
              v-if="periodType === 'weekly'"
              v-model:value="periodWeek"
              :min="1"
              :max="53"
              style="width: 140px"
            >
              <template #prefix>第</template>
              <template #suffix>周</template>
            </n-input-number>
            <n-input-number
              v-else
              v-model:value="periodMonth"
              :min="1"
              :max="12"
              style="width: 140px"
            >
              <template #prefix>第</template>
              <template #suffix>月</template>
            </n-input-number>
            <n-button
              v-if="authStore.hasPermission('redflag:edit')"
              type="warning"
              :loading="calculating"
              @click="handleCalculate"
            >
              <template #icon><n-icon><calculator-outline /></n-icon></template>
              计算排名并颁奖
            </n-button>
          </div>

          <n-grid :cols="3" :x-gap="16" class="mb-4">
            <n-grid-item>
              <n-card size="small" :bordered="true">
                <n-statistic label="参评班级数" :value="statEvaluated" />
              </n-card>
            </n-grid-item>
            <n-grid-item>
              <n-card size="small" :bordered="true">
                <n-statistic label="最高分" :value="statTopScore" />
              </n-card>
            </n-grid-item>
            <n-grid-item>
              <n-card size="small" :bordered="true">
                <n-statistic label="红旗班级数" :value="statRedFlagCount" />
              </n-card>
            </n-grid-item>
          </n-grid>

          <div class="flex items-center gap-2 mb-2">
            <n-icon size="18" color="#d03050"><trophy-outline /></n-icon>
            <span class="font-semibold">
              {{ periodType === 'weekly' ? `${periodYear} 年第 ${periodWeek} 周` : `${periodYear} 年第 ${periodMonth} 月` }} 排名榜
            </span>
          </div>
          <n-data-table
            :columns="rankingsColumns"
            :data="rankings"
            :loading="rankingsLoading"
            :bordered="false"
            :single-line="false"
          />

          <n-divider title-placement="left">颁奖历史（{{ periodYear }} 年）</n-divider>
          <n-data-table
            :columns="awardsColumns"
            :data="awards"
            :loading="awardsLoading"
            :bordered="false"
            :single-line="false"
          />
        </n-tab-pane>

        <!-- Tab2 评分录入 -->
        <n-tab-pane name="scores" tab="评分录入">
          <div class="flex items-center gap-3 mb-4 flex-wrap">
            <n-select
              v-model:value="searchScoreClass"
              :options="classOptions"
              placeholder="班级"
              clearable
              filterable
              style="width: 160px"
            />
            <n-select
              v-model:value="searchScoreDimension"
              :options="dimensionOptions"
              placeholder="维度"
              clearable
              style="width: 160px"
            />
            <n-date-picker :value="toTimestamp(searchFrom)" type="date" placeholder="开始日期" clearable style="width: 150px" @update:value="handleSearchFromChange" />
            <n-date-picker :value="toTimestamp(searchTo)" type="date" placeholder="结束日期" clearable style="width: 150px" @update:value="handleSearchToChange" />
            <n-button type="primary" @click="loadScores">搜索</n-button>
            <n-button
              v-if="authStore.hasPermission('redflag:add')"
              type="success"
              @click="openScoreAdd"
            >
              <template #icon><n-icon><add-outline /></n-icon></template>
              录入评分
            </n-button>
          </div>
          <n-data-table
            :columns="scoreColumns"
            :data="scores"
            :loading="scoresLoading"
            :bordered="false"
            :single-line="false"
            :pagination="{
              page: scorePage,
              pageSize: scorePageSize,
              pageSizes: [10, 20, 50, 100],
              showSizePicker: true,
              showQuickJumper: true,
              prefix: ({ itemCount }: any) => `共 ${itemCount} 条`,
              onChange: (p: number) => { scorePage = p; loadScores() },
              onUpdatePageSize: (size: number) => { scorePageSize = size; scorePage = 1; loadScores() },
            }"
          />
        </n-tab-pane>

        <!-- Tab3 参数配置 -->
        <n-tab-pane name="config" tab="参数配置">
          <div class="flex items-center justify-end mb-4">
            <n-button
              v-if="authStore.hasPermission('redflag:add')"
              type="success"
              @click="openDimensionAdd"
            >
              <template #icon><n-icon><add-outline /></n-icon></template>
              新增维度
            </n-button>
          </div>
          <n-data-table
            :columns="dimensionColumns"
            :data="dimensions"
            :loading="dimensionsLoading"
            :bordered="false"
            :single-line="false"
          />

          <n-divider title-placement="left">
            <n-space :size="6" align="center">
              <n-icon size="16"><settings-outline /></n-icon>
              系统参数
            </n-space>
          </n-divider>
          <n-form label-placement="left" :label-width="160" style="max-width: 480px">
            <n-form-item label="每周颁奖班级数（award_top_n）">
              <n-input-number v-model:value="settingsForm.award_top_n" :min="1" style="width: 100%" />
            </n-form-item>
            <n-form-item label="获奖最低分阈值（min_score_threshold）">
              <n-input-number v-model:value="settingsForm.min_score_threshold" style="width: 100%" />
            </n-form-item>
            <n-form-item label="获奖班级每生德育加分（moral_bonus_score）">
              <n-input-number v-model:value="settingsForm.moral_bonus_score" style="width: 100%" />
            </n-form-item>
            <n-form-item label=" ">
              <n-button
                v-if="authStore.hasPermission('redflag:edit')"
                type="success"
                :loading="settingsSaving"
                @click="handleSettingsSave"
              >
                保存设置
              </n-button>
            </n-form-item>
          </n-form>
        </n-tab-pane>
      </n-tabs>
    </n-card>

    <!-- 评分录入弹窗 -->
    <n-modal v-model:show="showScoreModal" title="录入评分" preset="card" style="width: 600px">
      <n-form ref="scoreFormRef" :model="scoreForm" :rules="scoreRules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="classId" label="班级">
            <n-select v-model:value="scoreForm.classId" :options="classOptions" filterable placeholder="请选择班级" />
          </n-form-item-gi>
          <n-form-item-gi path="dimensionId" label="评分维度">
            <n-select v-model:value="scoreForm.dimensionId" :options="dimensionOptions" placeholder="请选择维度" />
          </n-form-item-gi>
          <n-form-item-gi path="score" label="分数">
            <n-input-number v-model:value="scoreForm.score" placeholder="请输入分数" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="scoreDate" label="评分日期">
            <n-date-picker :value="scoreDateTs" type="date" placeholder="请选择日期" style="width: 100%" @update:value="handleScoreDateChange" />
          </n-form-item-gi>
          <n-form-item-gi path="note" label="备注" span="2">
            <n-input v-model:value="scoreForm.note" type="textarea" :rows="3" placeholder="请输入备注" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showScoreModal = false">取消</n-button>
          <n-button type="success" @click="handleScoreSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 维度弹窗 -->
    <n-modal
      v-model:show="showDimensionModal"
      :title="editingDimensionId ? '编辑评分维度' : '新增评分维度'"
      preset="card"
      style="width: 600px"
    >
      <n-form ref="dimensionFormRef" :model="dimensionForm" :rules="dimensionRules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="name" label="维度名称">
            <n-input v-model:value="dimensionForm.name" placeholder="请输入维度名称" />
          </n-form-item-gi>
          <n-form-item-gi path="maxScore" label="满分">
            <n-input-number v-model:value="dimensionForm.maxScore" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="weight" label="权重">
            <n-input-number v-model:value="dimensionForm.weight" :min="0" :step="0.1" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="sortOrder" label="排序">
            <n-input-number v-model:value="dimensionForm.sortOrder" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="active" label="启用状态">
            <n-switch v-model:value="dimensionForm.active" />
          </n-form-item-gi>
          <n-form-item-gi path="description" label="说明" span="2">
            <n-input v-model:value="dimensionForm.description" type="textarea" :rows="3" placeholder="请输入说明" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showDimensionModal = false">取消</n-button>
          <n-button type="success" @click="handleDimensionSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 维度细则弹窗 -->
    <n-modal
      v-model:show="showRulesModal"
      :title="`维度细则：${currentDimension?.name || ''}`"
      preset="card"
      style="width: 720px"
    >
      <div class="flex items-center justify-end mb-3">
        <n-button
          v-if="authStore.hasPermission('redflag:add')"
          size="small"
          type="success"
          @click="openRuleAdd"
        >
          <template #icon><n-icon><add-outline /></n-icon></template>
          新增细则
        </n-button>
      </div>
      <n-empty v-if="!currentRules.length" description="该维度暂无细则" size="small" class="py-8" />
      <n-data-table
        v-else
        :columns="[
          { title: '细则名称', key: 'name', width: 160, ellipsis: true },
          { title: '说明', key: 'description', ellipsis: true },
          { title: '分值', key: 'score', width: 80 },
          { title: '类型', key: 'ruleType', width: 80, render: (row: any) => ruleTypeTag(row.ruleType) },
          {
            title: '操作', key: 'actions', width: 160, fixed: 'right' as const,
            render: (row: any) => h(NSpace, { size: 4, wrap: false }, {
              default: () => [
                ...(authStore.hasPermission('redflag:edit') ? [
                  h(NButton, { size: 'tiny', type: 'primary', onClick: () => openRuleEdit(row) },
                    { default: () => '编辑', icon: () => h(PencilOutline) }),
                  h(NPopconfirm, { onPositiveClick: () => doRuleDelete(row) }, {
                    default: () => '确认删除该细则？',
                    trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
                  }),
                ] : []),
              ],
            }),
          },
        ] as any"
        :data="currentRules"
        :bordered="false"
        :single-line="false"
        size="small"
      />
    </n-modal>

    <!-- 细则弹窗 -->
    <n-modal
      v-model:show="showRuleModal"
      :title="editingRuleId ? '编辑细则' : '新增细则'"
      preset="card"
      style="width: 560px"
    >
      <n-form ref="ruleFormRef" :model="ruleForm" :rules="ruleRules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="name" label="细则名称">
            <n-input v-model:value="ruleForm.name" placeholder="请输入细则名称" />
          </n-form-item-gi>
          <n-form-item-gi path="score" label="分值">
            <n-input-number v-model:value="ruleForm.score" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="ruleType" label="类型">
            <n-select
              v-model:value="ruleForm.ruleType"
              :options="[
                { label: '加分', value: 'add' },
                { label: '扣分', value: 'subtract' },
              ]"
            />
          </n-form-item-gi>
          <n-form-item-gi path="active" label="启用状态">
            <n-switch v-model:value="ruleForm.active" />
          </n-form-item-gi>
          <n-form-item-gi path="description" label="说明" span="2">
            <n-input v-model:value="ruleForm.description" type="textarea" :rows="3" placeholder="请输入说明" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showRuleModal = false">取消</n-button>
          <n-button type="success" @click="handleRuleSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 计算结果弹窗 -->
    <n-modal v-model:show="showAwardResult" title="计算完成" preset="card" style="width: 480px">
      <n-empty v-if="!awardedList.length" description="本周期没有班级获得流动红旗" size="small" class="py-8" />
      <div v-else>
        <p class="mb-3">以下班级获得流动红旗：</p>
        <div class="flex flex-col gap-2">
          <div
            v-for="(a, idx) in awardedList"
            :key="idx"
            class="flex items-center justify-between rounded px-3 py-2"
            style="background: rgba(208, 48, 80, 0.08)"
          >
            <span>
              <n-tag size="small" type="success" class="mr-2">第 {{ a.rankPosition }} 名</n-tag>
              {{ a.className }}
            </span>
            <span class="font-semibold">{{ a.score }} 分</span>
          </div>
        </div>
      </div>
      <template #footer>
        <n-space justify="end">
          <n-button type="primary" @click="showAwardResult = false">知道了</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>
