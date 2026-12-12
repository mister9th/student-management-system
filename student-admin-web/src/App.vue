<script setup lang="ts">
import { useThemeStore } from '@/store/theme'
import { useAuthStore } from '@/store/auth'
import { darkTheme } from 'naive-ui'
import { computed, watch, onMounted } from 'vue'
import { zhCN, dateZhCN } from 'naive-ui'
import { useRouter } from 'vue-router'
import request from '@/utils/request'
import { loadGradeDictionary } from '@/utils/k12'
import { useConfigStore } from '@/store/config'

const themeStore = useThemeStore()
const authStore = useAuthStore()
const configStore = useConfigStore()
const router = useRouter()
const theme = computed(() => (themeStore.darkMode ? darkTheme : null))

watch(() => themeStore.darkMode, (val) => {
  if (val) {
    document.documentElement.classList.add('dark')
  } else {
    document.documentElement.classList.remove('dark')
  }
}, { immediate: true })

// 年级名称后台可配置：登录态就绪后拉取一次字典，所有年级展示/下拉自动用配置名。
// request 的拦截器会在 401 时跳登录，未登录时不主动调用。
watch(() => authStore.userInfo?.id, (uid) => {
  if (uid) {
    loadGradeDictionary((url) => request.get(url))
    configStore.refresh()
  } else {
    // 未登录（登录页）：只拉公开的站点品牌信息
    configStore.refresh(true)
  }
}, { immediate: true })

onMounted(async () => {
  const token = localStorage.getItem('token')
  if (token) {
    try {
      // 走 fetchUserInfo：除校验登录态外，还同步 /auth/me 返回的权限并集到 store，
      // 保证新增模块（如德育子菜单各页）无需重新登录即可在菜单中出现
      await authStore.fetchUserInfo()
      await tryK12AutoMigrate()
    } catch {
      authStore.logout()
      router.push('/login')
    }
  }
})

/**
 * K12 存量自动迁移（一次性，幂等）：
 * 检测到班级数据仍是旧大学模型（含 major 字段）时调用后端迁移接口改写为 K12 数据。
 * 非管理员调用会被后端 403 拒绝，静默忽略——管理员登录后即自动完成迁移；
 * 迁移完成后 k12Migrated 标记置位，后续调用返回 skipped，不会重复改写。
 */
async function tryK12AutoMigrate() {
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 1 } })
    const first = res?.records?.[0]
    if (first && 'major' in first) {
      await request.post('/system/migrate-k12')
    }
  } catch {
    // 无权限（非管理员）或网络异常：忽略，不影响正常使用
  }
}
</script>

<template>
  <n-config-provider :theme="theme" :locale="zhCN" :date-locale="dateZhCN">
    <n-message-provider>
      <n-dialog-provider>
        <n-notification-provider>
          <router-view />
        </n-notification-provider>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<style>
html, body, #app {
  height: 100%;
  margin: 0;
  padding: 0;
}

.n-button.n-button--success-type,
.n-button.n-button--primary-type {
  background-color: #18A058 !important;
  color: #FFF !important;
  border-color: #18A058 !important;
}
.n-button.n-button--success-type:hover,
.n-button.n-button--primary-type:hover {
  background-color: #36AD6A !important;
  color: #FFF !important;
  border-color: #36AD6A !important;
}
.n-button.n-button--success-type:active,
.n-button.n-button--primary-type:active {
  background-color: #0C7A43 !important;
  color: #FFF !important;
  border-color: #0C7A43 !important;
}
.n-button.n-button--error-type {
  background-color: #D03050 !important;
  color: #FFF !important;
  border-color: #D03050 !important;
}
.n-button.n-button--error-type:hover {
  background-color: #DE5B6B !important;
  color: #FFF !important;
  border-color: #DE5B6B !important;
}
.n-button.n-button--error-type:active {
  background-color: #AB1F3A !important;
  color: #FFF !important;
  border-color: #AB1F3A !important;
}
/* warning 类型（如德育"驳回"按钮）：Tailwind reset 的 [type="button"] 特异性与
   .n-button 平手且排位靠后，会把按钮背景压成透明，必须与上面各类型同样兜底。 */
.n-button.n-button--warning-type {
  background-color: #F0A020 !important;
  color: #FFF !important;
  border-color: #F0A020 !important;
}
.n-button.n-button--warning-type:hover {
  background-color: #FCB040 !important;
  color: #FFF !important;
  border-color: #FCB040 !important;
}
.n-button.n-button--warning-type:active {
  background-color: #C97C10 !important;
  color: #FFF !important;
  border-color: #C97C10 !important;
}
</style>
