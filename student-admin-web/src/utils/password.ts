/**
 * 口令强度校验（与云函数 _lib/password-policy.js 保持一致的前端副本）
 * ------------------------------------------------------------------
 * 前端先做一次即时反馈，服务端仍会再校验一次（客户端校验可被绕过）。
 */

export const MIN_PASSWORD_LENGTH = 6
export const MAX_PASSWORD_LENGTH = 72

const FORBIDDEN_PASSWORDS = [
  '123456',
  '123456',
  '12345678',
  '123456789',
  'admin123',
  'admin123',
  'admin888',
  'admin666',
  'password',
  'password123',
  'root',
  'qwerty',
]

/**
 * @returns {string} 通过返回空字符串；不通过返回错误提示
 */
export function checkPasswordStrength(raw: string | undefined | null): string {
  const pwd = String(raw ?? '')
  if (!pwd) return '请输入密码'
  if (pwd.length < MIN_PASSWORD_LENGTH) return `密码至少 ${MIN_PASSWORD_LENGTH} 位`
  if (pwd.length > MAX_PASSWORD_LENGTH) return `密码最长 ${MAX_PASSWORD_LENGTH} 位`
  if (FORBIDDEN_PASSWORDS.includes(pwd.toLowerCase())) return '该密码过于简单或曾被公开使用，请重新设置'
  if (/^(.)\1{5,}$/.test(pwd)) return '密码不能是同一个字符连续重复'
  if (pwd.length <= 8 && /^\d+$/.test(pwd)) return '密码过短且为纯数字，请混合字母或符号'
  return ''
}
