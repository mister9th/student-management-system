import request from '@/utils/request'
import type {
  RoleVO,
  PermissionPayload,
  RolePermissionVO,
  SystemUserQuery,
  SystemUserVO,
  UserPermissionVO,
  UserPermissionPayload,
  PageResult,
} from '@/types/api'

/**
 * 统一权限管理端点封装（契约 §2.4）。
 * 全部由后端 permission:manage 一个码守卫，仅管理员可调用。
 * request 实例 baseURL 已含 /api 前缀，这里只写相对路径。
 */

/** 角色列表（roleCode / roleName / userType） */
export const getRoles = (): Promise<RoleVO[]> => request.get('/system/roles')

/** 权限数据：兼容「分组目录」与「直接树数组」两种后端返回形态 */
export const getPermissionCatalog = (): Promise<PermissionPayload> => request.get('/system/permissions')

/** 查询某角色当前权限码 */
export const getRolePermissions = (roleCode: string): Promise<RolePermissionVO> =>
  request.get(`/system/roles/${encodeURIComponent(roleCode)}/permissions`)

/** 精确覆盖保存某角色权限码 */
export const updateRolePermissions = (roleCode: string, permissionCodes: string[]): Promise<void> =>
  request.put(`/system/roles/${encodeURIComponent(roleCode)}/permissions`, { permissionCodes })

/** 将角色权限快照批量应用到所有用户，使撤销即时生效 */
export const applyPermissions = (): Promise<void> => request.post('/system/permissions/apply')

/** 系统用户列表（分页 + keyword/roleCode 过滤，供单用户授权选择） */
export const getSystemUsers = (params: SystemUserQuery = {}): Promise<PageResult<SystemUserVO>> =>
  request.get('/system/users', { params })

/** 查询某用户的权限回显：角色基线 + 额外授予 + 显式收回 + effective */
export const getUserPermissions = (userId: string | number): Promise<UserPermissionVO> =>
  request.get(`/system/users/${encodeURIComponent(String(userId))}/permissions`)

/** 精确覆盖保存某用户的额外授予 / 显式收回 */
export const updateUserPermissions = (
  userId: string | number,
  payload: UserPermissionPayload,
): Promise<void> => request.put(`/system/users/${encodeURIComponent(String(userId))}/permissions`, payload)
