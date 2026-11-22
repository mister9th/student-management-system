<script setup lang="ts">
import { ref, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NInput, NModal,
  NForm, NFormItem, NAlert, useMessage,
} from 'naive-ui'
import { RefreshOutline, CreateOutline, DocumentTextOutline } from '@vicons/ionicons5'
import type { DataTableColumns } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import { uploadFile } from '@/utils/upload'
import { k12GradeOf } from '@/utils/k12'
import { getMyHomework, submitHomework } from '@/api/homework'
import type { HomeworkVO, SubmissionVO } from '@/types/api'

const authStore = useAuthStore()
const message = useMessage()

const data = ref<HomeworkVO[]>([])
const loading = ref(false)

const showSubmitModal = ref(false)
const current = ref<HomeworkVO | null>(null)
const form = ref({ content: '', attachments: [] as string[] })

/** 服务端可能以 mySubmission / submission 两种字段返回本人提交记录 */
const submissionOf = (row: HomeworkVO): SubmissionVO | null =>
  (row.mySubmission || row.submission || null) as SubmissionVO | null

const submitStatusTag = (row: HomeworkVO) => {
  const s = submissionOf(row)
  if (!s) return h(NTag, { size: 'small', type: 'warning', bordered: false }, { default: () => '未交' })
  if (s.status === 'graded') return h(NTag, { size: 'small', type: 'info', bordered: false }, { default: () => '已批改' })
  return h(NTag, { size: 'small', type: 'success', bordered: false }, {
    default: () => (s.isLate === 1 ? '已交(迟)' : '已交'),
  })
}

const gradeLevelTag = (s: SubmissionVO | null) => {
  if (!s || s.status !== 'graded' || s.score === null || s.score === undefined) {
    return h('span', { style: 'color:#999' }, '-')
  }
  const level = s.gradeLevel || k12GradeOf(s.score)
  const type = level === '优秀' ? 'success' : level === '良好' ? 'info' : level === '合格' ? 'warning' : 'error'
  return h(NTag, { size: 'small', type: type as any, bordered: false },
    { default: () => `${s.score} 分 · ${level}` })
}

const columns: DataTableColumns<HomeworkVO> = [
  { title: '作业标题', key: 'title', ellipsis: true },
  { title: '科目', key: 'subjectName', width: 100, render: (row) => row.subjectName || '-' },
  { title: '班级', key: 'className', width: 110, render: (row) => row.className || '-' },
  {
    title: '截止时间', key: 'dueTime', width: 150,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.dueTime || '-'),
  },
  {
    title: '预计时长', key: 'expectedMinutes', width: 100,
    render: (row) => `${row.expectedMinutes ?? 0} 分钟`,
  },
  { title: '作业要求', key: 'content', ellipsis: true, render: (row) => row.content || '-' },
  { title: '提交状态', key: 'submitStatus', width: 100, render: (row) => submitStatusTag(row) },
  { title: '分数等级', key: 'grade', width: 150, render: (row) => gradeLevelTag(submissionOf(row)) },
  {
    title: '操作', key: 'actions', width: 100, fixed: 'right',
    render: (row) => {
      const s = submissionOf(row)
      if (s?.status === 'graded') return h('span', { style: 'color:#999' }, '已批改')
      if (!authStore.hasPermission('homework:submit')) return h('span', { style: 'color:#999' }, '-')
      return h(NButton, { size: 'tiny', type: 'primary', onClick: () => openSubmit(row) },
        { default: () => (s ? '重交' : '提交'), icon: () => h(CreateOutline) })
    },
  },
]

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await getMyHomework()
    const list = Array.isArray(res) ? res : (res?.records || res?.list || [])
    data.value = list || []
  } catch (e: any) {
    message.error(e.message)
    data.value = []
  } finally {
    loading.value = false
  }
}

const openSubmit = (row: HomeworkVO) => {
  const s = submissionOf(row)
  current.value = row
  form.value = { content: s?.content || '', attachments: [...(s?.attachments || [])] }
  showSubmitModal.value = true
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

const doSubmit = async () => {
  if (!current.value) return
  try {
    await submitHomework({
      assignmentId: current.value.id,
      content: form.value.content,
      attachments: form.value.attachments,
    })
    message.success('提交成功')
    showSubmitModal.value = false
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

onMounted(loadData)
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><document-text-outline /></n-icon>
          <div>
            <h3 class="text-lg font-semibold">我的作业</h3>
            <p class="text-xs text-gray-400 mt-0.5">仅展示本班作业，提交状态与分数由服务端按本人返回</p>
          </div>
        </div>
        <n-button @click="loadData">
          <template #icon><n-icon><refresh-outline /></n-icon></template>
          刷新
        </n-button>
      </div>

      <n-alert type="info" :show-icon="false" class="mb-4">
        截止时间之后提交将标记为「迟交」；已批改的作业不可再修改提交。
      </n-alert>

      <n-data-table
        :columns="columns"
        :data="data"
        :loading="loading"
        :pagination="{ pageSize: 10, pageSizes: [10, 20, 50], showSizePicker: true }"
        :bordered="false"
        :single-line="false"
        :scroll-x="1050"
      />
    </n-card>

    <n-modal v-model:show="showSubmitModal" title="提交作业" preset="card" style="width: 620px">
      <div class="text-sm text-gray-500 mb-3">{{ current?.title }}</div>
      <n-form label-placement="top">
        <n-form-item label="作业内容">
          <n-input v-model:value="form.content" type="textarea" :rows="5" placeholder="请输入作业答案或说明" />
        </n-form-item>
        <n-form-item label="附件">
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
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showSubmitModal = false">取消</n-button>
          <n-button type="primary" @click="doSubmit">确认提交</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>
