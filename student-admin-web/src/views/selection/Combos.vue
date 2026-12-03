<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NTag, NSelect, useMessage,
} from 'naive-ui'
import { RefreshOutline, SchoolOutline, FlashOutline } from '@vicons/ionicons5'
import type { DataTableColumns } from 'naive-ui'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { semesterOptions, GRADE_NAMES } from '@/utils/k12'
import { ALL_COMBOS, COMBO_OPTIONS, getCombos, getWalkingClasses } from '@/api/selection'
import type { CombosResultVO } from '@/types/api'

interface ComboRow { combo: string; count: number }

const authStore = useAuthStore()
const message = useMessage()

const semesterOpts = semesterOptions()
const gradeOpts = [10, 11, 12].map((g) => ({ label: GRADE_NAMES[g], value: g }))
const grade = ref<number | null>(10)
const semester = ref<string>(semesterOpts[0]?.value || '')

const result = ref<CombosResultVO>({ combos: [] })
const walking = ref<any[]>([])
const loading = ref(false)
const creating = ref(false)
const selectedCombo = ref<string>('')

const rows = computed<ComboRow[]>(() => {
  const raw: any = result.value || {}
  const list: any[] = raw.combos || raw.list || raw.distribution || []
  // 后端已按科目配置动态生成全部组合；仅在其为空时回退到默认字典
  if (!list.length) return ALL_COMBOS.map((c) => ({ combo: c, count: 0 }))
  return list.map((x) => ({ combo: String(x.combo || ''), count: Number(x.count || 0) }))
})
const maxCount = computed(() => Math.max(1, ...rows.value.map((r) => r.count)))
const totalStudents = computed(() => Number(result.value?.totalStudents || 0))
const submittedCount = computed(() => {
  const raw: any = result.value || {}
  if (raw.submittedCount !== undefined && raw.submittedCount !== null) return Number(raw.submittedCount)
  return rows.value.reduce((sum, r) => sum + r.count, 0)
})
const coverage = computed(() => {
  const raw: any = result.value || {}
  if (raw.coverageRate !== undefined && raw.coverageRate !== null) {
    const n = Number(raw.coverageRate)
    return Math.round(n <= 1 ? n * 100 : n)
  }
  if (raw.coverage !== undefined && raw.coverage !== null) {
    const n = Number(raw.coverage)
    return Math.round(n <= 1 ? n * 100 : n)
  }
  return totalStudents.value ? Math.round((submittedCount.value / totalStudents.value) * 100) : 0
})

const comboColumns = computed<DataTableColumns<ComboRow>>(() => [
  {
    title: '选科组合', key: 'combo', width: 110,
    render: (row) => h(NTag, { size: 'small', type: 'primary', bordered: false }, { default: () => row.combo }),
  },
  { title: '人数', key: 'count', width: 80 },
  {
    title: '人数分布', key: 'bar',
    render: (row) => h('div', {
      style: {
        width: '100%', height: '14px', borderRadius: '4px', background: '#eef2ff', overflow: 'hidden',
      },
    }, [
      h('div', {
        style: {
          width: `${Math.round((row.count / maxCount.value) * 100)}%`,
          height: '100%', borderRadius: '4px', background: '#2080f0',
        },
      }),
    ]),
  },
])

const walkingColumns: DataTableColumns<any> = [
  { title: '班级名称', key: 'className', ellipsis: true },
  {
    title: '选科组合', key: 'subjectCombo', width: 110,
    render: (row) => h(NTag, { size: 'small', type: 'info', bordered: false },
      { default: () => row.subjectCombo || '-' }),
  },
  { title: '年级', key: 'grade', width: 90, render: (row) => GRADE_NAMES[row.grade] || row.grade || '-' },
  // 走班班人数由后端按组合实时聚合为 comboCount（class 文档 studentCount 新建时为 0）
  { title: '人数', key: 'comboCount', width: 70, render: (row) => row.comboCount ?? row.studentCount ?? 0 },
]

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await getCombos({ grade: grade.value ?? undefined, semester: semester.value })
    result.value = res || { combos: [] }
    if (!selectedCombo.value) {
      const top = [...rows.value].sort((a, b) => b.count - a.count)[0]
      selectedCombo.value = top?.combo || rows.value[0]?.combo || ''
    }
  } catch (e: any) {
    message.error(e.message)
    result.value = { combos: [] }
  } finally {
    loading.value = false
  }
}

const loadWalking = async () => {
  try {
    const res: any = await getWalkingClasses({ grade: grade.value ?? undefined, semester: semester.value })
    walking.value = Array.isArray(res) ? res : (res?.records || res?.list || [])
  } catch (_) { walking.value = [] }
}

const refreshAll = async () => {
  await Promise.all([loadData(), loadWalking()])
}

const createWalkingClass = async () => {
  if (!selectedCombo.value) { message.warning('请选择要建班的选科组合'); return }
  if (!grade.value) { message.warning('请选择年级'); return }
  creating.value = true
  try {
    const className = `${GRADE_NAMES[grade.value] || grade.value}走班-${selectedCombo.value}`
    await request.post('/class', {
      className,
      stage: 3,
      grade: grade.value,
      maxStudent: 50,
      status: 1,
      isWalking: 1,
      subjectCombo: selectedCombo.value,
    })
    message.success(`已创建走班班：${className}`)
    await Promise.all([loadData(), loadWalking()])
  } catch (e: any) { message.error(e.message) } finally { creating.value = false }
}

onMounted(async () => {
  await Promise.all([loadData(), loadWalking()])
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><school-outline /></n-icon>
          <div>
            <h3 class="text-lg font-semibold">选科组合统计</h3>
            <p class="text-xs text-gray-400 mt-0.5">按已提交的选科意愿实时聚合，覆盖率 = 已填人数 / 年级总人数</p>
          </div>
        </div>
        <n-space>
          <n-select v-model:value="grade" :options="gradeOpts" placeholder="年级" clearable style="width: 100px" />
          <n-select v-model:value="semester" :options="semesterOpts" placeholder="学期" style="width: 180px" />
          <n-button @click="refreshAll">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>

      <div class="flex items-center gap-8 mb-4 flex-wrap">
        <div>
          <div class="text-xs text-gray-400">年级总人数</div>
          <div class="text-2xl font-bold">{{ totalStudents }}</div>
        </div>
        <div>
          <div class="text-xs text-gray-400">已填意愿</div>
          <div class="text-2xl font-bold text-blue-500">{{ submittedCount }}</div>
        </div>
        <div>
          <div class="text-xs text-gray-400">覆盖率</div>
          <div class="text-2xl font-bold" :class="coverage >= 90 ? 'text-green-500' : 'text-orange-500'">
            {{ coverage }}%
          </div>
        </div>
      </div>

      <n-data-table
        :columns="comboColumns"
        :data="rows"
        :loading="loading"
        :bordered="false"
        :single-line="false"
        :pagination="false"
      />

      <div class="flex items-center gap-3 mt-5 pt-4 border-t border-gray-200 dark:border-gray-700 flex-wrap">
        <span class="text-sm font-semibold">一键建走班班：</span>
        <n-select v-model:value="selectedCombo" :options="COMBO_OPTIONS" filterable
          placeholder="选择选科组合" style="width: 160px" />
        <n-button v-if="authStore.hasPermission('class:add')" type="primary" :loading="creating"
          @click="createWalkingClass">
          <template #icon><n-icon><flash-outline /></n-icon></template>
          一键建走班班
        </n-button>
      </div>
    </n-card>

    <n-card class="mt-4" title="已建走班班">
      <n-data-table
        :columns="walkingColumns"
        :data="walking"
        :bordered="false"
        :single-line="false"
        :pagination="{ pageSize: 10 }"
      />
    </n-card>
  </div>
</template>
