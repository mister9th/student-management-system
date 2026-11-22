<script setup lang="ts">
import { ref, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NInput, NSelect, NDatePicker,
  NModal, NForm, NFormItemGi, NGrid, NPopconfirm, NInputNumber, NSwitch,
  NDrawer, NDrawerContent, NAlert, useMessage,
} from 'naive-ui'
import {
  AddOutline, PencilOutline, TrashOutline, RefreshOutline, SearchOutline,
  CalendarOutline, ListOutline, StatsChartOutline, ArchiveOutline,
  DocumentTextOutline, PersonOutline,
} from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { uploadFile } from '@/utils/upload'
import { semesterOptions, k12GradeOf } from '@/utils/k12'
import {
  getHomeworkPage, createHomework, updateHomework, withdrawHomework, deleteHomework,
  getSubmissions, gradeSubmission, getHomeworkStats, getHomeworkConfig, saveHomeworkConfig,
} from '@/api/homework'
import type {
  HomeworkVO, SubmissionVO, HomeworkStatsVO, HomeworkStatItem, ClassHomeworkStat,
} from '@/types/api'

const authStore = useAuthStore()
const message = useMessage()

const data = ref<HomeworkVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const showModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)

const semesterOpts = semesterOptions()
const statusOptions = [
  { label: '已发布', value: 1 },
  { label: '已撤回', value: 0 },
]

const filterTitle = ref('')
const filterClassId = ref<number | null>(null)
const filterSubjectId = ref<number | null>(null)
const filterSemester = ref<string | null>(null)
const filterStatus = ref<number | null>(null)

const classOptions = ref<{ label: string; value: number }[]>([])
const subjectOptions = ref<{ label: string; value: number }[]>([])

// ---- 表单 ----
const form = ref({
  classId: null as number | null,
  subjectId: null as number | null,
  title: '',
  content: '',
  dueTime: null as number | null,
  expectedMinutes: 30 as number | null,
  attachments: [] as string[],
  notify: true,
})

const rules: FormRules = {
  classId: { required: true, type: 'number', message: '请选择班级', trigger: ['change', 'blur'] },
  subjectId: { required: true, type: 'number', message: '请选择科目', trigger: ['change', 'blur'] },
  title: { required: true, message: '请输入作业标题', trigger: ['input', 'blur'] },
  dueTime: { required: true, type: 'number', message: '请选择截止时间', trigger: ['change', 'blur'] },
  expectedMinutes: {
    required: true, type: 'number', message: '请输入预计时长（0-480 分钟）', trigger: ['input', 'blur'],
  },
}

const fmtDateTime = (ts: number): string => {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
const parseDateTime = (s: string): number | null => {
  if (!s) return null
  const d = new Date(s.replace(/-/g, '/'))
  return isNaN(d.getTime()) ? null : d.getTime()
}

const statusTag = (v: number) =>
  h(NTag, { size: 'small', type: v === 1 ? 'success' : 'default', bordered: false },
    { default: () => (v === 1 ? '已发布' : '已撤回') })

const gradeLevelTag = (level: string | null, score?: number | null) => {
  const text = level || (score !== null && score !== undefined ? k12GradeOf(score) : '')
  if (!text) return h('span', { style: 'color:#999' }, '-')
  const type = text === '优秀' ? 'success' : text === '良好' ? 'info' : text === '合格' ? 'warning' : 'error'
  return h(NTag, { size: 'small', type: type as any, bordered: false }, { default: () => text })
}

const columns: DataTableColumns<HomeworkVO> = [
  // 无 width 的 title 列自动吸收剩余宽度
  { title: '作业标题', key: 'title', ellipsis: true },
  { title: '班级', key: 'className', width: 110, render: (row) => row.className || '-' },
  { title: '科目', key: 'subjectName', width: 100, render: (row) => row.subjectName || '-' },
  {
    title: '截止时间', key: 'dueTime', width: 150,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.dueTime || '-'),
  },
  {
    title: '预计时长', key: 'expectedMinutes', width: 100,
    render: (row) => `${row.expectedMinutes ?? 0} 分钟`,
  },
  {
    title: '提交', key: 'submittedCount', width: 100,
    render: (row) => (row.totalStudents !== undefined && row.totalStudents !== null
      ? `${row.submittedCount ?? 0}/${row.totalStudents}`
      : `${row.submittedCount ?? 0}`),
  },
  { title: '状态', key: 'status', width: 90, render: (row) => statusTag(row.status) },
  {
    title: '操作', key: 'actions', width: 250, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        h(NButton, {
          size: 'tiny', onClick: () => openSubmissions(row),
        }, { default: () => '查看提交', icon: () => h(ListOutline) }),
        ...(authStore.hasPermission('homework:edit') && row.status === 1 ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
          h(NPopconfirm, { onPositiveClick: () => doWithdraw(row.id) }, {
            default: () => '撤回后学生不可再提交，确认撤回？',
            trigger: () => h(NButton, { size: 'tiny', type: 'warning' },
              { default: () => '撤回', icon: () => h(ArchiveOutline) }),
          }),
        ] : []),
        ...((authStore.hasPermission('homework:delete') || authStore.hasPermission('homework:edit')) ? [
          h(NPopconfirm, { onPositiveClick: () => doDelete(row.id) }, {
            default: () => '确认删除该作业（含提交记录）？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' },
              { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

// ---- 提交列表抽屉 + 批改弹窗 ----
const showSubmissionDrawer = ref(false)
const currentAssignment = ref<HomeworkVO | null>(null)
const submissionData = ref<SubmissionVO[]>([])
const submissionLoading = ref(false)
const showGradeModal = ref(false)
const gradingRow = ref<SubmissionVO | null>(null)
const gradeForm = ref({ score: null as number | null, comment: '' })

const submissionColumns: DataTableColumns<SubmissionVO> = [
  { title: '学生', key: 'studentName', width: 100, render: (row) => row.studentName || '-' },
  {
    title: '提交时间', key: 'submitTime', width: 160,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.submitTime || '-'),
  },
  {
    title: '时效', key: 'isLate', width: 80,
    render: (row) => h(NTag, {
      size: 'small', type: row.isLate === 1 ? 'error' : 'success', bordered: false,
    }, { default: () => (row.isLate === 1 ? '迟交' : '按时') }),
  },
  {
    title: '状态', key: 'status', width: 90,
    render: (row) => h(NTag, {
      size: 'small', type: row.status === 'graded' ? 'info' : 'warning', bordered: false,
    }, { default: () => (row.status === 'graded' ? '已批改' : '已提交') }),
  },
  {
    title: '分数', key: 'score', width: 70,
    render: (row) => (row.score === null || row.score === undefined ? '-' : row.score),
  },
  { title: '等级', key: 'gradeLevel', width: 90, render: (row) => gradeLevelTag(row.gradeLevel, row.score) },
  { title: '评语', key: 'comment', ellipsis: true, render: (row) => row.comment || '-' },
  {
    title: '操作', key: 'actions', width: 90, fixed: 'right',
    render: (row) => authStore.hasPermission('homework:grade') && row.status !== 'graded'
      ? h(NButton, { size: 'tiny', type: 'primary', onClick: () => openGrade(row) },
        { default: () => '批改' })
      : h('span', { style: 'color:#999' }, '-'),
  },
]

const openSubmissions = async (row: HomeworkVO) => {
  currentAssignment.value = row
  showSubmissionDrawer.value = true
  submissionLoading.value = true
  try {
    const res: any = await getSubmissions(row.id)
    // 后端 /homework/submissions 返回分页对象 { records, total, ... }
    submissionData.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) {
    message.error(e.message)
    submissionData.value = []
  } finally {
    submissionLoading.value = false
  }
}

const openGrade = (row: SubmissionVO) => {
  gradingRow.value = row
  gradeForm.value = { score: row.score ?? null, comment: row.comment || '' }
  showGradeModal.value = true
}

const doGrade = async () => {
  if (!gradingRow.value) return
  if (gradeForm.value.score === null || gradeForm.value.score === undefined) {
    message.warning('请输入分数')
    return
  }
  try {
    await gradeSubmission(gradingRow.value.id, {
      score: gradeForm.value.score,
      comment: gradeForm.value.comment,
    })
    message.success('批改成功')
    showGradeModal.value = false
    await Promise.all([openSubmissions(currentAssignment.value!), loadData()])
  } catch (e: any) { message.error(e.message) }
}

// ---- 双减统计弹窗 ----
const showStatsModal = ref(false)
const statsLoading = ref(false)
const stats = ref<HomeworkStatsVO>({})
const thresholdInput = ref<number | null>(90)
const statColumns: DataTableColumns<HomeworkStatItem> = [
  { title: '作业', key: 'title', ellipsis: true, render: (row) => row.title || `#${row.id}` },
  { title: '已交/总数', key: 'submitted', width: 100, render: (row) => `${row.submittedCount}/${row.totalStudents}` },
  {
    // 后端 onTimeRate 已是 0-100 量纲（如 85.5 表示 85.5%），直接拼接百分号
    title: '按时率', key: 'onTimeRate', width: 90,
    render: (row) => `${Math.round((row.onTimeRate || 0) * 10) / 10}%`,
  },
  { title: '平均分', key: 'avgScore', width: 80, render: (row) => (row.avgScore == null ? '-' : row.avgScore) },
  { title: '预计(分)', key: 'avgExpectedMinutes', width: 90 },
  { title: '实际(天)', key: 'avgActualMinutes', width: 90 },
]
const classStatColumns: DataTableColumns<ClassHomeworkStat> = [
  { title: '班级', key: 'className' },
  { title: '预计总时长(分)', key: 'totalExpectedMinutes', width: 140 },
  { title: '生均(分/天)', key: 'avgPerStudent', width: 120 },
  {
    title: '是否超标', key: 'exceeded', width: 100,
    render: (row) => h(NTag, {
      size: 'small', type: row.exceeded ? 'error' : 'success', bordered: false,
    }, { default: () => (row.exceeded ? '超标' : '正常') }),
  },
]

const openStats = async () => {
  showStatsModal.value = true
  statsLoading.value = true
  try {
    stats.value = (await getHomeworkStats({ semester: filterSemester.value ?? undefined })) || {}
    thresholdInput.value = Number(stats.value?.threshold ?? 90)
  } catch (e: any) {
    message.error(e.message)
    stats.value = {}
  } finally {
    statsLoading.value = false
  }
  // 配置读取失败不阻断统计展示
  try {
    const c: any = await getHomeworkConfig()
    const t = c?.defaultMinutes ?? c?.threshold
    if (t !== undefined && t !== null) thresholdInput.value = Number(t)
  } catch (_) { /* 配置不可用时使用 stats.threshold 兜底 */ }
}
const saveThreshold = async () => {
  try {
    await saveHomeworkConfig({ defaultMinutes: thresholdInput.value ?? 90 })
    message.success('阈值已保存')
  } catch (e: any) { message.error(e.message) }
}

// ---- 数据加载 ----
const loadData = async () => {
  loading.value = true
  try {
    const res: any = await getHomeworkPage({
      page: page.value,
      pageSize: pageSize.value,
      title: filterTitle.value || undefined,
      classId: filterClassId.value ?? undefined,
      subjectId: filterSubjectId.value ?? undefined,
      semester: filterSemester.value ?? undefined,
      status: filterStatus.value ?? undefined,
    })
    data.value = res?.records || []
    total.value = res?.total || 0
  } catch (e: any) { message.error(e.message) } finally { loading.value = false }
}

const loadOptions = async () => {
  try {
    const [classes, courses]: any[] = await Promise.all([
      request.get('/class/page', { params: { page: 1, pageSize: 999 } }),
      request.get('/course/list'),
    ])
    classOptions.value = (classes?.records || []).map((c: any) => ({ label: c.className, value: c.id }))
    subjectOptions.value = (courses || []).map((c: any) => ({ label: c.courseName, value: c.id }))
  } catch (_) { /* 下拉为空不阻断主流程 */ }
}

const resetFilter = () => {
  filterTitle.value = ''
  filterClassId.value = null
  filterSubjectId.value = null
  filterSemester.value = null
  filterStatus.value = null
  page.value = 1
  loadData()
}

const fileInputRef = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const triggerUpload = () => fileInputRef.value?.click()
const onFileChange = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files || [])
  if (!files.length) return
  uploading.value = true
  try {
    for (const file of files) {
      const res = await uploadFile(file, { businessType: 'homework' })
      if (!form.value.attachments.includes(res.key)) form.value.attachments.push(res.key)
    }
    message.success('附件上传成功')
  } catch (err: any) {
    message.error(err.message || '附件上传失败')
  } finally {
    uploading.value = false
    input.value = ''
  }
}
const removeAttachment = (key: string) => {
  form.value.attachments = form.value.attachments.filter((k) => k !== key)
}
const fileBaseName = (key: string) => key.split('/').pop() || key

// ---- 新增 / 编辑 / 保存 ----
const openAdd = () => {
  editingId.value = null
  form.value = {
    classId: null, subjectId: null, title: '', content: '',
    dueTime: Date.now() + 24 * 3600 * 1000,
    expectedMinutes: 30, attachments: [], notify: true,
  }
  showModal.value = true
}

const openEdit = (row: HomeworkVO) => {
  editingId.value = row.id
  form.value = {
    classId: row.classId,
    subjectId: row.subjectId,
    title: row.title,
    content: row.content || '',
    dueTime: parseDateTime(row.dueTime),
    expectedMinutes: row.expectedMinutes,
    attachments: [...(row.attachments || [])],
    notify: false,
  }
  showModal.value = true
}

const handleSave = async () => {
  try { await formRef.value?.validate() } catch { return }
  const f = form.value
  const payload: any = {
    classId: f.classId,
    subjectId: f.subjectId,
    title: f.title,
    content: f.content,
    dueTime: f.dueTime ? fmtDateTime(f.dueTime) : '',
    expectedMinutes: f.expectedMinutes,
    attachments: f.attachments,
  }
  if (!editingId.value) payload.notify = f.notify
  try {
    if (editingId.value) {
      await updateHomework(editingId.value, payload)
      message.success('编辑成功')
    } else {
      await createHomework(payload)
      message.success('发布成功')
    }
    showModal.value = false
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const doWithdraw = async (id: number) => {
  try {
    await withdrawHomework(id)
    message.success('已撤回')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const doDelete = async (id: number) => {
  try {
    await deleteHomework(id)
    message.success('删除成功')
    await loadData()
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
          <n-icon size="22" color="#2080F0"><document-text-outline /></n-icon>
          <h3 class="text-lg font-semibold">作业管理</h3>
        </div>
        <n-space>
          <n-button v-if="authStore.hasPermission('homework:list')" @click="openStats">
            <template #icon><n-icon><stats-chart-outline /></n-icon></template>
            双减统计
          </n-button>
          <n-button v-if="authStore.hasPermission('homework:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            发布作业
          </n-button>
          <n-button @click="loadData">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>

      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <n-input v-model:value="filterTitle" placeholder="搜索作业标题" clearable style="width: 200px"
          @keyup.enter="page = 1; loadData()" />
        <n-select v-model:value="filterClassId" :options="classOptions" placeholder="班级" clearable
          filterable style="width: 150px" />
        <n-select v-model:value="filterSubjectId" :options="subjectOptions" placeholder="科目" clearable
          filterable style="width: 130px" />
        <n-select v-model:value="filterSemester" :options="semesterOpts" placeholder="学期" clearable
          style="width: 170px" />
        <n-select v-model:value="filterStatus" :options="statusOptions" placeholder="状态" clearable
          style="width: 110px" />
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
        :scroll-x="1100"
      />
    </n-card>

    <!-- 作业表单 -->
    <n-modal v-model:show="showModal" :title="editingId ? '编辑作业' : '发布作业'" preset="card" style="width: 720px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="classId" label="班级">
            <n-select v-model:value="form.classId" :options="classOptions" filterable placeholder="请选择班级" />
          </n-form-item-gi>
          <n-form-item-gi path="subjectId" label="科目">
            <n-select v-model:value="form.subjectId" :options="subjectOptions" filterable placeholder="请选择科目" />
          </n-form-item-gi>
          <n-form-item-gi path="title" label="作业标题" :span="2">
            <n-input v-model:value="form.title" placeholder="如：第三章课后练习" />
          </n-form-item-gi>
          <n-form-item-gi path="dueTime" label="截止时间">
            <n-date-picker v-model:value="form.dueTime" type="datetime" format="yyyy-MM-dd HH:mm"
              clearable style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="expectedMinutes" label="预计时长（分钟，0-480）">
            <n-input-number v-model:value="form.expectedMinutes" :min="0" :max="480" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi label="作业内容" :span="2">
            <n-input v-model:value="form.content" type="textarea" :rows="4" placeholder="请输入作业要求（选填）" />
          </n-form-item-gi>
          <n-form-item-gi label="附件" :span="2">
            <n-space vertical>
              <n-space>
                <n-button :loading="uploading" @click="triggerUpload">
                  <template #icon><n-icon><document-text-outline /></n-icon></template>
                  上传附件
                </n-button>
                <input ref="fileInputRef" type="file" multiple style="display:none" @change="onFileChange" />
              </n-space>
              <n-space v-if="form.attachments.length" :size="4" wrap>
                <n-tag v-for="k in form.attachments" :key="k" size="small" closable
                  @close="removeAttachment(k)">{{ fileBaseName(k) }}</n-tag>
              </n-space>
            </n-space>
          </n-form-item-gi>
          <n-form-item-gi v-if="!editingId" label="发布后通知学生" :span="2">
            <n-switch v-model:value="form.notify" />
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

    <!-- 提交列表 -->
    <n-drawer v-model:show="showSubmissionDrawer" :width="820">
      <n-drawer-content :title="`${currentAssignment?.title || ''} · 提交情况`" closable>
        <n-data-table
          :columns="submissionColumns"
          :data="submissionData"
          :loading="submissionLoading"
          :bordered="false"
          :single-line="false"
          :scroll-x="820"
          size="small"
        />
      </n-drawer-content>
    </n-drawer>

    <!-- 批改 -->
    <n-modal v-model:show="showGradeModal" title="批改作业" preset="card" style="width: 460px">
      <n-form label-placement="top">
        <n-form-item label="学生">
          <n-input :value="gradingRow?.studentName || ''" readonly />
        </n-form-item>
        <n-form-item label="分数（0-100）">
          <n-input-number v-model:value="gradeForm.score" :min="0" :max="100" style="width: 100%" />
        </n-form-item>
        <n-form-item label="评语（选填）">
          <n-input v-model:value="gradeForm.comment" type="textarea" :rows="3" placeholder="选填" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showGradeModal = false">取消</n-button>
          <n-button type="primary" @click="doGrade">提交批改</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 双减统计 -->
    <n-modal v-model:show="showStatsModal" title="作业统计与双减时长" preset="card" style="width: 860px">
      <n-alert type="info" :show-icon="false" class="mb-3">
        预计时长统计用于双减合规检查；阈值为每生每天作业总时长上限，超过即标红提示。
      </n-alert>
      <div class="flex items-center gap-2 mb-3 flex-wrap" v-if="authStore.hasPermission('homework:edit')">
        <span class="text-sm">每日时长阈值（分钟）：</span>
        <n-input-number v-model:value="thresholdInput" :min="1" :max="600" style="width: 140px" />
        <n-button size="small" type="primary" @click="saveThreshold">保存阈值</n-button>
      </div>
      <div class="text-sm font-semibold mb-2">各作业统计</div>
      <n-data-table :columns="statColumns" :data="stats.items || []" :loading="statsLoading"
        :bordered="false" :single-line="false" size="small" />
      <div class="text-sm font-semibold mt-4 mb-2">按班级汇总</div>
      <n-data-table :columns="classStatColumns" :data="stats.classes || []" :loading="statsLoading"
        :bordered="false" :single-line="false" size="small" />
    </n-modal>
  </div>
</template>
