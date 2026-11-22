<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import {
  NCard,
  NButton,
  NSpace,
  NAlert,
  NTag,
  NSpin,
  NCheckbox,
  NGrid,
  NGi,
  useMessage,
} from 'naive-ui'
import PermissionTree from '@/components/PermissionTree.vue'
import {
  getRoles,
  getPermissionCatalog,
  getRolePermissions,
  updateRolePermissions,
  applyPermissions,
} from '@/api/permission'
import type { PermissionPayload, RoleVO } from '@/types/api'
import { useAuthStore } from '@/store/auth'
import { usePermission, PERMISSIONS } from '@/utils/permission'

const message = useMessage()
const authStore = useAuthStore()
const { hasPerm } = usePermission()

const roles = ref<RoleVO[]>([])
const catalog = ref<PermissionPayload>([])
const treeRef = ref<InstanceType<typeof PermissionTree> | null>(null)
const selectedRoleCode = ref('')
const treeLoading = ref(false)
const roleLoading = ref(false)
const saving = ref(false)
const checkedKeys = ref<Array<string | number>>([])
const applyAfterSave = ref(true)
/** 当前角色原始权限码：用于保留权限树外的码（如 *:*），避免保存时误删 */
const originalCodes = ref<string[]>([])

const ROLE_LABEL: Record<string, string> = {
  ROLE_ADMIN: '管理员',
  ROLE_GRADE_LEADER: '年级组长',
  ROLE_TEACHER: '教师',
  ROLE_STUDENT: '学生',
}
const USER_TYPE_LABEL: Record<number, string> = {
  3: '超级管理员',
  2: '教师',
  1: '学生',
  4: '年级组长',
}

const selectedRoleName = computed(
  () => roles.value.find((r) => r.roleCode === selectedRoleCode.value)?.roleName || '',
)

const roleLabel = (role: RoleVO) =>
  ROLE_LABEL[role.roleCode] || USER_TYPE_LABEL[role.userType] || role.roleName

const tagType = (role: RoleVO): 'success' | 'warning' | 'primary' | 'default' => {
  if (role.roleCode === 'ROLE_ADMIN') return 'success'
  if (role.roleCode === 'ROLE_GRADE_LEADER') return 'warning'
  if (role.roleCode === 'ROLE_TEACHER') return 'primary'
  return 'default'
}

const loadAll = async () => {
  treeLoading.value = true
  try {
    const [roleList, catalogRes] = await Promise.all([getRoles(), getPermissionCatalog()])
    roles.value = Array.isArray(roleList) ? roleList : []
    catalog.value = catalogRes
    if (roles.value.length) await selectRole(roles.value[0])
  } catch (e: any) {
    message.error(e?.message || '加载权限配置失败')
  } finally {
    treeLoading.value = false
  }
}

const selectRole = async (role: RoleVO) => {
  selectedRoleCode.value = role.roleCode
  roleLoading.value = true
  try {
    const res = await getRolePermissions(role.roleCode)
    const codes = Array.isArray(res?.permissionCodes) ? res.permissionCodes : []
    originalCodes.value = codes
    // 等待权限树按最新 catalog 渲染完索引，再回填勾选态
    await nextTick()
    checkedKeys.value = treeRef.value?.codesToChecked(codes) || codes
  } catch (e: any) {
    message.error(e?.message || '加载角色权限失败')
    checkedKeys.value = []
  } finally {
    roleLoading.value = false
  }
}

const handleCheckedKeys = (keys: Array<string | number>) => {
  checkedKeys.value = keys
}

const save = async () => {
  if (!selectedRoleCode.value) {
    message.warning('请先选择角色')
    return
  }
  saving.value = true
  try {
    // cascade 模式下父分组 key 也会进入 checkedKeys，保存时剔除分组容器，只提交真实权限码；
    // 权限树外的码（如 *:*）不在树中显示，原样保留，避免误删管理员超级权限。
    const managed = new Set(treeRef.value?.checkedToCodes(checkedKeys.value) || [])
    const preserved = originalCodes.value.filter(
      (code) => !treeRef.value?.isKnownLeaf(code) && !managed.has(code),
    )
    const permissionCodes = Array.from(new Set([...managed, ...preserved]))
    await updateRolePermissions(selectedRoleCode.value, permissionCodes)
    if (applyAfterSave.value) await applyPermissions()
    await authStore.fetchUserInfo()
    message.success(applyAfterSave.value ? '保存成功，已应用到所有用户' : '保存成功')
    const current = roles.value.find((r) => r.roleCode === selectedRoleCode.value)
    if (current) await selectRole(current)
  } catch (e: any) {
    message.error(e?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  if (!hasPerm(PERMISSIONS.PERMISSION_MANAGE)) {
    message.warning('当前账号无权限管理权限')
    return
  }
  loadAll()
})
</script>

<template>
  <div>
    <n-alert type="info" show-icon class="mb-4">
      修改角色权限后点击「保存」，并勾选「保存后应用到所有用户」，即可使变更对所有用户即时生效。
    </n-alert>

    <n-spin :show="treeLoading">
      <n-grid :cols="24" :x-gap="16">
        <n-gi :span="7">
          <n-card title="角色列表" size="small">
            <div class="role-list">
              <div
                v-for="role in roles"
                :key="role.roleCode"
                class="role-item"
                :class="{ 'role-item-active': role.roleCode === selectedRoleCode }"
                @click="selectRole(role)"
              >
                <!-- roleCode 是技术标识（API 选中用），界面无需展示；角色名+tag 已足够说明身份 -->
                <div class="flex items-center justify-between">
                  <span class="font-600">{{ role.roleName }}</span>
                  <n-tag size="small" :type="tagType(role)">{{ roleLabel(role) }}</n-tag>
                </div>
              </div>
              <div v-if="!roles.length && !treeLoading" style="color:#888;font-size:13px;padding:16px 0;text-align:center">
                暂无角色数据
              </div>
            </div>
          </n-card>
        </n-gi>

        <n-gi :span="17">
          <n-card size="small">
            <template #header>
              <div class="flex items-center justify-between flex-wrap gap-2">
                <span>
                  权限配置
                  <span v-if="selectedRoleCode" style="font-size:12px;color:#888;margin-left:8px">
                    当前角色：{{ selectedRoleName }}
                  </span>
                </span>
                <n-space size="small" align="center">
                  <n-checkbox v-model:checked="applyAfterSave">保存后应用到所有用户</n-checkbox>
                  <n-button
                    type="primary"
                    size="small"
                    :loading="saving"
                    :disabled="!selectedRoleCode"
                    @click="save"
                  >
                    保存
                  </n-button>
                </n-space>
              </div>
            </template>

            <n-spin :show="roleLoading">
              <PermissionTree
                ref="treeRef"
                :payload="catalog"
                :checked-keys="checkedKeys"
                @update:checked-keys="handleCheckedKeys"
              />
            </n-spin>
          </n-card>
        </n-gi>
      </n-grid>
    </n-spin>
  </div>
</template>

<style scoped>
.role-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.role-item {
  padding: 10px 12px;
  border: 1px solid #e0e0e6;
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.role-item:hover {
  border-color: #2080f0;
  background: #f0f7ff;
}
.role-item-active {
  border-color: #2080f0;
  background: #e8f3ff;
  box-shadow: inset 3px 0 0 #2080f0;
}
</style>
