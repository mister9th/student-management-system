<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import GradeDictionaryModal from '@/views/system/GradeDictionaryModal.vue'
import { NCard, NDataTable, NButton, NIcon, NSpace, NInput, NTag, NModal, NForm, NFormItemGi, NGrid, NInputNumber, NSelect, useMessage, NPopconfirm } from 'naive-ui'
import { AddOutline, PencilOutline, TrashOutline, SearchOutline } from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { STAGES, gradeLabel, stageOptions, gradeOptions } from '@/utils/k12'
import { COMBO_OPTIONS } from '@/api/selection'
import type { ClassVO } from '@/types/api'
const authStore = useAuthStore()
const showGradeModal = ref(false)

// 班主任（headTeacherId）属于身份属性：只能由管理员指派。
// 后端已独立拒绝非管理员写入（403 + 审计），前端置灰只是第二道提示与体验优化。
const isAdmin = computed(() => authStore.roles.includes('ROLE_ADMIN') || Number(authStore.userInfo?.userType) === 3)

const message = useMessage()
const data = ref<ClassVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const searchName = ref('')
const searchStage = ref<number | null>(null)
const searchGrade = ref<number | null>(null)
const searchIsWalking = ref<number | null>(null)
const showModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)
const teacherOptions = ref<{ label: string; value: number }[]>([])
const baseClassOptions = ref<{ label: string; value: number }[]>([])

const walkingOptions = [
  { label: '行政班', value: 0 },
  { label: '走班班', value: 1 },
]

const form = ref({
  className: '',
  stage: null as number | null,
  grade: null as number | null,
  headTeacherId: null as number | null,
  maxStudent: 50,
  status: 1,
  enrollmentYear: null as number | null,
  // P3 §2.5 走班班增量字段
  isWalking: 0 as number,
  subjectCombo: null as string | null,
  baseClassId: null as number | null,
})

const rules: FormRules = {
  className: [
    { required: true, message: '请输入班级名称', trigger: ['input', 'blur'] },
    { min: 2, max: 30, message: '班级名称长度 2-30 个字符', trigger: ['input', 'blur'] },
  ],
  stage: { required: true, type: 'number', message: '请选择学段', trigger: ['blur', 'change'] },
  grade: { required: true, type: 'number', message: '请选择年级', trigger: ['blur', 'change'] },
  // 班主任为必填——但仅管理员需要填写：非管理员无法调整班主任（提交时字段被剔除）
  headTeacherId: {
    validator: (_rule: any, value: any) => {
      if (!isAdmin.value) return true
      return value !== null && value !== undefined
    },
    message: '请选择班主任',
    trigger: ['blur', 'change'],
  },
  subjectCombo: {
    validator: (_rule: any, value: any) => {
      if (form.value.isWalking === 1 && !value) return new Error('走班班必须选择选科组合')
      return true
    },
    trigger: ['change', 'blur'],
  },
}

// 级联：选学段过滤年级选项
const formGradeOptions = computed(() => gradeOptions(form.value.stage))
const searchGradeOptions = computed(() => gradeOptions(searchStage.value))

const onFormStageChange = (stage: number | null) => {
  if (stage && form.value.grade && !gradeOptions(stage).some((g) => g.value === form.value.grade)) {
    form.value.grade = null
  }
}

const loadTeachers = async () => {
  try {
    const res: any = await request.get('/user/teacher/page', { params: { page: 1, pageSize: 999 } })
    teacherOptions.value = (res.records || []).map((t: any) => ({ label: t.realName, value: t.userId }))
  } catch (_) {}
}

const loadBaseClasses = async () => {
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 999, isWalking: 0 } })
    baseClassOptions.value = (res.records || []).map((c: any) => ({ label: c.className, value: c.id }))
  } catch (_) {}
}

const columns: DataTableColumns<ClassVO> = [
  { title: '班级名称', key: 'className' },
  {
    title: '班级类型', key: 'isWalking', width: 130,
    render: (row) => h(NSpace, { size: 4 }, {
      default: () => [
        h(NTag, {
          size: 'small', type: row.isWalking === 1 ? 'warning' : 'default', bordered: false,
        }, { default: () => (row.isWalking === 1 ? '走班班' : '行政班') }),
        ...(row.isWalking === 1 && row.subjectCombo
          ? [h('span', { style: 'font-size:12px;color:#666' }, row.subjectCombo)]
          : []),
      ],
    }),
  },
  {
    title: '学段', key: 'stage', width: 70,
    render: (row) => {
      const label = STAGES.find((s) => s.value === row.stage)?.label || '-'
      const type = row.stage === 1 ? 'success' : row.stage === 2 ? 'info' : 'warning'
      return h(NTag, { type, size: 'small' }, () => label)
    },
  },
  { title: '年级', key: 'grade', width: 80, render: (row) => gradeLabel(row.stage, row.grade) },
  { title: '班主任', key: 'headTeacherName' },
  { title: '人数', key: 'studentCount', width: 70 },
  { title: '上限', key: 'maxStudent', width: 70 },
  {
    title: '状态', key: 'status', width: 80,
    render: (row) => h(NTag, { type: row.status === 1 ? 'success' : 'info', size: 'small' }, () => row.status === 1 ? '在读' : '毕业'),
  },
  {
    title: '操作', key: 'actions', width: 150,
    render: (row) => h(NSpace, {}, () => [
      ...(authStore.hasPermission('class:edit') ? [h(NButton, { size: 'tiny', type: 'success', onClick: () => edit(row) }, { default: () => '编辑', icon: () => h(PencilOutline) })] : []),
      ...(authStore.hasPermission('class:delete') ? [h(NPopconfirm, { onPositiveClick: () => remove(row.id) }, { default: () => '确认删除?', trigger: () => h(NButton, { size: 'tiny', type: 'error', onClick: () => {} }, { default: () => '删除', icon: () => h(TrashOutline) }) })] : []),
    ]),
  },
]

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/class/page', {
      params: {
        page: page.value,
        pageSize: pageSize.value,
        className: searchName.value,
        stage: searchStage.value ?? undefined,
        grade: searchGrade.value ?? undefined,
        isWalking: searchIsWalking.value ?? undefined,
      },
    })
    data.value = res.records || []
    total.value = res.total || 0
  } catch (e: any) { message.error(e.message || '请求失败，请检查后端服务是否已启动') } finally { loading.value = false }
}

const edit = (row: ClassVO) => {
  editingId.value = row.id
  form.value = {
    className: row.className,
    stage: row.stage,
    grade: row.grade,
    headTeacherId: row.headTeacherId ?? null,
    maxStudent: row.maxStudent,
    status: row.status,
    enrollmentYear: row.enrollmentYear ?? null,
    isWalking: row.isWalking ?? 0,
    subjectCombo: row.subjectCombo ?? null,
    baseClassId: row.baseClassId ?? null,
  }
  showModal.value = true
}

const remove = async (id: number) => {
  try { await request.delete(`/class/${id}`); message.success('删除成功'); await loadData() }
  catch (e: any) { message.error(e.message) }
}

/**
 * 组装提交体。
 * 班主任（headTeacherId）属于身份属性：只有管理员能写。
 * 非管理员提交时剔除该字段，避免"前端没禁住就自提权"（后端也会独立拒绝）。
 */
const buildPayload = (): any => {
  const payload: any = { ...form.value }
  if (!isAdmin.value) delete payload.headTeacherId
  return payload
}

const save = async () => {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  try {
    if (editingId.value) {
      await request.put(`/class/${editingId.value}`, buildPayload())
      message.success('更新成功')
    } else {
      await request.post('/class', buildPayload())
      message.success('新增成功')
    }
    page.value = 1
    await loadData()
    showModal.value = false
  } catch (e: any) { message.error(e.message) }
}

const openAdd = () => {
  editingId.value = null
  form.value = {
    className: '', stage: null, grade: null, headTeacherId: null, maxStudent: 50, status: 1,
    enrollmentYear: null, isWalking: 0, subjectCombo: null, baseClassId: null,
  }
  showModal.value = true
}

const resetSearch = () => {
  searchName.value = ''
  searchStage.value = null
  searchGrade.value = null
  searchIsWalking.value = null
  loadData()
}

onMounted(() => { loadData(); loadTeachers(); loadBaseClasses() })
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-3">
          <n-input v-model:value="searchName" placeholder="搜索班级名称" clearable style="width: 180px" @keydown.enter="loadData" />
          <n-select v-model:value="searchStage" :options="stageOptions" placeholder="学段" clearable style="width: 110px" @update:value="searchGrade = null" />
          <n-select v-model:value="searchGrade" :options="searchGradeOptions" placeholder="年级" clearable style="width: 110px" />
          <n-select v-model:value="searchIsWalking" :options="walkingOptions" placeholder="班级类型" clearable style="width: 120px" />
          <n-button type="success" @click="loadData">
            <template #icon><n-icon><search-outline /></n-icon></template>
            搜索
          </n-button>
          <n-button @click="resetSearch">重置</n-button>
        </div>
        <n-space>
          <n-button v-if="isAdmin" @click="showGradeModal = true">年级管理</n-button>
          <n-button v-if="authStore.hasPermission('class:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增班级
          </n-button>
        </n-space>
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

    <n-modal v-model:show="showModal" :title="editingId ? '编辑班级' : '新增班级'" preset="card" style="width: 600px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="left" label-width="100">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi label="班级名称" path="className">
            <n-input v-model:value="form.className" />
          </n-form-item-gi>
          <n-form-item-gi label="班主任" path="headTeacherId">
            <div style="width: 100%">
              <n-select v-model:value="form.headTeacherId" :options="teacherOptions" placeholder="请选择班主任" filterable clearable :disabled="!isAdmin" />
              <div v-if="!isAdmin" style="font-size: 12px; color: #999; margin-top: 2px">仅管理员可调整</div>
            </div>
          </n-form-item-gi>
          <n-form-item-gi label="学段" path="stage">
            <n-select v-model:value="form.stage" :options="stageOptions" placeholder="请选择学段" @update:value="onFormStageChange" />
          </n-form-item-gi>
          <n-form-item-gi label="年级" path="grade">
            <n-select v-model:value="form.grade" :options="formGradeOptions" placeholder="请先选学段" :disabled="!form.stage" />
          </n-form-item-gi>
          <n-form-item-gi label="入学年份" path="enrollmentYear">
            <n-input-number v-model:value="form.enrollmentYear" :min="2000" :max="2099" :step="1" placeholder="如 2024" />
          </n-form-item-gi>
          <n-form-item-gi label="人数上限" path="maxStudent">
            <n-input-number v-model:value="form.maxStudent" :min="1" :max="200" />
          </n-form-item-gi>
          <n-form-item-gi label="状态" path="status">
            <n-select v-model:value="form.status" :options="[
              { label: '在读', value: 1 },
              { label: '毕业', value: 0 },
            ]" />
          </n-form-item-gi>
          <n-form-item-gi label="班级类型" path="isWalking">
            <n-select v-model:value="form.isWalking" :options="walkingOptions" />
          </n-form-item-gi>
          <n-form-item-gi v-if="form.isWalking === 1" label="选科组合" path="subjectCombo">
            <n-select v-model:value="form.subjectCombo" :options="COMBO_OPTIONS" filterable
              placeholder="请选择选科组合" />
          </n-form-item-gi>
          <n-form-item-gi v-if="form.isWalking === 1" label="归属行政班" path="baseClassId">
            <n-select v-model:value="form.baseClassId" :options="baseClassOptions" filterable clearable
              placeholder="选填" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <n-button @click="showModal = false">取消</n-button>
          <n-button type="success" @click="save">保存</n-button>
        </div>
      </template>
    </n-modal>

    <GradeDictionaryModal v-model:show="showGradeModal" />
  </div>
</template>
