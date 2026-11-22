<script setup lang="ts">
import { ref, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NSelect, NAlert, NEmpty, useMessage,
} from 'naive-ui'
import { RefreshOutline, SearchOutline, AnalyticsOutline } from '@vicons/ionicons5'
import type { DataTableColumns } from 'naive-ui'
import { semesterOptions, k12GradeOf, GRADE_NAMES } from '@/utils/k12'
import { getExamList } from '@/api/exam'
import { assignScore } from '@/api/selection'
import request from '@/utils/request'
import type { ExamVO, AssignScoreVO, AssignScoreItem } from '@/types/api'

const message = useMessage()

const semesterOpts = semesterOptions()
// 年级下拉按"我能看到的班级"收窄（/class/page 已按五级 scope 过滤），
// 不再写死 10-12 高中年级（小学/初中教师此前根本选不到自己的年级）
const gradeOpts = ref<{ label: string; value: number }[]>([])
const loadGradeOptions = async () => {
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 999 } })
    const grades = Array.from(new Set<number>((res?.records || []).map((c: any) => Number(c.grade) || 0)))
      .filter((g) => g > 0)
      .sort((a, b) => a - b)
    gradeOpts.value = grades.map((g) => ({ label: GRADE_NAMES[g] || `${g}年级`, value: g }))
  } catch (_) { gradeOpts.value = [] }
}
const examOptions = ref<{ label: string; value: number }[]>([])

const examId = ref<number | null>(null)
const semester = ref<string>('')
const grade = ref<number | null>(null)
const result = ref<AssignScoreVO[]>([])
const loading = ref(false)

/** 等级 tag 颜色复用 k12GradeOf 口径：优秀绿 / 良好蓝 / 合格橙 / 待提高红 */
const levelTag = (item: AssignScoreItem) => {
  const text = item.level || (item.assignedScore !== null ? k12GradeOf(item.assignedScore) : '')
  if (item.assignedScore === null || item.assignedScore === undefined) {
    return h(NTag, { size: 'small', type: 'default', bordered: false }, { default: () => '不赋分' })
  }
  const k = k12GradeOf(item.assignedScore ?? 0)
  const type = k === '优秀' ? 'success' : k === '良好' ? 'info' : k === '合格' ? 'warning' : 'error'
  return h(NTag, { size: 'small', type: type as any, bordered: false }, { default: () => text })
}

const fmtRank = (v: number) => {
  const n = Number(v || 0)
  const pct = n <= 1 ? n * 100 : n
  return `${pct.toFixed(1)}%`
}

const columnsFor = (subject: AssignScoreVO): DataTableColumns<AssignScoreItem> => [
  { title: '学生', key: 'studentName', width: 120, render: (row) => row.studentName || `#${row.studentId}` },
  { title: '原始分', key: 'rawScore', width: 90 },
  {
    title: '位次百分位', key: 'rankPercent', width: 110,
    render: (row) => h('span', { style: 'white-space:nowrap' }, fmtRank(row.rankPercent)),
  },
  {
    title: '赋分', key: 'assignedScore', width: 90,
    render: (row) => (row.assignedScore === null || row.assignedScore === undefined
      ? h('span', { style: 'color:#999' }, '-')
      : h('span', { style: 'font-weight:600;color:#2080f0' }, row.assignedScore)),
  },
  { title: '等级', key: 'level', width: 110, render: (row) => levelTag(row) },
]

const query = async () => {
  if (!examId.value) { message.warning('请选择考试'); return }
  loading.value = true
  try {
    const res: any = await assignScore({
      examId: examId.value,
      semester: semester.value || undefined,
      grade: grade.value ?? undefined,
    })
    result.value = Array.isArray(res) ? res : (res?.list || res?.subjects || [])
  } catch (e: any) {
    message.error(e.message)
    result.value = []
  } finally {
    loading.value = false
  }
}

const loadExams = async () => {
  try {
    const list: ExamVO[] = (await getExamList()) || []
    examOptions.value = list.map((e) => ({
      label: `${e.examName}${e.semester ? '（' + e.semester + '）' : ''}`,
      value: e.id,
    }))
    if (!examId.value && list.length) {
      examId.value = list[0].id
      if (!semester.value && list[0].semester) semester.value = list[0].semester
    }
  } catch (_) { examOptions.value = [] }
}

onMounted(() => { loadExams(); loadGradeOptions() })
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center gap-2 mb-4">
        <n-icon size="22" color="#2080F0"><analytics-outline /></n-icon>
        <h3 class="text-lg font-semibold">赋分管理</h3>
      </div>

      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <n-select v-model:value="examId" :options="examOptions" filterable clearable
          placeholder="选择考试" style="width: 300px" />
        <n-select v-model:value="semester" :options="semesterOpts" clearable placeholder="学期"
          style="width: 180px" />
        <n-select v-model:value="grade" :options="gradeOpts" clearable placeholder="年级"
          style="width: 100px" />
        <n-button type="primary" :loading="loading" @click="query">
          <template #icon><n-icon><search-outline /></n-icon></template>
          查询赋分
        </n-button>
        <n-button @click="query">
          <template #icon><n-icon><refresh-outline /></n-icon></template>
          刷新
        </n-button>
      </div>

      <n-alert type="info" :show-icon="false" class="mb-4">
        以期末考试单次成绩为基准，3+1+2 五等级比例 A15% / B35% / C35% / D13% / E2%。
        赋分为查询时计算的派生视图，不写回原始成绩；语数英等非选考科目只展示原始分。
      </n-alert>

      <n-empty v-if="!result.length && !loading" description="请选择考试并点击「查询赋分」" />

      <div v-for="subject in result" :key="subject.subjectId" class="mb-6">
        <div class="flex items-center justify-between mb-2 flex-wrap gap-2">
          <div class="flex items-center gap-2">
            <h4 class="text-base font-semibold">{{ subject.subjectName }}</h4>
            <n-tag v-if="subject.isElective === false" size="small" :bordered="false">不赋分</n-tag>
            <n-tag v-else size="small" type="info" :bordered="false">选考科目</n-tag>
          </div>
          <span class="text-xs text-gray-400">{{ subject.list?.length || 0 }} 人</span>
        </div>
        <n-data-table
          :columns="columnsFor(subject)"
          :data="subject.list || []"
          :bordered="false"
          :single-line="false"
          :loading="loading"
          size="small"
        />
      </div>
    </n-card>
  </div>
</template>
