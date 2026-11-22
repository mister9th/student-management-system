<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NButton, NIcon, NSpace, NTag, NInput, NSelect, NSwitch, NEmpty, NSpin,
  NModal, NForm, NFormItem, NPopconfirm, NGrid, NGridItem, NDivider,
  useMessage,
} from 'naive-ui'
import {
  PeopleOutline, AddOutline, PencilOutline, TrashOutline, RefreshOutline,
  PersonAddOutline, ExitOutline, SwapHorizontalOutline, GitNetworkOutline,
} from '@vicons/ionicons5'
import type { FormInst, FormRules } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import {
  getGroupSchemes, createGroupScheme, updateGroupScheme, deleteGroupScheme,
  getGroupBoard, createGroup, updateGroup, deleteGroup,
  assignGroupMember, removeGroupMember,
} from '@/api/moral'

const authStore = useAuthStore()
const message = useMessage()

// ---- 班级 ----
const classOptions = ref<{ label: string; value: number }[]>([])
const classId = ref<number | null>(null)

const loadClasses = async () => {
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 500 } })
    const records: any[] = res?.records || []
    classOptions.value = records.map((c: any) => ({ label: c.className, value: c.id }))
    if (!classId.value && classOptions.value.length) classId.value = classOptions.value[0].value
  } catch (e: any) { message.error(e.message) }
}

// ---- 方案 ----
const schemes = ref<any[]>([])
const schemeId = ref<number | null>(null)
const schemesLoading = ref(false)

const schemeOptions = computed(() => schemes.value.map((s: any) => ({
  label: s.name + (s.isDefault ? '（默认）' : ''),
  value: s.id,
})))

const currentScheme = computed(() => schemes.value.find((s: any) => s.id === schemeId.value) || null)

const loadSchemes = async () => {
  if (!classId.value) { schemes.value = []; schemeId.value = null; return }
  schemesLoading.value = true
  try {
    const res: any = await getGroupSchemes({ classId: classId.value })
    schemes.value = Array.isArray(res) ? res : (res?.records || [])
    if (!schemes.value.find((s: any) => s.id === schemeId.value)) {
      const def = schemes.value.find((s: any) => s.isDefault)
      schemeId.value = (def || schemes.value[0])?.id ?? null
    }
  } catch (e: any) { message.error(e.message) } finally { schemesLoading.value = false }
}

// ---- 看板 ----
const board = ref<{ groups: any[]; unassigned: any[] }>({ groups: [], unassigned: [] })
const boardLoading = ref(false)

const loadBoard = async () => {
  if (!classId.value || !schemeId.value) { board.value = { groups: [], unassigned: [] }; return }
  boardLoading.value = true
  try {
    const res: any = await getGroupBoard({ classId: classId.value, schemeId: schemeId.value })
    board.value = { groups: res?.groups || [], unassigned: res?.unassigned || [] }
  } catch (e: any) { message.error(e.message) } finally { boardLoading.value = false }
}

const refreshAll = async () => {
  await Promise.all([loadSchemes(), loadBoard()])
}

const GROUP_COLORS = ['#2080f0', '#18a058', '#f0a020', '#d03050', '#722ed1', '#13c2c2', '#eb2f96', '#faad14']
const groupColor = (i: any) => GROUP_COLORS[Number(i) % 8]
const isUnassignedGroup = (g: any) => g.isUnassigned === 1 || g.isUnassigned === '1'

// ---- 方案弹窗 ----
const showSchemeModal = ref(false)
const editingSchemeId = ref<number | null>(null)
const schemeFormRef = ref<FormInst | null>(null)
const schemeForm = ref({ name: '', isDefault: false })
const schemeRules: FormRules = {
  name: { required: true, message: '请输入方案名称', trigger: ['input', 'blur'] },
}

const openSchemeAdd = () => {
  editingSchemeId.value = null
  schemeForm.value = { name: '', isDefault: false }
  showSchemeModal.value = true
}

const openSchemeEdit = (s: any) => {
  editingSchemeId.value = s.id
  schemeForm.value = { name: s.name, isDefault: s.isDefault === 1 || s.isDefault === true }
  showSchemeModal.value = true
}

const handleSchemeSave = async () => {
  try { await schemeFormRef.value?.validate() } catch { return }
  try {
    if (editingSchemeId.value) {
      await updateGroupScheme(editingSchemeId.value, { name: schemeForm.value.name, isDefault: schemeForm.value.isDefault })
      message.success('方案已更新')
    } else {
      if (!classId.value) { message.error('请先选择班级'); return }
      await createGroupScheme({ classId: classId.value, name: schemeForm.value.name, isDefault: schemeForm.value.isDefault })
      message.success('方案已创建')
    }
    showSchemeModal.value = false
    await loadSchemes()
    await loadBoard()
  } catch (e: any) { message.error(e.message) }
}

const doDeleteScheme = async (s: any) => {
  try {
    await deleteGroupScheme(s.id)
    message.success('方案已删除')
    if (schemeId.value === s.id) schemeId.value = null
    await loadSchemes()
    await loadBoard()
  } catch (e: any) { message.error(e.message) }
}

// ---- 小组弹窗 ----
const showGroupModal = ref(false)
const editingGroupId = ref<number | null>(null)
const groupFormRef = ref<FormInst | null>(null)
const groupForm = ref({ name: '' })
const groupRules: FormRules = {
  name: { required: true, message: '请输入小组名称', trigger: ['input', 'blur'] },
}

const openGroupAdd = () => {
  editingGroupId.value = null
  groupForm.value = { name: '' }
  showGroupModal.value = true
}

const openGroupEdit = (g: any) => {
  editingGroupId.value = g.id
  groupForm.value = { name: g.name }
  showGroupModal.value = true
}

const handleGroupSave = async () => {
  try { await groupFormRef.value?.validate() } catch { return }
  try {
    if (!schemeId.value) { message.error('请先选择分组方案'); return }
    if (editingGroupId.value) {
      await updateGroup(editingGroupId.value, { name: groupForm.value.name })
      message.success('小组已更新')
    } else {
      await createGroup({ schemeId: schemeId.value, name: groupForm.value.name })
      message.success('小组已创建')
    }
    showGroupModal.value = false
    await loadBoard()
  } catch (e: any) { message.error(e.message) }
}

const doDeleteGroup = async (g: any) => {
  try {
    await deleteGroup(g.id)
    message.success('小组已删除')
    await loadBoard()
  } catch (e: any) { message.error(e.message) }
}

// ---- 分配 / 换组 / 退出 ----
const realGroups = computed(() => board.value.groups.filter((g: any) => !isUnassignedGroup(g)))

const showAssignModal = ref(false)
const assignFormRef = ref<FormInst | null>(null)
const assignStudent = ref<any>(null)
const assignTarget = ref<number | null>(null)
const assignFromGroup = ref<any>(null)
const assignRules: FormRules = {
  target: { required: true, type: 'number', message: '请选择目标小组', trigger: ['change', 'blur'] },
}

const targetGroupOptions = computed(() => {
  const curId = assignFromGroup.value?.id
  return realGroups.value
    .filter((g: any) => g.id !== curId)
    .map((g: any) => ({ label: g.name, value: g.id }))
})

const openAssign = (student: any, fromGroup: any = null) => {
  assignStudent.value = student
  assignFromGroup.value = fromGroup
  assignTarget.value = null
  showAssignModal.value = true
}

const handleAssignSave = async () => {
  try { await assignFormRef.value?.validate() } catch { return }
  if (!schemeId.value) { message.error('请先选择分组方案'); return }
  try {
    await assignGroupMember({
      schemeId: schemeId.value,
      studentId: assignStudent.value.id,
      groupId: assignTarget.value,
    })
    message.success(assignFromGroup.value ? '换组成功' : '分配成功')
    showAssignModal.value = false
    await loadBoard()
  } catch (e: any) { message.error(e.message) }
}

const doExitGroup = async (student: any) => {
  if (!schemeId.value) return
  try {
    await removeGroupMember(student.id, schemeId.value)
    message.success('已退出分组')
    await loadBoard()
  } catch (e: any) { message.error(e.message) }
}

onMounted(async () => {
  await loadClasses()
  await loadSchemes()
  await loadBoard()
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><git-network-outline /></n-icon>
          <h3 class="text-lg font-semibold">小组管理</h3>
        </div>
        <n-space>
          <n-button v-if="authStore.hasPermission('group:add')" type="success" @click="openSchemeAdd">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新增方案
          </n-button>
          <n-button @click="refreshAll">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>

      <div class="flex items-center gap-3 mb-4 flex-wrap">
        <n-select
          v-model:value="classId"
          :options="classOptions"
          placeholder="请选择班级"
          filterable
          style="width: 200px"
          @update:value="() => { schemeId = null; loadSchemes(); loadBoard() }"
        />
        <n-select
          v-model:value="schemeId"
          :options="schemeOptions"
          placeholder="请选择分组方案"
          style="width: 220px"
          :disabled="!classId"
          @update:value="loadBoard"
        />
        <template v-if="currentScheme">
          <n-button
            v-if="authStore.hasPermission('group:edit')"
            size="small"
            @click="openSchemeEdit(currentScheme)"
          >
            <template #icon><n-icon><pencil-outline /></n-icon></template>
            方案改名
          </n-button>
          <n-popconfirm
            v-if="authStore.hasPermission('group:delete')"
            @positive-click="doDeleteScheme(currentScheme)"
          >
            <template #trigger>
              <n-button size="small" type="error" ghost>
                <template #icon><n-icon><trash-outline /></n-icon></template>
                删除方案
              </n-button>
            </template>
            确认删除该方案？方案下所有小组与成员记录将一并删除。
          </n-popconfirm>
        </template>
        <n-button
          v-if="schemeId && authStore.hasPermission('group:add')"
          size="small"
          type="primary"
          @click="openGroupAdd"
        >
          <template #icon><n-icon><add-outline /></n-icon></template>
          新增小组
        </n-button>
      </div>

      <n-empty
        v-if="!classId"
        description="请先选择班级"
        class="py-16"
      />
      <n-empty
        v-else-if="!schemeId"
        description="该班级暂无分组方案，请点击右上角「新增方案」创建"
        class="py-16"
      />
      <n-spin v-else :show="boardLoading">
        <n-grid :cols="24" :x-gap="16" :y-gap="16">
          <n-grid-item
            v-for="g in board.groups"
            :key="g.id"
            :span="8"
          >
            <n-card
              size="small"
              :bordered="true"
              :title="g.name"
              :class="{ 'opacity-60': isUnassignedGroup(g) }"
            >
              <template #header-extra>
                <n-space :size="4" :wrap="false">
                  <n-tag
                    v-if="isUnassignedGroup(g)"
                    size="small"
                    type="default"
                  >
                    未分组容器
                  </n-tag>
                  <n-tag size="small" :color="{ color: groupColor(g.colorIndex), textColor: '#fff' }">
                    {{ (g.students || []).length }} 人
                  </n-tag>
                </n-space>
              </template>
              <n-empty
                v-if="!(g.students || []).length"
                :description="isUnassignedGroup(g) ? '暂无未分组学生' : '暂无成员'"
                size="small"
                class="py-4"
              />
              <div v-else class="flex flex-col gap-2">
                <div
                  v-for="st in g.students"
                  :key="st.id"
                  class="flex items-center justify-between rounded px-2 py-1"
                  style="background: rgba(128, 128, 128, 0.08)"
                >
                  <span class="text-sm">
                    {{ st.realName }}
                    <span class="text-xs text-gray-400 ml-1">{{ st.studentNo }}</span>
                  </span>
                  <n-space :size="4" :wrap="false">
                    <n-button
                      v-if="authStore.hasPermission('group:edit') && !isUnassignedGroup(g)"
                      size="tiny"
                      type="primary"
                      @click="openAssign(st, g)"
                    >
                      <template #icon><n-icon><swap-horizontal-outline /></n-icon></template>
                      换组
                    </n-button>
                    <n-button
                      v-if="authStore.hasPermission('group:edit') && !isUnassignedGroup(g)"
                      size="tiny"
                      type="warning"
                      @click="doExitGroup(st)"
                    >
                      <template #icon><n-icon><exit-outline /></n-icon></template>
                      退出
                    </n-button>
                    <n-button
                      v-if="authStore.hasPermission('group:edit') && isUnassignedGroup(g)"
                      size="tiny"
                      type="success"
                      @click="openAssign(st, null)"
                    >
                      <template #icon><n-icon><person-add-outline /></n-icon></template>
                      分配
                    </n-button>
                  </n-space>
                </div>
              </div>
              <template #footer>
                <n-space
                  v-if="!isUnassignedGroup(g)"
                  :size="4"
                  justify="end"
                >
                  <n-button
                    v-if="authStore.hasPermission('group:edit')"
                    size="tiny"
                    @click="openGroupEdit(g)"
                  >
                    <template #icon><n-icon><pencil-outline /></n-icon></template>
                    改名
                  </n-button>
                  <n-popconfirm
                    v-if="authStore.hasPermission('group:delete')"
                    @positive-click="doDeleteGroup(g)"
                  >
                    <template #trigger>
                      <n-button size="tiny" type="error" ghost>
                        <template #icon><n-icon><trash-outline /></n-icon></template>
                        删除
                      </n-button>
                    </template>
                    确认删除该小组？小组成员将全部退出分组。
                  </n-popconfirm>
                </n-space>
              </template>
            </n-card>
          </n-grid-item>
        </n-grid>
        <n-divider v-if="board.unassigned.length" title-placement="left">
          <n-space :size="6" align="center">
            <n-icon size="16"><people-outline /></n-icon>
            未分组学生池（{{ board.unassigned.length }} 人）
          </n-space>
        </n-divider>
        <div
          v-if="board.unassigned.length"
          class="flex flex-wrap gap-2"
        >
          <n-tag
            v-for="st in board.unassigned"
            :key="st.id"
            size="medium"
            type="warning"
          >
            {{ st.realName }}（{{ st.studentNo }}）
            <n-button
              v-if="authStore.hasPermission('group:edit')"
              size="tiny"
              text
              type="success"
              class="ml-1"
              @click="openAssign(st, null)"
            >
              分配
            </n-button>
          </n-tag>
        </div>
        <n-empty
          v-else-if="board.groups.length"
          description="本班学生均已分组"
          size="small"
          class="py-6"
        />
      </n-spin>
    </n-card>

    <!-- 方案弹窗 -->
    <n-modal
      v-model:show="showSchemeModal"
      :title="editingSchemeId ? '编辑分组方案' : '新增分组方案'"
      preset="card"
      style="width: 460px"
    >
      <n-form ref="schemeFormRef" :model="schemeForm" :rules="schemeRules" label-placement="top">
        <n-form-item path="name" label="方案名称">
          <n-input v-model:value="schemeForm.name" placeholder="请输入方案名称" />
        </n-form-item>
        <n-form-item path="isDefault" label="设为默认方案">
          <n-switch v-model:value="schemeForm.isDefault" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showSchemeModal = false">取消</n-button>
          <n-button type="success" @click="handleSchemeSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 小组弹窗 -->
    <n-modal
      v-model:show="showGroupModal"
      :title="editingGroupId ? '小组改名' : '新增小组'"
      preset="card"
      style="width: 460px"
    >
      <n-form ref="groupFormRef" :model="groupForm" :rules="groupRules" label-placement="top">
        <n-form-item path="name" label="小组名称">
          <n-input v-model:value="groupForm.name" placeholder="请输入小组名称" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showGroupModal = false">取消</n-button>
          <n-button type="success" @click="handleGroupSave">保存</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 分配/换组弹窗 -->
    <n-modal
      v-model:show="showAssignModal"
      :title="assignFromGroup ? `换组：${assignStudent?.realName}` : `分配学生：${assignStudent?.realName}`"
      preset="card"
      style="width: 460px"
    >
      <n-form ref="assignFormRef" :model="{ target: assignTarget }" :rules="assignRules" label-placement="top">
        <n-form-item label="学生">
          <n-input :value="`${assignStudent?.realName || ''}（${assignStudent?.studentNo || ''}）`" readonly />
        </n-form-item>
        <n-form-item v-if="assignFromGroup" label="当前小组">
          <n-input :value="assignFromGroup.name" readonly />
        </n-form-item>
        <n-form-item path="target" label="目标小组">
          <n-select v-model:value="assignTarget" :options="targetGroupOptions" placeholder="请选择目标小组" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="showAssignModal = false">取消</n-button>
          <n-button type="success" @click="handleAssignSave">确认</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>
