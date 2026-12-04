<script setup lang="ts">
/** 年级字典管理：12 个年级显示名可配置，保存后全局年级展示/下拉/AI评语同步生效 */
import { ref, onMounted } from 'vue'
import { NAlert, NButton, NCard, NForm, NFormItem, NInput, useMessage } from 'naive-ui'
import request from '@/utils/request'
import { GRADE_NAMES, loadGradeDictionary, resetGradeNamesInMemory } from '@/utils/k12'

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

const loadConfig = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/system/grade-dictionary')
    defaults.value = { ...(res.defaults || {}) }
    const names = { ...(res.names || {}) }
    form.value = Object.fromEntries(Object.entries(names).map(([k, v]) => [Number(k), String(v)]))
  } catch (e: any) { message.error(e?.message || '读取年级字典失败') }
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
    // 同步内存字典：无需刷新，全站年级展示立即生效
    await loadGradeDictionary((url) => request.get(url))
    message.success('年级名称已保存，全站显示已同步')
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

onMounted(loadConfig)
</script>

<template>
  <div>
    <div class="mb-5">
      <h2 class="text-2xl font-bold">年级字典</h2>
      <p class="text-gray-500 mt-1">配置 12 个年级的显示名称。保存后全站年级下拉、列表、AI 评语、通知范围描述同步生效。</p>
    </div>

    <n-alert type="info" :bordered="false" class="mb-5">
      年级编号（1-12）固定不变，这里只改显示名称。例如把「高一」改成「高中一年级」后，所有页面的年级展示都会随之更新。
    </n-alert>

    <div class="grid grid-cols-3 gap-5">
      <n-card v-for="group in STAGE_GROUPS" :key="group.label" :title="group.label">
        <template #header-extra>
          <span class="text-xs" :style="{ color: group.color }">{{ group.grades.length }} 个年级</span>
        </template>
        <n-form label-placement="left" label-width="70">
          <n-form-item v-for="g in group.grades" :key="g" :label="`${g} 年级`">
            <n-input v-model:value="form[g]" :placeholder="defaults[g] || String(g)" />
          </n-form-item>
        </n-form>
      </n-card>
    </div>

    <div class="flex justify-end gap-3 mt-6">
      <n-button :loading="loading" @click="loadConfig">重新读取</n-button>
      <n-button :loading="saving" @click="restore">恢复默认</n-button>
      <n-button type="success" :loading="saving" @click="save">保存配置</n-button>
    </div>
  </div>
</template>
