import { defineStore } from 'pinia'
import { ref } from 'vue'
import { login, getUserInfo } from '@/api/auth'
import type { LoginDTO, LoginVO, UserInfoVO } from '@/types/api'

export const useAuthStore = defineStore('auth', () => {
  const token = ref('')
  const userInfo = ref<UserInfoVO | null>(null)
  const permissions = ref<string[]>([])
  const roles = ref<string[]>([])
  const menus = ref<any[]>([])

  const doLogin = async (dto: LoginDTO) => {
    const res = await login(dto)
    token.value = res.token
    localStorage.setItem('token', res.token)
    userInfo.value = { id: res.userId, username: res.username, realName: res.realName, avatar: res.avatar, userType: res.userType, email: '', phone: '', gender: 0, roles: res.roles || [], permissions: res.permissions || [] } as any
    permissions.value = res.permissions || []
    roles.value = res.roles || []
    menus.value = res.menus || []
    return res
  }

  const fetchUserInfo = async () => {
    const res = await getUserInfo()
    userInfo.value = res
    // /auth/me 返回「用户权限快照 ∪ 角色静态权限」的并集，同步刷新 permissions/roles，
    // 避免新增模块权限码（如 moral:*、group:*）必须重新登录才会在菜单中生效
    if (Array.isArray(res.permissions)) permissions.value = res.permissions
    if (Array.isArray(res.roles)) roles.value = res.roles
    return res
  }

  const logout = () => {
    token.value = ''
    userInfo.value = null
    permissions.value = []
    roles.value = []
    menus.value = []
    localStorage.removeItem('token')
  }

  const hasPermission = (perm: string) => {
    // 与后端 requirePermission 单点短路口径一致：
    // 管理员角色 或 持有 *:* 超级权限码，一律放行；否则精确匹配权限码。
    if (roles.value.includes('ROLE_ADMIN') || permissions.value.includes('*:*')) return true
    return permissions.value.includes(perm)
  }

  return { token, userInfo, permissions, roles, menus, doLogin, fetchUserInfo, logout, hasPermission }
}, {
  persist: true,
})
