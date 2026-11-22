<script setup lang="ts">
import { ref, onMounted, h, watch } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NInput, NSelect,
  NDatePicker, NModal, NForm, NFormItemGi, NGrid, NPopconfirm, useMessage,
} from 'naive-ui'
import {
  AddOutline, PencilOutline, TrashOutline, RefreshOutline,
  CalendarOutline, SearchOutline, ArchiveOutline,
} from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import {
  getExamPage, getExamList, createExam, updateExam, archiveExam, deleteExam,
} from '@/api/exam'
import request from '@/utils/request'
import {
  EXAM_TYPES, semesterOptions, stageOptions, gradeOptions, GRADE_NAMES,
} from '@/utils/k12'
import type { ExamVO } from '@/types/api'

const authStore = useAuthStore()
const message = useMessage()

const data = ref<ExamVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const showModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)

const examTypeOptions = EXAM_TYPES
const semesterOpts = semesterOptions()
const statusOptions = [
  { label: '进行中', value: 1 },
  { label: '已归档', value: 0 },
]
// 三选：跟随全局 / 公开 / 隐藏；-1 代表 null（跟随全局），避免 NSelect 直接绑定 null 的歧义
const publishRankOptions = [
  { label: '跟随全局', value: -1 },
  { label: '公开排名', value: 1 },
  { label: '隐藏排名', value: 0 },
]

const filterStage = ref<number | null>(null)
const filterExamType = ref<number | null>(null)
const filterSemester = ref<string | null>(null)
const filterName = ref('')

const subjectOptions = ref<{ label: string; value: number }[]>([])
const allExamOptions = ref<ExamVO[]>([])

const examTypeTag = (type: number) => {
  const opt = EXAM_TYPES.find((t) => t.value === type)
  return h(NTag, { size: 'small', type: 'info', bordered: false }, { default: () => opt?.label || '未知' })
}

const stageTag = (stage: number) => {
  const labels: Record<number, string> = { 1: '小学', 2: '初中', 3: '高中' }
  const types: Record<number, string> = { 1: 'success', 2: 'info', 3: 'warning' }
  return h(NTag, { size: 'small', type: (types[stage] || 'default') as any, bordered: false },
    { default: () => labels[stage] || '未知' })
}

const publishRankTag = (v: number | null) => {
  const m = v === null
    ? { label: '跟随全局', type: 'default' }
    : v === 1
      ? { label: '公开', type: 'success' }
      : { label: '隐藏', type: 'warning' }
  return h(NTag, { size: 'small', type: m.type as any, bordered: false }, { default: () => m.label })
}

const statusTag = (v: number) =>
  h(NTag, { size: 'small', type: v === 1 ? 'success' : 'default', bordered: false },
    { default: () => (v === 1 ? '进行中' : '已归档') })

const scopeTags = (scope: number[] | undefined) => {
  if (!scope || scope.length === 0) return h('span', { style: 'color:#999' }, '全学段')
  return h(NSpace, { size: 4, wrap: true }, {
    default: () => scope.map((g) => h(NTag, { size: 'small', bordered: false }, { default: () => GRADE_NAMES[g] || String(g) })),
  })
}

const columns: DataTableColumns<ExamVO> = [
  { title: '考试名称', key: 'examName', ellipsis: true },
  { title: '类型', key: 'examType', width: 90, render: (row) => examTypeTag(row.examType) },
  {
    title: '考试日期', key: 'examDate', width: 110,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.examDate || '-'),
  },
  {
    title: '学期', key: 'semester', width: 160,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.semester || '-'),
  },
  { title: '学段', key: 'stage', width: 80, render: (row) => stageTag(row.stage) },
  { title: '年级范围', key: 'gradeScope', width: 130, render: (row) => scopeTags(row.gradeScope) },
  { title: '成绩数', key: 'scoreCount', width: 80, render: (row) => row.scoreCount ?? 0 },
  { title: '状态', key: 'status', width: 90, render: (row) => statusTag(row.status) },
  { title: '排名发布', key: 'publishRank', width: 100, render: (row) => publishRankTag(row.publishRank) },
  {
    title: '操作', key: 'actions', width: 200, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('exam:edit') && row.status === 1 ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
          h(NPopconfirm, { onPositiveClick: () => doArchive(row.id) }, {
            default: () => '归档后不可再编辑，确认归档？',
            trigger: () => h(NButton, { size: 'tiny', type: 'warning' },
              { default: () => '归档', icon: () => h(ArchiveOutline) }),
          }),
        ] : []),
        ...(authStore.hasPermission('exam:delete') ? [
          h(NPopconfirm, { onPositiveClick: () => doDelete(row.id) }, {
            default: () => '确认删除该考试？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' },
              { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const gradeSelectorOptions = ref<{ label: string; value: number }[]>([])
const form = ref({
  examName: '',
  examType: 3 as number,
  examDate: null as number | null,
  semester: semesterOpts[0]?.value as string,
  stage: null as number | null,
  gradeScope: [] as number[],
  subjectScope: [] as number[],
  status: 1 as number,
  publishRank: -1 as number,
  remark: '',
})

watch(() => form.value.stage, (stage) => {
  gradeSelectorOptions.value = gradeOptions(stage)
  form.value.gradeScope = []
})

const rules: FormRules = {
  examName: { required: true, message: '请输入考试名称', trigger: ['input', 'blur'] },
  examType: { required: true, type: 'number', message: '请选择考试类型', trigger: ['change', 'blur'] },
  examDate: { required: true, type: 'number', message: '请选择考试日期', trigger: ['change', 'blur'] },
  semester: { required: true, message: '请选择学期', trigger: ['change', 'blur'] },
  stage: { required: true, type: 'number', message: '请选择学段', trigger: ['change', 'blur'] },
}

const fmtDate = (ts: number) => {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const parseDate = (s: string) => {
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : d.getTime()
}

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await getExamPage({
      page: page.value,
      pageSize: pageSize.value,
      stage: filterStage.value ?? undefined,
      examType: filterExamType.value ?? undefined,
      semester: filterSemester.value ?? undefined,
      examName: filterName.value || undefined,
    })
    data.value = res?.records || []
    total.value = res?.total || 0
  } catch (e: any) { message.error(e.message) } finally { loading.value = false }
}

const loadOptions = async () => {
  try {
    const [exams, courses]: any[] = await Promise.all([
      getExamList(),
      request.get('/course/list'),
    ])
    allExamOptions.value = exams || []
    subjectOptions.value = (courses || []).map((c: any) => ({ label: c.courseName, value: c.id }))
  } catch (_) { /* 下拉为空不阻断主流程 */ }
}

const resetFilter = () => {
  filterStage.value = null
  filterExamType.value = null
  filterSemester.value = null
  filterName.value = ''
  page.value = 1
  loadData()
}

const openAdd = () => {
  editingId.value = null
  form.value = {
    examName: '', examType: 3, examDate: Date.now(),
    semester: semesterOpts[0]?.value as string, stage: null,
    gradeScope: [], subjectScope: [], status: 1, publishRank: -1, remark: '',
  }
  gradeSelectorOptions.value = gradeOptions(null)
  showModal.value = true
}

const openEdit = (row: ExamVO) => {
  editingId.value = row.id
  form.value = {
    examName: row.examName,
    examType: row.examType,
    examDate: parseDate(row.examDate),
    semester: row.semester,
    stage: row.stage,
    gradeScope: [...(row.gradeScope || [])],
    subjectScope: [...(row.subjectScope || [])],
    status: row.status,
    publishRank: row.publishRank === null || row.publishRank === undefined ? -1 : row.publishRank,
    remark: row.remark || '',
  }
  gradeSelectorOptions.value = gradeOptions(row.stage)
  showModal.value = true
}

const handleSave = async () => {
  try { await formRef.value?.validate() } catch { return }
  const f = form.value
  const payload: any = {
    examName: f.examName,
    examType: f.examType,
    examDate: f.examDate ? fmtDate(f.examDate) : '',
    semester: f.semester,
    stage: f.stage,
    gradeScope: f.gradeScope,
    subjectScope: f.subjectScope,
    status: f.status,
    publishRank: f.publishRank === -1 ? null : f.publishRank,
    remark: f.remark,
  }
  try {
    if (editingId.value) {
      await updateExam(editingId.value, payload)
      message.success('编辑成功')
    } else {
      await createExam(payload)
      message.success('新增成功')
    }
    showModal.value = false
    await Promise.all([loadData(), loadOptions()])
  } catch (e: any) { message.error(e.message) }
}

const doArchive = async (id: number) => {
  try {
    await archiveExam(id)
    message.success('已归档')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const doDelete = async (id: number) => {
  try {
    await deleteExam(id)
    message.success('删除成功')
    await Promise.all([loadData(), loadOptions()])
  } catch (e: any) { message.error(e.message) }
}

onMounted(async () => {
  await Promise.all([loadData(), loadOptions()])
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><calendar-outline /></n-icon>
          <h3 class="text-lg font-semibold">考试管理</h3>
        </div>
        <n-space>
          <n-button v-if="authStore.hasPermission('exam:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增考试
          </n-button>
          <n-button @click="loadData">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>

      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <n-input v-model:value="filterName" placeholder="搜索考试名称" clearable style="width: 200px" @keyup.enter="page = 1; loadData()" />
        <n-select v-model:value="filterStage" :options="stageOptions" placeholder="学段" clearable style="width: 110px" />
        <n-select v-model:value="filterExamType" :options="examTypeOptions" placeholder="考试类型" clearable style="width: 130px" />
        <n-select v-model:value="filterSemester" :options="semesterOpts" placeholder="学期" clearable style="width: 170px" />
        <n-button type="primary" @click="page = 1; loadData()">
          <template #icon><n-icon><search-outline /></n-icon></template>
          筛选
        </n-button>
        <n-button @click="resetFilter">重置</n-button>
      </div>

      <n-data-table
        :columns="columns"
        :data="data"
        :loading="loading"
        :pagination="{ page: page, pageSize: pageSize, pageSizes: [10, 20, 50, 100], showSizePicker: true, showQuickJumper: true, prefix: ({ itemCount }: any) => `共 ${itemCount} 条`, onChange: (p: number) => { page = p; loadData() }, onUpdatePageSize: (size: number) => { pageSize = size; page = 1; loadData() } }"
        :bordered="false"
        :single-line="false"
        :scroll-x="1200"
      />
    </n-card>

    <n-modal v-model:show="showModal" :title="editingId ? '编辑考试' : '新增考试'" preset="card" style="width: 680px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="examName" label="考试名称">
            <n-input v-model:value="form.examName" placeholder="如：2025-2026学年第一学期期末考试" />
          </n-form-item-gi>
          <n-form-item-gi path="examType" label="考试类型">
            <n-select v-model:value="form.examType" :options="examTypeOptions" placeholder="请选择考试类型" />
          </n-form-item-gi>
          <n-form-item-gi path="examDate" label="考试日期">
            <n-date-picker v-model:value="form.examDate" type="date" clearable style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="semester" label="学期">
            <n-select v-model:value="form.semester" :options="semesterOpts" placeholder="请选择学期" />
          </n-form-item-gi>
          <n-form-item-gi path="stage" label="学段">
            <n-select v-model:value="form.stage" :options="stageOptions" placeholder="请选择学段" clearable />
          </n-form-item-gi>
          <n-form-item-gi path="gradeScope" label="年级范围（留空=全学段）">
            <n-select v-model:value="form.gradeScope" :options="gradeSelectorOptions" multiple clearable placeholder="全学段" />
          </n-form-item-gi>
          <n-form-item-gi path="subjectScope" label="科目范围（留空=全部科目）">
            <n-select v-model:value="form.subjectScope" :options="subjectOptions" multiple clearable filterable placeholder="全部科目" />
          </n-form-item-gi>
          <n-form-item-gi path="status" label="状态">
            <n-select v-model:value="form.status" :options="statusOptions" />
          </n-form-item-gi>
          <n-form-item-gi path="publishRank" label="排名发布">
            <n-select v-model:value="form.publishRank" :options="publishRankOptions" />
          </n-form-item-gi>
          <n-form-item-gi path="remark" label="备注" :span="2">
            <n-input v-model:value="form.remark" type="textarea" :rows="2" placeholder="选填" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showModal = false">取消</n-button>
          <n-button type="success" @click="handleSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>
