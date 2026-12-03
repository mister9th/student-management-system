<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import {
  NAlert,
  NButton,
  NCard,
  NEmpty,
  NGrid,
  NGi,
  NIcon,
  NInput,
  NPagination,
  NSpin,
  NTag,
  useMessage,
} from 'naive-ui'
import { SearchOutline } from '@vicons/ionicons5'
import PermissionTree from '@/components/PermissionTree.vue'
import {
  getPermissionCatalog,
  getSystemUsers,
  getUserPermissions,
  updateUserPermissions,
} from '@/api/permission'
import type { PermissionPayload, SystemUserVO } from '@/types/api'
import { usePermission, PERMISSIONS } from '@/utils/permission'
import { PERMISSION_LABELS } from '@/utils/permission-tree'

const message = useMessage()
const { hasPerm } = usePermission()
const allowed = computed(() => hasPerm(PERMISSIONS.PERMISSION_MANAGE))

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

// ---- 左侧用户列表 ----
const users = ref<SystemUserVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const keyword = ref('')
const listLoading = ref(false)

// ---- 右侧授权区 ----
const catalog = ref<PermissionPayload>([])
const extraTreeRef = ref<InstanceType<typeof PermissionTree> | null>(null)
const deniedTreeRef = ref<InstanceType<typeof PermissionTree> | null>(null)
const selectedUserId = ref('')
const selectedUser = computed(() =>
  users.value.find((u) => String(u.userId ?? u.id ?? '') === selectedUserId.value),
)
const roleCodes = ref<string[]>([])
const rolePermissions = ref<string[]>([])
const effective = ref<string[]>([])
const extraChecked = ref<Array<string | number>>([])
const deniedChecked = ref<Array<string | number>>([])
const detailLoading = ref(false)
const saving = ref(false)

/** 管理员（角色含 ROLE_ADMIN / effective 含 *:* / userType===3）：后端忽略 denied，前端隐藏收回树 */
const targetIsAdmin = computed(() => {
  if (!selectedUser.value) return false
  if (selectedUser.value.userType === 3) return true
  if (roleCodes.value.includes('ROLE_ADMIN')) return true
  return effective.value.includes('*:*')
})

const permLabel = (code: string) => PERMISSION_LABELS[code] || code

const roleTagType = (user: SystemUserVO): 'success' | 'warning' | 'primary' | 'default' => {
  const code = user.roleCode || user.roles?.[0] || ''
  if (code === 'ROLE_ADMIN' || user.userType === 3) return 'success'
  if (code === 'ROLE_GRADE_LEADER' || user.userType === 4) return 'warning'
  if (code === 'ROLE_TEACHER' || user.userType === 2) return 'primary'
  return 'default'
}

const roleText = (user: SystemUserVO) => {
  const code = user.roleCode || user.roles?.[0] || ''
  return ROLE_LABEL[code] || USER_TYPE_LABEL[user.userType] || code || '未分配'
}

const loadUsers = async () => {
  listLoading.value = true
  try {
    const res = await getSystemUsers({
      keyword: keyword.value.trim(),
      page: page.value,
      pageSize: pageSize.value,
    })
    const any = res as any
    users.value = Array.isArray(any) ? any : any?.records || []
    total.value = Number(any?.total || users.value.length)
  } catch (e: any) {
    message.error(e?.message || '加载用户列表失败')
  } finally {
    listLoading.value = false
  }
}

const onSearch = () => {
  page.value = 1
  loadUsers()
}

const selectUser = async (user: SystemUserVO) => {
  const id = String(user.userId ?? user.id ?? '')
  if (!id) return
  selectedUserId.value = id
  roleCodes.value = []
  rolePermissions.value = []
  effective.value = []
  extraChecked.value = []
  deniedChecked.value = []
  detailLoading.value = true
  try {
    const res = await getUserPermissions(id)
    roleCodes.value = Array.isArray(res?.roleCodes) ? res.roleCodes : []
    rolePermissions.value = Array.isArray(res?.rolePermissions) ? res.rolePermissions : []
    effective.value = Array.isArray(res?.effective) ? res.effective : []
    const extra = Array.isArray(res?.extraPermissions) ? res.extraPermissions : []
    const denied = Array.isArray(res?.deniedPermissions) ? res.deniedPermissions : []
    // 等待两棵权限树按最新 catalog 渲染完索引，再回填勾选态
    await nextTick()
    extraChecked.value = extraTreeRef.value?.codesToChecked(extra) || extra
    deniedChecked.value = deniedTreeRef.value?.codesToChecked(denied) || denied
  } catch (e: any) {
    message.error(e?.message || '加载用户权限失败')
  } finally {
    detailLoading.value = false
  }
}

const onExtraChecked = (keys: Array<string | number>) => {
  extraChecked.value = keys
}
const onDeniedChecked = (keys: Array<string | number>) => {
  deniedChecked.value = keys
}

const save = async () => {
  if (!selectedUserId.value) {
    message.warning('请先选择用户')
    return
  }
  saving.value = true
  try {
    // 剔除分组容器 key；*:* 由后端禁止，前端也兜底过滤
    const extra = (extraTreeRef.value?.checkedToCodes(extraChecked.value) || []).filter(
      (code) => code !== '*:*',
    )
    const denied = targetIsAdmin.value
      ? []
      : (deniedTreeRef.value?.checkedToCodes(deniedChecked.value) || []).filter(
          (code) => code !== '*:*',
        )
    const extraSet = new Set(extra)
    const overlap = denied.filter((code) => extraSet.has(code))
    if (overlap.length) {
      message.warning(`同一权限不能既额外授予又显式收回：${overlap.map(permLabel).join('、')}`)
      return
    }
    await updateUserPermissions(selectedUserId.value, {
      extraPermissions: extra,
      deniedPermissions: denied,
    })
    message.success('保存成功')
    const current = selectedUser.value
    if (current) await selectUser(current)
  } catch (e: any) {
    message.error(e?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  if (!allowed.value) {
    message.warning('当前账号无权限管理权限')
    return
  }
  try {
    catalog.value = await getPermissionCatalog()
  } catch (e: any) {
    message.error(e?.message || '加载权限目录失败')
  }
  loadUsers()
})
</script>

<template>
  <div>
    <n-alert v-if="!allowed" type="warning" show-icon class="mb-4">
      当前账号无权限管理权限，无法进行用户授权。
    </n-alert>

    <template v-else>
      <n-alert type="info" show-icon class="mb-4">
        在角色基线权限之上，为单个用户「额外授予」或「显式收回」权限；管理员账号由角色通配权限控制，不提供单码收回。
      </n-alert>

      <n-spin :show="listLoading">
        <n-grid :cols="24" :x-gap="16">
          <n-gi :span="7">
            <n-card title="用户列表" size="small">
              <n-space vertical size="small">
                <n-input
                  v-model:value="keyword"
                  placeholder="搜索用户名 / 姓名"
                  clearable
                  @keyup.enter="onSearch"
                >
                  <template #prefix>
                    <n-icon><SearchOutline /></n-icon>
                  </template>
                </n-input>
                <n-space size="small" align="center">
                  <n-button size="small" type="primary" @click="onSearch">搜索</n-button>
                  <span style="font-size:12px;color:#888">共 {{ total }} 个用户</span>
                </n-space>
              </n-space>

              <div class="user-list">
                <div
                  v-for="user in users"
                  :key="String(user.userId ?? user.id)"
                  class="user-item"
                  :class="{ 'user-item-active': String(user.userId ?? user.id) === selectedUserId }"
                  @click="selectUser(user)"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-600">{{ user.realName }}（<span translate="no">{{ user.username }}</span>）</span>
                    <n-tag size="small" :type="roleTagType(user)">{{ roleText(user) }}</n-tag>
                  </div>
                </div>
                <div
                  v-if="!users.length && !listLoading"
                  style="color:#888;font-size:13px;padding:16px 0;text-align:center"
                >
                  暂无用户数据
                </div>
              </div>

              <n-pagination
                v-if="total > pageSize"
                v-model:page="page"
                :page-size="pageSize"
                :item-count="total"
                size="small"
                @update:page="loadUsers"
              />
            </n-card>
          </n-gi>

          <n-gi :span="17">
            <n-card size="small">
              <template #header>
                <div class="flex items-center justify-between flex-wrap gap-2">
                  <span>
                    用户授权
                    <span v-if="selectedUser" style="font-size:12px;color:#888;margin-left:8px">
                      当前用户：{{ selectedUser.realName }}（<span translate="no">{{ selectedUser.username }}</span>）
                    </span>
                  </span>
                  <n-button
                    type="primary"
                    size="small"
                    :loading="saving"
                    :disabled="!selectedUser"
                    @click="save"
                  >
                    保存
                  </n-button>
                </div>
              </template>

              <n-empty v-if="!selectedUser" description="请从左侧选择用户" style="padding:48px 0" />

              <n-spin v-else :show="detailLoading">
                <div class="baseline">
                  <div class="section-title">角色基线权限（只读，继承自角色）</div>
                  <div class="baseline-tags">
                    <n-tag v-for="code in rolePermissions" :key="code" size="small" type="default">
                      {{ permLabel(code) }}
                    </n-tag>
                    <span v-if="!rolePermissions.length" style="color:#888;font-size:13px">
                      该用户角色无基线权限
                    </span>
                  </div>
                </div>

                <div class="tree-block">
                  <div class="section-title">额外授予（在角色基础上追加）</div>
                  <div class="tree-hint">勾选的权限将追加到该用户的有效权限中。</div>
                  <div class="tree-wrap">
                    <PermissionTree
                      ref="extraTreeRef"
                      :payload="catalog"
                      :checked-keys="extraChecked"
                      @update:checked-keys="onExtraChecked"
                    />
                  </div>
                </div>

                <div v-if="!targetIsAdmin" class="tree-block">
                  <div class="section-title">显式收回（从角色基线中减去）</div>
                  <div class="tree-hint">勾选的权限将被显式收回，优先于角色基线与额外授予。</div>
                  <div class="tree-wrap denied">
                    <PermissionTree
                      ref="deniedTreeRef"
                      :payload="catalog"
                      :checked-keys="deniedChecked"
                      @update:checked-keys="onDeniedChecked"
                    />
                  </div>
                </div>
                <n-alert v-else type="warning" :show-icon="false" class="mt-2">
                  管理员账号含超级通配权限，单码收回不适用，后端会忽略收回配置。
                </n-alert>
              </n-spin>
            </n-card>
          </n-gi>
        </n-grid>
      </n-spin>
    </template>
  </div>
</template>

<style scoped>
.user-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
}
.user-item {
  padding: 10px 12px;
  border: 1px solid #e0e0e6;
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.user-item:hover {
  border-color: #2080f0;
  background: #f0f7ff;
}
.user-item-active {
  border-color: #2080f0;
  background: #e8f3ff;
  box-shadow: inset 3px 0 0 #2080f0;
}
.section-title {
  font-weight: 600;
  font-size: 14px;
  margin-bottom: 8px;
}
.tree-hint {
  font-size: 12px;
  color: #888;
  margin-bottom: 6px;
}
.baseline {
  padding: 12px;
  border: 1px solid #e0e0e6;
  border-radius: 8px;
  margin-bottom: 16px;
}
.baseline-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 120px;
  overflow: auto;
}
.tree-block {
  padding: 12px;
  border: 1px solid #e0e0e6;
  border-radius: 8px;
  margin-bottom: 16px;
}
.tree-block.denied {
  border-color: #f0c2a0;
}
.tree-wrap {
  max-height: 340px;
  overflow: auto;
}
</style>
