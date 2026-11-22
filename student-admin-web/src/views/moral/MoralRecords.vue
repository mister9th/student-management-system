<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NInput, NSelect,
  NInputNumber, NDatePicker, NModal, NForm, NFormItemGi, NGrid,
  useMessage, NPopconfirm,
} from 'naive-ui'
import {
  AddOutline, TrashOutline, RefreshOutline, SparklesOutline,
  CheckmarkOutline, CloseOutline,
} from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import {
  getMoralRecords, createMoralRecord, deleteMoralRecord, approveMoralRecord,
} from '@/api/moral'
import request from '@/utils/request'

const authStore = useAuthStore()
const message = useMessage()

const data = ref<any[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const showModal = ref(false)
const formRef = ref<FormInst | null>(null)
const searchName = ref('')
const searchStatus = ref<string | null>(null)
const studentOptions = ref<{ label: string; value: number }[]>([])

const categoryOptions = [
  { label: '学习', value: '学习' },
  { label: '纪律', value: '纪律' },
  { label: '卫生', value: '卫生' },
  { label: '活动', value: '活动' },
  { label: '其他', value: '其他' },
]

const statusOptions = [
  { label: '待审核', value: 'Pending' },
  { label: '已通过', value: 'Approved' },
  { label: '已驳回', value: 'Rejected' },
]

const formatDate = (d: Date) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const form = ref({
  studentId: null as number | null,
  studentName: '',
  category: null as string | null,
  score: null as number | null,
  description: '',
  recordDate: null as string | null,
})

const dateValue = computed(() => {
  if (!form.value.recordDate) return null
  const t = new Date(form.value.recordDate).getTime()
  return Number.isNaN(t) ? null : t
})

const rules: FormRules = {
  studentId: { required: true, type: 'number', message: '请选择学生', trigger: ['change', 'blur'] },
  category: { required: true, message: '请选择类别', trigger: ['change', 'blur'] },
  score: { required: true, type: 'number', message: '请输入分值', trigger: ['input', 'blur'] },
  recordDate: { required: true, message: '请选择日期', trigger: ['change', 'blur'] },
}

const statusTag = (status: string) => {
  const map: Record<string, { label: string; type: string }> = {
    Pending: { label: '待审核', type: 'warning' },
    Approved: { label: '已通过', type: 'success' },
    Rejected: { label: '已驳回', type: 'error' },
  }
  const m = map[status] || { label: status || '未知', type: 'default' }
  return h(NTag, { size: 'small', type: m.type as any }, { default: () => m.label })
}

const columns: DataTableColumns<any> = [
  { title: '学生', key: 'studentName', width: 110 },
  { title: '类别', key: 'category', width: 90 },
  { title: '分值', key: 'scoreChange', width: 80 },
  { title: '说明', key: 'note', ellipsis: true },
  { title: '日期', key: 'date', width: 120 },
  { title: '状态', key: 'status', width: 90, render: (row) => statusTag(row.status) },
  {
    title: '操作', key: 'actions', width: 200, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(row.status === 'Pending' && authStore.hasPermission('moral:approve') ? [
          h(NPopconfirm, { onPositiveClick: () => doApprove(row.id, 'approve') }, {
            default: () => '确认通过该记录？',
            trigger: () => h(NButton, { size: 'tiny', type: 'success' }, { default: () => '通过', icon: () => h(CheckmarkOutline) }),
          }),
          h(NPopconfirm, { onPositiveClick: () => doApprove(row.id, 'reject') }, {
            default: () => '确认驳回该记录？',
            trigger: () => h(NButton, { size: 'tiny', type: 'warning' }, { default: () => '驳回', icon: () => h(CloseOutline) }),
          }),
        ] : []),
        ...(authStore.hasPermission('moral:delete') ? [
          h(NPopconfirm, { onPositiveClick: () => doDelete(row.id) }, {
            default: () => '确认删除该记录？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const resolveStudentId = () => {
  const kw = searchName.value.trim()
  if (!kw) return undefined
  const found = studentOptions.value.find((s) => s.label.includes(kw))
  return found ? found.value : -1
}

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await getMoralRecords({
      page: page.value,
      pageSize: pageSize.value,
      studentId: resolveStudentId(),
      status: searchStatus.value,
    })
    data.value = res?.records || []
    total.value = res?.total || 0
  } catch (e: any) { message.error(e.message) } finally { loading.value = false }
}

const loadStudents = async () => {
  try {
    const list: any[] = (await request.get('/user/student/list')) || []
    studentOptions.value = list.map((s: any) => ({ label: `${s.realName} (${s.studentNo})`, value: s.id }))
  } catch (_) { studentOptions.value = [] }
}

const handleStudentChange = (value: number | null) => {
  form.value.studentId = value
  const found = studentOptions.value.find((s) => s.value === value)
  form.value.studentName = found ? found.label.replace(/ \([^)]*\)$/, '') : ''
}

const handleDateChange = (value: number | null) => {
  form.value.recordDate = value ? formatDate(new Date(value)) : null
}

const doApprove = async (id: number, action: string) => {
  try {
    await approveMoralRecord(id, action === 'approve' ? 'Approved' : 'Rejected')
    message.success(action === 'approve' ? '已通过' : '已驳回')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const openAdd = () => {
  form.value = {
    studentId: null, studentName: '', category: null,
    score: null, description: '', recordDate: formatDate(new Date()),
  }
  showModal.value = true
}

const handleSave = async () => {
  try { await formRef.value?.validate() } catch { return }
  try {
    await createMoralRecord({
      studentId: form.value.studentId,
      studentName: form.value.studentName,
      category: form.value.category,
      scoreChange: form.value.score,
      note: form.value.description,
      date: form.value.recordDate,
    })
    message.success('新增成功')
    showModal.value = false
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const doDelete = async (id: number) => {
  try {
    await deleteMoralRecord(id)
    message.success('删除成功')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

onMounted(async () => {
  await Promise.all([loadData(), loadStudents()])
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><sparkles-outline /></n-icon>
          <h3 class="text-lg font-semibold">德育记录</h3>
        </div>
        <n-space>
          <n-button v-if="authStore.hasPermission('moral:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增记录
          </n-button>
          <n-button @click="loadData">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>
      <div class="flex items-center gap-3 mb-4">
        <n-input v-model:value="searchName" placeholder="搜索学生姓名" clearable style="width: 220px" @keyup.enter="loadData" />
        <n-select v-model:value="searchStatus" :options="statusOptions" placeholder="审核状态" clearable style="width: 150px" />
        <n-button type="primary" @click="loadData">搜索</n-button>
      </div>
      <n-data-table
        :columns="columns"
        :data="data"
        :loading="loading"
        :pagination="{ page: page, pageSize: pageSize, pageSizes: [10, 20, 50, 100], showSizePicker: true, showQuickJumper: true, prefix: ({ itemCount }: any) => `共 ${itemCount} 条`, onChange: (p: number) => { page = p; loadData() }, onUpdatePageSize: (size: number) => { pageSize = size; page = 1; loadData() } }"
        :bordered="false"
        :single-line="false"
      />
    </n-card>

    <n-modal v-model:show="showModal" title="新增德育记录" preset="card" style="width: 640px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="studentId" label="学生">
            <n-select :value="form.studentId" :options="studentOptions" filterable placeholder="请选择学生" @update:value="handleStudentChange" />
          </n-form-item-gi>
          <n-form-item-gi path="studentName" label="学生姓名">
            <n-input v-model:value="form.studentName" readonly placeholder="选择学生后自动填充" />
          </n-form-item-gi>
          <n-form-item-gi path="category" label="类别">
            <n-select v-model:value="form.category" :options="categoryOptions" placeholder="请选择类别" />
          </n-form-item-gi>
          <n-form-item-gi path="score" label="分值">
            <n-input-number v-model:value="form.score" placeholder="请输入分值" />
          </n-form-item-gi>
          <n-form-item-gi path="recordDate" label="日期">
            <n-date-picker :value="dateValue" type="date" placeholder="请选择日期" style="width: 100%" @update:value="handleDateChange" />
          </n-form-item-gi>
          <n-form-item-gi path="description" label="说明" span="2">
            <n-input v-model:value="form.description" type="textarea" :rows="3" placeholder="请输入说明" />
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
