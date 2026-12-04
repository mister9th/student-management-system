<script setup lang="ts">
/**
 * 年级管理模态框：在班级管理页内直接配置 12 个年级显示名，不离开当前页面。
 * 与独立页 /system/grade-dictionary 共用同一后端端点，保存后全站年级展示立即生效。
 */
import { ref, watch } from 'vue'
import { NAlert, NButton, NCard, NForm, NFormItem, NInput, NModal, useMessage } from 'naive-ui'
import request from '@/utils/request'
import { GRADE_NAMES, loadGradeDictionary, resetGradeNamesInMemory } from '@/utils/k12'

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ (e: 'update:show', value: boolean): void }>()

const message = useMessage()
const STAGE_GROUPS = [
  { label: '小学', grades: [1, 2, 3, 4, 5, 6], color: '#2080F0' },
  { label: '初中', grades: [7, 8, 9], color: '#18A058' },
  { label: '高中', grades: [10, 11, 12], color: '#F0A020' },
]
const defaults = ref<Record<number, string>>({})
const form = ref<Record<number, string>>({ ...GRADE_NAMES })
const saving = ref(false)
const loading = ref(false)
const close = () => emit('update:show', false)

// 每次打开都重新读取，保证看到的是最新配置
watch(() => props.show, (v) => { if (v) loadConfig() })

const loadConfig = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/system/grade-dictionary')
    defaults.value = { ...(res.defaults || {}) }
    const names = { ...(res.names || {}) }
    form.value = Object.fromEntries(Object.entries(names).map(([k, v]) => [Number(k), String(v)]))
  } catch (e: any) { message.error(e?.message || '读取年级配置失败') }
  finally { loading.value = false }
}

const save = async () => {
  const names: Record<number, string> = {}
  for (const g of Object.keys(form.value)) {
    const v = String(form.value[Number(g)] || '').trim()
    if (!v) { message.error(`年级 ${g} 的名称不能为空`); return }
    names[Number(g)] = v
  }
  saving.value = true
  try {
    await request.put('/system/grade-dictionary', { names })
    await loadGradeDictionary((url) => request.get(url))
    message.success('年级名称已保存，全站显示已同步')
    close()
  } catch (e: any) { message.error(e?.message || '保存失败') }
  finally { saving.value = false }
}

const restore = async () => {
  saving.value = true
  try {
    await request.put('/system/grade-dictionary', { reset: true })
    resetGradeNamesInMemory()
    form.value = { ...GRADE_NAMES }
    message.success('已恢复默认年级名称')
  } catch (e: any) { message.error(e?.message || '恢复默认失败') }
  finally { saving.value = false }
}
</script>

<template>
  <n-modal :show="show" preset="card" title="年级管理" style="width: 860px; max-width: 95vw"
    :mask-closable="!saving" @update:show="close">
    <div class="flex flex-col gap-4">
      <n-alert type="info" :bordered="false">
        年级编号（1-12）固定不变，只改显示名称。保存后全站年级下拉、列表、AI 评语、通知范围描述同步生效。
      </n-alert>
      <div class="grid grid-cols-3 gap-4">
        <n-card v-for="group in STAGE_GROUPS" :key="group.label" :title="group.label" size="small">
          <template #header-extra>
            <span class="text-xs" :style="{ color: group.color }">{{ group.grades.length }} 个年级</span>
          </template>
          <n-form label-placement="left" label-width="66">
            <n-form-item v-for="g in group.grades" :key="g" :label="`${g} 年级`">
              <n-input v-model:value="form[g]" :placeholder="defaults[g] || String(g)" />
            </n-form-item>
          </n-form>
        </n-card>
      </div>
    </div>
    <template #footer>
      <div class="flex justify-end gap-3">
        <n-button :disabled="saving" @click="close">关闭</n-button>
        <n-button :disabled="saving" :loading="loading" @click="loadConfig">重新读取</n-button>
        <n-button :disabled="saving" :loading="saving" @click="restore">恢复默认</n-button>
        <n-button type="success" :disabled="loading" :loading="saving" @click="save">保存配置</n-button>
      </div>
    </template>
  </n-modal>
</template>
