import axios from 'axios'
import type { InternalAxiosRequestConfig } from 'axios'

const AI_SESSION_KEY = 'makers-conversation-id'

/** 生成会话 ID（UUID v4），供 AI 云函数做会话状态路由 */
const createSessionId = (): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })

/**
 * 解析 AI 请求的会话 ID：
 * 1) 优先取 body 中显式传入的 sessionId；
 * 2) 其次从 /ai/history/<sessionId> 这类 URL 路径中提取；
 * 3) 都没有则复用 localStorage 中的会话，首次访问则生成并持久化。
 */
const resolveAiSessionId = (config: InternalAxiosRequestConfig): string => {
  let sessionId = ''

  const data = config.data as any
  if (data && typeof data === 'object' && !(data instanceof FormData)) {
    sessionId = String(data.sessionId || '')
  } else if (typeof data === 'string') {
    try {
      sessionId = String(JSON.parse(data)?.sessionId || '')
    } catch {
      // 非 JSON 请求体（如纯文本），忽略
    }
  }

  if (!sessionId) {
    const match = (config.url || '').match(/\/ai\/history\/([^/?]+)/)
    if (match) sessionId = decodeURIComponent(match[1])
  }

  if (!sessionId) {
    sessionId = localStorage.getItem(AI_SESSION_KEY) || createSessionId()
  }
  localStorage.setItem(AI_SESSION_KEY, sessionId)
  return sessionId
}

const request = axios.create({
  baseURL: '/api',
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
})

request.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // Bearer 鉴权：云函数侧按 Bearer <token> 校验
    const token = localStorage.getItem('token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    // AI 对话请求：携带 makers-conversation-id 供云函数进行会话状态路由
    if (config.url?.startsWith('/ai/')) {
      config.headers['makers-conversation-id'] = resolveAiSessionId(config)
    }
    return config
  },
  (error) => Promise.reject(error),
)

request.interceptors.response.use(
  (response) => {
    const res = response.data as any
    if (res.code === 200) {
      return res.data
    }
    if (res.code === 401) {
      localStorage.removeItem('token')
      window.location.href = '/login'
    }
    return Promise.reject(new Error(res.message || '请求失败'))
  },
  (error) => {
    // 云函数在权限失败时返回 HTTP 403/400 并在 body 里带 message，
    // 这里把后端的真实原因透出去（否则前端只会显示 "Request failed with status code 403"）。
    const backendMessage = error?.response?.data?.message
    return Promise.reject(new Error(backendMessage || error?.message || '请求失败'))
  },
)

export default request
