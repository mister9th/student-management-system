<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NInput, NSelect,
  NModal, NForm, NFormItemGi, NGrid, NPopconfirm, NEmpty, NInputNumber, useMessage,
} from 'naive-ui'
import {
  AddOutline, PencilOutline, TrashOutline, RefreshOutline,
  SparklesOutline, SearchOutline, StatsChartOutline,
} from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import { getFiveEduPage, getFiveEduSummary, createFiveEdu, updateFiveEdu, deleteFiveEdu } from '@/api/moral'
import request from '@/utils/request'
import { semesterOptions, gradeOptions } from '@/utils/k12'
import type { FiveEduVO, FiveEduSummaryVO } from '@/types/api'

const authStore = useAuthStore()
const message = useMessage()

const DATA_DEFS = [
  { key: 'de', label: '德', full: '德育', type: 'success' },
  { key: 'zhi', label: '智', full: '智育', type: 'info' },
  { key: 'ti', label: '体', full: '体育', type: 'warning' },
  { key: 'mei', label: '美', full: '美育', type: 'error' },
  { key: 'lao', label: '劳', full: '劳育', type: 'primary' },
] as const
const DIMENSION_OPTIONS = DATA_DEFS.map((d) => ({ label: `${d.label} · ${d.full}`, value: d.key }))
const LEVEL_OPTIONS = [
  { label: '1 · 待提高', value: 1 },
  { label: '2 · 合格', value: 2 },
  { label: '3 · 良好', value: 3 },
  { label: '4 · 优秀', value: 4 },
]
const semesterOpts = semesterOptions()

const data = ref<FiveEduVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const showModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)

type StudentOption = { label: string; value: number; grade: number; classId: number }
const gradeOpts = gradeOptions(null)
const allStudents = ref<StudentOption[]>([])
const studentOptions = ref<StudentOption[]>([])
const classOptions = ref<{ label: string; value: number }[]>([])
const filterGrade = ref<number | null>(null)
const filterClassId = ref<number | null>(null)
const filterStudentId = ref<number | null>(null)
const filterDimension = ref<string | null>(null)
const filterSemester = ref<string | null>(null)

// 汇总视图（独立于筛选行的一组年级/班级）
const showSummary = ref(false)
const summaryLoading = ref(false)
const summaryGrade = ref<number | null>(null)
const summaryClassId = ref<number | null>(null)
const summaryClassOptions = ref<{ label: string; value: number }[]>([])
const summaryStudentId = ref<number | null>(null)
const summarySemester = ref<string | null>(null)
const summary = ref<FiveEduSummaryVO | null>(null)

// 新增/编辑弹窗的年级-班级-学生级联（独立于筛选行与汇总弹窗）
const formGrade = ref<number | null>(null)
const formClassId = ref<number | null>(null)
const formClassOptions = ref<{ label: string; value: number }[]>([])

// 级联：学生选项按年级/班级即时过滤（全量数据只加载一次）
const filteredStudents = computed<StudentOption[]>(() => allStudents.value.filter(
  (s) => (filterGrade.value == null || s.grade === filterGrade.value)
      && (filterClassId.value == null || s.classId === filterClassId.value),
))
const filteredSummaryStudents = computed<StudentOption[]>(() => allStudents.value.filter(
  (s) => (summaryGrade.value == null || s.grade === summaryGrade.value)
      && (summaryClassId.value == null || s.classId === summaryClassId.value),
))
const filteredFormStudents = computed<StudentOption[]>(() => allStudents.value.filter(
  (s) => (formGrade.value == null || s.grade === formGrade.value)
      && (formClassId.value == null || s.classId === formClassId.value),
))

const dimensionTag = (dim: string) => {
  const d = DATA_DEFS.find((x) => x.key === dim)
  return h(NTag, { size: 'small', type: (d?.type || 'default') as any, bordered: false },
    { default: () => `${d?.label || dim} · ${d?.full || ''}` })
}

const levelTag = (level: number) => {
  const m: Record<number, { label: string; type: string }> = {
    1: { label: '待提高', type: 'error' },
    2: { label: '合格', type: 'warning' },
    3: { label: '良好', type: 'info' },
    4: { label: '优秀', type: 'success' },
  }
  const cur = m[level] || { label: '未知', type: 'default' }
  return h(NTag, { size: 'small', type: cur.type as any, bordered: false }, { default: () => cur.label })
}

const tagNodes = (tags: string[] | undefined) => {
  if (!tags || tags.length === 0) return h('span', { style: 'color:#999' }, '-')
  return h(NSpace, { size: 4, wrap: true }, {
    default: () => tags.map((t) => h(NTag, { size: 'small', bordered: false }, { default: () => t })),
  })
}

const columns: DataTableColumns<FiveEduVO> = [
  { title: '学生', key: 'studentName', width: 100 },
  { title: '班级', key: 'className', width: 100, render: (row) => row.className || '-' },
  {
    title: '学期', key: 'semester', width: 150,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.semester || '-'),
  },
  { title: '维度', key: 'dimension', width: 120, render: (row) => dimensionTag(row.dimension) },
  { title: '等级', key: 'level', width: 90, render: (row) => levelTag(row.level) },
  { title: '标签', key: 'tags', ellipsis: true, render: (row) => tagNodes(row.tags) },
  { title: '备注', key: 'note', ellipsis: true, render: (row) => row.note || '-' },
  {
    title: '记录时间', key: 'createTime', width: 150,
    render: (row) => h('span', { style: 'white-space:nowrap' }, (row.createTime || '').replace('T', ' ').slice(0, 16)),
  },
  {
    title: '操作', key: 'actions', width: 140, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('fiveedu:edit') ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
        ] : []),
        ...(authStore.hasPermission('fiveedu:edit') ? [
          h(NPopconfirm, { onPositiveClick: () => doDelete(row.id) }, {
            default: () => '确认删除该记录？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' },
              { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const form = ref({
  studentId: null as number | null,
  semester: semesterOpts[0]?.value as string,
  dimension: null as string | null,
  level: 2 as number,
  tagsText: '',
  note: '',
})

const rules: FormRules = {
  studentId: { required: true, type: 'number', message: '请选择学生', trigger: ['change', 'blur'] },
  semester: { required: true, message: '请选择学期', trigger: ['change', 'blur'] },
  dimension: { required: true, message: '请选择维度', trigger: ['change', 'blur'] },
  level: { required: true, type: 'number', message: '请选择等级', trigger: ['change', 'blur'] },
}

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await getFiveEduPage({
      page: page.value,
      pageSize: pageSize.value,
      studentId: filterStudentId.value ?? undefined,
      dimension: filterDimension.value ?? undefined,
      semester: filterSemester.value ?? undefined,
    })
    data.value = res?.records || []
    total.value = res?.total || 0
  } catch (e: any) { message.error(e.message) } finally { loading.value = false }
}

const loadStudents = async () => {
  try {
    const list: any[] = (await request.get('/user/student/list')) || []
    allStudents.value = list.map((s: any) => ({
      label: `${s.realName} (${s.className || s.studentNo || s.id})`,
      value: s.id,
      grade: Number(s.grade) || 0,
      classId: Number(s.classId) || 0,
    }))
    studentOptions.value = allStudents.value
  } catch (_) { allStudents.value = []; studentOptions.value = [] }
}

const loadClassOptions = async (grade: number | null, target: 'filter' | 'summary' | 'form') => {
  try {
    const res: any = await request.get('/class/page', {
      params: { page: 1, pageSize: 999, grade: grade ?? undefined },
    })
    const opts = (res?.records || []).map((c: any) => ({ label: c.className, value: c.id }))
    if (target === 'filter') classOptions.value = opts
    else if (target === 'summary') summaryClassOptions.value = opts
    else formClassOptions.value = opts
  } catch (_) {
    if (target === 'filter') classOptions.value = []
    else if (target === 'summary') summaryClassOptions.value = []
    else formClassOptions.value = []
  }
}

const onFilterGradeChange = async (grade: number | null) => {
  filterClassId.value = null
  filterStudentId.value = null
  await loadClassOptions(grade, 'filter')
}
const onFilterClassChange = () => { filterStudentId.value = null }
const onSummaryGradeChange = async (grade: number | null) => {
  summaryClassId.value = null
  summaryStudentId.value = null
  await loadClassOptions(grade, 'summary')
}
const onSummaryClassChange = () => { summaryStudentId.value = null }
const onFormGradeChange = async (grade: number | null) => {
  formClassId.value = null
  form.value.studentId = null
  await loadClassOptions(grade, 'form')
}
const onFormClassChange = () => { form.value.studentId = null }

const resetFilter = () => {
  filterGrade.value = null
  filterClassId.value = null
  filterStudentId.value = null
  filterDimension.value = null
  filterSemester.value = null
  page.value = 1
  loadClassOptions(null, 'filter')
  loadData()
}

const openAdd = () => {
  editingId.value = null
  formGrade.value = null
  formClassId.value = null
  formClassOptions.value = []
  form.value = {
    studentId: null, semester: semesterOpts[0]?.value as string,
    dimension: null, level: 2, tagsText: '', note: '',
  }
  showModal.value = true
}

const openEdit = async (row: FiveEduVO) => {
  editingId.value = row.id
  form.value = {
    studentId: row.studentId,
    semester: row.semester,
    dimension: row.dimension,
    level: row.level,
    tagsText: (row.tags || []).join('，'),
    note: row.note || '',
  }
  // 按被编辑学生反推年级/班级，保证下拉能正确定位到该生
  const stu = allStudents.value.find((s) => s.value === row.studentId)
  formGrade.value = stu?.grade ?? null
  await loadClassOptions(formGrade.value, 'form')
  formClassId.value = stu?.classId ?? null
  showModal.value = true
}

const handleSave = async () => {
  try { await formRef.value?.validate() } catch { return }
  const f = form.value
  const tags = f.tagsText.split(/[,，]/).map((t) => t.trim()).filter(Boolean)
  const payload: any = {
    studentId: f.studentId,
    semester: f.semester,
    dimension: f.dimension,
    level: f.level,
    tags,
    note: f.note,
  }
  try {
    if (editingId.value) {
      await updateFiveEdu(editingId.value, payload)
      message.success('编辑成功')
    } else {
      await createFiveEdu(payload)
      message.success('打标成功')
    }
    showModal.value = false
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const doDelete = async (id: number) => {
  try {
    await deleteFiveEdu(id)
    message.success('删除成功')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const loadSummary = async () => {
  if (!summaryStudentId.value) { message.warning('请选择学生'); return }
  summaryLoading.value = true
  try {
    const res: any = await getFiveEduSummary({
      studentId: summaryStudentId.value,
      semester: summarySemester.value ?? undefined,
    })
    summary.value = res || null
  } catch (e: any) { message.error(e.message) } finally { summaryLoading.value = false }
}

const summaryMax = computed(() => {
  const f = summary.value?.fiveEdu
  if (!f) return 12
  return Math.max(12, ...DATA_DEFS.map((d) => Number((f as any)[d.key] || 0)))
})

onMounted(async () => {
  await loadStudents()
  await Promise.all([loadData(), loadClassOptions(null, 'filter'), loadClassOptions(null, 'summary')])
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#18A058"><sparkles-outline /></n-icon>
          <h3 class="text-lg font-semibold">五育综评打标</h3>
        </div>
        <n-space>
          <n-button type="primary" secondary @click="showSummary = true">
            <template #icon><n-icon><stats-chart-outline /></n-icon></template>
            学生综评汇总
          </n-button>
          <n-button v-if="authStore.hasPermission('fiveedu:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增打标
          </n-button>
          <n-button @click="loadData">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>

      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <n-select v-model:value="filterGrade" :options="gradeOpts" placeholder="年级" clearable style="width: 110px" @update:value="onFilterGradeChange" />
        <n-select v-model:value="filterClassId" :options="classOptions" placeholder="班级" filterable clearable style="width: 130px" @update:value="onFilterClassChange" />
        <n-select v-model:value="filterStudentId" :options="filteredStudents" placeholder="按学生筛选" filterable clearable style="width: 200px" />
        <n-select v-model:value="filterDimension" :options="DIMENSION_OPTIONS" placeholder="维度" clearable style="width: 130px" />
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
        :scroll-x="1180"
      />
    </n-card>

    <n-modal v-model:show="showModal" :title="editingId ? '编辑打标' : '新增打标'" preset="card" style="width: 620px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi label="年级">
            <n-select v-model:value="formGrade" :options="gradeOpts" clearable placeholder="先选年级" @update:value="onFormGradeChange" />
          </n-form-item-gi>
          <n-form-item-gi label="班级">
            <n-select v-model:value="formClassId" :options="formClassOptions" clearable placeholder="再选班级" @update:value="onFormClassChange" />
          </n-form-item-gi>
          <n-form-item-gi path="studentId" label="学生">
            <n-select v-model:value="form.studentId" :options="filteredFormStudents" filterable clearable placeholder="请选择学生" />
          </n-form-item-gi>
          <n-form-item-gi path="semester" label="学期">
            <n-select v-model:value="form.semester" :options="semesterOpts" placeholder="请选择学期" />
          </n-form-item-gi>
          <n-form-item-gi path="dimension" label="维度">
            <n-select v-model:value="form.dimension" :options="DIMENSION_OPTIONS" placeholder="请选择维度" />
          </n-form-item-gi>
          <n-form-item-gi path="level" label="等级">
            <n-select v-model:value="form.level" :options="LEVEL_OPTIONS" placeholder="请选择等级" />
          </n-form-item-gi>
          <n-form-item-gi path="tagsText" label="标签（多个用逗号分隔）" :span="2">
            <n-input v-model:value="form.tagsText" placeholder="如：助人为乐，科技创新，体育达人" />
          </n-form-item-gi>
          <n-form-item-gi path="note" label="备注" :span="2">
            <n-input v-model:value="form.note" type="textarea" :rows="2" placeholder="选填" />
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

    <n-modal v-model:show="showSummary" title="学生综评汇总" preset="card" style="width: 620px">
      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <n-select v-model:value="summaryGrade" :options="gradeOpts" clearable placeholder="年级" style="width: 100px" @update:value="onSummaryGradeChange" />
        <n-select v-model:value="summaryClassId" :options="summaryClassOptions" filterable clearable placeholder="班级" style="width: 120px" @update:value="onSummaryClassChange" />
        <n-select v-model:value="summaryStudentId" :options="filteredSummaryStudents" filterable clearable placeholder="选择学生" style="flex:1;min-width:160px" />
        <n-select v-model:value="summarySemester" :options="semesterOpts" clearable placeholder="全部学期" style="width: 150px" />
        <n-button type="primary" @click="loadSummary">查询</n-button>
      </div>
      <div v-if="summaryLoading" class="py-10 text-center text-gray-400">加载中...</div>
      <n-empty v-else-if="!summary" description="暂无汇总数据，请先选择学生查询" />
      <div v-else>
        <div class="mb-2 text-sm text-gray-500">
          {{ summary.studentName || '学生' }} · {{ summary.semester || '全部学期' }}
        </div>
        <div v-for="d in DATA_DEFS" :key="d.key" class="mb-3">
          <div class="flex justify-between text-sm mb-1">
            <span>{{ d.label }} · {{ d.full }}</span>
            <span>{{ Number((summary.fiveEdu as any)[d.key] || 0) }} 分</span>
          </div>
          <div class="w-full h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
            <div
              class="h-full rounded-full transition-all"
              :style="{
                width: Math.min(100, (Number((summary.fiveEdu as any)[d.key] || 0) / summaryMax) * 100) + '%',
                background: ({ success: '#18a058', info: '#2080f0', warning: '#f0a020', error: '#d03050', primary: '#7c3aed' } as any)[d.type],
              }"
            />
          </div>
        </div>
        <div v-if="summary.recentTags && summary.recentTags.length" class="mt-4">
          <div class="text-sm text-gray-500 mb-1">最近标签</div>
          <n-space size="small">
            <n-tag v-for="t in summary.recentTags" :key="t" size="small">{{ t }}</n-tag>
          </n-space>
        </div>
      </div>
    </n-modal>
  </div>
</template>
