<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NInput, NInputNumber,
  NDatePicker, NTabs, NTabPane, NModal, NForm, NFormItemGi, NGrid, NSelect,
  useMessage, NPopconfirm,
} from 'naive-ui'
import {
  AddOutline, PencilOutline, TrashOutline, RefreshOutline, RocketOutline,
} from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import {
  getGradeGoals, createGradeGoal, updateGradeGoal, deleteGradeGoal,
  getGradeSummaries, createGradeSummary, updateGradeSummary, deleteGradeSummary,
  getGradePlans, createGradePlan, updateGradePlan, deleteGradePlan,
} from '@/api/moral'

const authStore = useAuthStore()
const message = useMessage()

const activeTab = ref('goals')

const statusTag = (status: string, map: Record<string, string>) => h(NTag, {
  size: 'small',
  type: (map[status] || 'default') as any,
}, { default: () => status || '-' })

const GOAL_STATUS_TYPE: Record<string, string> = {
  '进行中': 'info',
  '已完成': 'success',
  '已延期': 'error',
}
const SUMMARY_STATUS_TYPE: Record<string, string> = {
  '待提交': 'warning',
  '已提交': 'success',
}

const formatDate = (d: Date) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const toTimestamp = (date?: string | null) => {
  if (!date) return null
  const t = new Date(date).getTime()
  return Number.isNaN(t) ? null : t
}

// ==================== Tab1 学期目标 ====================
const goals = ref<any[]>([])
const goalsLoading = ref(false)
const goalTerm = ref<string | null>(null)
const goalStatus = ref<string | null>(null)

const termOptions = computed(() => {
  const y = new Date().getFullYear()
  return [
    { label: `${y - 1} 秋季学期`, value: `${y - 1} 秋季学期` },
    { label: `${y} 春季学期`, value: `${y} 春季学期` },
    { label: `${y} 秋季学期`, value: `${y} 秋季学期` },
  ]
})

const goalStatusOptions = [
  { label: '进行中', value: '进行中' },
  { label: '已完成', value: '已完成' },
  { label: '已延期', value: '已延期' },
]

const loadGoals = async () => {
  goalsLoading.value = true
  try {
    const res: any = await getGradeGoals({ term: goalTerm.value, status: goalStatus.value })
    goals.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) } finally { goalsLoading.value = false }
}

const goalColumns: DataTableColumns<any> = [
  { title: '学期', key: 'term', width: 130 },
  { title: '目标标题', key: 'title', width: 180, ellipsis: true },
  { title: '描述', key: 'description', ellipsis: true },
  { title: '负责人', key: 'responsiblePerson', width: 100 },
  { title: '截止日期', key: 'deadline', width: 110 },
  {
    title: '进度', key: 'progress', width: 120,
    render: (row) => `${Number(row.progress) || 0}%`,
  },
  {
    title: '状态', key: 'status', width: 100,
    render: (row) => statusTag(row.status, GOAL_STATUS_TYPE),
  },
  {
    title: '操作', key: 'actions', width: 160, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('grade:edit') ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openGoalEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
          h(NPopconfirm, { onPositiveClick: () => doGoalDelete(row.id) }, {
            default: () => '确认删除该学期目标？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const showGoalModal = ref(false)
const editingGoalId = ref<number | null>(null)
const goalFormRef = ref<FormInst | null>(null)
const goalForm = ref({
  term: null as string | null,
  title: '',
  description: '',
  responsiblePerson: '',
  deadline: null as string | null,
  progress: 0,
  status: '进行中',
})
const goalDateTs = computed(() => toTimestamp(goalForm.value.deadline))

const goalRules: FormRules = {
  term: { required: true, message: '请选择学期', trigger: ['change', 'blur'] },
  title: { required: true, message: '请输入目标标题', trigger: ['input', 'blur'] },
  status: { required: true, message: '请选择状态', trigger: ['change', 'blur'] },
}

const openGoalAdd = () => {
  editingGoalId.value = null
  goalForm.value = { term: goalTerm.value, title: '', description: '', responsiblePerson: '', deadline: null, progress: 0, status: '进行中' }
  showGoalModal.value = true
}

const openGoalEdit = (row: any) => {
  editingGoalId.value = row.id
  goalForm.value = {
    term: row.term || null,
    title: row.title || '',
    description: row.description || '',
    responsiblePerson: row.responsiblePerson || '',
    deadline: row.deadline || null,
    progress: Number(row.progress) || 0,
    status: row.status || '进行中',
  }
  showGoalModal.value = true
}

const handleGoalDateChange = (value: number | null) => {
  goalForm.value.deadline = value ? formatDate(new Date(value)) : null
}

const handleGoalSave = async () => {
  try { await goalFormRef.value?.validate() } catch { return }
  try {
    const payload = {
      term: goalForm.value.term,
      title: goalForm.value.title,
      description: goalForm.value.description,
      responsiblePerson: goalForm.value.responsiblePerson,
      deadline: goalForm.value.deadline,
      progress: goalForm.value.progress,
      status: goalForm.value.status,
    }
    if (editingGoalId.value) {
      await updateGradeGoal(editingGoalId.value, payload)
      message.success('编辑成功')
    } else {
      await createGradeGoal(payload)
      message.success('新增成功')
    }
    showGoalModal.value = false
    await loadGoals()
  } catch (e: any) { message.error(e.message) }
}

const doGoalDelete = async (id: number) => {
  try {
    await deleteGradeGoal(id)
    message.success('删除成功')
    await loadGoals()
  } catch (e: any) { message.error(e.message) }
}

// ==================== Tab2 学期总结 ====================
const summaries = ref<any[]>([])
const summariesLoading = ref(false)
const summaryTerm = ref<string | null>(null)
const summaryStatus = ref<string | null>(null)

const summaryStatusOptions = [
  { label: '待提交', value: '待提交' },
  { label: '已提交', value: '已提交' },
]

const loadSummaries = async () => {
  summariesLoading.value = true
  try {
    const res: any = await getGradeSummaries({ term: summaryTerm.value, status: summaryStatus.value })
    summaries.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) } finally { summariesLoading.value = false }
}

const summaryColumns: DataTableColumns<any> = [
  { title: '学期', key: 'term', width: 130 },
  { title: '总结标题', key: 'title', width: 180, ellipsis: true },
  { title: '完成情况', key: 'completionStatus', ellipsis: true },
  { title: '存在问题', key: 'problems', ellipsis: true },
  { title: '改进措施', key: 'improvements', ellipsis: true },
  {
    title: '状态', key: 'status', width: 100,
    render: (row) => statusTag(row.status, SUMMARY_STATUS_TYPE),
  },
  {
    title: '操作', key: 'actions', width: 160, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('grade:edit') ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openSummaryEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
          h(NPopconfirm, { onPositiveClick: () => doSummaryDelete(row.id) }, {
            default: () => '确认删除该学期总结？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const showSummaryModal = ref(false)
const editingSummaryId = ref<number | null>(null)
const summaryFormRef = ref<FormInst | null>(null)
const summaryForm = ref({
  term: null as string | null,
  title: '',
  content: '',
  completionStatus: '',
  problems: '',
  improvements: '',
  status: '待提交',
})

const summaryRules: FormRules = {
  term: { required: true, message: '请选择学期', trigger: ['change', 'blur'] },
  title: { required: true, message: '请输入总结标题', trigger: ['input', 'blur'] },
  status: { required: true, message: '请选择状态', trigger: ['change', 'blur'] },
}

const openSummaryAdd = () => {
  editingSummaryId.value = null
  summaryForm.value = { term: summaryTerm.value, title: '', content: '', completionStatus: '', problems: '', improvements: '', status: '待提交' }
  showSummaryModal.value = true
}

const openSummaryEdit = (row: any) => {
  editingSummaryId.value = row.id
  summaryForm.value = {
    term: row.term || null,
    title: row.title || '',
    content: row.content || '',
    completionStatus: row.completionStatus || '',
    problems: row.problems || '',
    improvements: row.improvements || '',
    status: row.status || '待提交',
  }
  showSummaryModal.value = true
}

const handleSummarySave = async () => {
  try { await summaryFormRef.value?.validate() } catch { return }
  try {
    const payload = {
      term: summaryForm.value.term,
      title: summaryForm.value.title,
      content: summaryForm.value.content,
      completionStatus: summaryForm.value.completionStatus,
      problems: summaryForm.value.problems,
      improvements: summaryForm.value.improvements,
      status: summaryForm.value.status,
    }
    if (editingSummaryId.value) {
      await updateGradeSummary(editingSummaryId.value, payload)
      message.success('编辑成功')
    } else {
      await createGradeSummary(payload)
      message.success('新增成功')
    }
    showSummaryModal.value = false
    await loadSummaries()
  } catch (e: any) { message.error(e.message) }
}

const doSummaryDelete = async (id: number) => {
  try {
    await deleteGradeSummary(id)
    message.success('删除成功')
    await loadSummaries()
  } catch (e: any) { message.error(e.message) }
}

// ==================== Tab3 每周安排 ====================
const plans = ref<any[]>([])
const plansLoading = ref(false)
const planTerm = ref<string | null>(null)

const loadPlans = async () => {
  plansLoading.value = true
  try {
    const res: any = await getGradePlans({ term: planTerm.value })
    plans.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) } finally { plansLoading.value = false }
}

const planColumns: DataTableColumns<any> = [
  { title: '学期', key: 'term', width: 130 },
  { title: '开始日期', key: 'weekStartDate', width: 120 },
  { title: '安排标题', key: 'title', width: 200, ellipsis: true },
  { title: '内容', key: 'content', ellipsis: true },
  { title: '提醒（时）', key: 'remindHours', width: 100, render: (row) => (row.remindHours ?? '-') },
  {
    title: '操作', key: 'actions', width: 160, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('grade:edit') ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openPlanEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
          h(NPopconfirm, { onPositiveClick: () => doPlanDelete(row.id) }, {
            default: () => '确认删除该每周安排？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const showPlanModal = ref(false)
const editingPlanId = ref<number | null>(null)
const planFormRef = ref<FormInst | null>(null)
const planForm = ref({
  term: null as string | null,
  weekStartDate: null as string | null,
  title: '',
  content: '',
  remindHours: 24,
})
const planDateTs = computed(() => toTimestamp(planForm.value.weekStartDate))

const planRules: FormRules = {
  term: { required: true, message: '请选择学期', trigger: ['change', 'blur'] },
  weekStartDate: { required: true, message: '请选择开始日期', trigger: ['change', 'blur'] },
  title: { required: true, message: '请输入安排标题', trigger: ['input', 'blur'] },
}

const openPlanAdd = () => {
  editingPlanId.value = null
  planForm.value = { term: planTerm.value, weekStartDate: formatDate(new Date()), title: '', content: '', remindHours: 24 }
  showPlanModal.value = true
}

const openPlanEdit = (row: any) => {
  editingPlanId.value = row.id
  planForm.value = {
    term: row.term || null,
    weekStartDate: row.weekStartDate || null,
    title: row.title || '',
    content: row.content || '',
    remindHours: row.remindHours ?? 24,
  }
  showPlanModal.value = true
}

const handlePlanDateChange = (value: number | null) => {
  planForm.value.weekStartDate = value ? formatDate(new Date(value)) : null
}

const handlePlanSave = async () => {
  try { await planFormRef.value?.validate() } catch { return }
  try {
    const payload = {
      term: planForm.value.term,
      weekStartDate: planForm.value.weekStartDate,
      title: planForm.value.title,
      content: planForm.value.content,
      remindHours: planForm.value.remindHours,
    }
    if (editingPlanId.value) {
      await updateGradePlan(editingPlanId.value, payload)
      message.success('编辑成功')
    } else {
      await createGradePlan(payload)
      message.success('新增成功')
    }
    showPlanModal.value = false
    await loadPlans()
  } catch (e: any) { message.error(e.message) }
}

const doPlanDelete = async (id: number) => {
  try {
    await deleteGradePlan(id)
    message.success('删除成功')
    await loadPlans()
  } catch (e: any) { message.error(e.message) }
}

onMounted(() => {
  loadGoals()
  loadSummaries()
  loadPlans()
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><rocket-outline /></n-icon>
          <h3 class="text-lg font-semibold">年段工作</h3>
        </div>
        <n-button
          @click="activeTab === 'goals' ? loadGoals() : activeTab === 'summaries' ? loadSummaries() : loadPlans()"
        >
          <template #icon><n-icon><refresh-outline /></n-icon></template>
          刷新
        </n-button>
      </div>

      <n-tabs v-model:value="activeTab" type="line" animated>
        <!-- Tab1 学期目标 -->
        <n-tab-pane name="goals" tab="学期目标">
          <div class="flex items-center gap-3 mb-4 flex-wrap">
            <n-select v-model:value="goalTerm" :options="termOptions" placeholder="学期" clearable style="width: 180px" />
            <n-select v-model:value="goalStatus" :options="goalStatusOptions" placeholder="状态" clearable style="width: 140px" />
            <n-button type="primary" @click="loadGoals">搜索</n-button>
            <n-button
              v-if="authStore.hasPermission('grade:add')"
              type="success"
              @click="openGoalAdd"
            >
              <template #icon><n-icon><add-outline /></n-icon></template>
              新增目标
            </n-button>
          </div>
          <n-data-table
            :columns="goalColumns"
            :data="goals"
            :loading="goalsLoading"
            :bordered="false"
            :single-line="false"
          />
        </n-tab-pane>

        <!-- Tab2 学期总结 -->
        <n-tab-pane name="summaries" tab="学期总结">
          <div class="flex items-center gap-3 mb-4 flex-wrap">
            <n-select v-model:value="summaryTerm" :options="termOptions" placeholder="学期" clearable style="width: 180px" />
            <n-select v-model:value="summaryStatus" :options="summaryStatusOptions" placeholder="状态" clearable style="width: 140px" />
            <n-button type="primary" @click="loadSummaries">搜索</n-button>
            <n-button
              v-if="authStore.hasPermission('grade:add')"
              type="success"
              @click="openSummaryAdd"
            >
              <template #icon><n-icon><add-outline /></n-icon></template>
              新增总结
            </n-button>
          </div>
          <n-data-table
            :columns="summaryColumns"
            :data="summaries"
            :loading="summariesLoading"
            :bordered="false"
            :single-line="false"
          />
        </n-tab-pane>

        <!-- Tab3 每周安排 -->
        <n-tab-pane name="plans" tab="每周安排">
          <div class="flex items-center gap-3 mb-4 flex-wrap">
            <n-select v-model:value="planTerm" :options="termOptions" placeholder="学期" clearable style="width: 180px" />
            <n-button type="primary" @click="loadPlans">搜索</n-button>
            <n-button
              v-if="authStore.hasPermission('grade:add')"
              type="success"
              @click="openPlanAdd"
            >
              <template #icon><n-icon><add-outline /></n-icon></template>
              新增安排
            </n-button>
          </div>
          <n-data-table
            :columns="planColumns"
            :data="plans"
            :loading="plansLoading"
            :bordered="false"
            :single-line="false"
          />
        </n-tab-pane>
      </n-tabs>
    </n-card>

    <!-- 学期目标弹窗 -->
    <n-modal
      v-model:show="showGoalModal"
      :title="editingGoalId ? '编辑学期目标' : '新增学期目标'"
      preset="card"
      style="width: 640px"
    >
      <n-form ref="goalFormRef" :model="goalForm" :rules="goalRules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="term" label="学期">
            <n-select v-model:value="goalForm.term" :options="termOptions" placeholder="请选择学期" />
          </n-form-item-gi>
          <n-form-item-gi path="title" label="目标标题">
            <n-input v-model:value="goalForm.title" placeholder="请输入目标标题" />
          </n-form-item-gi>
          <n-form-item-gi path="responsiblePerson" label="负责人">
            <n-input v-model:value="goalForm.responsiblePerson" placeholder="请输入负责人" />
          </n-form-item-gi>
          <n-form-item-gi path="deadline" label="截止日期">
            <n-date-picker :value="goalDateTs" type="date" placeholder="请选择日期" clearable style="width: 100%" @update:value="handleGoalDateChange" />
          </n-form-item-gi>
          <n-form-item-gi path="progress" label="进度（%）">
            <n-input-number v-model:value="goalForm.progress" :min="0" :max="100" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="status" label="状态">
            <n-select v-model:value="goalForm.status" :options="goalStatusOptions" />
          </n-form-item-gi>
          <n-form-item-gi path="description" label="描述" span="2">
            <n-input v-model:value="goalForm.description" type="textarea" :rows="3" placeholder="请输入描述" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showGoalModal = false">取消</n-button>
          <n-button type="success" @click="handleGoalSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 学期总结弹窗 -->
    <n-modal
      v-model:show="showSummaryModal"
      :title="editingSummaryId ? '编辑学期总结' : '新增学期总结'"
      preset="card"
      style="width: 680px"
    >
      <n-form ref="summaryFormRef" :model="summaryForm" :rules="summaryRules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="term" label="学期">
            <n-select v-model:value="summaryForm.term" :options="termOptions" placeholder="请选择学期" />
          </n-form-item-gi>
          <n-form-item-gi path="title" label="总结标题">
            <n-input v-model:value="summaryForm.title" placeholder="请输入总结标题" />
          </n-form-item-gi>
          <n-form-item-gi path="status" label="状态">
            <n-select v-model:value="summaryForm.status" :options="summaryStatusOptions" />
          </n-form-item-gi>
          <n-form-item-gi path="completionStatus" label="完成情况" span="2">
            <n-input v-model:value="summaryForm.completionStatus" type="textarea" :rows="2" placeholder="请输入完成情况" />
          </n-form-item-gi>
          <n-form-item-gi path="problems" label="存在问题" span="2">
            <n-input v-model:value="summaryForm.problems" type="textarea" :rows="2" placeholder="请输入存在问题" />
          </n-form-item-gi>
          <n-form-item-gi path="improvements" label="改进措施" span="2">
            <n-input v-model:value="summaryForm.improvements" type="textarea" :rows="2" placeholder="请输入改进措施" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showSummaryModal = false">取消</n-button>
          <n-button type="success" @click="handleSummarySave">保存</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 每周安排弹窗 -->
    <n-modal
      v-model:show="showPlanModal"
      :title="editingPlanId ? '编辑每周安排' : '新增每周安排'"
      preset="card"
      style="width: 640px"
    >
      <n-form ref="planFormRef" :model="planForm" :rules="planRules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="term" label="学期">
            <n-select v-model:value="planForm.term" :options="termOptions" placeholder="请选择学期" />
          </n-form-item-gi>
          <n-form-item-gi path="weekStartDate" label="开始日期">
            <n-date-picker :value="planDateTs" type="date" placeholder="请选择日期" style="width: 100%" @update:value="handlePlanDateChange" />
          </n-form-item-gi>
          <n-form-item-gi path="title" label="安排标题" span="2">
            <n-input v-model:value="planForm.title" placeholder="请输入安排标题" />
          </n-form-item-gi>
          <n-form-item-gi path="remindHours" label="提前提醒（小时）">
            <n-input-number v-model:value="planForm.remindHours" :min="0" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="content" label="内容" span="2">
            <n-input v-model:value="planForm.content" type="textarea" :rows="3" placeholder="请输入内容" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showPlanModal = false">取消</n-button>
          <n-button type="success" @click="handlePlanSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>
