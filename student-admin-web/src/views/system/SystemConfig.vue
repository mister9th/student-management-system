<script setup lang="ts">
/**
 * 系统设置页 v2
 * 调子：控制台式、信息可扫描、状态明确。
 * 每个设置项标注真实作用域，摆设项已全部接真实逻辑（见 tests/system-config.test.js）。
 */
import { ref, computed, onMounted } from 'vue'
import {
  NCard, NForm, NFormItem, NInput, NInputNumber, NButton, NSwitch, NSelect,
  NIcon, useMessage, NTag, NSpace,
} from 'naive-ui'
import {
  SettingsOutline, SparklesOutline, ShieldCheckmarkOutline, ToggleOutline,
  StatsChartOutline, InformationCircleOutline,
} from '@vicons/ionicons5'
import request from '@/utils/request'
import { getExamSettings, saveExamSettings } from '@/api/exam'
import { useConfigStore } from '@/store/config'
import './system-config.tokens.css'

const message = useMessage()
const configStore = useConfigStore()
const loading = ref(false)
const saving = ref(false)
const testingAI = ref(false)
const aiTestResult = ref<{ ok: boolean; reason: string; message: string } | null>(null)
const fetchingModels = ref(false)
const aiFetchResult = ref<{ ok: boolean; message: string } | null>(null)
const pulledModels = ref<string[]>([])

// EdgeOne 官方内置模型（免密钥，@makers/ 前缀），来自 edgeone.ai 文档 211330463446065152
const BUILTIN_MODELS = [
  '@makers/hy4', '@makers/hy4-flash', '@makers/hy3',
  '@makers/deepseek-flash', '@makers/deepseek-v4-pro',
  '@makers/minimax-m3', '@makers/minimax-m2.7',
  '@makers/kimi-k2.6', '@makers/zhuque-text', '@makers/jev',
]
const modelOptions = computed(() => {
  const builtin = BUILTIN_MODELS.map((id) => ({ label: `${id}　(内置·免密钥)`, value: id }))
  const pulled = pulledModels.value
    .filter((id) => !BUILTIN_MODELS.includes(id))
    .map((id) => ({ label: `${id}　(拉取)`, value: id }))
  // 手填的自定义值也要在下拉里保留，否则 select 显示不出
  const current = config.value.aiModel
  const extra = current && !BUILTIN_MODELS.includes(current) && !pulledModels.value.includes(current)
    ? [{ label: `${current}　(自定义)`, value: current }] : []
  return [
    { type: 'group', label: 'EdgeOne 内置模型', key: 'builtin', children: builtin },
    ...(pulled.length ? [{ type: 'group', label: '服务拉取', key: 'pulled', children: pulled }] : []),
    ...extra,
  ]
})
const savedAi = ref({ aiModel: '', aiApiUrl: '', aiApiKey: '' })
const config = ref({
  siteName: 'AI 智慧学生管理系统',
  logo: '',
  aiProvider: 'DeepSeek',
  aiModel: 'deepseek-chat',
  aiApiKey: '',
  aiApiUrl: 'https://api.deepseek.com/v1',
  enableRegistration: true,
  enableAiChat: true,
  enableRiskWarning: true,
  sessionTimeout: 1800,
  maxUploadSize: 100,
  hasApiKey: false,
  aiConfiguredSource: 'env',
})

const loadConfig = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/auth/config')
    if (res) {
      Object.assign(config.value, res)
      // GET 不回传明文：Key 输入框始终保持空，留空=不修改
      config.value.aiApiKey = ''
      savedAi.value = {
        aiModel: config.value.aiModel,
        aiApiUrl: config.value.aiApiUrl,
        aiApiKey: '',
      }
      aiTestResult.value = null
    }
  } catch { /* 错误态由保存时提示 */ }
  finally { loading.value = false }
}

const save = async () => {
  saving.value = true
  try {
    // 只提交非空 Key：留空后端保留原值（避免清空已配置的 Key）
    const payload: any = { ...config.value }
    if (!payload.aiApiKey) delete payload.aiApiKey
    delete payload.hasApiKey
    delete payload.aiConfiguredSource
    await request.put('/auth/config', payload)
    message.success('配置已保存')
    await loadConfig()
    await configStore.refresh() // 站点名/Logo 即时同步到全站
  } catch (e: any) {
    message.error(e.message || '保存失败，请检查后端服务是否已启动')
  } finally { saving.value = false }
}

// AI 表单有未保存改动：测试用的是「当前生效配置」而非表单里的新值
const aiDirty = computed(() =>
  config.value.aiModel !== savedAi.value.aiModel ||
  config.value.aiApiUrl !== savedAi.value.aiApiUrl ||
  config.value.aiApiKey !== savedAi.value.aiApiKey,
)

const testAI = async () => {
  testingAI.value = true
  aiTestResult.value = null
  try {
    const res: any = await request.post('/ai/test-connection')
    aiTestResult.value = { ok: Boolean(res?.ok), reason: String(res?.reason || 'unknown'), message: String(res?.message || '') }
  } catch (e: any) {
    aiTestResult.value = { ok: false, reason: 'request-failed', message: e?.message || '测试请求失败' }
  } finally { testingAI.value = false }
}

// 拉取模型列表：用表单当前填的地址/Key（未保存也能拉），仅本次请求不落库
const fetchModels = async () => {
  fetchingModels.value = true
  aiFetchResult.value = null
  try {
    const res: any = await request.post('/ai/models', {
      baseURL: config.value.aiApiUrl || '',
      apiKey: config.value.aiApiKey || '',
    })
    if (res?.ok && Array.isArray(res.models)) {
      pulledModels.value = res.models
      aiFetchResult.value = { ok: true, message: res.message || `拉取到 ${res.models.length} 个模型` }
    } else {
      aiFetchResult.value = { ok: false, message: res?.message || '拉取失败，请手动填写模型名' }
    }
  } catch (e: any) {
    aiFetchResult.value = { ok: false, message: e?.message || '拉取失败，请手动填写模型名' }
  } finally { fetchingModels.value = false }
}

const rankModeOptions = [
  { label: '按考试排名（exam）', value: 'exam' },
  { label: '按班级排名（class）', value: 'class' },
]

const examSettings = ref({ publishRank: 0 as number, rankMode: 'exam' as string, useLevelInsteadOfRank: 1 as number })
const loadingExamSettings = ref(false)
const savingRank = ref(false)

const loadExamSettings = async () => {
  loadingExamSettings.value = true
  try {
    const res: any = await getExamSettings()
    if (res) {
      examSettings.value.publishRank = Number(res.publishRank ?? 0)
      examSettings.value.rankMode = res.rankMode || 'exam'
      examSettings.value.useLevelInsteadOfRank = Number(res.useLevelInsteadOfRank ?? 1)
    }
  } catch { /* 错误态由保存时提示 */ }
  finally { loadingExamSettings.value = false }
}

const saveRankSettings = async () => {
  savingRank.value = true
  try {
    await saveExamSettings({ ...examSettings.value })
    message.success('排名策略保存成功')
    await loadExamSettings()
  } catch (e: any) { message.error(e.message || '排名策略保存失败') }
  finally { savingRank.value = false }
}

onMounted(async () => { await Promise.all([loadConfig(), loadExamSettings()]) })
</script>

<template>
  <div class="max-w-6xl">
    <div class="flex items-start justify-between flex-wrap gap-3 mb-5">
      <div>
        <h2 class="text-2xl font-bold">系统设置</h2>
        <p class="text-gray-500 mt-1">配置项均标注了作用范围；保存后立即生效。</p>
      </div>
      <n-space>
        <n-button :loading="loading" @click="loadConfig">重新读取</n-button>
        <n-button type="success" :loading="saving" @click="save">保存配置</n-button>
      </n-space>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <!-- 基本设置 -->
      <n-card>
        <template #header>
          <div class="flex items-center gap-2">
            <n-icon size="18" class="setting-icon--accent"><settings-outline /></n-icon>
            <span class="font-semibold">基本设置</span>
            <n-tag size="small" :bordered="false">全站展示</n-tag>
          </div>
        </template>
        <n-form label-placement="left" label-width="110" size="small">
          <n-form-item label="站点名称">
            <n-input v-model:value="config.siteName" placeholder="显示在侧边栏、登录页、浏览器标签" />
          </n-form-item>
          <n-form-item label="站点 Logo">
            <n-input v-model:value="config.logo" placeholder="Logo 图片 URL，留空用默认图标" />
          </n-form-item>
        </n-form>
        <div class="text-xs text-gray-400 mt-1">作用于侧边栏、登录页、数据大屏标题与浏览器标签</div>
      </n-card>

      <!-- AI 服务 -->
      <n-card>
        <template #header>
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-2">
              <n-icon size="18" class="setting-icon--ai"><sparkles-outline /></n-icon>
              <span class="font-semibold">AI 服务</span>
              <n-tag size="small" :type="config.aiConfiguredSource === 'custom' ? 'success' : 'default'" :bordered="false">
                {{ config.aiConfiguredSource === 'custom' ? '自定义覆盖' : '环境变量' }}
              </n-tag>
            </div>
            <n-space size="small">
              <n-button size="small" secondary :loading="fetchingModels" @click="fetchModels">拉取模型</n-button>
              <n-button size="small" secondary type="primary" :loading="testingAI" @click="testAI">测试连接</n-button>
            </n-space>
          </div>
        </template>
        <n-form label-placement="left" label-width="110" size="small">
          <n-form-item label="AI 模型">
            <n-select v-model:value="config.aiModel" :options="modelOptions" filterable tag
              placeholder="选择或输入模型名；留空则用环境变量配置" />
          </n-form-item>
          <n-form-item label="API 地址">
            <n-input v-model:value="config.aiApiUrl" placeholder="留空则用环境变量配置" />
          </n-form-item>
          <n-form-item label="API 密钥">
            <n-input v-model:value="config.aiApiKey" type="password" show-password-on="click"
              :placeholder="config.hasApiKey ? '已配置，留空表示不修改' : '未配置，将使用环境变量'" />
          </n-form-item>
        </n-form>
        <div class="flex items-center gap-1 text-xs text-gray-400 mt-1">
          <n-icon size="13"><information-circle-outline /></n-icon>
          内置模型免密钥直接选；外部服务填地址与 Key 后可「拉取模型」。留空字段不覆盖，环境变量兜底
        </div>
        <div v-if="aiFetchResult" class="mt-2 text-xs" :class="aiFetchResult.ok ? 'text-green-500' : 'text-amber-500'">
          {{ aiFetchResult.ok ? '✓' : '!' }} {{ aiFetchResult.message }}
        </div>
        <div v-if="aiDirty" class="text-xs text-amber-500 mt-2">
          有未保存的修改：测试连接验证的是当前已生效的配置
        </div>
        <div v-if="aiTestResult" class="mt-2 text-xs" :class="aiTestResult.ok ? 'text-green-500' : 'text-red-500'">
          {{ aiTestResult.ok ? '✓' : '✕' }} {{ aiTestResult.message }}
        </div>
      </n-card>

      <!-- 功能开关 -->
      <n-card>
        <template #header>
          <div class="flex items-center gap-2">
            <n-icon size="18" class="setting-icon--toggle"><toggle-outline /></n-icon>
            <span class="font-semibold">功能开关</span>
          </div>
        </template>
        <n-form label-placement="left" label-width="110" size="small">
          <n-form-item label="开放注册">
            <n-switch v-model:value="config.enableRegistration" />
            <span class="ml-3 text-xs text-gray-400">控制 /api/auth/register</span>
          </n-form-item>
          <n-form-item label="AI 智能问答">
            <n-switch v-model:value="config.enableAiChat" />
            <span class="ml-3 text-xs text-gray-400">控制 /api/ai/chat</span>
          </n-form-item>
          <n-form-item label="AI 风险预警">
            <n-switch v-model:value="config.enableRiskWarning" />
            <span class="ml-3 text-xs text-gray-400">控制 /api/ai/risk-warning</span>
          </n-form-item>
        </n-form>
      </n-card>

      <!-- 安全设置 -->
      <n-card>
        <template #header>
          <div class="flex items-center gap-2">
            <n-icon size="18" class="setting-icon--security"><shield-checkmark-outline /></n-icon>
            <span class="font-semibold">安全设置</span>
          </div>
        </template>
        <n-form label-placement="left" label-width="130" size="small">
          <n-form-item label="会话超时(秒)">
            <n-input-number v-model:value="config.sessionTimeout" :min="60" :max="86400" />
          </n-form-item>
          <n-form-item label="上传上限(MB)">
            <n-input-number v-model:value="config.maxUploadSize" :min="1" :max="1024" />
          </n-form-item>
        </n-form>
        <div class="flex items-center gap-1 text-xs text-gray-400 mt-1">
          <n-icon size="13"><information-circle-outline /></n-icon>
          超时作用于新登录；已在登录状态的用户不受影响
        </div>
      </n-card>

      <!-- 考试与排名（跨整行，独立保存） -->
      <n-card class="lg:col-span-2">
        <template #header>
          <div class="flex items-center justify-between flex-wrap gap-2">
            <div class="flex items-center gap-2">
              <n-icon size="18" class="setting-icon--exam"><stats-chart-outline /></n-icon>
              <span class="font-semibold">考试与排名</span>
              <n-tag size="small" type="warning" :bordered="false">独立保存</n-tag>
            </div>
            <n-button size="small" type="primary" secondary :loading="savingRank" @click="saveRankSettings">保存排名策略</n-button>
          </div>
        </template>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-sm">全局公开排名</span>
              <n-switch size="small"
                :value="examSettings.publishRank === 1"
                @update:value="(v: boolean) => examSettings.publishRank = v ? 1 : 0" />
            </div>
            <div class="text-xs text-gray-400">关闭时教师可见排名、学生仅见等第；单场考试可覆盖</div>
          </div>
          <div>
            <div class="text-sm mb-1">排名口径</div>
            <n-select size="small" v-model:value="examSettings.rankMode" :options="rankModeOptions" />
          </div>
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-sm">学生端等第代替排名</span>
              <n-switch size="small"
                :value="examSettings.useLevelInsteadOfRank === 1"
                @update:value="(v: boolean) => examSettings.useLevelInsteadOfRank = v ? 1 : 0" />
            </div>
            <div class="text-xs text-gray-400">开启后学生端只展示等第，不展示名次</div>
          </div>
        </div>
      </n-card>
    </div>
  </div>
</template>
