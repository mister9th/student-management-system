<script setup lang="ts">
import { ref, onMounted, h } from 'vue'
import { NCard, NDataTable, NButton, NIcon, NSpace, NTag, NModal, NForm, NFormItemGi, NGrid, NSelect, NInputNumber, useMessage, NPopconfirm } from 'naive-ui'
import { AddOutline, PencilOutline, TrashOutline, SearchOutline, BookOutline } from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { semesterOptions } from '@/utils/k12'
import type { TeachingVO } from '@/types/api'
const authStore = useAuthStore()
const router = useRouter()

const message = useMessage()
const data = ref<TeachingVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const filterSubjectId = ref<number | null>(null)
const showModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)
const subjectOptions = ref<{ label: string; value: number }[]>([])
const classOptions = ref<{ label: string; value: number }[]>([])
const teacherOptions = ref<{ label: string; value: number }[]>([])
const semesterOpts = semesterOptions()

const form = ref({
  subjectId: null as number | null,
  classId: null as number | null,
  teacherId: null as number | null,
  semester: '' as string,
  status: 1 as number,
  weeklyPeriods: 2 as number,
})

const rules: FormRules = {
  subjectId: { required: true, type: 'number', message: '请选择科目', trigger: ['blur', 'change'] },
  classId: { required: true, type: 'number', message: '请选择班级', trigger: ['blur', 'change'] },
  teacherId: { validator: (_rule: any, value: any) => value !== null && value !== undefined, message: '请选择教师', trigger: ['blur', 'change'] },
  semester: { required: true, message: '请选择学期', trigger: ['blur', 'change'] },
}

// teaching.status：1=在任 0=停用
const statusText = (status: number) => (status === 1 ? '在任' : '停用')

const columns: DataTableColumns<TeachingVO> = [
  // 科目列弹性吸收剩余宽度，其余列固定宽
  { title: '科目', key: 'subjectName', ellipsis: true, render: (row) => row.subjectName || '-' },
  { title: '班级', key: 'className', width: 120, render: (row) => row.className || '-' },
  { title: '教师', key: 'teacherName', width: 100, render: (row) => row.teacherName || '-' },
  { title: '学期', key: 'semester', width: 170,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.semester || '-') },
  {
    title: '状态', key: 'status', width: 80,
    render: (row) => h(NTag, { type: row.status === 1 ? 'success' : 'default', size: 'small' }, () => statusText(row.status)),
  },
  {
    title: '操作', key: 'actions', width: 150, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, () => [
      ...(authStore.hasPermission('course:edit') ? [h(NButton, { size: 'tiny', type: 'success', onClick: () => edit(row) }, { default: () => '编辑', icon: () => h(PencilOutline) })] : []),
      // DELETE /teaching 后端守卫为 course:edit，按钮权限与后端保持一致
      ...(authStore.hasPermission('course:edit') ? [h(NPopconfirm, { onPositiveClick: () => remove(row.id) }, { default: () => '确认删除?', trigger: () => h(NButton, { size: 'tiny', type: 'error', onClick: () => {} }, { default: () => '删除', icon: () => h(TrashOutline) }) })] : []),
    ]),
  },
]

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/teaching/page', { params: { page: page.value, pageSize: pageSize.value, subjectId: filterSubjectId.value ?? undefined } })
    data.value = res.records || []
    total.value = res.total || 0
  } catch (e: any) { message.error(e.message || '请求失败，请检查后端服务是否已启动') } finally { loading.value = false }
}

const loadOptions = async () => {
  try {
    const [subjects, classes, teachers]: any[] = await Promise.all([
      request.get('/course/list'),
      request.get('/class/page', { params: { page: 1, pageSize: 999 } }),
      request.get('/user/teacher/page', { params: { page: 1, pageSize: 999 } }),
    ])
    subjectOptions.value = (subjects || []).map((c: any) => ({ label: c.courseName, value: c.id }))
    classOptions.value = (classes?.records || []).map((c: any) => ({ label: c.className, value: c.id }))
    teacherOptions.value = (teachers?.records || []).map((t: any) => ({ label: t.realName, value: t.userId }))
  } catch (_) { /* 下拉为空不阻断主流程 */ }
}

const edit = (row: TeachingVO) => {
  editingId.value = row.id
  form.value = {
    subjectId: row.subjectId,
    classId: row.classId,
    teacherId: row.teacherId ?? null,
    semester: row.semester || '',
    status: row.status,
    weeklyPeriods: row.weeklyPeriods ?? 2,
  }
  showModal.value = true
}

const remove = async (id: number) => {
  try { await request.delete(`/teaching/${id}`); message.success('删除成功'); await loadData() }
  catch (e: any) { message.error(e.message) }
}

const save = async () => {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  try {
    if (editingId.value) {
      await request.put(`/teaching/${editingId.value}`, form.value)
      message.success('更新成功')
    } else {
      await request.post('/teaching', form.value)
      message.success('新增成功')
    }
    page.value = 1
    await loadData()
    showModal.value = false
  } catch (e: any) { message.error(e.message) }
}

const openAdd = () => {
  editingId.value = null
  form.value = { subjectId: null, classId: null, teacherId: null, semester: '', status: 1, weeklyPeriods: 2 }
  showModal.value = true
}

onMounted(() => { loadData(); loadOptions() })
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-3">
          <n-select v-model:value="filterSubjectId" :options="subjectOptions" placeholder="按科目筛选" filterable clearable style="width: 200px" />
          <n-button type="success" @click="page = 1; loadData()">
            <template #icon><n-icon><search-outline /></n-icon></template>
            搜索
          </n-button>
          <n-button @click="filterSubjectId = null; page = 1; loadData()">重置</n-button>
        </div>
        <div class="flex items-center gap-2">
          <n-button @click="router.push('/subject')">
            <template #icon><n-icon><book-outline /></n-icon></template>
            科目字典
          </n-button>
          <n-button v-if="authStore.hasPermission('course:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增授课关系
          </n-button>
        </div>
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

    <n-modal v-model:show="showModal" :title="editingId ? '编辑授课关系' : '新增授课关系'" preset="card" style="width: 600px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="left" label-width="100">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi label="科目" path="subjectId">
            <n-select v-model:value="form.subjectId" :options="subjectOptions" placeholder="请选择科目" filterable clearable />
          </n-form-item-gi>
          <n-form-item-gi label="班级" path="classId">
            <n-select v-model:value="form.classId" :options="classOptions" placeholder="请选择班级" filterable clearable />
          </n-form-item-gi>
          <n-form-item-gi label="教师" path="teacherId">
            <n-select v-model:value="form.teacherId" :options="teacherOptions" placeholder="请选择教师" filterable clearable />
          </n-form-item-gi>
          <n-form-item-gi label="学期" path="semester">
            <n-select v-model:value="form.semester" :options="semesterOpts" placeholder="请选择学期" />
          </n-form-item-gi>
          <n-form-item-gi label="状态" path="status">
            <n-select v-model:value="form.status" :options="[
              { label: '在任', value: 1 }, { label: '停用', value: 0 },
            ]" />
          </n-form-item-gi>
          <n-form-item-gi label="每周节数" path="weeklyPeriods">
            <n-input-number v-model:value="form.weeklyPeriods" :min="1" :max="10" style="width: 100%" />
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
  </div>
</template>
