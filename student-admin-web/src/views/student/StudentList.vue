<script setup lang="ts">
import { ref, onMounted, computed, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NInput, NTag,
  NModal, NForm, NFormItem, NSelect, NInputNumber,
  useMessage, useDialog, NPopconfirm,
} from 'naive-ui'
import { AddOutline, PencilOutline, TrashOutline, SearchOutline, CloudUploadOutline } from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { STAGES, gradeLabel } from '@/utils/k12'
import { checkPasswordStrength } from '@/utils/password'
import StudentImportModal from './StudentImportModal.vue'
import type { StudentVO, ClassVO } from '@/types/api'
const authStore = useAuthStore()

const router = useRouter()
const message = useMessage()
const dialog = useDialog()
const data = ref<StudentVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const searchName = ref('')
const showModal = ref(false)
const showImportModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)

const form = ref({
  username: '', password: '', realName: '', studentNo: '',
  classId: null as number | null, email: '', phone: '',
  gender: null as number | null, enrollmentYear: null as number | null,
})

// 班级下拉与选中后的学段/年级只读展示
const classOptions = ref<{ label: string; value: number }[]>([])
const classesCache = ref<ClassVO[]>([])
const selectedStage = ref<number | null>(null)
const selectedGrade = ref<number | null>(null)
const selectedStageText = computed(() => STAGES.find((s) => s.value === selectedStage.value)?.label || '-')
const selectedGradeText = computed(() => (selectedStage.value && selectedGrade.value ? gradeLabel(selectedStage.value, selectedGrade.value) : '-'))
// 批量导入用的班级索引：名称 → id（优先精确匹配，解析工具会再尝试去掉括号后缀）
const classMap = computed(() => new Map(classesCache.value.map((c) => [String(c.className || '').trim(), Number(c.id)])))
const classNames = computed(() => classesCache.value.map((c) => String(c.className || '').trim()).filter(Boolean))

const loadClasses = async () => {
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 500 } })
    const records: ClassVO[] = res.records || []
    classesCache.value = records
    classOptions.value = records.map((c) => ({
      label: `${c.className}（${STAGES.find((s) => s.value === c.stage)?.label || ''}·${gradeLabel(c.stage, c.grade)}）`,
      value: c.id,
    }))
  } catch (_) { classesCache.value = [] }
}

const onClassChange = (classId: number | null) => {
  const c = classesCache.value.find((item) => item.id === classId)
  selectedStage.value = c ? c.stage : null
  selectedGrade.value = c ? c.grade : null
}

const rules = computed<FormRules>(() => ({
  username: { required: true, message: '请输入用户名', trigger: ['input', 'blur'] },
  // 新增时必填；编辑时留空表示不修改密码
  password: {
    validator: (_rule: unknown, value: string) => {
      if (editingId.value && !value) return true
      const err = checkPasswordStrength(value)
      return err ? new Error(err) : true
    },
    trigger: ['input', 'blur'],
  },
  realName: [
    { required: true, message: '请输入真实姓名', trigger: ['input', 'blur'] },
    { min: 2, max: 20, message: '真实姓名长度 2-20 个字符', trigger: ['input', 'blur'] },
  ],
  studentNo: [
    { required: true, message: '请输入学号', trigger: ['input', 'blur'] },
    { pattern: /^\d{8,12}$/, message: '学号格式为 8-12 位数字', trigger: ['input', 'blur'] },
  ],
  classId: { required: true, type: 'number', message: '请选择班级', trigger: ['blur', 'change'] },
  phone: { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的手机号', trigger: ['input', 'blur'] },
  email: { type: 'email', message: '请输入正确的邮箱格式', trigger: ['input', 'blur'] },
  gender: { validator: (_rule: any, value: any) => value !== null && value !== undefined, message: '请选择性别', trigger: ['blur', 'change'] },
  enrollmentYear: { type: 'number', required: true, message: '请输入入学年份', trigger: ['input', 'blur'] },
}))

const columns: DataTableColumns<StudentVO> = [
  { title: '学号', key: 'studentNo', width: 100, render: (row) => h('span', { translate: 'no' }, row.studentNo || '-') },
  // translate=no：防止浏览器自动翻译把 student02 等账号译成「学生02」
  { title: '登录账号', key: 'username', width: 110, render: (row) => h('span', { translate: 'no' }, row.username || '-') },
  { title: '姓名', key: 'realName', width: 90 },
  { title: '班级', key: 'className', width: 120 },
  {
    title: '学段', key: 'stage', width: 70,
    render: (row) => {
      const label = STAGES.find((s) => s.value === row.stage)?.label || '-'
      const type = row.stage === 1 ? 'success' : row.stage === 2 ? 'info' : 'warning'
      return h(NTag, { type, size: 'small' }, { default: () => label })
    },
  },
  { title: '年级', key: 'grade', width: 80, render: (row) => gradeLabel(row.stage, row.grade) },
  { title: '手机号', key: 'phone', width: 130 },
  { title: '状态', key: 'status', width: 80, render: (row) => h(NTag, { type: row.status === 1 ? 'success' : 'error', size: 'small' }, { default: () => row.status === 1 ? '启用' : '禁用' }) },
  { title: '操作', key: 'actions', width: 150,     render: (row) => h(NSpace, {}, { default: () => [
    ...(authStore.hasPermission('student:edit') ? [h(NButton, { size: 'tiny', type: 'success', onClick: () => edit(row) }, { default: () => '编辑', icon: () => h(PencilOutline) })] : []),
    // 后端 DELETE /user/student/{id} 守卫用 student:edit（权限表无 student:delete），前端对齐
    ...(authStore.hasPermission('student:edit') ? [h(NPopconfirm, { onPositiveClick: () => remove(row.id) }, { default: () => '确认删除?', trigger: () => h(NButton, { size: 'tiny', type: 'error', onClick: () => {} }, { default: () => '删除', icon: () => h(TrashOutline) }) })] : []),
  ]})},
]

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/user/student/page', { params: { page: page.value, pageSize: pageSize.value, realName: searchName.value } })
    data.value = res.records || []
    total.value = res.total || 0
  } catch (e: any) {
    message.error(e.message || '请求失败，请检查后端服务是否已启动')
  } finally {
    loading.value = false
  }
}

const edit = (row: any) => {
  editingId.value = row.id
  form.value = { username: row.username, password: '', realName: row.realName, studentNo: row.studentNo, classId: row.classId, email: row.email, phone: row.phone, gender: row.gender, enrollmentYear: row.enrollmentYear }
  onClassChange(row.classId)
  showModal.value = true
}

const remove = async (id: number) => {
  try {
    await request.delete(`/user/student/${id}`)
    message.success('删除成功')
    await loadData()
  } catch (e: any) {
    message.error(e.message || '删除失败')
  }
}

const save = async () => {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  try {
    if (editingId.value) {
      const payload: any = { ...form.value }
      // 密码留空则不修改（后端仅在 password 有值时更新）
      if (!payload.password) delete payload.password
      await request.put(`/user/student/${editingId.value}`, payload)
      message.success(payload.password ? '更新成功，密码已重置' : '更新成功')
    } else {
      const account = form.value.username
      // 口令由管理员自行设置（表单已强制必填 + 强度校验），不再有固定默认口令
      const pwd = form.value.password
      await request.post('/user/student', form.value)
      message.success(`新增成功！登录账号：${account}，初始密码：${pwd}`, { duration: 6000 })
    }
    page.value = 1
    await loadData()
    showModal.value = false
  } catch (e: any) {
    message.error(e.message || '保存失败')
  }
}

const openAdd = () => {
  editingId.value = null
  form.value = { username: '', password: '', realName: '', studentNo: '', classId: null, email: '', phone: '', gender: null, enrollmentYear: null }
  selectedStage.value = null
  selectedGrade.value = null
  showModal.value = true
}

onMounted(() => { loadData(); loadClasses() })
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-3">
          <n-input v-model:value="searchName" placeholder="搜索学生姓名" clearable style="width: 200px" @keydown.enter="loadData" />
          <n-button type="success" @click="loadData">
            <template #icon><n-icon><search-outline /></n-icon></template>
            搜索
          </n-button>
          <n-button @click="searchName = ''; loadData()">重置</n-button>
        </div>
        <div class="flex items-center gap-2">
          <n-button v-if="authStore.hasPermission('student:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增学生
          </n-button>
          <n-button v-if="authStore.hasPermission('student:import')" @click="showImportModal = true">
            <template #icon><n-icon><cloud-upload-outline /></n-icon></template>
            批量导入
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

    <n-modal v-model:show="showModal" :title="editingId ? '编辑学生' : '新增学生'" preset="card" style="width: 700px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="left" label-width="100">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi label="用户名" path="username">
            <n-input v-model:value="form.username" :disabled="!!editingId" />
          </n-form-item-gi>
          <n-form-item-gi label="密码" path="password">
            <n-input v-model:value="form.password" type="password" :placeholder="editingId ? '留空则不修改，填写则重置密码' : '请输入登录密码'" />
          </n-form-item-gi>
          <n-form-item-gi label="真实姓名" path="realName">
            <n-input v-model:value="form.realName" />
          </n-form-item-gi>
          <n-form-item-gi label="学号" path="studentNo">
            <n-input v-model:value="form.studentNo" />
          </n-form-item-gi>
          <n-form-item-gi label="班级" path="classId">
            <n-select v-model:value="form.classId" :options="classOptions" filterable clearable placeholder="请选择班级" @update:value="onClassChange" />
          </n-form-item-gi>
          <n-form-item-gi label="学段 / 年级">
            <div class="text-gray-600 dark:text-gray-300 py-1.5">{{ selectedStageText }} / {{ selectedGradeText }}</div>
          </n-form-item-gi>
          <n-form-item-gi label="手机号" path="phone">
            <n-input v-model:value="form.phone" />
          </n-form-item-gi>
          <n-form-item-gi label="邮箱" path="email">
            <n-input v-model:value="form.email" />
          </n-form-item-gi>
          <n-form-item-gi label="性别" path="gender">
            <n-select v-model:value="form.gender" :options="[{ label: '男', value: 1 }, { label: '女', value: 2 }, { label: '未知', value: 0 }]" />
          </n-form-item-gi>
          <n-form-item-gi label="入学年份" path="enrollmentYear">
            <n-input-number v-model:value="form.enrollmentYear" :min="2000" :max="2030" />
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

    <StudentImportModal
      v-model:show="showImportModal"
      :class-names="classNames"
      :class-map="classMap"
      @imported="loadData"
    />
  </div>
</template>
