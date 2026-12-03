<script setup lang="ts">
import { ref, onMounted, computed, h } from 'vue'
import { NCard, NDataTable, NButton, NIcon, NSpace, NInput, NTag, NModal, NForm, NFormItem, NFormItemGi, NGrid, NSelect, useMessage, useDialog, NPopconfirm } from 'naive-ui'
import { AddOutline, PencilOutline, TrashOutline, SearchOutline, CloudUploadOutline } from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { GRADE_NAMES, gradeOptions } from '@/utils/k12'
import { checkPasswordStrength } from '@/utils/password'
import TeacherImportModal from './TeacherImportModal.vue'
const authStore = useAuthStore()

interface TeacherVO {
  id: number; username: string; teacherNo: string; realName: string; department: string
  title: string; degree: string; phone: string; email: string; status: number
  userType?: number; manageGrades?: number[]; isGradeLeader?: boolean
}

const message = useMessage()
const data = ref<TeacherVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const searchName = ref('')
const showModal = ref(false)
const showImportModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)
const gradeOpts = gradeOptions(null)
// NSelect 的 value 仅支持 string/number，这里用 1=是 0=否；提交时转换为 boolean
const isLeaderOptions = [
  { label: '是', value: 1 },
  { label: '否', value: 0 },
]
// 身份属性（是否年级组长 / 管辖年级）只能由管理员调整。
// 后端已独立拒绝非管理员写入（403 + 审计），前端置灰只是第二道提示与体验优化。
const isAdmin = computed(() => authStore.roles.includes('ROLE_ADMIN') || Number(authStore.userInfo?.userType) === 3)

const form = ref({
  username: '', password: '', realName: '', teacherNo: '',
  department: '', title: '', degree: '', email: '', phone: '', gender: null,
  isGradeLeader: 0 as number,
  manageGrades: [] as number[],
})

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
  teacherNo: [
    { required: true, message: '请输入工号', trigger: ['input', 'blur'] },
    { pattern: /^T\d{4,10}$/, message: '工号格式为 T + 4-10 位数字', trigger: ['input', 'blur'] },
  ],
  department: { required: true, message: '请输入任教学科', trigger: ['input', 'blur'] },
  title: { required: true, message: '请选择职称', trigger: ['blur', 'change'] },
  degree: { required: true, message: '请选择学历', trigger: ['blur', 'change'] },
  phone: { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的手机号', trigger: ['input', 'blur'] },
  email: { type: 'email', message: '请输入正确的邮箱格式', trigger: ['input', 'blur'] },
  // 仅年级组长必填管辖年级；非管理员不参与身份校验（身份字段提交时会被剔除）
  manageGrades: {
    validator: (_rule: any, value: any) => {
      if (!isAdmin.value) return true
      return !form.value.isGradeLeader || (Array.isArray(value) && value.length > 0)
    },
    message: '请选择管辖年级',
    trigger: ['change', 'blur'],
  },
}))

const columns: DataTableColumns<TeacherVO> = [
  // 收紧固定列宽，邮箱保持唯一弹性列吸收剩余；表格配 scroll-x 防挤压
  { title: '工号', key: 'teacherNo', width: 80, ellipsis: true, render: (row) => h('span', { translate: 'no' }, row.teacherNo || '-') },
  // translate=no：防止浏览器自动翻译把 teacher01 等账号译成「教师01」
  { title: '登录账号', key: 'username', width: 95, ellipsis: true, render: (row) => h('span', { translate: 'no' }, row.username || '-') },
  { title: '姓名', key: 'realName', width: 70 },
  { title: '角色', key: 'userType', width: 90,
    render: (row) => h(NTag, { size: 'small', type: row.userType === 4 ? 'warning' : 'default' },
      { default: () => (row.userType === 4 ? '年级组长' : '教师') }) },
  { title: '管辖年级', key: 'manageGrades', width: 90, ellipsis: true,
    render: (row) => (row.userType === 4 && row.manageGrades?.length
      ? row.manageGrades.map((g) => GRADE_NAMES[g]).join('、') : '-') },
  { title: '任教学科', key: 'department', width: 95, ellipsis: true },
  { title: '职称', key: 'title', width: 75, ellipsis: true },
  { title: '学历', key: 'degree', width: 60 },
  { title: '手机号', key: 'phone', width: 130,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.phone || '-') },
  { title: '邮箱', key: 'email', ellipsis: true },
  { title: '状态', key: 'status', width: 70, render: (row) => h(NTag, { type: row.status === 1 ? 'success' : 'error', size: 'small' }, () => row.status === 1 ? '启用' : '禁用') },
  {
    title: '操作', key: 'actions', width: 150, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, () => [
      ...(authStore.hasPermission('teacher:edit') ? [h(NButton, { size: 'tiny', type: 'success', onClick: () => edit(row) }, { default: () => '编辑', icon: () => h(PencilOutline) })] : []),
      ...(authStore.hasPermission('teacher:delete') ? [h(NPopconfirm, { onPositiveClick: () => remove(row.id) }, { default: () => '确认删除?', trigger: () => h(NButton, { size: 'tiny', type: 'error', onClick: () => {} }, { default: () => '删除', icon: () => h(TrashOutline) }) })] : []),
    ]),
  },
]

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/user/teacher/page', { params: { page: page.value, pageSize: pageSize.value, realName: searchName.value } })
    data.value = res.records || []
    total.value = res.total || 0
  } catch (e: any) { message.error(e.message || '请求失败，请检查后端服务是否已启动') } finally { loading.value = false }
}

const edit = (row: TeacherVO) => {
  editingId.value = row.id
  form.value = {
    ...form.value, ...row, password: '',
    isGradeLeader: row.userType === 4 ? 1 : 0,
    manageGrades: row.userType === 4 ? [...(row.manageGrades || [])] : [],
  }
  showModal.value = true
}

const remove = async (id: number) => {
  try {
    await request.delete(`/user/teacher/${id}`)
    message.success('删除成功')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

/**
 * 组装提交体。
 * 身份属性（是否年级组长 / 管辖年级）只有管理员能写：
 * 非管理员提交时一律剔除，避免"前端没禁住就自提权"。
 * userType 由后端按 isGradeLeader 推导，无需回传。
 */
const buildPayload = (): any => {
  const payload: any = { ...form.value }
  delete payload.userType
  if (isAdmin.value) {
    payload.isGradeLeader = form.value.isGradeLeader === 1
    payload.manageGrades = [...(form.value.manageGrades || [])]
  } else {
    delete payload.isGradeLeader
    delete payload.manageGrades
  }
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
      const payload = buildPayload()
      // 密码留空则不修改（后端仅在 password 有值时更新）
      if (!payload.password) delete payload.password
      await request.put(`/user/teacher/${editingId.value}`, payload)
      message.success(payload.password ? '更新成功，密码已重置' : '更新成功')
    } else {
      const account = form.value.username
      // 口令由管理员自行设置（表单已强制必填 + 强度校验），不再有固定默认口令
      const pwd = form.value.password
      await request.post('/user/teacher', buildPayload())
      message.success(`新增成功！登录账号：${account}，初始密码：${pwd}`, { duration: 6000 })
    }
    page.value = 1
    await loadData()
    showModal.value = false
  } catch (e: any) { message.error(e.message) }
}

const openAdd = () => {
  editingId.value = null
  form.value = { username: '', password: '', realName: '', teacherNo: '', department: '', title: '', degree: '', email: '', phone: '', gender: null, isGradeLeader: 0, manageGrades: [] }
  showModal.value = true
}

onMounted(loadData)
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-3">
          <n-input v-model:value="searchName" placeholder="搜索教师姓名" clearable style="width: 200px" @keydown.enter="loadData" />
          <n-button type="success" @click="loadData">
            <template #icon><n-icon><search-outline /></n-icon></template>
            搜索
          </n-button>
          <n-button @click="searchName = ''; loadData()">重置</n-button>
        </div>
        <div class="flex items-center gap-2">
          <n-button v-if="authStore.hasPermission('teacher:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增教师
          </n-button>
          <n-button
            v-if="authStore.hasPermission('teacher:import') || authStore.hasPermission('teacher:add')"
            @click="showImportModal = true"
          >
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
        :scroll-x="1100"
      />
    </n-card>

    <n-modal v-model:show="showModal" :title="editingId ? '编辑教师' : '新增教师'" preset="card" style="width: 700px">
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
          <n-form-item-gi label="工号" path="teacherNo">
            <n-input v-model:value="form.teacherNo" />
          </n-form-item-gi>
          <n-form-item-gi label="任教学科" path="department">
            <n-input v-model:value="form.department" />
          </n-form-item-gi>
          <n-form-item-gi label="职称" path="title">
            <n-select v-model:value="form.title" :options="[
              { label: '教授', value: '教授' }, { label: '副教授', value: '副教授' },
              { label: '讲师', value: '讲师' }, { label: '助教', value: '助教' },
            ]" />
          </n-form-item-gi>
          <n-form-item-gi label="学历" path="degree">
            <n-select v-model:value="form.degree" :options="[
              { label: '博士', value: '博士' }, { label: '硕士', value: '硕士' },
              { label: '本科', value: '本科' },
            ]" />
          </n-form-item-gi>
          <n-form-item-gi label="手机号" path="phone">
            <n-input v-model:value="form.phone" />
          </n-form-item-gi>
          <n-form-item-gi label="邮箱" path="email">
            <n-input v-model:value="form.email" />
          </n-form-item-gi>
          <n-form-item-gi label="是否年级组长" path="isGradeLeader">
            <div style="width: 100%">
              <n-select v-model:value="form.isGradeLeader" :options="isLeaderOptions" :disabled="!isAdmin" />
              <div v-if="!isAdmin" style="font-size: 12px; color: #999; margin-top: 2px">仅管理员可调整</div>
            </div>
          </n-form-item-gi>
          <n-form-item-gi v-if="form.isGradeLeader" label="管辖年级" path="manageGrades">
            <div style="width: 100%">
              <n-select v-model:value="form.manageGrades" :options="gradeOpts" multiple clearable placeholder="请选择管辖年级" :disabled="!isAdmin" />
              <div v-if="!isAdmin" style="font-size: 12px; color: #999; margin-top: 2px">仅管理员可调整</div>
            </div>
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

    <TeacherImportModal v-model:show="showImportModal" :is-admin="isAdmin" @imported="loadData" />
  </div>
</template>
