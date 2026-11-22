<script setup lang="ts">
import { ref, onMounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { aiChat, getChatHistory } from '@/api/ai'
import { NCard, NInput, NButton, NSpin, NTag, NAvatar, NIcon, useMessage } from 'naive-ui'
import { SendOutline, SparklesOutline } from '@vicons/ionicons5'
import { useAuthStore } from '@/store/auth'

const authStore = useAuthStore()
const router = useRouter()
const notice = useMessage()

interface ToolResult {
  name: string
  args?: Record<string, any>
  summary: string
}
interface ChatMessage {
  role: string
  content: string
  time: string
  toolResults?: ToolResult[]
}

const messages = ref<ChatMessage[]>([])
const input = ref('')
const loading = ref(false)
const sessionId = ref('')

// 4 条真实指令：直接对应后端已注册的工具能力
const suggestions = [
  '分析学生成绩并给出学习建议',
  '生成一份本学期评语',
  '预测期末考试各科成绩',
  '给出本班排课建议',
]

// 工具卡片 → 对应功能页；未登记的工具回退到 AI 中心
const TOOL_ROUTES: Record<string, string> = {
  analyze_student: '/ai/analysis',
  get_student_scores: '/score',
  predict_score: '/score',
  generate_comment: '/ai/comment',
  risk_warning: '/dashboard',
  schedule_advice: '/ai/schedule',
  list_students: '/student',
  list_classes: '/class',
  list_courses: '/course',
}
const TOOL_LABELS: Record<string, string> = {
  analyze_student: '学习分析',
  get_student_scores: '成绩查询',
  predict_score: '成绩预测',
  generate_comment: '评语生成',
  risk_warning: '风险预警',
  schedule_advice: '排课建议',
  list_students: '学生列表',
  list_classes: '班级列表',
  list_courses: '科目列表',
}
const toolLabel = (name: string) => TOOL_LABELS[name] || name
const goToolPage = (tool: ToolResult) => {
  router.push(TOOL_ROUTES[tool.name] || '/ai')
}

// sessionId 按用户隔离并持久化：key ai-chat-session-<userId>，值带 <userId>- 前缀
const sessionKey = () => `ai-chat-session-${authStore.userInfo?.id || 0}`
const ensureSessionId = () => {
  const prefix = `${authStore.userInfo?.id || 0}-`
  const stored = localStorage.getItem(sessionKey())
  if (stored && stored.startsWith(prefix)) {
    sessionId.value = stored
  } else {
    sessionId.value = `${prefix}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    localStorage.setItem(sessionKey(), sessionId.value)
  }
}

const addMessage = (role: string, content: string, toolResults?: ToolResult[]) => {
  messages.value.push({
    role, content, toolResults: toolResults?.length ? toolResults : undefined,
    time: new Date().toLocaleTimeString(),
  })
}

const loadHistory = async () => {
  try {
    const res: any = await getChatHistory(sessionId.value)
    const list: any[] = Array.isArray(res)
      ? res
      : (res?.messages || res?.records || res?.list || res?.history || [])
    if (list.length) {
      messages.value = list.map((h: any) => ({
        role: String(h.role || (h.sender === 'user' ? 'user' : 'assistant')),
        content: String(h.content || h.message || ''),
        toolResults: Array.isArray(h.toolResults) ? h.toolResults : undefined,
        time: h.time || h.createTime || '',
      }))
      await scrollToBottom()
      return
    }
  } catch (_) { /* 历史为空或接口不可用，走欢迎语 */ }
  addMessage('assistant', '你好！我是 Student AI 助手，现在可以调用成绩分析、评语生成、成绩预测与排课建议等工具。有什么我可以帮你的吗？')
}

onMounted(async () => {
  ensureSessionId()
  await loadHistory()
})

const sendMessage = async () => {
  if (!input.value.trim() || loading.value) return

  const text = input.value
  input.value = ''
  addMessage('user', text)
  loading.value = true

  try {
    const res = await aiChat(text, sessionId.value)
    if (res?.sessionId) {
      sessionId.value = res.sessionId
      localStorage.setItem(sessionKey(), sessionId.value)
    }
    addMessage('assistant', res?.message || res?.answer || '已处理完成。', Array.isArray(res?.toolResults) ? res.toolResults : [])
  } catch (e: any) {
    const status = e?.response?.status || e?.status || e?.code
    if (status === 403 || /未启用|关闭|禁用|403/.test(String(e?.message || ''))) {
      const tip = e?.response?.data?.message || e?.message || 'AI 对话功能已被管理员关闭'
      notice.error(tip)
      addMessage('assistant', 'AI 对话功能当前未启用，请联系管理员开启。')
    } else {
      addMessage('assistant', '抱歉，暂时无法回答，请稍后重试。' + (e?.message || ''))
    }
  } finally {
    loading.value = false
    scrollToBottom()
  }
}

const useSuggestion = (text: string) => {
  input.value = text
  sendMessage()
}

const scrollToBottom = async () => {
  await nextTick()
  const el = document.querySelector('.chat-messages')
  if (el) el.scrollTop = el.scrollHeight
}
</script>

<template>
  <div class="flex h-[calc(100vh-200px)]">
    <div class="flex-1 flex flex-col">
      <n-card class="flex-1 flex flex-col" :bordered="true">
        <template #header>
          <div class="flex items-center gap-2">
            <n-avatar round size="small" color="#2080F0">
              <n-icon><sparkles-outline /></n-icon>
            </n-avatar>
            <div>
              <div class="font-semibold">Student AI 助手</div>
              <div class="text-xs text-gray-400">在线 · 智能问答</div>
            </div>
          </div>
        </template>

        <div class="chat-messages flex-1 overflow-y-auto mb-4 space-y-4" style="min-height: 400px; max-height: 500px;">
          <div v-for="(msg, i) in messages" :key="i" :class="['flex', msg.role === 'user' ? 'justify-end' : 'justify-start']">
            <div :class="['max-w-[80%] rounded-2xl px-4 py-3', msg.role === 'user' ? 'bg-blue-500 text-white' : 'bg-gray-100 dark:bg-gray-800']">
              <div class="text-sm whitespace-pre-wrap">{{ msg.content }}</div>
              <div v-if="msg.toolResults && msg.toolResults.length" class="mt-2 flex flex-wrap gap-2">
                <div
                  v-for="(tool, ti) in msg.toolResults" :key="ti"
                  class="tool-card" @click="goToolPage(tool)"
                >
                  <div class="tool-name">{{ toolLabel(tool.name) }}</div>
                  <div class="tool-summary">{{ tool.summary }}</div>
                </div>
              </div>
              <div :class="['text-xs mt-1', msg.role === 'user' ? 'text-blue-200' : 'text-gray-400']">{{ msg.time }}</div>
            </div>
          </div>
          <div v-if="loading" class="flex justify-start">
            <div class="bg-gray-100 dark:bg-gray-800 rounded-2xl px-4 py-3">
              <n-spin size="small" />
            </div>
          </div>
        </div>

        <div class="flex flex-wrap gap-2 mb-3">
          <n-tag v-for="sug in suggestions" :key="sug" @click="useSuggestion(sug)" size="small" style="cursor: pointer" :bordered="false" round>
            {{ sug }}
          </n-tag>
        </div>

        <div class="flex gap-2">
          <n-input v-model:value="input" type="textarea" :autosize="{ minRows: 1, maxRows: 4 }" placeholder="输入你的问题..." @keydown.enter.prevent="sendMessage" />
          <n-button type="primary" :loading="loading" @click="sendMessage" circle>
            <template #icon><n-icon><send-outline /></n-icon></template>
          </n-button>
        </div>
      </n-card>
    </div>
  </div>
</template>

<style scoped>
.tool-card {
  cursor: pointer;
  border: 1px solid rgba(32, 128, 240, 0.35);
  border-radius: 8px;
  padding: 6px 10px;
  max-width: 240px;
  background: rgba(32, 128, 240, 0.06);
  transition: background 0.15s;
}
.tool-card:hover {
  background: rgba(32, 128, 240, 0.16);
}
.tool-name {
  font-size: 12px;
  font-weight: 600;
  color: #2080f0;
}
.tool-summary {
  font-size: 11px;
  color: #666;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chat-messages::-webkit-scrollbar {
  width: 6px;
}
.chat-messages::-webkit-scrollbar-thumb {
  background-color: rgba(0,0,0,0.2);
  border-radius: 3px;
}
</style>
