<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import {
  NCard, NButton, NIcon, NSpace, NSelect, NInput, NInputNumber, NModal, NForm, NFormItem,
  NPopconfirm, NTag, NSpin, NEmpty, useMessage,
} from 'naive-ui'
import {
  CalendarOutline, RefreshOutline, AddOutline, SaveOutline,
  PencilOutline, TrashOutline, CheckmarkOutline, CloseOutline, AlertOutline, SettingsOutline,
} from '@vicons/ionicons5'
import { useAuthStore } from '@/store/auth'
import request from '@/utils/request'
import { semesterOptions } from '@/utils/k12'
import { COMBO_OPTIONS } from '@/api/selection'
import {
  getTimetablePage, getTimetable, createTimetable, publishTimetable,
  deleteTimetable, saveTimetableSlots, getTimetableConflicts,
  getTimetableSettings, saveTimetableSettings,
} from '@/api/timetable'
import type { TimetableVO, SlotVO, ConflictVO, TimetableSettingsVO } from '@/types/api'

const authStore = useAuthStore()
const message = useMessage()

// 学生只读本班课表（服务端强制过滤 classId）；教师/管理员可编排
const isStudent = computed(() => authStore.roles.includes('ROLE_STUDENT'))
const canEdit = computed(() => authStore.hasPermission('timetable:edit') && !isStudent.value)

const semesterOpts = semesterOptions()
const semester = ref<string>(semesterOpts[0]?.value || '')
const classId = ref<number | null>(null)
const tableType = ref<string>('行政')
const typeOptions = [
  { label: '行政班', value: '行政' },
  { label: '走班', value: '走班' },
]
const classOptions = ref<{ label: string; value: number }[]>([])
const subjectOptions = ref<{ label: string; value: number }[]>([])
// allTeacherOptions 是全量兜底；teacherOptions 是当前编辑格子（班级+科目）可用的任课教师
const allTeacherOptions = ref<{ label: string; value: number }[]>([])
const teacherOptions = ref<{ label: string; value: number }[]>([])
const teacherLoading = ref(false)
const teacherFiltered = computed(() =>
  teacherOptions.value.length > 0 && teacherOptions.value.length < allTeacherOptions.value.length)
const teacherNameOf = (id: number | null): string =>
  allTeacherOptions.value.find((o) => o.value === id)?.label
  || teacherOptions.value.find((o) => o.value === id)?.label
  || ''

// 课表网格规模：全局默认 + 单表覆盖；天数 3-7，节数 4-12
const DEFAULT_DAYS = 5
const DEFAULT_PERIODS = 8
const DAY_LABELS: Record<number, string> = {
  1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 7: '周日',
}
const buildDays = (n: number): { v: number; label: string }[] =>
  Array.from({ length: n }, (_, i) => ({ v: i + 1, label: DAY_LABELS[i + 1] || `第${i + 1}天` }))
const buildPeriods = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1)
const days = ref<{ v: number; label: string }[]>(buildDays(DEFAULT_DAYS))
const periods = ref<number[]>(buildPeriods(DEFAULT_PERIODS))
// ≤5 显示周一至周五；6/7 显示周六/周日（dayLabel 供冲突文案复用）
const dayText = (d: number): string => days.value.find((x) => x.v === d)?.label.replace('周', '') || String(d)

const table = ref<TimetableVO | null>(null)
const slots = ref<SlotVO[]>([])
const loading = ref(false)
const saving = ref(false)
const publishing = ref(false)

// 冲突高亮（按 day-period 键）
const conflictList = ref<ConflictVO[]>([])
const conflictKeys = ref<Set<string>>(new Set())
const isConflict = (d: number, p: number) => conflictKeys.value.has(`${d}-${p}`)

const slotMap = computed(() => {
  const m = new Map<string, SlotVO>()
  slots.value.forEach((s) => m.set(`${s.day}-${s.period}`, s))
  return m
})
const cellOf = (d: number, p: number) => slotMap.value.get(`${d}-${p}`) || null

// ---- 字段归一化：兼容后端 slots/list/records 与单对象包裹 ----
const normalizeSlots = (raw: any): SlotVO[] => {
  const list = Array.isArray(raw) ? raw : (raw?.slots || raw?.list || raw?.records || [])
  return (Array.isArray(list) ? list : []).map((s: any) => ({
    id: s.id,
    tableId: s.tableId,
    day: Number(s.day),
    period: Number(s.period),
    subjectId: s.subjectId ?? null,
    subjectName: s.subjectName || '',
    teacherId: s.teacherId ?? null,
    teacherName: s.teacherName || '',
    classroom: s.classroom || '',
    createTime: s.createTime,
    updateTime: s.updateTime,
  } as SlotVO)).filter((s: SlotVO) =>
    s.day >= 1 && s.day <= days.value.length && s.period >= 1 && s.period <= periods.value.length)
}

const normalizeConflicts = (raw: any): ConflictVO[] => {
  const list = Array.isArray(raw)
    ? raw
    : (raw?.conflicts || raw?.list || raw?.data?.conflicts || [])
  return (Array.isArray(list) ? list : [])
    .filter((c: any) => c && Number(c.day) && Number(c.period))
    .map((c: any) => ({
      type: String(c.type || 'conflict'),
      slotA: c.slotA ?? null,
      slotB: c.slotB ?? null,
      day: Number(c.day),
      period: Number(c.period),
      message: c.message,
    } as ConflictVO))
}

// request 拦截器：HTTP 400 走 error 分支保留 response.data；code=400 走 Error(message)
const payloadOfError = (e: any): any => e?.response?.data ?? e?.data ?? e ?? {}
const conflictsOfError = (e: any): ConflictVO[] => normalizeConflicts(payloadOfError(e))
const messageOfError = (e: any): string =>
  payloadOfError(e)?.message || e?.message || '操作失败'

const CONFLICT_LABEL: Record<string, string> = {
  teacher: '教师冲突',
  classroom: '教室冲突',
  class: '班级冲突',
}
const describeConflicts = (list: ConflictVO[]): string => {
  const all = list.map((c) =>
    `${CONFLICT_LABEL[c.type] || c.type}（周${dayText(c.day)}第${c.period}节）`)
  return all.slice(0, 3).join('；') + (all.length > 3 ? ` 等 ${all.length} 处` : '')
}

// ---- 课表全局设置（管理员/教师可改全局默认） ----
const globalSettings = ref<TimetableSettingsVO | null>(null)
const showSettings = ref(false)
const settingsForm = ref<{ days: number; periods: number }>({ days: DEFAULT_DAYS, periods: DEFAULT_PERIODS })

const applyGridSettings = (s?: { days?: number; periods?: number } | null) => {
  const d = Math.min(7, Math.max(3, Number(s?.days) || DEFAULT_DAYS))
  const p = Math.min(12, Math.max(4, Number(s?.periods) || DEFAULT_PERIODS))
  days.value = buildDays(d)
  periods.value = buildPeriods(p)
}

const loadSettings = async () => {
  try {
    const res: any = await getTimetableSettings()
    globalSettings.value = res || null
  } catch (_) { globalSettings.value = null }
  applyGridSettings(globalSettings.value)
}

const openSettings = () => {
  settingsForm.value = { days: days.value.length, periods: periods.value.length }
  showSettings.value = true
}

const handleSaveSettings = async () => {
  const d = Number(settingsForm.value.days)
  const p = Number(settingsForm.value.periods)
  if (d < 3 || d > 7 || p < 4 || p > 12) { message.warning('天数需 3-7，节数需 4-12'); return }
  try {
    await saveTimetableSettings({ days: d, periods: p })
    globalSettings.value = { days: d, periods: p }
    applyGridSettings(globalSettings.value)
    showSettings.value = false
    message.success('课表全局设置已保存')
    await loadTable()
  } catch (e: any) {
    message.error(e?.message || '保存课表设置失败')
  }
}

const loadOptions = async () => {
  try {
    const res: any = await request.get('/class/page', { params: { page: 1, pageSize: 999 } })
    classOptions.value = (res?.records || []).map((c: any) => ({ label: c.className, value: c.id }))
    if (!isStudent.value && classId.value == null && classOptions.value.length) {
      classId.value = classOptions.value[0].value
    }
  } catch (_) { /* 学生无班级列表权限时忽略，服务端会强制本班 */ }
  try {
    const res: any = await request.get('/course/list')
    subjectOptions.value = (Array.isArray(res) ? res : []).map((c: any) => ({ label: c.courseName, value: c.id }))
  } catch (_) { /* 下拉为空不阻断主流程 */ }
  try {
    const res: any = await request.get('/user/teacher/page', { params: { page: 1, pageSize: 999 } })
    allTeacherOptions.value = (res?.records || []).map((t: any) => ({
      label: t.realName || t.name || t.username || `#${t.id}`, value: t.id,
    }))
    teacherOptions.value = [...allTeacherOptions.value]
  } catch (_) { /* 下拉为空不阻断主流程 */ }
}

// 编辑格子时按「当前班级 + 当前科目」拉取授课关系中的任课教师；
// 未配置授课关系（演示数据常见）时回退全量，避免下拉为空导致无法编排。
let teacherReqSeq = 0
let lastTeacherKey = ''
const loadTeachersForCell = async (
  subjectId: number | null,
  keepTeacherId?: number | null,
  force = false,
) => {
  const key = `${subjectId || 0}|${classId.value || 0}|${keepTeacherId || 0}`
  if (!force && key === lastTeacherKey) return
  lastTeacherKey = key
  const seq = ++teacherReqSeq
  if (!subjectId || classId.value == null) {
    teacherOptions.value = [...allTeacherOptions.value]
    teacherLoading.value = false
    return
  }
  teacherLoading.value = true
  try {
    const res: any = await request.get('/teaching/list', {
      params: { subjectId, classId: classId.value },
    })
    if (seq !== teacherReqSeq) return
    const list: any[] = Array.isArray(res) ? res : (res?.records || [])
    const ids = Array.from(new Set(
      list.map((t: any) => Number(t.teacherId) || 0).filter((id: number) => id > 0),
    ))
    const opts = ids.map((id) => {
      const rel = list.find((t: any) => Number(t.teacherId) === id)
      const fallback = allTeacherOptions.value.find((o) => o.value === id)?.label
      return { label: rel?.teacherName || fallback || `#${id}`, value: id }
    })
    if (!opts.length) {
      teacherOptions.value = [...allTeacherOptions.value]
      return
    }
    // 已排课时保留原有教师选项，避免保存时因不在授课关系里而丢值
    if (keepTeacherId && !opts.some((o) => o.value === keepTeacherId)) {
      const keep = allTeacherOptions.value.find((o) => o.value === keepTeacherId)
      if (keep) opts.push({ ...keep, label: `${keep.label}（当前课时）` })
    }
    teacherOptions.value = opts
  } catch (_) {
    if (seq === teacherReqSeq) teacherOptions.value = [...allTeacherOptions.value]
  } finally {
    if (seq === teacherReqSeq) teacherLoading.value = false
  }
}

const loadTable = async () => {
  loading.value = true
  conflictList.value = []
  conflictKeys.value = new Set()
  try {
    const params: any = { semester: semester.value, type: tableType.value }
    if (!isStudent.value) params.classId = classId.value ?? undefined
    const res: any = await getTimetablePage(params)
    const rows: TimetableVO[] = res?.records || []
    const found = rows[0] || null
    table.value = found
    applyGridSettings(found?.days != null || found?.periods != null ? found : globalSettings.value)
    if (found) {
      const detail: any = await getTimetable(found.id)
      let list = normalizeSlots(detail?.slots ?? detail)
      if (!list.length && found.slots) list = normalizeSlots(found.slots)
      slots.value = list
    } else {
      slots.value = []
    }
  } catch (e: any) {
    table.value = null
    slots.value = []
    message.error(e?.message || '加载课表失败')
  } finally {
    loading.value = false
  }
}

// ---- 课时编辑（先改本地草稿，再整表提交） ----
const showEdit = ref(false)
const editKey = ref('')
const editingSlot = ref<SlotVO | null>(null)
const editForm = ref<{ subjectId: number | null; teacherId: number | null; classroom: string }>({
  subjectId: null, teacherId: null, classroom: '',
})

const openEdit = (d: number, p: number) => {
  if (!canEdit.value || !table.value) return
  editKey.value = `${d}-${p}`
  const s = cellOf(d, p)
  editingSlot.value = s
  editForm.value = {
    subjectId: s?.subjectId ?? null,
    teacherId: s?.teacherId ?? null,
    classroom: s?.classroom || '',
  }
  void loadTeachersForCell(editForm.value.subjectId, editForm.value.teacherId, true)
  showEdit.value = true
}

const applyEdit = () => {
  if (!editForm.value.subjectId) { message.warning('请选择科目'); return }
  if (!editForm.value.teacherId) { message.warning('请选择教师'); return }
  if (!editForm.value.classroom.trim()) { message.warning('请填写教室'); return }
  const [d, p] = editKey.value.split('-').map(Number)
  const s: SlotVO = {
    ...(editingSlot.value || {}),
    tableId: table.value?.id,
    day: d,
    period: p,
    subjectId: editForm.value.subjectId,
    subjectName: subjectOptions.value.find((o) => o.value === editForm.value.subjectId)?.label || '',
    teacherId: editForm.value.teacherId,
    teacherName: teacherNameOf(editForm.value.teacherId),
    classroom: editForm.value.classroom.trim(),
  }
  const idx = slots.value.findIndex((x) => x.day === d && x.period === p)
  if (idx >= 0) slots.value[idx] = s
  else slots.value.push(s)
  showEdit.value = false
  message.success('已加入待保存更改，请点击「保存课表」提交')
}

const clearCell = () => {
  const [d, p] = editKey.value.split('-').map(Number)
  slots.value = slots.value.filter((s) => !(s.day === d && s.period === p))
  showEdit.value = false
  message.success('已清空该课时，请点击「保存课表」提交')
}

const handleSave = async () => {
  if (!table.value) return
  saving.value = true
  try {
    await saveTimetableSlots(table.value.id, slots.value.map((s) => ({ ...s })))
    conflictList.value = []
    conflictKeys.value = new Set()
    message.success('课表已保存')
    await loadTable()
  } catch (e: any) {
    // 冲突 400：高亮冲突格并显示详情；若响应体没带 conflicts，再实时拉一次
    let list = conflictsOfError(e)
    if (!list.length && table.value) {
      try { list = normalizeConflicts(await getTimetableConflicts(table.value.id)) } catch (_) { /* 忽略二次查询失败 */ }
    }
    if (list.length) {
      conflictList.value = list
      conflictKeys.value = new Set(list.map((c) => `${c.day}-${c.period}`))
      message.error(`保存失败：${describeConflicts(list)}`)
    } else {
      message.error(messageOfError(e))
    }
  } finally {
    saving.value = false
  }
}

const checkConflicts = async () => {
  if (!table.value) return
  try {
    const list = normalizeConflicts(await getTimetableConflicts(table.value.id))
    conflictList.value = list
    conflictKeys.value = new Set(list.map((c) => `${c.day}-${c.period}`))
    if (list.length) message.warning(`检测到 ${list.length} 处冲突：${describeConflicts(list)}`)
    else message.success('当前课表无冲突')
  } catch (e: any) {
    message.error(e?.message || '冲突检测失败')
  }
}

const handlePublish = async () => {
  if (!table.value) return
  publishing.value = true
  try {
    await publishTimetable(table.value.id)
    message.success('课表已发布')
    await loadTable()
  } catch (e: any) {
    message.error(messageOfError(e))
  } finally {
    publishing.value = false
  }
}

const handleDelete = async () => {
  if (!table.value) return
  try {
    await deleteTimetable(table.value.id)
    message.success('课表已删除')
    await loadTable()
  } catch (e: any) {
    message.error(messageOfError(e))
  }
}

// ---- 新建课表骨架 ----
const showCreate = ref(false)
const createForm = ref<{
  classId: number | null; semester: string; type: string; subjectCombo: string
  days: number; periods: number
}>({
  classId: null, semester: semesterOpts[0]?.value || '', type: '行政', subjectCombo: '',
  days: DEFAULT_DAYS, periods: DEFAULT_PERIODS,
})

const openCreate = () => {
  createForm.value = {
    classId: classId.value, semester: semester.value,
    type: tableType.value, subjectCombo: '',
    days: days.value.length, periods: periods.value.length,
  }
  showCreate.value = true
}

const handleCreate = async () => {
  const f = createForm.value
  if (!f.classId) { message.warning('请选择班级'); return }
  if (!f.semester) { message.warning('请选择学期'); return }
  if (f.type === '走班' && !f.subjectCombo) { message.warning('走班课表需选择选科组合'); return }
  try {
    await createTimetable({
      classId: f.classId,
      semester: f.semester,
      type: f.type,
      subjectCombo: f.type === '走班' ? f.subjectCombo : undefined,
      days: f.days,
      periods: f.periods,
    })
    showCreate.value = false
    message.success('课表骨架已创建，可开始编排课时')
    classId.value = f.classId
    semester.value = f.semester
    tableType.value = f.type
    await loadTable()
  } catch (e: any) {
    message.error(messageOfError(e))
  }
}

onMounted(async () => {
  await loadSettings()
  await loadOptions()
  await loadTable()
})

watch([semester, classId, tableType], () => { loadTable() })
// 弹窗内切换科目时，教师下拉同步切到该科任课教师
watch(() => editForm.value.subjectId, (v) => {
  if (!showEdit.value) return
  void loadTeachersForCell(v ?? null, editForm.value.teacherId ?? null)
})
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><calendar-outline /></n-icon>
          <div>
            <h3 class="text-lg font-semibold">课表管理</h3>
            <p class="text-xs text-gray-400 mt-0.5">{{ days.length }} 天 × {{ periods.length }} 节周课表，支持教师编排与冲突检测</p>
          </div>
        </div>
        <n-space>
          <n-select v-model:value="semester" :options="semesterOpts" placeholder="学期" style="width: 185px" />
          <n-select v-if="!isStudent" v-model:value="classId" :options="classOptions" filterable clearable
            placeholder="班级" style="width: 155px" />
          <n-select v-model:value="tableType" :options="typeOptions" placeholder="类型" style="width: 105px" />
          <n-button v-if="canEdit" size="small" @click="openSettings">
            <template #icon><n-icon><settings-outline /></n-icon></template>
            课表设置
          </n-button>
          <n-button @click="loadTable">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>

      <div v-if="table" class="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div class="flex items-center gap-2 flex-wrap">
          <n-tag size="small" :type="table.status === 1 ? 'success' : 'warning'" :bordered="false">
            {{ table.status === 1 ? '已发布' : '草稿' }}
          </n-tag>
          <span class="text-sm font-medium">{{ table.className }}</span>
          <span class="text-xs text-gray-400">{{ table.semester }} · {{ table.type }}</span>
          <n-tag v-if="table.subjectCombo" size="small" type="info" :bordered="false">
            {{ table.subjectCombo }}
          </n-tag>
        </div>
        <n-space v-if="canEdit">
          <n-button v-if="authStore.hasPermission('timetable:add')" size="small" @click="openCreate">
            <template #icon><n-icon><add-outline /></n-icon></template>
            新建课表
          </n-button>
          <n-button size="small" @click="checkConflicts">冲突检测</n-button>
          <n-button v-if="table.status === 0" size="small" type="primary" :loading="publishing" @click="handlePublish">
            <template #icon><n-icon><checkmark-outline /></n-icon></template>
            发布草稿
          </n-button>
          <n-button size="small" type="success" :loading="saving" @click="handleSave">
            <template #icon><n-icon><save-outline /></n-icon></template>
            保存课表
          </n-button>
          <n-popconfirm v-if="authStore.hasPermission('timetable:delete')" @positive-click="handleDelete">
            <template #trigger>
              <n-button size="small" type="error">
                <template #icon><n-icon><trash-outline /></n-icon></template>
                删除
              </n-button>
            </template>
            确认删除该课表及其全部课时？
          </n-popconfirm>
        </n-space>
      </div>

      <div v-if="conflictList.length" class="tt-conflict-banner mb-3">
        <div class="flex items-center gap-2 font-semibold mb-1">
          <n-icon size="16"><alert-outline /></n-icon>
          检测到 {{ conflictList.length }} 处课表冲突（冲突格已红色高亮）
        </div>
        <div class="text-xs">
          {{ describeConflicts(conflictList) }}
        </div>
      </div>

      <n-spin :show="loading">
        <div v-if="table" class="tt-scroll">
          <div class="tt-grid" :style="{ gridTemplateColumns: '82px repeat(' + days.length + ', minmax(132px, 1fr))', minWidth: (82 + days.length * 132) + 'px' }">
            <div class="tt-head">节次</div>
            <div v-for="d in days" :key="d.v" class="tt-head">{{ d.label }}</div>
            <template v-for="p in periods" :key="p">
              <div class="tt-period">第 {{ p }} 节</div>
              <div
                v-for="d in days" :key="`${d.v}-${p}`"
                class="tt-cell"
                :class="{ 'tt-cell-clickable': canEdit, 'tt-cell-conflict': isConflict(d.v, p) }"
                @click="canEdit && openEdit(d.v, p)"
              >
                <template v-if="cellOf(d.v, p)">
                  <div class="font-semibold leading-tight">{{ cellOf(d.v, p)?.subjectName || '未设科目' }}</div>
                  <div class="tt-meta">{{ cellOf(d.v, p)?.teacherName || '未指定教师' }}</div>
                  <div class="tt-meta">{{ cellOf(d.v, p)?.classroom || '未指定教室' }}</div>
                </template>
                <template v-else>
                  <span class="tt-empty">{{ canEdit ? '+ 点击编排' : '—' }}</span>
                </template>
                <n-icon v-if="canEdit && cellOf(d.v, p)" size="12" class="tt-pencil">
                  <pencil-outline />
                </n-icon>
              </div>
            </template>
          </div>
        </div>
        <n-empty v-else description="当前学期/班级暂无课表" class="py-10">
          <template #extra>
            <n-button v-if="canEdit && authStore.hasPermission('timetable:add')" size="small" type="primary" @click="openCreate">
              新建课表
            </n-button>
          </template>
        </n-empty>
      </n-spin>
    </n-card>

    <!-- 课时编辑弹窗 -->
    <n-modal v-model:show="showEdit" preset="card" title="编辑课时" style="width: 460px">
      <n-form label-placement="top">
        <n-form-item label="科目">
          <n-select v-model:value="editForm.subjectId" :options="subjectOptions" filterable placeholder="请选择科目" />
        </n-form-item>
        <n-form-item label="教师">
          <n-select v-model:value="editForm.teacherId" :options="teacherOptions" :loading="teacherLoading"
            filterable clearable placeholder="请选择教师" />
          <span v-if="teacherFiltered" class="text-xs text-gray-400">仅显示该班该科任课教师</span>
        </n-form-item>
        <n-form-item label="教室">
          <n-input v-model:value="editForm.classroom" placeholder="如：教学楼A-301" maxlength="40" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button v-if="editingSlot" size="small" type="error" ghost @click="clearCell">
            <template #icon><n-icon><close-outline /></n-icon></template>
            清空该课时
          </n-button>
          <n-button size="small" @click="showEdit = false">取消</n-button>
          <n-button size="small" type="primary" @click="applyEdit">确定（待保存）</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 新建课表骨架弹窗 -->
    <n-modal v-model:show="showCreate" preset="card" title="新建课表" style="width: 480px">
      <n-form label-placement="top">
        <n-form-item label="班级">
          <n-select v-model:value="createForm.classId" :options="classOptions" filterable placeholder="请选择班级" />
        </n-form-item>
        <n-form-item label="学期">
          <n-select v-model:value="createForm.semester" :options="semesterOpts" placeholder="请选择学期" />
        </n-form-item>
        <n-form-item label="类型">
          <n-select v-model:value="createForm.type" :options="typeOptions" />
        </n-form-item>
        <n-form-item label="每周天数">
          <n-input-number v-model:value="createForm.days" :min="3" :max="7" style="width: 100%" />
        </n-form-item>
        <n-form-item label="每天节数">
          <n-input-number v-model:value="createForm.periods" :min="4" :max="12" style="width: 100%" />
        </n-form-item>
        <n-form-item v-if="createForm.type === '走班'" label="选科组合">
          <n-select v-model:value="createForm.subjectCombo" :options="COMBO_OPTIONS" filterable placeholder="请选择选科组合" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button size="small" @click="showCreate = false">取消</n-button>
          <n-button size="small" type="primary" @click="handleCreate">创建</n-button>
        </n-space>
      </template>
    </n-modal>

    <!-- 课表全局设置弹窗 -->
    <n-modal v-model:show="showSettings" preset="card" title="课表设置（全局默认）" style="width: 440px">
      <n-form label-placement="top">
        <n-form-item label="每周天数（3-7；6/7 显示周六/周日）">
          <n-input-number v-model:value="settingsForm.days" :min="3" :max="7" style="width: 100%" />
        </n-form-item>
        <n-form-item label="每天节数（4-12）">
          <n-input-number v-model:value="settingsForm.periods" :min="4" :max="12" style="width: 100%" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button size="small" @click="showSettings = false">取消</n-button>
          <n-button size="small" type="primary" @click="handleSaveSettings">保存</n-button>
        </n-space>
      </template>
    </n-modal>
  </div>
</template>

<style scoped>
.tt-scroll {
  overflow-x: auto;
  padding-bottom: 4px;
}
.tt-grid {
  display: grid;
  gap: 6px;
}
.tt-head {
  text-align: center;
  padding: 10px 4px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #2080f0;
  background: rgba(32, 128, 240, 0.1);
}
.tt-period {
  display: flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  border-radius: 6px;
  font-size: 12px;
  color: #888;
  background: rgba(128, 128, 128, 0.08);
}
.tt-cell {
  position: relative;
  min-height: 78px;
  padding: 8px 9px;
  border: 1px solid rgba(128, 128, 128, 0.28);
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.5;
  transition: border-color 0.15s, background 0.15s;
}
.tt-cell-clickable {
  cursor: pointer;
}
.tt-cell-clickable:hover {
  border-color: #2080f0;
  background: rgba(32, 128, 240, 0.05);
}
.tt-cell-conflict,
.tt-cell-conflict:hover {
  border-color: #d03050 !important;
  background: rgba(208, 48, 80, 0.1) !important;
  box-shadow: inset 0 0 0 1px rgba(208, 48, 80, 0.35);
}
.tt-meta {
  font-size: 11px;
  opacity: 0.65;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tt-empty {
  display: block;
  text-align: center;
  opacity: 0.45;
  padding-top: 18px;
}
.tt-pencil {
  position: absolute;
  top: 5px;
  right: 5px;
  opacity: 0.4;
}
.tt-conflict-banner {
  padding: 10px 14px;
  border: 1px solid rgba(208, 48, 80, 0.4);
  border-radius: 6px;
  background: rgba(208, 48, 80, 0.08);
  color: #d03050;
}
</style>
