<script setup lang="ts">
/**
 * 科目字典管理
 * ------------------------------------------------------------------
 * courses/ 集合是事实上的科目字典，本页提供新增 / 编辑 / 启用停用 / 删除。
 * 已被引用的科目不允许删除、不允许改学段，只能停用。
 */
import { ref, onMounted, computed, h } from 'vue'
import {
  NButton, NDataTable, NForm, NFormItem, NIcon, NInput, NInputNumber,
  NModal, NPopconfirm, NSelect, NSpace, NTag, useMessage,
} from 'naive-ui'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { AddOutline, PencilOutline, TrashOutline, SearchOutline } from '@vicons/ionicons5'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { STAGES } from '@/utils/k12'
import SubjectImportModal from './SubjectImportModal.vue'
import {
  pageCourses, getCourseRefs, createCourse, updateCourse, deleteCourse,
} from '@/api/course'
import type { CourseVO } from '@/types/api'

interface CourseRefStat { total: number; detail: Record<string, number> }

const authStore = useAuthStore()
const router = useRouter()
const message = useMessage()
const isAdmin = computed(() => authStore.roles.includes('ROLE_ADMIN')
  || Number(authStore.userInfo?.userType) === 3)

const data = ref<CourseVO[]>([])
const refs = ref<Record<number, CourseRefStat>>({})
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const loading = ref(false)
const searchName = ref('')
const showModal = ref(false)
const showConfigModal = ref(false)
const showImportModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)
const teacherOptions = ref<{ label: string; value: number }[]>([])

/** 选科 / 赋分 / 文理归类配置（按 subjectId，科目改名不影响） */
const configFields = [
  { key: 'primarySubjectIds', label: '首选科目（3+1）' },
  { key: 'secondarySubjectIds', label: '再选科目（4+2）' },
  { key: 'nonElectiveSubjectIds', label: '不参与赋分' },
  { key: 'scienceSubjectIds', label: '理科归类' },
  { key: 'liberalSubjectIds', label: '文科归类' },
]
const configForm = ref<Record<string, number[]>>({})
const configSaving = ref(false)

const gradeScopeOf = (stage: number) => (stage === 1 ? '1-6年级' : stage === 2 ? '7-9年级' : '10-12年级')
const stageLabel = (stage: number) => STAGES.find((s) => s.value === stage)?.label || '-'

const form = ref({
  courseName: '', stage: null as number | null, gradeScope: '',
  teacherId: null as number | null, semester: '', enabled: true, status: 0,
})

const rules = computed<FormRules>(() => ({
  courseName: { required: true, message: '请输入科目名称', trigger: ['input', 'blur'] },
  stage: { required: true, type: 'number', message: '请选择学段', trigger: ['change', 'blur'] },
}))

const onStageChange = (v: number | null) => {
  if (v && !editingId.value) form.value.gradeScope = gradeScopeOf(v)
}

const loadRefs = async () => {
  try { refs.value = await getCourseRefs() } catch { refs.value = {} }
}

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await pageCourses({
      page: page.value, pageSize: pageSize.value, courseName: searchName.value,
    })
    data.value = res.records || []
    total.value = res.total || 0
    await loadRefs()
  } catch (e: any) {
    message.error(e.message || '请求失败，请检查后端服务是否已启动')
  } finally {
    loading.value = false
  }
}

const loadTeachers = async () => {
  try {
    const res: any = await request.get('/user/teacher/page', { params: { page: 1, pageSize: 999 } })
    teacherOptions.value = (res.records || []).map((t: any) => ({
      label: `${t.realName || t.username}（${t.teacherNo || '-'}）`, value: Number(t.id),
    }))
  } catch { teacherOptions.value = [] }
}

const refText = (row: CourseVO) => {
  const stat = refs.value[Number(row.id)]
  if (!stat || !stat.total) return '无引用'
  return Object.entries(stat.detail || {})
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${label} ${n}`)
    .join('、')
}

const columns: DataTableColumns<CourseVO> = [
  { title: '科目名称', key: 'courseName', width: 130 },
  {
    title: '学段', key: 'stage', width: 80,
    render: (row) => h(NTag, { size: 'small', type: row.stage === 1 ? 'success' : row.stage === 2 ? 'info' : 'warning' },
      { default: () => stageLabel(Number(row.stage)) }),
  },
  { title: '年级范围', key: 'gradeScope', width: 110, render: (row) => row.gradeScope || '-' },
  { title: '关联教师', key: 'teacherName', width: 110, render: (row) => row.teacherName || '-' },
  { title: '学期', key: 'semester', width: 120, render: (row) => row.semester || '-' },
  {
    title: '启用', key: 'enabled', width: 70,
    render: (row) => h(NTag, { size: 'small', type: row.enabled === false ? 'error' : 'success', bordered: false },
      { default: () => row.enabled === false ? '已停用' : '启用中' }),
  },
  {
    title: '引用', key: 'refs', width: 180, ellipsis: true,
    render: (row) => h('span', { title: refText(row) }, refText(row)),
  },
  {
    title: '操作', key: 'actions', width: 220, fixed: 'right',
    render: (row) => h(NSpace, { size: 4 }, { default: () => [
      ...(isAdmin.value ? [h(NButton, { size: 'tiny', onClick: () => edit(row), icon: () => h(PencilOutline) }, { default: () => '编辑' })] : []),
      ...(isAdmin.value ? [h(NButton, {
        size: 'tiny', type: row.enabled === false ? 'success' : 'warning',
        onClick: () => toggleEnabled(row),
      }, { default: () => row.enabled === false ? '启用' : '停用' })] : []),
      ...(isAdmin.value && !(refs.value[Number(row.id)]?.total)
        ? [h(NPopconfirm, { onPositiveClick: () => remove(row.id) }, {
          default: () => '确认删除该科目?',
          trigger: () => h(NButton, { size: 'tiny', type: 'error', icon: () => h(TrashOutline) }, { default: () => '删除' }),
        })] : []),
    ] }),
  },
]

const openAdd = () => {
  editingId.value = null
  form.value = {
    courseName: '', stage: null, gradeScope: '', teacherId: null,
    semester: '', enabled: true, status: 0,
  }
  showModal.value = true
}

const edit = (row: CourseVO) => {
  editingId.value = Number(row.id)
  form.value = {
    courseName: row.courseName, stage: Number(row.stage), gradeScope: row.gradeScope || '',
    teacherId: row.teacherId == null ? null : Number(row.teacherId),
    semester: row.semester || '', enabled: row.enabled !== false, status: Number(row.status || 0),
  }
  showModal.value = true
}

const save = async () => {
  try { await formRef.value?.validate() } catch { return }
  try {
    const payload = { ...form.value }
    if (editingId.value) await updateCourse(editingId.value, payload)
    else await createCourse(payload)
    message.success(editingId.value ? '科目已更新' : '科目已新增')
    showModal.value = false
    page.value = 1
    await loadData()
  } catch (e: any) {
    message.error(e.message || '保存失败')
  }
}

const toggleEnabled = async (row: CourseVO) => {
  const next = row.enabled === false
  try {
    await updateCourse(Number(row.id), { enabled: next })
    message.success(next ? '科目已启用' : '科目已停用（历史数据不受影响）')
    await loadData()
  } catch (e: any) { message.error(e.message || '操作失败') }
}

const remove = async (id: number) => {
  try {
    await deleteCourse(id)
    message.success('科目已删除')
    await loadData()
  } catch (e: any) { message.error(e.message || '删除失败') }
}

const openConfig = async () => {
  try {
    const res: any = await request.get('/system/course-categories')
    const next: Record<string, number[]> = {}
    for (const f of configFields) next[f.key] = [...(res.config?.[f.key] || [])]
    configForm.value = next
    showConfigModal.value = true
  } catch (e: any) { message.error(e.message || '读取配置失败') }
}

const saveConfig = async () => {
  configSaving.value = true
  try {
    await request.put('/system/course-categories', configForm.value)
    message.success('科目分类配置已保存')
    showConfigModal.value = false
  } catch (e: any) { message.error(e.message || '保存失败') }
  finally { configSaving.value = false }
}

onMounted(() => { loadData(); loadTeachers() })
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-3">
          <n-input v-model:value="searchName" placeholder="搜索科目名称" clearable style="width: 200px" @keydown.enter="loadData" />
          <n-button type="success" @click="loadData">
            <template #icon><n-icon><search-outline /></n-icon></template>
            搜索
          </n-button>
          <n-button @click="searchName = ''; loadData()">重置</n-button>
        </div>
        <div class="flex items-center gap-2">
          <n-button @click="router.push('/course')">授课关系</n-button>
          <n-button v-if="isAdmin" @click="openConfig">分类配置</n-button>
          <n-button v-if="isAdmin" @click="showImportModal = true">批量导入</n-button>
          <n-button v-if="isAdmin" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增科目
          </n-button>
        </div>
      </div>

      <n-alert v-if="!isAdmin" type="info" :bordered="false" class="mb-3">
        科目字典为只读；如需新增、改名或停用，请联系管理员。
      </n-alert>

      <n-data-table
        :columns="columns"
        :data="data"
        :loading="loading"
        :pagination="{ page: page, pageSize: pageSize, pageSizes: [10, 20, 50], showSizePicker: true, prefix: ({ itemCount }: any) => `共 ${itemCount} 条`, onChange: (p: number) => { page = p; loadData() }, onUpdatePageSize: (s: number) => { pageSize = s; page = 1; loadData() } }"
        :bordered="false"
        :single-line="false"
        :scroll-x="1200"
      />
    </n-card>

    <n-modal v-model:show="showModal" :title="editingId ? '编辑科目' : '新增科目'" preset="card" style="width: 620px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="left" label-width="100">
        <n-form-item label="科目名称" path="courseName">
          <n-input v-model:value="form.courseName" placeholder="例如：语文、物理" />
        </n-form-item>
        <n-form-item label="学段" path="stage">
          <n-select
            v-model:value="form.stage"
            :options="STAGES.map((s) => ({ label: s.label, value: s.value }))"
            :disabled="!!editingId"
            placeholder="请选择学段"
            @update:value="onStageChange"
          />
          <span v-if="editingId" class="text-xs text-gray-500 ml-2">有引用的科目不允许修改学段</span>
        </n-form-item>
        <n-form-item label="年级范围">
          <n-input v-model:value="form.gradeScope" :disabled="!!editingId" placeholder="按学段自动填写" />
        </n-form-item>
        <n-form-item label="关联教师">
          <n-select v-model:value="form.teacherId" :options="teacherOptions" filterable clearable placeholder="可选" />
        </n-form-item>
        <n-form-item label="学期">
          <n-input v-model:value="form.semester" placeholder="例如：2026-2027-1" />
        </n-form-item>
        <n-form-item label="启用">
          <n-switch v-model:value="form.enabled" />
        </n-form-item>
        <n-form-item label="进度状态">
          <n-select v-model:value="form.status" :options="[
            { label: '未开始', value: 0 }, { label: '进行中', value: 1 }, { label: '已结课', value: 2 },
          ]" />
        </n-form-item>
      </n-form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <n-button @click="showModal = false">取消</n-button>
          <n-button type="success" @click="save">保存</n-button>
        </div>
      </template>
    </n-modal>

    <n-modal v-model:show="showConfigModal" title="科目分类配置" preset="card" style="width: 620px">
      <n-alert type="info" :bordered="false" class="mb-4">
        按科目配置选科、赋分与文理归类规则。配置以科目 ID 保存，科目改名后规则仍然有效。
      </n-alert>
      <n-form label-placement="top">
        <n-form-item v-for="f in configFields" :key="f.key" :label="f.label">
          <n-select
            v-model:value="configForm[f.key]"
            multiple
            filterable
            clearable
            :options="data.filter((c) => c.enabled !== false).map((c) => ({ label: c.courseName, value: Number(c.id) }))"
            placeholder="选择科目"
          />
        </n-form-item>
      </n-form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <n-button @click="showConfigModal = false">取消</n-button>
          <n-button type="success" :loading="configSaving" @click="saveConfig">保存配置</n-button>
        </div>
      </template>
    </n-modal>

    <SubjectImportModal v-model:show="showImportModal" @imported="loadData" />
  </div>
</template>
