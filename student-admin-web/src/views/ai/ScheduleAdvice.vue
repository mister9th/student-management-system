<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useMessage } from 'naive-ui'
import { NCard, NButton, NIcon, NSelect, NSpin, NEmpty, NDataTable, NSpace, NAlert } from 'naive-ui'
import { CalendarOutline, SparklesOutline } from '@vicons/ionicons5'
import request from '@/utils/request'
import { aiSchedule } from '@/api/ai'
import { gradeOptions, semesterOptions } from '@/utils/k12'
import type { ScheduleVO, ScheduleItem } from '@/types/api'
import type { DataTableColumns } from 'naive-ui'

const message = useMessage()
const loading = ref(false)
const result = ref<ScheduleVO | null>(null)

const gradeOpts = gradeOptions(null)
const semesterOpts = semesterOptions()
// seed 演示授课关系学期为 2024-2025-1；默认当前学期会查不到数据，故把演示学期置于首位并默认选中
const DEMO_SEMESTER = '2024-2025-1'
const scheduleSemesterOpts = semesterOpts.some((s) => s.value === DEMO_SEMESTER)
  ? semesterOpts
  : [{ label: '2024-2025学年 第一学期（演示数据）', value: DEMO_SEMESTER }, ...semesterOpts]
const filterGrade = ref<number | null>(null)
const filterClassId = ref<number | null>(null)
const classOptions = ref<{ label: string; value: number }[]>([])
const semester = ref<string>(DEMO_SEMESTER)

const DAY_NAMES: Record<number, string> = { 1: '一', 2: '二', 3: '三', 4: '四', 5: '五', 6: '六', 7: '日' }
const columns: DataTableColumns<ScheduleItem> = [
  { title: '星期', key: 'day', width: 75, render: (row) => row.day ? `周${DAY_NAMES[row.day] || row.day}` : '-' },
  { title: '节次', key: 'period', width: 75, render: (row) => row.period ? `第${row.period}节` : '-' },
  { title: '课程', key: 'subjectName', ellipsis: true, render: (row) => row.subjectName || row.courseName || '-' },
  { title: '教师', key: 'teacherName', width: 100, render: (row) => row.teacherName || '-' },
  { title: '班级', key: 'className', width: 110, render: (row) => row.className || '-' },
  { title: '教室', key: 'classroom', width: 120, render: (row) => row.classroom || row.suggestedClassroom || '-' },
  { title: '理由', key: 'reason', ellipsis: true },
]

const loadClasses = async (grade: number | null) => {
  try {
    const res: any = await request.get('/class/page', {
      params: { page: 1, pageSize: 999, grade: grade ?? undefined },
    })
    classOptions.value = (res?.records || []).map((c: any) => ({ label: c.className, value: c.id }))
  } catch (_) { classOptions.value = [] }
}

const onGradeChange = async (grade: number | null) => {
  filterClassId.value = null
  await loadClasses(grade)
}

const doGenerate = async () => {
  loading.value = true
  result.value = null
  try {
    result.value = await aiSchedule({
      grade: filterGrade.value ?? undefined,
      semester: semester.value || undefined,
      classId: filterClassId.value ?? undefined,
    })
  } catch (e: any) { message.error(e.message || '生成失败') }
  finally { loading.value = false }
}

onMounted(() => { loadClasses(null) })
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div class="flex items-center gap-3">
          <n-icon size="28" color="#EC4899"><calendar-outline /></n-icon>
          <h3 class="text-xl font-bold">AI 智能排课</h3>
        </div>
        <n-space>
          <n-select v-model:value="filterGrade" :options="gradeOpts" clearable placeholder="年级" style="width: 110px" @update:value="onGradeChange" />
          <n-select v-model:value="filterClassId" :options="classOptions" filterable clearable placeholder="班级" style="width: 140px" />
          <n-select v-model:value="semester" :options="scheduleSemesterOpts" placeholder="学期" style="width: 185px" />
          <n-button type="success" @click="doGenerate" :loading="loading">
            <template #icon><n-icon><sparkles-outline /></n-icon></template>
            AI 生成排课建议
          </n-button>
        </n-space>
      </div>
      <n-alert type="info" :show-icon="false">建议仅供手动编排参考，不会自动写入课表。</n-alert>
    </n-card>

    <n-card v-if="loading" class="mt-4">
      <div class="flex justify-center py-12">
        <n-spin size="large" />
      </div>
    </n-card>

    <n-card v-else-if="!result" class="mt-4">
      <n-empty description="点击「AI 生成排课建议」获取排课方案" />
    </n-card>

    <template v-else>
      <n-card class="mt-4">
        <div class="flex items-center gap-2 mb-2">
          <n-icon size="20" color="#EC4899"><sparkles-outline /></n-icon>
          <span class="font-semibold">排课总建议</span>
        </div>
        <p class="text-gray-700 dark:text-gray-300 bg-pink-50 dark:bg-pink-900/20 p-3 rounded-lg">{{ result.advice }}</p>
      </n-card>

      <n-card v-if="result.items && result.items.length > 0" class="mt-4">
        <div class="flex items-center gap-2 mb-4">
          <n-icon size="20" color="#EC4899"><calendar-outline /></n-icon>
          <span class="font-semibold">详细课程安排</span>
        </div>
        <n-data-table :columns="columns" :data="result.items" :bordered="false" :single-line="false" />
      </n-card>
    </template>
  </div>
</template>
