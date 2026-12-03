<script setup lang="ts">
/** 批量导入科目弹窗：选文件 → 解析预览 → 分批提交 → 成功/失败明细 → 刷新列表 */
import { ref, computed, watch, h } from 'vue'
import { NAlert, NButton, NDataTable, NIcon, NModal, NSpace, NTag, useMessage } from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { DownloadOutline, CloudUploadOutline } from '@vicons/ionicons5'
import { STAGES } from '@/utils/k12'
import { batchImportCourses } from '@/api/course'
import {
  parseCourseFile, downloadCourseImportTemplate,
  type CourseImportParseResult, type CourseImportRow,
} from '@/utils/course-import'

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  (e: 'imported'): void
}>()

const message = useMessage()
const fileInput = ref<HTMLInputElement | null>(null)
const parsing = ref(false)
const importing = ref(false)
const parseResult = ref<CourseImportParseResult | null>(null)
const result = ref<{ total: number; successCount: number; failCount: number; failures: Array<{ row: number; name: string; reason: string }> } | null>(null)

const BATCH_SIZE = 200
const PREVIEW_LIMIT = 10
const validRows = computed(() => (parseResult.value?.rows || []).filter((r) => !r.issue))
const invalidCount = computed(() => (parseResult.value?.rows || []).filter((r) => !!r.issue).length)
const close = () => emit('update:show', false)

watch(() => props.show, (v) => {
  if (!v) return
  parseResult.value = null
  result.value = null
  if (fileInput.value) fileInput.value.value = ''
})

const onFileChange = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  parsing.value = true
  result.value = null
  try {
    const parsed = await parseCourseFile(file)
    parseResult.value = parsed
    if (parsed.error) message.error(parsed.error)
    else message.success(`已解析 ${parsed.rows.length} 行，可导入 ${validRows.value.length} 行`)
  } finally {
    parsing.value = false
    input.value = ''
  }
}

const startImport = async () => {
  if (!validRows.value.length) { message.warning('没有可导入的数据行'); return }
  importing.value = true
  result.value = null
  const rows = validRows.value.slice()
  const failures = (parseResult.value?.rows || [])
    .filter((r) => !!r.issue)
    .map((r) => ({ row: r.row, name: r.courseName, reason: `导入前校验：${r.issue}` }))
  let successCount = 0
  try {
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const res: any = await batchImportCourses(rows.slice(i, i + BATCH_SIZE), false)
      successCount += res.successCount || 0
      failures.push(...(res.failures || []))
    }
    failures.sort((a, b) => a.row - b.row)
    result.value = {
      total: (parseResult.value?.rows || []).length,
      successCount, failCount: failures.length, failures,
    }
    if (successCount > 0) { message.success(`成功导入 ${successCount} 个科目`); emit('imported') }
    if (failures.length) message.warning(`${failures.length} 行未导入，请查看失败原因`)
  } catch (e: any) {
    message.error(e?.message || '提交导入失败')
  } finally { importing.value = false }
}

const columns: DataTableColumns<CourseImportRow> = [
  { title: '行号', key: 'row', width: 60 },
  { title: '科目名称', key: 'courseName', width: 100 },
  {
    title: '学段', key: 'stage', width: 80,
    render: (r) => STAGES.find((s) => s.value === r.stage)?.label || '-',
  },
  { title: '年级范围', key: 'gradeScope', width: 100 },
  { title: '关联教师', key: 'teacherName', width: 90, render: (r) => r.teacherName || '-' },
  { title: '学期', key: 'semester', width: 120, render: (r) => r.semester || '-' },
  { title: '启用', key: 'enabled', width: 60, render: (r) => r.enabled ? '是' : '否' },
  {
    title: '校验', key: 'issue', width: 200,
    render: (r) => r.issue
      ? h(NTag, { type: 'error', size: 'small', bordered: false }, { default: () => r.issue })
      : h(NTag, { type: 'success', size: 'small', bordered: false }, { default: () => '通过' }),
  },
]

const failureColumns: DataTableColumns<{ row: number; name: string; reason: string }> = [
  { title: '行号', key: 'row', width: 80 },
  { title: '科目', key: 'name', width: 120, render: (r) => r.name || '-' },
  { title: '失败原因', key: 'reason' },
]
</script>

<template>
  <n-modal :show="show" preset="card" title="批量导入科目" style="width: 900px; max-width: 95vw"
    :mask-closable="!importing" @update:show="close">
    <div class="flex flex-col gap-4">
      <n-alert type="info" :bordered="false">
        支持 Excel（.xlsx/.xls）与 CSV（.csv/.txt）。表头必填：科目名称、学段。
        学段可填 小学/初中/高中 或 1/2/3；同学段内科目名不可重复，重复行会失败。
      </n-alert>
      <div class="flex items-center gap-3">
        <input ref="fileInput" type="file" accept=".xlsx,.xls,.csv,.txt" class="hidden" @change="onFileChange" />
        <n-button :disabled="importing || parsing" @click="fileInput?.click()">
          <template #icon><n-icon><cloud-upload-outline /></n-icon></template>
          {{ parsing ? '解析中…' : '选择文件' }}
        </n-button>
        <n-button quaternary :disabled="importing" @click="downloadCourseImportTemplate">
          <template #icon><n-icon><download-outline /></n-icon></template>
          下载模板
        </n-button>
        <span v-if="parseResult" class="text-sm text-gray-500">
          {{ parseResult.fileName }}　共 {{ parseResult.rows.length }} 行，
          可导入 <b class="text-green-600">{{ validRows.length }}</b> 行，
          校验失败 <b class="text-red-500">{{ invalidCount }}</b> 行
        </span>
      </div>
      <n-alert v-if="parseResult?.error" type="error" :bordered="false">{{ parseResult.error }}</n-alert>
      <template v-if="validRows.length || invalidCount">
        <div class="text-sm font-medium">数据预览（最多显示 {{ PREVIEW_LIMIT }} 行）</div>
        <n-data-table :columns="columns" :data="parseResult?.rows.slice(0, PREVIEW_LIMIT) || []"
          :bordered="false" :single-line="false" size="small" :scroll-x="900" />
      </template>
      <template v-if="result">
        <n-alert :type="result.failCount ? 'warning' : 'success'" :bordered="false">
          共 {{ result.total }} 行：成功导入 <b>{{ result.successCount }}</b> 行，失败 <b>{{ result.failCount }}</b> 行。
        </n-alert>
        <template v-if="result.failures.length">
          <div class="text-sm font-medium">失败明细</div>
          <n-data-table :columns="failureColumns" :data="result.failures" :bordered="false"
            :single-line="false" size="small" :max-height="220" />
        </template>
      </template>
    </div>
    <template #footer>
      <div class="flex justify-end gap-3">
        <n-button :disabled="importing" @click="close">关闭</n-button>
        <n-button v-if="!result" type="success" :disabled="!validRows.length || parsing"
          :loading="importing" @click="startImport">开始导入（{{ validRows.length }} 行）</n-button>
      </div>
    </template>
  </n-modal>
</template>

<style scoped>
.hidden { display: none; }
</style>
