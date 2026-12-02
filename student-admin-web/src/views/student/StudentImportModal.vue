<script setup lang="ts">
/**
 * 批量导入学生弹窗
 * ------------------------------------------------------------------
 * 流程：选择 Excel/CSV → 前端解析与体验性校验 → 预览 → 分批提交 →
 *       后端权威校验与写入 → 展示成功 / 失败明细（含失败原因） → 刷新列表
 */
import { ref, computed, watch, h } from 'vue'
import {
  NAlert, NButton, NDataTable, NIcon, NModal, NSpace, NTag, NText, useMessage,
} from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { DownloadOutline, CloudUploadOutline } from '@vicons/ionicons5'
import { batchImportStudents, type StudentImportFailure, type StudentImportResultVO } from '@/api/student'
import {
  parseStudentFile, downloadStudentImportTemplate,
  type StudentImportParseResult, type StudentImportRow,
} from '@/utils/student-import'

const props = defineProps<{
  show: boolean
  classNames: string[]
  classMap: Map<string, number>
}>()
const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  (e: 'imported'): void
}>()

const message = useMessage()
const fileInput = ref<HTMLInputElement | null>(null)
const autoPassword = ref(true)
const parsing = ref(false)
const importing = ref(false)
const parseResult = ref<StudentImportParseResult | null>(null)
const result = ref<StudentImportResultVO | null>(null)
/** 前端校验失败、未提交的行（与后端失败合并展示） */
const localFailures = ref<StudentImportFailure[]>([])

const BATCH_SIZE = 200
const PREVIEW_LIMIT = 10

const validRows = computed<StudentImportRow[]>(() => (parseResult.value?.rows || []).filter((r) => !r.issue))
const invalidCount = computed(() => (parseResult.value?.rows || []).filter((r) => !!r.issue).length)

const close = () => {
  emit('update:show', false)
}

/** 每次打开都重置，避免上次的文件/结果残留 */
watch(() => props.show, (v) => {
  if (!v) return
  parseResult.value = null
  result.value = null
  localFailures.value = []
  if (fileInput.value) fileInput.value.value = ''
})

const onPickFile = () => fileInput.value?.click()

const onFileChange = async (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  parsing.value = true
  result.value = null
  localFailures.value = []
  try {
    const parsed = await parseStudentFile(file, props.classMap, autoPassword.value)
    parseResult.value = parsed
    if (parsed.error) {
      message.error(parsed.error)
    } else {
      message.success(`已解析 ${parsed.rows.length} 行，可导入 ${parsed.rows.length - parsed.rows.filter((r) => r.issue).length} 行`)
    }
  } finally {
    parsing.value = false
    input.value = ''
  }
}

const startImport = async () => {
  if (!validRows.value.length) {
    message.warning('没有可导入的数据行')
    return
  }
  importing.value = true
  result.value = null
  const rowsToSubmit = validRows.value.slice()
  const failures: StudentImportFailure[] = (parseResult.value?.rows || [])
    .filter((r) => !!r.issue)
    .map((r) => ({ row: r.row, name: r.realName || r.username, reason: `导入前校验：${r.issue}` }))
  let successCount = 0

  try {
    for (let i = 0; i < rowsToSubmit.length; i += BATCH_SIZE) {
      const batch = rowsToSubmit.slice(i, i + BATCH_SIZE)
      const res = await batchImportStudents(batch, false)
      successCount += res.successCount || 0
      failures.push(...(res.failures || []))
    }
    failures.sort((a, b) => a.row - b.row)
    result.value = {
      total: (parseResult.value?.rows || []).length,
      successCount,
      failCount: failures.length,
      dryRun: false,
      failures,
      rows: [],
    }
    localFailures.value = failures
    if (successCount > 0) {
      message.success(`成功导入 ${successCount} 名学生`)
      emit('imported')
    }
    if (failures.length) message.warning(`${failures.length} 行未导入，请查看失败原因`)
  } catch (e: any) {
    message.error(e?.message || '提交导入失败，请稍后重试')
  } finally {
    importing.value = false
  }
}

const previewColumns: DataTableColumns<StudentImportRow> = [
  { title: '行号', key: 'row', width: 70 },
  { title: '姓名', key: 'realName', width: 90 },
  { title: '学号', key: 'studentNo', width: 120 },
  { title: '登录账号', key: 'username', width: 130 },
  { title: '班级', key: 'className', width: 130 },
  { title: '性别', key: 'gender', width: 70, render: (r) => r.gender === 1 ? '男' : r.gender === 2 ? '女' : '未知' },
  { title: '入学年份', key: 'enrollmentYear', width: 90 },
  { title: '初始密码', key: 'password', width: 130, render: (r) => h(NText, { code: true }, { default: () => r.password || '-' }) },
  {
    title: '校验', key: 'issue', width: 200,
    render: (r) => r.issue
      ? h(NTag, { type: 'error', size: 'small', bordered: false }, { default: () => r.issue })
      : h(NTag, { type: 'success', size: 'small', bordered: false }, { default: () => '通过' }),
  },
]

const failureColumns: DataTableColumns<StudentImportFailure> = [
  { title: '行号', key: 'row', width: 80 },
  { title: '姓名', key: 'name', width: 130, render: (r) => r.name || '-' },
  { title: '失败原因', key: 'reason' },
]
</script>

<template>
  <n-modal
    :show="show"
    preset="card"
    title="批量导入学生"
    style="width: 960px; max-width: 95vw"
    :mask-closable="!importing"
    @update:show="close"
  >
    <div class="flex flex-col gap-4">
      <n-alert type="info" :bordered="false">
        支持 Excel（.xlsx/.xls）与 CSV（.csv/.txt）。表头必填列：姓名、学号、班级；登录账号留空时用学号，密码留空时按
        <code>DeYu@学号</code> 自动生成。仅校验通过的行会提交，失败行不会写入。
      </n-alert>

      <div class="flex items-center gap-3">
        <input
          ref="fileInput"
          type="file"
          accept=".xlsx,.xls,.csv,.txt"
          class="hidden"
          @change="onFileChange"
        />
        <n-button :disabled="importing || parsing" @click="onPickFile">
          <template #icon><n-icon><cloud-upload-outline /></n-icon></template>
          {{ parsing ? '解析中…' : '选择文件' }}
        </n-button>
        <n-button quaternary :disabled="importing" @click="downloadStudentImportTemplate(classNames)">
          <template #icon><n-icon><download-outline /></n-icon></template>
          下载模板
        </n-button>
        <label class="flex items-center gap-2 text-sm cursor-pointer select-none">
          <input v-model="autoPassword" type="checkbox" :disabled="importing" />
          密码留空时自动生成
        </label>
        <span v-if="parseResult" class="text-sm text-gray-500">
          {{ parseResult.fileName }}　共 {{ parseResult.rows.length }} 行，
          可导入 <b class="text-green-600">{{ validRows.length }}</b> 行，
          校验失败 <b class="text-red-500">{{ invalidCount }}</b> 行
        </span>
      </div>

      <n-alert v-if="parseResult?.error" type="error" :bordered="false">{{ parseResult.error }}</n-alert>

      <template v-if="validRows.length || invalidCount">
        <div class="text-sm font-medium">数据预览（最多显示 {{ PREVIEW_LIMIT }} 行）</div>
        <n-data-table
          :columns="previewColumns"
          :data="parseResult?.rows.slice(0, PREVIEW_LIMIT) || []"
          :bordered="false"
          :single-line="false"
          size="small"
          :scroll-x="1100"
          :row-class-name="(row: StudentImportRow) => row.issue ? 'row-invalid' : ''"
        />
      </template>

      <template v-if="result">
        <n-alert :type="result.failCount ? 'warning' : 'success'" :bordered="false">
          共 {{ result.total }} 行：成功导入 <b>{{ result.successCount }}</b> 行，失败
          <b>{{ result.failCount }}</b> 行。
        </n-alert>
        <template v-if="result.failures.length">
          <div class="text-sm font-medium">失败明细</div>
          <n-data-table
            :columns="failureColumns"
            :data="result.failures"
            :bordered="false"
            :single-line="false"
            size="small"
            :max-height="220"
          />
        </template>
      </template>
    </div>

    <template #footer>
      <div class="flex justify-end gap-3">
        <n-button :disabled="importing" @click="close">关闭</n-button>
        <n-button
          v-if="!result"
          type="success"
          :disabled="!validRows.length || parsing"
          :loading="importing"
          @click="startImport"
        >
          开始导入（{{ validRows.length }} 行）
        </n-button>
      </div>
    </template>
  </n-modal>
</template>

<style scoped>
.hidden { display: none; }
.row-invalid { background: rgba(255, 0, 0, 0.06); }
</style>
