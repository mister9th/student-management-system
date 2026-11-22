<script setup lang="ts">
import { ref, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NSwitch,
  NModal, NForm, NFormItemGi, NGrid, NInput, NInputNumber, NSelect,
  useMessage, NPopconfirm,
} from 'naive-ui'
import {
  AddOutline, PencilOutline, TrashOutline, RefreshOutline, SparklesOutline,
} from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import {
  getMoralRules, createMoralRule, updateMoralRule, deleteMoralRule,
} from '@/api/moral'

const authStore = useAuthStore()
const message = useMessage()

const data = ref<any[]>([])
const loading = ref(false)
const showModal = ref(false)
const editingId = ref<number | null>(null)
const formRef = ref<FormInst | null>(null)

const categoryOptions = [
  { label: '学习', value: '学习' },
  { label: '纪律', value: '纪律' },
  { label: '卫生', value: '卫生' },
  { label: '活动', value: '活动' },
  { label: '其他', value: '其他' },
]

const form = ref({
  category: null as string | null,
  name: '',
  score: null as number | null,
  minScore: null as number | null,
  maxScore: null as number | null,
  enabled: true,
})

const rules: FormRules = {
  category: { required: true, message: '请选择类别', trigger: ['change', 'blur'] },
  name: { required: true, message: '请输入规则名称', trigger: ['input', 'blur'] },
  score: { required: true, type: 'number', message: '请输入分值', trigger: ['input', 'blur'] },
}

const isEnabled = (val: any) => val === true || val === 1 || val === '1'

const columns: DataTableColumns<any> = [
  { title: '类别', key: 'category', width: 100 },
  { title: '名称', key: 'name', ellipsis: true },
  { title: '分值', key: 'scoreChange', width: 90 },
  {
    title: '上下限', key: 'range', width: 120,
    render: (row) => `${row.minScore ?? '-'} ~ ${row.maxScore ?? '-'}`,
  },
  {
    title: '启用状态', key: 'enabled', width: 100,
    render: (row) => h(NTag, {
      size: 'small',
      type: isEnabled(row.active) ? 'success' : 'default',
    }, { default: () => (isEnabled(row.active) ? '启用' : '停用') }),
  },
  {
    title: '操作', key: 'actions', width: 160, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('moral:edit') ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
        ] : []),
        ...(authStore.hasPermission('moral:delete') ? [
          h(NPopconfirm, { onPositiveClick: () => doDelete(row.id) }, {
            default: () => '确认删除该规则？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await getMoralRules({})
    data.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) } finally { loading.value = false }
}

const openAdd = () => {
  editingId.value = null
  form.value = { category: null, name: '', score: null, minScore: null, maxScore: null, enabled: true }
  showModal.value = true
}

const openEdit = (row: any) => {
  editingId.value = row.id
  form.value = {
    category: row.category,
    name: row.name,
    score: row.scoreChange,
    minScore: row.minScore,
    maxScore: row.maxScore,
    enabled: isEnabled(row.active),
  }
  showModal.value = true
}

const handleSave = async () => {
  try { await formRef.value?.validate() } catch { return }
  try {
    const payload = {
      category: form.value.category,
      name: form.value.name,
      scoreChange: form.value.score,
      minScore: form.value.minScore,
      maxScore: form.value.maxScore,
      active: form.value.enabled ? 1 : 0,
    }
    if (editingId.value) {
      await updateMoralRule(editingId.value, payload)
      message.success('编辑成功')
    } else {
      await createMoralRule(payload)
      message.success('新增成功')
    }
    showModal.value = false
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const doDelete = async (id: number) => {
  try {
    await deleteMoralRule(id)
    message.success('删除成功')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

onMounted(loadData)
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><sparkles-outline /></n-icon>
          <h3 class="text-lg font-semibold">评分规则</h3>
        </div>
        <n-space>
          <n-button v-if="authStore.hasPermission('moral:add')" type="success" @click="openAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增规则
          </n-button>
          <n-button @click="loadData">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>
      <n-data-table
        :columns="columns"
        :data="data"
        :loading="loading"
        :bordered="false"
        :single-line="false"
      />
    </n-card>

    <n-modal v-model:show="showModal" :title="editingId ? '编辑评分规则' : '新增评分规则'" preset="card" style="width: 600px">
      <n-form ref="formRef" :model="form" :rules="rules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="category" label="类别">
            <n-select v-model:value="form.category" :options="categoryOptions" placeholder="请选择类别" />
          </n-form-item-gi>
          <n-form-item-gi path="name" label="规则名称">
            <n-input v-model:value="form.name" placeholder="请输入规则名称" />
          </n-form-item-gi>
          <n-form-item-gi path="score" label="分值">
            <n-input-number v-model:value="form.score" placeholder="请输入分值" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="minScore" label="下限">
            <n-input-number v-model:value="form.minScore" placeholder="下限" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="maxScore" label="上限">
            <n-input-number v-model:value="form.maxScore" placeholder="上限" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="enabled" label="启用状态">
            <n-switch v-model:value="form.enabled" />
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
  </div>
</template>
