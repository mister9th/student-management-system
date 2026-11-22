<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import {
  NCard, NSelect, NButton, NSpace, NTag, NIcon, NSpin, NEmpty, NForm, NFormItem, useMessage,
} from 'naive-ui'
import { TrendingUpOutline, SparklesOutline, AlertCircleOutline, BulbOutline, PeopleOutline } from '@vicons/ionicons5'
import { aiPredict } from '@/api/ai'
import request from '@/utils/request'
import { gradeOptions, GRADE_NAMES } from '@/utils/k12'

type StudentOption = { label: string; value: number; grade: number; classId: number }
type PredictResult = {
  studentName: string
  courseName: string
  predictedScore: number
  riskLevel: string
  riskReason: string
  confidence: number
  suggestion: string
  historyAvg: number
  attendanceRate: number
}

const message = useMessage()
const gradeOpts = gradeOptions(null)
const allStudents = ref<StudentOption[]>([])
const classOptions = ref<{ label: string; value: number }[]>([])
const courseOptions = ref<{ label: string; value: number }[]>([])
const filterGrade = ref<number | null>(null)
const filterClassId = ref<number | null>(null)
const selectedStudent = ref<number | null>(null)
const selectedCourse = ref<number | null>(null)
const loading = ref(false)
const result = ref<PredictResult | null>(null)

const gradeLabel = (grade?: number) => (grade ? GRADE_NAMES[grade] || String(grade) : '未知')
const filteredStudents = computed<StudentOption[]>(() => allStudents.value.filter(
  (s) => (filterGrade.value == null || s.grade === filterGrade.value)
      && (filterClassId.value == null || s.classId === filterClassId.value),
))

const RISK_META: Record<string, { label: string; type: 'success' | 'warning' | 'error'; color: string }> = {
  low: { label: '低风险', type: 'success', color: '#18A058' },
  medium: { label: '中风险', type: 'warning', color: '#F0A020' },
  high: { label: '高风险', type: 'error', color: '#D03050' },
}
const riskOf = (level?: string) => RISK_META[level || 'low'] || RISK_META.low

const loadStudents = async () => {
  try {
    const list: any[] = await request.get('/user/student/list') || []
    allStudents.value = list.map((s: any) => ({
      label: `${s.realName || s.name || s.username || '学生'}（${s.studentNo || gradeLabel(Number(s.grade))}）`,
      value: Number(s.id || s.studentId) || 0,
      grade: Number(s.grade) || 0,
      classId: Number(s.classId) || 0,
    })).filter((s: StudentOption) => s.value > 0)
  } catch { allStudents.value = [] }
}

const loadClasses = async (grade: number | null) => {
  try {
    const res: any = await request.get('/class/page', {
      params: { page: 1, pageSize: 999, grade: grade ?? undefined },
    })
    classOptions.value = (res?.records || []).map((c: any) => ({ label: c.className, value: c.id }))
  } catch { classOptions.value = [] }
}

const loadCourses = async () => {
  try {
    const res: any = await request.get('/course/list')
    const list: any[] = Array.isArray(res) ? res : (res?.records || [])
    courseOptions.value = list.map((c: any) => ({
      label: c.courseName || c.name || `#${c.id}`, value: c.id,
    }))
  } catch { courseOptions.value = [] }
}

const onGradeChange = async (grade: number | null) => {
  filterClassId.value = null
  selectedStudent.value = null
  await loadClasses(grade)
}
const onClassChange = () => { selectedStudent.value = null }

const doPredict = async () => {
  if (!selectedStudent.value) { message.warning('请选择学生'); return }
  if (!selectedCourse.value) { message.warning('请选择科目'); return }
  loading.value = true
  result.value = null
  try {
    result.value = await aiPredict(selectedStudent.value, selectedCourse.value) as PredictResult
  } catch (e: any) { message.error(e?.message || '预测失败') }
  finally { loading.value = false }
}

onMounted(async () => {
  await Promise.all([loadStudents(), loadClasses(null), loadCourses()])
})
</script>

<template>
  <div>
    <div class="mb-6">
      <div class="flex items-center gap-3">
        <n-icon size="32" color="#18A058"><trending-up-outline /></n-icon>
        <h2 class="text-2xl font-bold">AI 成绩预测</h2>
      </div>
      <p class="text-gray-500 ml-11">基于真实历史成绩与出勤数据预测期末总评，并评估挂科风险</p>
    </div>

    <n-card class="mb-6">
      <n-form label-placement="top">
        <div class="flex items-end gap-3 flex-wrap">
          <n-form-item label="年级">
            <n-select v-model:value="filterGrade" :options="gradeOpts" clearable placeholder="全部年级"
              style="width: 120px" @update:value="onGradeChange" />
          </n-form-item>
          <n-form-item label="班级">
            <n-select v-model:value="filterClassId" :options="classOptions" filterable clearable placeholder="全部班级"
              style="width: 150px" @update:value="onClassChange" />
          </n-form-item>
          <n-form-item label="学生">
            <n-select v-model:value="selectedStudent" :options="filteredStudents" filterable clearable
              placeholder="请选择学生" style="width: 220px" />
          </n-form-item>
          <n-form-item label="科目">
            <n-select v-model:value="selectedCourse" :options="courseOptions" filterable clearable
              placeholder="请选择科目" style="width: 180px" />
          </n-form-item>
          <n-form-item>
            <n-button type="primary" :loading="loading" :disabled="!selectedStudent || !selectedCourse" @click="doPredict">
              <template #icon><n-icon><sparkles-outline /></n-icon></template>
              开始预测
            </n-button>
          </n-form-item>
        </div>
      </n-form>
    </n-card>

    <n-card v-if="loading" class="mb-6">
      <div class="flex items-center justify-center gap-3 py-12">
        <n-spin size="medium" />
        <span class="text-gray-500">AI 正在分析历史成绩，请稍候...</span>
      </div>
    </n-card>

    <n-card v-else-if="!result" class="mb-6">
      <n-empty description="选择学生和科目后点击「开始预测」" />
    </n-card>

    <n-card v-else class="mb-6">
      <template #header>
        <div class="flex items-center gap-2 flex-wrap">
          <n-icon size="22" color="#18A058"><people-outline /></n-icon>
          <span class="text-lg font-semibold">{{ result.studentName }}</span>
          <n-tag size="small">{{ result.courseName }}</n-tag>
          <n-tag size="small" :type="riskOf(result.riskLevel).type">
            {{ riskOf(result.riskLevel).label }}
          </n-tag>
        </div>
      </template>

      <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div class="rounded-xl p-4 text-center bg-gray-50 dark:bg-gray-800">
          <div class="text-sm text-gray-500">预测总评</div>
          <div class="text-2xl font-bold" :style="{ color: riskOf(result.riskLevel).color }">
            {{ result.predictedScore }}
          </div>
        </div>
        <div class="rounded-xl p-4 text-center bg-blue-50 dark:bg-blue-900/20">
          <div class="text-sm text-gray-500">历史均分</div>
          <div class="text-2xl font-bold text-blue-600">{{ result.historyAvg }}</div>
        </div>
        <div class="rounded-xl p-4 text-center bg-green-50 dark:bg-green-900/20">
          <div class="text-sm text-gray-500">出勤率</div>
          <div class="text-2xl font-bold text-green-600">{{ result.attendanceRate }}%</div>
        </div>
        <div class="rounded-xl p-4 text-center bg-purple-50 dark:bg-purple-900/20">
          <div class="text-sm text-gray-500">置信度</div>
          <div class="text-2xl font-bold text-purple-600">{{ result.confidence }}%</div>
        </div>
      </div>

      <div class="mb-4">
        <div class="flex items-center gap-2 font-semibold mb-2">
          <n-icon size="18" color="#D03050"><alert-circle-outline /></n-icon>
          <span>风险说明</span>
        </div>
        <p class="text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 p-3 rounded-lg">{{ result.riskReason }}</p>
      </div>

      <div>
        <div class="flex items-center gap-2 font-semibold mb-2">
          <n-icon size="18" color="#2080F0"><bulb-outline /></n-icon>
          <span>学习建议</span>
        </div>
        <p class="text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg">{{ result.suggestion }}</p>
      </div>
    </n-card>
  </div>
</template>
