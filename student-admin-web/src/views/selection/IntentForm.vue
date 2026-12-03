<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NButton, NIcon, NSpace, NTag, NSelect, NRadioGroup, NRadioButton,
  NCheckboxGroup, NCheckbox, NForm, NFormItem, NAlert, useMessage,
} from 'naive-ui'
import { CheckmarkCircleOutline, RefreshOutline, SparklesOutline } from '@vicons/ionicons5'
import { useAuthStore } from '@/store/auth'
import { semesterOptions } from '@/utils/k12'
import {
  PRIMARY_OPTIONS, SECONDARY_OPTIONS, comboOfWith, categoryNamesOf, fetchSubjectCategories,
  getIntent, submitIntent, withdrawIntent,
} from '@/api/selection'
import type { IntentVO } from '@/types/api'

const authStore = useAuthStore()
const message = useMessage()

const semesterOpts = semesterOptions()
const semester = ref<string>(semesterOpts[0]?.value || '')
const primary = ref<string>('')
const secondary = ref<string[]>([])
const current = ref<IntentVO | null>(null)
const loading = ref(false)
const submitting = ref(false)

const primaryOptions = ref<string[]>([...PRIMARY_OPTIONS])
const secondaryOptions = ref<string[]>([...SECONDARY_OPTIONS])
const comboPreview = computed(() => comboOfWith(primary.value, secondary.value, secondaryOptions.value))

/** 科目分类由管理员在科目字典里配置；科目改名 / 新增后这里自动同步 */
const loadCategories = async () => {
  try {
    const cfg = await fetchSubjectCategories()
    const p = categoryNamesOf(cfg, 'primarySubjectIds')
    const s = categoryNamesOf(cfg, 'secondarySubjectIds')
    if (p.length) primaryOptions.value = p
    if (s.length) secondaryOptions.value = s
  } catch { /* 配置读取失败时沿用默认科目 */ }
}

const submitted = computed(() => current.value?.status === 1 && current.value?.semester === semester.value)

const onSecondaryChange = (values: (string | number)[]) => {
  const picked = values.map((v) => String(v))
  if (picked.length > 2) {
    message.warning('选考科目只能选 2 科')
    secondary.value = picked.slice(0, 2)
  } else {
    secondary.value = picked
  }
}

const applyIntent = (intent: IntentVO | null) => {
  current.value = intent
  primary.value = intent?.primary || ''
  secondary.value = intent?.secondary ? [...intent.secondary] : []
  if (intent?.semester) semester.value = intent.semester
}

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await getIntent({ semester: semester.value })
    const list: IntentVO[] = Array.isArray(res) ? res : (res?.records || res?.list || (res ? [res] : []))
    // 服务端学生端强制本人；取本学期已提交的那条
    const hit = list.find((x) => x.status === 1 && x.semester === semester.value)
      || list.find((x) => x.semester === semester.value)
      || list[0]
      || null
    applyIntent(hit)
  } catch (e: any) {
    message.error(e.message)
    applyIntent(null)
  } finally {
    loading.value = false
  }
}

const doSubmit = async () => {
  if (!primary.value) { message.warning(`请首选「${primaryOptions.value.join('」或「')}」`); return }
  if (secondary.value.length !== 2) { message.warning(`请从${secondaryOptions.value.join('/')}中选择 2 科`); return }
  submitting.value = true
  try {
    await submitIntent({ primary: primary.value, secondary: secondary.value, semester: semester.value })
    message.success(`选科意愿已提交：${comboPreview.value}`)
    await loadData()
  } catch (e: any) { message.error(e.message) } finally { submitting.value = false }
}

const doWithdraw = async () => {
  try {
    await withdrawIntent(semester.value)
    message.success('已撤回选科意愿')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

onMounted(() => { loadData(); loadCategories() })
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><sparkles-outline /></n-icon>
          <div>
            <h3 class="text-lg font-semibold">选科意愿</h3>
            <p class="text-xs text-gray-400 mt-0.5">3+1+2 选科：{{ primaryOptions.join('/') }}二选一，{{ secondaryOptions.join('/') }}四选二</p>
          </div>
        </div>
        <n-space>
          <n-select v-model:value="semester" :options="semesterOpts" placeholder="学期" style="width: 180px"
            @update:value="loadData" />
          <n-button @click="loadData">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>

      <n-alert v-if="submitted" type="success" :show-icon="false" class="mb-4">
        本学期已提交选科意愿：{{ current?.combo }}（{{ current?.primary }} + {{ (current?.secondary || []).join('、') }}），
        提交时间 {{ current?.createTime || '-' }}。可修改后重新提交，或撤回。
      </n-alert>
      <n-alert v-else type="info" :show-icon="false" class="mb-4">
        请填写并提交本学期选科意愿；组合用于走班分班与赋分统计，提交后可随时修改。
      </n-alert>

      <n-form label-placement="top" class="max-w-3xl">
        <n-form-item label="首选科目（2 选 1）">
          <n-radio-group v-model:value="primary">
            <n-space :size="12">
              <n-radio-button v-for="p in primaryOptions" :key="p" :value="p">
                {{ p }}
              </n-radio-button>
            </n-space>
          </n-radio-group>
        </n-form-item>

        <n-form-item label="再选科目（4 选 2）">
          <n-checkbox-group :value="secondary" @update:value="onSecondaryChange">
            <n-space :size="12">
              <n-checkbox v-for="s in secondaryOptions" :key="s" :value="s">
                {{ s }}
              </n-checkbox>
            </n-space>
          </n-checkbox-group>
        </n-form-item>

        <n-form-item label="组合预览">
          <n-space align="center">
            <n-tag v-if="comboPreview" type="primary" size="large" round :bordered="false">
              {{ comboPreview }}
            </n-tag>
            <span v-else class="text-sm text-gray-400">请先完成首选与再选科目</span>
            <span v-if="comboPreview" class="text-sm text-gray-500">
              {{ primary }} + {{ secondary.join('、') }}
            </span>
          </n-space>
        </n-form-item>
      </n-form>

      <n-space class="mt-2">
        <n-button v-if="authStore.hasPermission('selection:add')" type="primary" :loading="submitting"
          @click="doSubmit">
          <template #icon><n-icon><checkmark-circle-outline /></n-icon></template>
          {{ submitted ? '修改并提交' : '提交选科意愿' }}
        </n-button>
        <n-button v-if="submitted && authStore.hasPermission('selection:edit')" type="error" ghost
          @click="doWithdraw">
          撤回意愿
        </n-button>
      </n-space>
    </n-card>
  </div>
</template>
