<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NInput, NSelect, NInputNumber,
  NDatePicker, NTabs, NTabPane, NModal, NForm, NFormItemGi, NGrid, NSwitch,
  useMessage, NPopconfirm,
} from 'naive-ui'
import {
  AddOutline, PencilOutline, TrashOutline, RefreshOutline, SchoolOutline,
} from '@vicons/ionicons5'
import type { DataTableColumns, FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import {
  getInspections, createInspection, updateInspection, deleteInspection,
  getInspectionItems, createInspectionItem, updateInspectionItem, deleteInspectionItem,
} from '@/api/moral'

const authStore = useAuthStore()
const message = useMessage()

const activeTab = ref('records')

// ---- 班级/项目下拉 ----
const classOptions = ref<{ label: string; value: number }[]>([])
const loadClasses = async () => {
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 500 } })
    const records: any[] = res?.records || []
    classOptions.value = records.map((c: any) => ({ label: c.className, value: c.id }))
  } catch (e: any) { message.error(e.message) }
}

const formatDate = (d: Date) => {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const toTimestamp = (date?: string | null) => {
  if (!date) return null
  const t = new Date(date).getTime()
  return Number.isNaN(t) ? null : t
}

// ==================== 检查记录 ====================
const records = ref<any[]>([])
const recordTotal = ref(0)
const recordPage = ref(1)
const recordPageSize = ref(10)
const recordsLoading = ref(false)
const searchClassId = ref<number | null>(null)
const searchDate = ref<string | null>(null)

const items = ref<any[]>([])

const loadItems = async () => {
  try {
    const res: any = await getInspectionItems({})
    items.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) }
}

const itemOptions = computed(() => items.value
  .filter((it: any) => it.active === 1 || it.active === true)
  .map((it: any) => ({ label: it.name, value: it.id })))

const loadRecords = async () => {
  recordsLoading.value = true
  try {
    const res: any = await getInspections({
      page: recordPage.value,
      pageSize: recordPageSize.value,
      classId: searchClassId.value,
      date: searchDate.value,
    })
    records.value = res?.records || []
    recordTotal.value = res?.total || 0
  } catch (e: any) { message.error(e.message) } finally { recordsLoading.value = false }
}

const handleRecordSearchDate = (value: number | null) => {
  searchDate.value = value ? formatDate(new Date(value)) : null
}

const showRecordModal = ref(false)
const editingRecordId = ref<number | null>(null)
const recordFormRef = ref<FormInst | null>(null)
const recordForm = ref({
  classId: null as number | null,
  itemId: null as number | null,
  inspectionDate: null as string | null,
  totalScore: null as number | null,
  remarks: '',
})
const recordDateTs = computed(() => toTimestamp(recordForm.value.inspectionDate))

const recordRules: FormRules = {
  classId: { required: true, type: 'number', message: '请选择班级', trigger: ['change', 'blur'] },
  itemId: { required: true, type: 'number', message: '请选择检查项目', trigger: ['change', 'blur'] },
  inspectionDate: { required: true, message: '请选择检查日期', trigger: ['change', 'blur'] },
  totalScore: { required: true, type: 'number', message: '请输入总分', trigger: ['input', 'blur'] },
}

const recordColumns: DataTableColumns<any> = [
  { title: '日期', key: 'inspectionDate', width: 120 },
  { title: '班级', key: 'className', width: 120 },
  { title: '检查项目', key: 'itemName', width: 140, ellipsis: true },
  { title: '总分', key: 'totalScore', width: 90 },
  { title: '名次', key: 'rank', width: 80, render: (row) => (row.rank ? `第 ${row.rank} 名` : '-') },
  { title: '检查人', key: 'inspectorName', width: 100 },
  { title: '备注', key: 'remarks', ellipsis: true },
  {
    title: '操作', key: 'actions', width: 160, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('inspection:edit') ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openRecordEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
        ] : []),
        ...(authStore.hasPermission('inspection:delete') ? [
          h(NPopconfirm, { onPositiveClick: () => doRecordDelete(row.id) }, {
            default: () => '确认删除该检查记录？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const openRecordAdd = () => {
  editingRecordId.value = null
  recordForm.value = {
    classId: searchClassId.value,
    itemId: null,
    inspectionDate: formatDate(new Date()),
    totalScore: null,
    remarks: '',
  }
  showRecordModal.value = true
}

const openRecordEdit = (row: any) => {
  editingRecordId.value = row.id
  recordForm.value = {
    classId: row.classId ?? null,
    itemId: row.itemId ?? null,
    inspectionDate: row.inspectionDate || null,
    totalScore: row.totalScore ?? null,
    remarks: row.remarks || '',
  }
  showRecordModal.value = true
}

const handleRecordDateChange = (value: number | null) => {
  recordForm.value.inspectionDate = value ? formatDate(new Date(value)) : null
}

const handleRecordSave = async () => {
  try { await recordFormRef.value?.validate() } catch { return }
  try {
    const cls = classOptions.value.find((c) => c.value === recordForm.value.classId)
    const item = items.value.find((it: any) => it.id === recordForm.value.itemId)
    const payload = {
      classId: recordForm.value.classId,
      className: cls?.label || '',
      itemId: recordForm.value.itemId,
      itemName: item?.name || '',
      inspectionDate: recordForm.value.inspectionDate,
      totalScore: recordForm.value.totalScore,
      scores: {},
      remarks: recordForm.value.remarks,
      inspectorId: authStore.userInfo?.id ?? null,
      inspectorName: authStore.userInfo?.realName || '',
    }
    if (editingRecordId.value) {
      await updateInspection(editingRecordId.value, payload)
      message.success('编辑成功')
    } else {
      await createInspection(payload)
      message.success('新增成功')
    }
    showRecordModal.value = false
    await loadRecords()
  } catch (e: any) { message.error(e.message) }
}

const doRecordDelete = async (id: number) => {
  try {
    await deleteInspection(id)
    message.success('删除成功')
    await loadRecords()
  } catch (e: any) { message.error(e.message) }
}

// ==================== 检查项目 ====================
const itemsLoading = ref(false)
const showItemModal = ref(false)
const editingItemId = ref<number | null>(null)
const itemFormRef = ref<FormInst | null>(null)
const itemForm = ref({
  name: '',
  description: '',
  maxScore: null as number | null,
  weight: 1,
  active: true,
})
const itemRules: FormRules = {
  name: { required: true, message: '请输入项目名称', trigger: ['input', 'blur'] },
  maxScore: { required: true, type: 'number', message: '请输入满分', trigger: ['input', 'blur'] },
}

const itemColumns: DataTableColumns<any> = [
  { title: '项目名称', key: 'name', width: 180, ellipsis: true },
  { title: '说明', key: 'description', ellipsis: true },
  { title: '满分', key: 'maxScore', width: 90 },
  { title: '权重', key: 'weight', width: 90 },
  {
    title: '启用状态', key: 'active', width: 100,
    render: (row) => h(NTag, {
      size: 'small',
      type: (row.active === 1 || row.active === true) ? 'success' : 'default',
    }, { default: () => (row.active === 1 || row.active === true) ? '启用' : '停用' }),
  },
  {
    title: '操作', key: 'actions', width: 160, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, {
      default: () => [
        ...(authStore.hasPermission('inspection:edit') ? [
          h(NButton, { size: 'tiny', type: 'primary', onClick: () => openItemEdit(row) },
            { default: () => '编辑', icon: () => h(PencilOutline) }),
        ] : []),
        ...(authStore.hasPermission('inspection:delete') ? [
          h(NPopconfirm, { onPositiveClick: () => doItemDelete(row.id) }, {
            default: () => '确认删除该检查项目？',
            trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除', icon: () => h(TrashOutline) }),
          }),
        ] : []),
      ],
    }),
  },
]

const loadItemsTable = async () => {
  itemsLoading.value = true
  try {
    const res: any = await getInspectionItems({})
    items.value = Array.isArray(res) ? res : (res?.records || [])
  } catch (e: any) { message.error(e.message) } finally { itemsLoading.value = false }
}

const openItemAdd = () => {
  editingItemId.value = null
  itemForm.value = { name: '', description: '', maxScore: 100, weight: 1, active: true }
  showItemModal.value = true
}

const openItemEdit = (row: any) => {
  editingItemId.value = row.id
  itemForm.value = {
    name: row.name || '',
    description: row.description || '',
    maxScore: row.maxScore ?? null,
    weight: row.weight ?? 1,
    active: row.active === 1 || row.active === true,
  }
  showItemModal.value = true
}

const handleItemSave = async () => {
  try { await itemFormRef.value?.validate() } catch { return }
  try {
    const payload = {
      name: itemForm.value.name,
      description: itemForm.value.description,
      maxScore: itemForm.value.maxScore,
      weight: itemForm.value.weight,
      active: itemForm.value.active ? 1 : 0,
    }
    if (editingItemId.value) {
      await updateInspectionItem(editingItemId.value, payload)
      message.success('编辑成功')
    } else {
      await createInspectionItem(payload)
      message.success('新增成功')
    }
    showItemModal.value = false
    await loadItemsTable()
  } catch (e: any) { message.error(e.message) }
}

const doItemDelete = async (id: number) => {
  try {
    await deleteInspectionItem(id)
    message.success('删除成功')
    await loadItemsTable()
  } catch (e: any) { message.error(e.message) }
}

onMounted(async () => {
  await Promise.all([loadClasses(), loadItems(), loadRecords()])
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><school-outline /></n-icon>
          <h3 class="text-lg font-semibold">班级检查评比</h3>
        </div>
        <n-button @click="activeTab === 'records' ? loadRecords() : loadItemsTable()">
          <template #icon><n-icon><refresh-outline /></n-icon></template>
          刷新
        </n-button>
      </div>

      <n-tabs v-model:value="activeTab" type="line" animated>
        <n-tab-pane name="records" tab="检查记录">
          <div class="flex items-center gap-3 mb-4 flex-wrap">
            <n-select
              v-model:value="searchClassId"
              :options="classOptions"
              placeholder="班级"
              clearable
              filterable
              style="width: 180px"
            />
            <n-date-picker
              :value="toTimestamp(searchDate)"
              type="date"
              placeholder="检查日期"
              clearable
              style="width: 160px"
              @update:value="handleRecordSearchDate"
            />
            <n-button type="primary" @click="loadRecords">搜索</n-button>
            <n-button
              v-if="authStore.hasPermission('inspection:add')"
              type="success"
              @click="openRecordAdd"
            >
              <template #icon><n-icon><add-outline /></n-icon></template>
              新增记录
            </n-button>
          </div>
          <n-data-table
            :columns="recordColumns"
            :data="records"
            :loading="recordsLoading"
            :bordered="false"
            :single-line="false"
            :pagination="{
              page: recordPage,
              pageSize: recordPageSize,
              pageSizes: [10, 20, 50, 100],
              showSizePicker: true,
              showQuickJumper: true,
              prefix: ({ itemCount }: any) => `共 ${itemCount} 条`,
              onChange: (p: number) => { recordPage = p; loadRecords() },
              onUpdatePageSize: (size: number) => { recordPageSize = size; recordPage = 1; loadRecords() },
            }"
          />
        </n-tab-pane>

        <n-tab-pane name="items" tab="检查项目">
          <div class="flex items-center justify-end mb-4">
            <n-button
              v-if="authStore.hasPermission('inspection:add')"
              type="success"
              @click="openItemAdd"
            >
              <template #icon><n-icon><add-outline /></n-icon></template>
              新增项目
            </n-button>
          </div>
          <n-data-table
            :columns="itemColumns"
            :data="items"
            :loading="itemsLoading"
            :bordered="false"
            :single-line="false"
          />
        </n-tab-pane>
      </n-tabs>
    </n-card>

    <!-- 检查记录弹窗 -->
    <n-modal
      v-model:show="showRecordModal"
      :title="editingRecordId ? '编辑检查记录' : '新增检查记录'"
      preset="card"
      style="width: 640px"
    >
      <n-form ref="recordFormRef" :model="recordForm" :rules="recordRules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="classId" label="班级">
            <n-select v-model:value="recordForm.classId" :options="classOptions" filterable placeholder="请选择班级" />
          </n-form-item-gi>
          <n-form-item-gi path="itemId" label="检查项目">
            <n-select v-model:value="recordForm.itemId" :options="itemOptions" placeholder="请选择检查项目" />
          </n-form-item-gi>
          <n-form-item-gi path="inspectionDate" label="检查日期">
            <n-date-picker
              :value="recordDateTs"
              type="date"
              placeholder="请选择日期"
              style="width: 100%"
              @update:value="handleRecordDateChange"
            />
          </n-form-item-gi>
          <n-form-item-gi path="totalScore" label="总分">
            <n-input-number v-model:value="recordForm.totalScore" placeholder="请输入总分" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="remarks" label="备注" span="2">
            <n-input v-model:value="recordForm.remarks" type="textarea" :rows="3" placeholder="请输入备注" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showRecordModal = false">取消</n-button>
          <n-button type="success" @click="handleRecordSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 检查项目弹窗 -->
    <n-modal
      v-model:show="showItemModal"
      :title="editingItemId ? '编辑检查项目' : '新增检查项目'"
      preset="card"
      style="width: 600px"
    >
      <n-form ref="itemFormRef" :model="itemForm" :rules="itemRules" label-placement="top">
        <n-grid :cols="2" :x-gap="16">
          <n-form-item-gi path="name" label="项目名称">
            <n-input v-model:value="itemForm.name" placeholder="请输入项目名称" />
          </n-form-item-gi>
          <n-form-item-gi path="maxScore" label="满分">
            <n-input-number v-model:value="itemForm.maxScore" placeholder="请输入满分" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="weight" label="权重">
            <n-input-number v-model:value="itemForm.weight" :min="0" :step="0.1" placeholder="权重" style="width: 100%" />
          </n-form-item-gi>
          <n-form-item-gi path="active" label="启用状态">
            <n-switch v-model:value="itemForm.active" />
          </n-form-item-gi>
          <n-form-item-gi path="description" label="说明" span="2">
            <n-input v-model:value="itemForm.description" type="textarea" :rows="3" placeholder="请输入说明" />
          </n-form-item-gi>
        </n-grid>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showItemModal = false">取消</n-button>
          <n-button type="success" @click="handleItemSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>
