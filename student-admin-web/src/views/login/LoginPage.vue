<script setup lang="ts">
/**
 * 登录页 v2（B 方案：数据即主角）
 * 静态深底 + 成绩分布条纹理做首屏主角；去掉流动渐变/粒子/发光/3D 倾斜。
 * 文案用用户视角，不写技术架构、不绑定具体模型。
 */
import { ref, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/store/auth'
import { useConfigStore } from '@/store/config'
import { useMessage } from 'naive-ui'
import type { FormInst, FormRules } from 'naive-ui'
import { NIcon } from 'naive-ui'
import {
  SchoolSharp, AnalyticsOutline, ChatbubblesOutline,
  AlertCircleOutline, DocumentTextOutline, PersonOutline, LockClosedOutline,
} from '@vicons/ionicons5'
import './login.tokens.css'

const router = useRouter()
const authStore = useAuthStore()
const configStore = useConfigStore()
const message = useMessage()
const loading = ref(false)
const formRef = ref<FormInst | null>(null)

const form = reactive({ username: '', password: '' })

const rules: FormRules = {
  username: { required: true, message: '请输入用户名', trigger: ['input', 'blur'] },
  password: [
    { required: true, message: '请输入密码', trigger: ['input', 'blur'] },
    { min: 6, max: 30, message: '密码长度 6-30 位', trigger: ['input', 'blur'] },
  ],
}

const handleLogin = () => {
  formRef.value?.validate(async (errors) => {
    if (errors) return
    loading.value = true
    try {
      await authStore.doLogin({ username: form.username, password: form.password })
      message.success('登录成功')
      router.push('/dashboard')
    } catch (e: any) {
      message.error(e.message || '登录失败')
    } finally {
      loading.value = false
    }
  })
}
</script>

<template>
  <div class="h-screen flex items-center login-bg login-page relative overflow-hidden">
    <!-- 静态网格纹理（无粒子、无流动渐变） -->
    <div class="login-grid" />

    <!-- 左侧：品牌与能力概览（小屏隐藏） -->
    <div class="hidden lg:flex flex-1 items-center justify-center relative" style="z-index:2">
      <div class="text-white text-center px-12 max-w-xl">
        <div class="mb-5">
          <n-icon size="56" class="hero-icon"><school-sharp /></n-icon>
        </div>
        <h2 class="text-4xl font-bold mb-3 hero-title">看清每一档，教好每一个人</h2>
        <p class="text-lg hero-sub">K12 德育与成绩管理平台</p>
        <p class="text-sm hero-desc mt-2">学生档案 · 学业分析 · 风险预警</p>

        <!-- 四档等第色带：把 K12"分档"概念做成首屏主角 -->
        <div class="grade-bands" aria-label="学业等第：优秀、良好、合格、待提高">
          <div class="grade-band excellent"><span class="band-label">优秀</span><span class="band-bar" /></div>
          <div class="grade-band good"><span class="band-label">良好</span><span class="band-bar" /></div>
          <div class="grade-band pass"><span class="band-label">合格</span><span class="band-bar" /></div>
          <div class="grade-band risk"><span class="band-label">待提高</span><span class="band-bar" /></div>
        </div>

        <div class="mt-8 grid grid-cols-2 gap-4 text-left">
          <div class="feature-card rounded-lg p-3">
            <n-icon size="24" class="ico-info mb-1"><analytics-outline /></n-icon>
            <div class="font-semibold text-sm">智能分析</div>
            <div class="text-xs hero-desc mt-1">成绩预测与学习分析</div>
          </div>
          <div class="feature-card rounded-lg p-3">
            <n-icon size="24" class="ico-info mb-1"><chatbubbles-outline /></n-icon>
            <div class="font-semibold text-sm">智能问答</div>
            <div class="text-xs hero-desc mt-1">校园知识 AI 助手</div>
          </div>
          <div class="feature-card rounded-lg p-3">
            <n-icon size="24" class="ico-danger mb-1"><alert-circle-outline /></n-icon>
            <div class="font-semibold text-sm">风险预警</div>
            <div class="text-xs hero-desc mt-1">挂科风险检测</div>
          </div>
          <div class="feature-card rounded-lg p-3">
            <n-icon size="24" class="ico-success mb-1"><document-text-outline /></n-icon>
            <div class="font-semibold text-sm">自动评语</div>
            <div class="text-xs hero-desc mt-1">生成班主任评语</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 右侧：登录表单 -->
    <div class="flex-1 flex items-center justify-center relative" style="z-index:2">
      <div class="max-w-md w-full px-8">
        <div class="text-center mb-7">
          <h1 class="text-3xl font-bold mb-2 hero-title">{{ configStore.siteName }}</h1>
          <p class="hero-sub">登录工作台</p>
        </div>

        <n-card :bordered="false" class="form-card rounded-2xl">
          <n-form ref="formRef" :model="form" :rules="rules" label-placement="top" label-width="auto">
            <n-form-item label="用户名" path="username">
              <n-input v-model:value="form.username" placeholder="请输入用户名" size="large">
                <template #prefix><n-icon><person-outline /></n-icon></template>
              </n-input>
            </n-form-item>
            <n-form-item label="密码" path="password">
              <n-input v-model:value="form.password" type="password" show-password-on="click"
                placeholder="请输入密码" size="large">
                <template #prefix><n-icon><lock-closed-outline /></n-icon></template>
              </n-input>
            </n-form-item>
            <n-form-item>
              <n-button type="success" block size="large" :loading="loading" @click="handleLogin" class="rounded-xl">
                登 录
              </n-button>
            </n-form-item>
          </n-form>
        </n-card>
      </div>
    </div>
  </div>
</template>

<style scoped>
:deep(.n-card__content) {
  padding: 24px !important;
}
:deep(.n-form-item-label__text) {
  color: var(--login-text-muted);
}
</style>
