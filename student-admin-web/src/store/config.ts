/**
 * 系统配置 store：站点名称/Logo 等展示配置。
 * 应用启动后加载一次；系统设置页保存后调用 refresh() 即时同步。
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import request from '@/utils/request'

const DEFAULT_SITE_NAME = 'AI 智慧学生管理系统'

export const useConfigStore = defineStore('config', () => {
  const siteName = ref(DEFAULT_SITE_NAME)
  const logo = ref('')
  const hasApiKey = ref(false)
  const aiConfiguredSource = ref('env')
  const loaded = ref(false)

  const refresh = async (publicOnly = false) => {
    try {
      const res: any = await request.get(publicOnly ? '/auth/config?public=1' : '/auth/config')
      if (!res) return
      if (res.siteName) siteName.value = String(res.siteName)
      logo.value = String(res.logo || '')
      if (!publicOnly) {
        hasApiKey.value = Boolean(res.hasApiKey)
        aiConfiguredSource.value = String(res.aiConfiguredSource || 'env')
        loaded.value = true
      }
      // 同步浏览器标签标题
      if (typeof document !== 'undefined') document.title = siteName.value
    } catch { /* 未登录或后端不可用：保持默认 */ }
  }

  return { siteName, logo, hasApiKey, aiConfiguredSource, loaded, refresh }
})
