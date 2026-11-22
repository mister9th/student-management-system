<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NInput, NInputNumber, NSelect, NTag,
  NModal, NForm, NFormItemGi, NGrid, NDatePicker, NDrawer, NDrawerContent, useMessage, NPopconfirm, NAlert,
} from 'naive-ui'
import { AddOutline, PencilOutline, TrashOutline, RefreshOutline, ListOutline, SearchOutline, PersonOutline, StatsChartOutline } from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { EXAM_TYPES, semesterOptions, GRADE_NAMES } from '@/utils/k12'
import { getExamList, getScoreRanking } from '@/api/exam'
import type { ScoreVO, ExamVO } from '@/types/api'
const authStore = useAuthStore()

const message = useMessage()
const data = ref<ScoreVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const showModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)
const studentOptions = ref<{ label: string; value: number }[]>([])
const classOptions = ref<{ label: string; value: number }[]>([])
const courseOptions = ref<{ label: string; value: number }[]>([])
const examOptions = ref<{ label: string; value: number }[]>([])
const allExams = ref<ExamVO[]>([])
const examTypeOptions = EXAM_TYPES
const semesterOpts = semesterOptions()

// 排名弹窗
const showRankingModal = ref(false)
const rankingExamId = ref<number | null>(null)
const rankingSemester = ref<string | null>(null)
const rankingGrade = ref<number | null>(null)
const rankingClassId = ref<number | null>(null)
const rankingClassOptions = ref<{ label: string; value: number }[]>([])
const rankingLoading = ref(false)
const rankingList = ref<any[]>([])
const rankingViewerType = ref<'student' | 'teacher'>('teacher')
const rankingExamName = ref('')
const rankingPublishRank = ref<number | null>(null)
const rankingUseLevel = ref<number>(0)

// 排名弹窗考试下拉：先按 rankingSemester 缩小范围（学期为空则全部考试）。
// 用独立 computed，避免过滤到新增/编辑成绩弹窗的「关联考试」下拉（共用 examOptions）。
const rankingExamOptions = computed<{ label: string; value: number }[]>(() => {
  const list = rankingSemester.value
    ? allExams.value.filter((e) => e.semester === rankingSemester.value)
    : allExams.value
  return list.map((e) => ({ label: `${e.examName}（${e.semester || ''}）`, value: e.id }))
})

// 筛选行
// 学生角色后端强制本人数据，隐藏 studentId/classId 筛选避免误导
const isStudent = computed(() => authStore.roles.includes('ROLE_STUDENT'))
type StudentOption = { label: string; value: number; grade: number; classId: number }
// 年级下拉按「我能看到的班级」收窄（/class/page 已按五级 scope 过滤），
// 不再展示 1-12 全量年级，避免给出"能看全校"的错误暗示
const allVisibleClasses = ref<{ id: number; className: string; grade: number }[]>([])
const scopeInfo = ref<{ classCount: number; studentCount: number; classNames: string[] } | null>(null)
const gradeOpts = computed<{ label: string; value: number }[]>(() => {
  const grades = Array.from(new Set(allVisibleClasses.value.map((c) => Number(c.grade) || 0)))
    .filter((g) => g > 0)
    .sort((a, b) => a - b)
  return grades.map((g) => ({ label: GRADE_NAMES[g] || `${g}年级`, value: g }))
})
const loadScopeInfo = async () => {
  try {
    const res: any = await request.get('/user/data-scope')
    if (!res) return
    scopeInfo.value = {
      classCount: Array.isArray(res.allowedClassIds) ? res.allowedClassIds.length : (res.isAdmin ? -1 : 0),
      studentCount: Number(res.allowedStudentCount) || 0,
      classNames: Array.isArray(res.allowedClassNames)
        ? res.allowedClassNames.map((c: any) => c.className).filter(Boolean)
        : [],
    }
  } catch (_) { scopeInfo.value = null }
}
const allStudents = ref<StudentOption[]>([])
const filterGrade = ref<number | null>(null)
const filterClassId = ref<number | null>(null)
const filterStudentId = ref<number | null>(null)
const studentNameKeyword = ref('')
const filterSubjectId = ref<number | null>(null)
const filterExamType = ref<number | null>(null)
const filterSemester = ref<string | null>(null)

// 年级/班级级联后收窄学生选项；未选年级/班级时走姓名搜索（后端 studentName 参数）
const filteredStudents = computed<StudentOption[]>(() => allStudents.value.filter(
  (s) => (filterGrade.value == null || s.grade === filterGrade.value)
      && (filterClassId.value == null || s.classId === filterClassId.value),
))
const useNameSearch = computed(() => filterGrade.value == null && filterClassId.value == null)

// 按学生查看抽屉
const showStudentDrawer = ref(false)
const currentStudentName = ref('')
const studentScores = ref<ScoreVO[]>([])
const studentScoresLoading = ref(false)

const form = ref({
  studentId: null as number | null,
  subjectId: null as number | null,
  examId: null as number | null,
  examName: '',
  examType: 3,
  examDate: null as number | null,
  semester: '' as string,
  score: null as number | null,
  comment: '',
})

// 选中考试后自动带出冗余字段（只读展示），提交时仍带上 examId
const handleExamChange = (value: number | null) => {
  form.value.examId = value
  const exam = allExams.value.find((e) => e.id === value)
  if (exam) {
    form.value.examName = exam.examName
    form.value.examType = exam.examType
    form.value.examDate = parseDate(exam.examDate)
    form.value.semester = exam.semester
  } else {
    form.value.examName = ''
    form.value.examDate = null
    form.value.semester = ''
  }
}

const rules: FormRules = {
  studentId: { required: true, type: 'number', message: '请选择学生', trigger: ['change', 'blur'] },
  subjectId: { required: true, type: 'number', message: '请选择科目', trigger: ['change', 'blur'] },
  examName: { required: true, message: '请输入考试名称', trigger: ['input', 'blur'] },
  examType: { required: true, type: 'number', message: '请选择考试类型', trigger: ['change', 'blur'] },
  examDate: { required: true, type: 'number', message: '请选择考试日期', trigger: ['change', 'blur'] },
  score: { required: true, type: 'number', message: '请输入分数（0-100）', trigger: ['input', 'blur'] },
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

const gradeLevelTag = (level: string) => {
  // 优秀绿/良好蓝/合格橙/待提高红
  const type = level === '优秀' ? 'success' : level === '良好' ? 'info' : level === '合格' ? 'warning' : 'error'
  return h(NTag, { type, size: 'small' }, { default: () => level })
}

const columns: DataTableColumns<ScoreVO> = [
  {
    // 学生姓名按钮：加宽背景块以容纳 4-5 字姓名（截图里 3 字时绿块过短）
    title: '学生', key: 'studentName', width: 150,
    render: (row) => h(NButton, {
      text: true, type: 'primary',
      style: { minWidth: '115px', justifyContent: 'flex-start', whiteSpace: 'nowrap' },
      onClick: () => openStudentScores(row),
    }, { default: () => row.studentName, icon: () => h(PersonOutline) }),
  },
  { title: '班级', key: 'className', width: 110, render: (row) => row.className || '-' },
  { title: '科目', key: 'subjectName', width: 100 },
  { title: '考试', key: 'examName', ellipsis: true },
  { title: '日期', key: 'examDate', width: 110,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.examDate || '-') },
  { title: '分数', key: 'score', width: 70 },
  { title: '等级', key: 'gradeLevel', width: 80, render: (row) => gradeLevelTag(row.gradeLevel) },
  {
    title: '操作', key: 'actions', width: 150, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('score:edit') ? [h(NButton, { size: 'tiny', type: 'primary', onClick: () => openEdit(row) },
          { default: () => '编辑', icon: () => h(PencilOutline) })] : []),
        // 后端 DELETE /score/{id} 守卫用 score:edit（权限表无 score:delete），前端对齐
        ...(authStore.hasPermission('score:edit') ? [h(NPopconfirm, { onPositiveClick: () => doDelete(row.id) },
          { default: () => '确认删除该成绩？', trigger: () => h(NButton, { size: 'tiny', type: 'error' },
            { default: () => '删除', icon: () => h(TrashOutline) }) })] : []),
      ],
    }),
  },
]

// 「按学生查看」抽屉列：该生全部成绩按考试日期倒序
const studentColumns: DataTableColumns<ScoreVO> = [
  { title: '考试日期', key: 'examDate', width: 120,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.examDate || '-') },
  { title: '考试', key: 'examName', ellipsis: true },
  { title: '科目', key: 'subjectName', width: 90 },
  { title: '分数', key: 'score', width: 60 },
  { title: '等级', key: 'gradeLevel', width: 80, render: (row) => gradeLevelTag(row.gradeLevel) },
]

// 排名弹窗列：学生端（viewerType=student）服务端已剥离 rank，前端兜底隐藏排名列；
// useLevelInsteadOfRank=1 时学生端显式只展示等第列（不展示分数）。
const rankingColumns = computed<DataTableColumns<any>>(() => {
  const isStudentRank = rankingViewerType.value === 'student'
  const cols: DataTableColumns<any> = [
    { title: '学生', key: 'studentName', width: 110 },
  ]
  if (!isStudentRank) {
    // 后端 list 教师含 subjectName；student 只有 studentName/score/gradeLevel
    cols.push({
      title: '科目', key: 'subjectName', width: 110,
      render: (row: any) => row.subjectName || '-',
    })
    cols.push({ title: '排名', key: 'rank', width: 80, render: (row: any) => row.rank ?? '-' })
  }
  if (!isStudentRank || rankingUseLevel.value !== 1) {
    cols.push({ title: '分数', key: 'score', width: 80 })
  }
  cols.push(
    { title: '等第', key: 'gradeLevel', width: 90, render: (row: any) => gradeLevelTag(row.gradeLevel || '') },
  )
  return cols
})

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/score/page', {
      params: {
        page: page.value,
        pageSize: pageSize.value,
        studentId: filterStudentId.value ?? undefined,
        classId: filterClassId.value ?? undefined,
        studentName: (useNameSearch.value && studentNameKeyword.value.trim()) ? studentNameKeyword.value.trim() : undefined,
        subjectId: filterSubjectId.value ?? undefined,
        examType: filterExamType.value ?? undefined,
        semester: filterSemester.value ?? undefined,
      },
    })
    data.value = res.records || []
    total.value = res.total || 0
  } catch (e: any) { message.error(e.message) } finally { loading.value = false }
}

const loadStudents = async () => {
  try {
    const list: any[] = await request.get('/user/student/list') || []
    allStudents.value = list.map((s: any) => ({
      label: `${s.realName} (${s.studentNo})`,
      value: s.id,
      grade: Number(s.grade) || 0,
      classId: Number(s.classId) || 0,
    }))
    studentOptions.value = allStudents.value
  } catch (_) { allStudents.value = []; studentOptions.value = [] }
}

const loadClasses = async (grade?: number | null) => {
  try {
    const res: any = await request.get('/class/page', {
      params: { page: 1, pageSize: 999, grade: grade ?? undefined },
    })
    const records = res?.records || []
    classOptions.value = records.map((c: any) => ({ label: c.className, value: c.id }))
    if (grade == null || grade === undefined) {
      allVisibleClasses.value = records.map((c: any) => ({
        id: Number(c.id) || 0, className: String(c.className || ''), grade: Number(c.grade) || 0,
      }))
    }
  } catch (_) { classOptions.value = [] }
}

const onGradeChange = async (grade: number | null) => {
  filterClassId.value = null
  filterStudentId.value = null
  studentNameKeyword.value = ''
  await loadClasses(grade)
}
const onClassChange = () => { filterStudentId.value = null }

const loadCourses = async () => {
  try {
    const list: any[] = await request.get('/course/list') || []
    courseOptions.value = list.map((c: any) => ({ label: c.courseName, value: c.id }))
  } catch (_) { courseOptions.value = [] }
}

const loadExams = async () => {
  try {
    const list: ExamVO[] = (await getExamList()) || []
    allExams.value = list
    examOptions.value = list.map((e) => ({
      label: `${e.examName}（${e.semester || ''}）`,
      value: e.id,
    }))
  } catch (_) { examOptions.value = [] }
}

const openRanking = () => {
  showRankingModal.value = true
  rankingList.value = []
  rankingExamName.value = ''
  if (!rankingExamId.value && rankingExamOptions.value.length) rankingExamId.value = rankingExamOptions.value[0].value
}

// 排名弹窗：学期变化→清空已选考试，考试下拉由 rankingExamOptions 自动按该学期收窄
const onRankingSemesterChange = () => {
  rankingExamId.value = null
  rankingList.value = []
}

// 排名弹窗：年级变化→重载该年级班级；班级按年级收窄
const onRankingGradeChange = async (grade: number | null) => {
  rankingClassId.value = null
  if (grade == null) { rankingClassOptions.value = []; return }
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 999, grade } })
    rankingClassOptions.value = (res?.records || []).map((c: any) => ({ label: c.className, value: c.id }))
  } catch (_) { rankingClassOptions.value = [] }
}

const loadRanking = async () => {
  if (!rankingExamId.value) { message.warning('请选择考试'); return }
  rankingLoading.value = true
  try {
    const res: any = await getScoreRanking({
      examId: rankingExamId.value,
      semester: rankingSemester.value ?? undefined,
      classId: rankingClassId.value ?? undefined,
    })
    rankingList.value = res?.list || []
    rankingViewerType.value = res?.viewerType === 'student' ? 'student' : 'teacher'
    rankingExamName.value = res?.examName || ''
    rankingPublishRank.value = res?.publishRank ?? null
    rankingUseLevel.value = Number(res?.useLevelInsteadOfRank ?? 0)
  } catch (e: any) { message.error(e.message) } finally { rankingLoading.value = false }
}

// 按学生查看：用现有 GET /score/page?studentId= 拉全量，按 examDate 倒序
const openStudentScores = async (row: ScoreVO) => {
  currentStudentName.value = row.studentName
  showStudentDrawer.value = true
  studentScoresLoading.value = true
  try {
    const res: any = await request.get('/score/page', { params: { page: 1, pageSize: 500, studentId: row.studentId } })
    const records: ScoreVO[] = res.records || []
    studentScores.value = [...records].sort((a, b) => (b.examDate || '').localeCompare(a.examDate || ''))
  } catch (e: any) { message.error(e.message) } finally { studentScoresLoading.value = false }
}

const openAdd = () => {
  editingId.value = null
  form.value = {
    studentId: null, subjectId: null, examId: null, examName: '', examType: 3,
    examDate: Date.now(), semester: semesterOpts[0]?.value || '', score: null, comment: '',
  }
  showModal.value = true
}

const openEdit = (row: ScoreVO) => {
  editingId.value = row.id
  form.value = {
    studentId: row.studentId,
    subjectId: row.subjectId,
    examId: row.examId ?? null,
    examName: row.examName,
    examType: row.examType,
    examDate: parseDate(row.examDate),
    semester: row.semester || '',
    score: row.score,
    comment: row.comment || '',
  }
  showModal.value = true
}

const handleSave = async () => {
  try {
    await formRef.value?.validate()
  } catch { return }
  const { examDate, ...rest } = form.value
  const payload: any = { ...rest }
  if (examDate) payload.examDate = fmtDate(examDate)
  try {
    if (editingId.value) {
      await request.put(`/score/${editingId.value}`, payload)
    } else {
      await request.post('/score', payload)
    }
    message.success(editingId.value ? '编辑成功' : '新增成功')
    showModal.value = false
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const doDelete = async (id: number) => {
  try {
    await request.delete(`/score/${id}`)
    message.success('删除成功')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const resetFilter = () => {
  filterGrade.value = null
  filterClassId.value = null
  filterStudentId.value = null
  studentNameKeyword.value = ''
  filterSubjectId.value = null
  filterExamType.value = null
  filterSemester.value = null
  page.value = 1
  loadClasses(null)
  loadData()
}

onMounted(async () => {
  await Promise.all([loadData(), loadStudents(), loadClasses(), loadCourses(), loadExams(), loadScopeInfo()])
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><list-outline /></n-icon>
          <h3 class="text-lg font-semibold">成绩列表</h3>
        </div>
        <n-space>
          <n-button
            v-if="authStore.hasPermission('score:ranking') || authStore.hasPermission('score:list')"
            type="primary" secondary @click="openRanking"
          >
            <template #icon><n-icon><stats-chart-outline /></n-icon></template>
            {{ authStore.hasPermission('score:ranking') ? '排名' : '我的排名' }}
          </n-button>
          <n-button v-if="authStore.hasPermission('score:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增成绩
          </n-button>
          <n-button @click="loadData">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新数据
          </n-button>
        </n-space>
      </div>

      <!-- 数据范围提示：让使用者明确"当前只能看到任教/所带班级"，避免误以为全校可见 -->
      <n-alert v-if="!isStudent && scopeInfo" type="info" :bordered="false" class="mb-3">
        <template #default>
          <span class="text-sm">
            我的可见范围：<b>{{ scopeInfo.classCount < 0 ? '全部班级' : scopeInfo.classCount + ' 个班级' }}</b> ·
            <b>{{ scopeInfo.studentCount }} 名学生</b>
            <span v-if="scopeInfo.classNames.length">（{{ scopeInfo.classNames.join('、') }}）</span>
          </span>
        </template>
      </n-alert>

      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <n-select v-if="!isStudent" v-model:value="filterGrade" :options="gradeOpts" placeholder="年级" clearable style="width: 110px" @update:value="onGradeChange" />
        <n-select v-if="!isStudent" v-model:value="filterClassId" :options="classOptions" placeholder="班级" filterable clearable style="width: 130px" @update:value="onClassChange" />
        <n-select v-model:value="filterSubjectId" :options="courseOptions" placeholder="按科目筛选" filterable clearable style="width: 150px" />
        <n-select v-model:value="filterExamType" :options="examTypeOptions" placeholder="按考试类型" clearable style="width: 130px" />
        <n-select v-model:value="filterSemester" :options="semesterOpts" placeholder="按学期" clearable style="width: 170px" />
        <!-- 姓名/学生筛选移到学期右侧（用户要求） -->
        <n-input v-if="!isStudent && useNameSearch" v-model:value="studentNameKeyword" placeholder="输入姓名搜索" clearable style="width: 170px" />
        <n-select v-else-if="!isStudent" v-model:value="filterStudentId" :options="filteredStudents" placeholder="按学生筛选" filterable clearable style="width: 170px" />
        <n-button type="success" @click="page = 1; loadData()">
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
        :scroll-x="900"
      />
    </n-card>

    <n-modal v-model:show="showModal" :title="editingId ? '编辑成绩' : '新增成绩'" preset="card" style="width: 640px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="studentId" label="学生">
            <n-select v-model:value="form.studentId" :options="studentOptions" filterable placeholder="请选择学生" />
          </n-form-item-gi>
          <n-form-item-gi path="subjectId" label="科目">
            <n-select v-model:value="form.subjectId" :options="courseOptions" filterable placeholder="请选择科目" />
          </n-form-item-gi>
          <n-form-item-gi path="examId" label="关联考试（可选，选中后自动带出考试信息）" :span="2">
            <n-select
              :value="form.examId" :options="examOptions" filterable clearable
              placeholder="选择考试后自动带出名称/类型/日期/学期"
              @update:value="handleExamChange"
            />
          </n-form-item-gi>
          <n-form-item-gi path="examName" label="考试名称">
            <n-input v-model:value="form.examName" :readonly="form.examId !== null" placeholder="选择考试自动带出，或手动输入" />
          </n-form-item-gi>
          <n-form-item-gi path="examType" label="考试类型">
            <n-select v-model:value="form.examType" :options="examTypeOptions" :disabled="form.examId !== null" placeholder="请选择考试类型" />
          </n-form-item-gi>
          <n-form-item-gi path="examDate" label="考试日期">
            <n-date-picker v-model:value="form.examDate" type="date" clearable :disabled="form.examId !== null" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="semester" label="学期">
            <n-select v-model:value="form.semester" :options="semesterOpts" :disabled="form.examId !== null" placeholder="选择考试自动带出" />
          </n-form-item-gi>
          <n-form-item-gi path="score" label="分数（0-100）">
            <n-input-number v-model:value="form.score" placeholder="0-100" :min="0" :max="100" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="comment" label="评语（选填）" :span="2">
            <n-input v-model:value="form.comment" type="textarea" :rows="2" placeholder="选填" />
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

    <n-drawer v-model:show="showStudentDrawer" :width="620">
      <n-drawer-content :title="`${currentStudentName} 的全部成绩（按考试日期倒序）`" closable>
        <n-data-table
          :columns="studentColumns"
          :data="studentScores"
          :loading="studentScoresLoading"
          :bordered="false"
          :single-line="false"
          size="small"
        />
      </n-drawer-content>
    </n-drawer>

    <n-modal v-model:show="showRankingModal" title="考试排名" preset="card" style="width: 820px">
      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <n-select v-model:value="rankingExamId" :options="rankingExamOptions" filterable clearable placeholder="选择考试" style="width: 300px" />
        <n-select v-if="!isStudent" v-model:value="rankingGrade" :options="gradeOpts" clearable placeholder="全部年级" style="width: 130px" @update:value="onRankingGradeChange" />
        <n-select v-if="!isStudent" v-model:value="rankingClassId" :options="rankingClassOptions" clearable placeholder="全部班级" style="width: 140px" />
        <n-select v-model:value="rankingSemester" :options="semesterOpts" clearable placeholder="全部学期" style="width: 240px" @update:value="onRankingSemesterChange" />
        <n-button type="primary" :loading="rankingLoading" @click="loadRanking">查询</n-button>
      </div>
      <n-alert v-if="rankingViewerType === 'student'" type="info" class="mb-4" :show-icon="false">
        义务教育阶段不公开排名，以下仅展示你的分数与等第。
      </n-alert>
      <div v-if="rankingExamName" class="mb-2 text-sm text-gray-500">
        {{ rankingExamName }} · {{ rankingViewerType === 'student' ? '我的成绩' : '排名列表' }}
      </div>
      <n-data-table
        :columns="rankingColumns"
        :data="rankingList"
        :loading="rankingLoading"
        :bordered="false"
        :single-line="false"
        :scroll-x="520"
        size="small"
      />
    </n-modal>
  </div>
</template>
