<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import { NCard, NButton, NInput, NSelect, NIcon, NSpace, NTag, NSpin, NEmpty, useMessage } from 'naive-ui'
import { SparklesOutline, SaveOutline, PrintOutline, PersonOutline, RefreshOutline } from '@vicons/ionicons5'
import { getTermComment, saveTermComment } from '@/api/ai'
import { getFiveEduSummary } from '@/api/moral'
import request from '@/utils/request'
import { semesterOptions } from '@/utils/k12'
import { useAuthStore } from '@/store/auth'
import type { TermCommentVO, FiveEduSummaryVO } from '@/types/api'

const message = useMessage()
const authStore = useAuthStore()
// 学生只有列表权限：只读自己的评语，不展示 AI 生成/保存/编辑入口（后端 termcomment:add/edit 会 403）
const canEdit = computed(() => authStore.hasPermission('termcomment:add') || authStore.hasPermission('termcomment:edit'))
const semesterOpts = semesterOptions()

const students = ref<{ id: number; realName: string; className?: string; moralScore?: number }[]>([])
const studentKeyword = ref('')
const selectedStudentId = ref<number | null>(null)
const term = ref<string>(semesterOpts[0]?.value as string)
const loadingComment = ref(false)
const saving = ref(false)
const generating = ref(false)
const editing = ref(false)

const content = ref('')
const aiDraft = ref('')
const currentStudentName = ref('')
const summary = ref<FiveEduSummaryVO | null>(null)

const filteredStudents = computed(() => {
  const kw = studentKeyword.value.trim()
  if (!kw) return students.value
  return students.value.filter((s) => s.realName.includes(kw) || (s.className || '').includes(kw))
})

const loadStudents = async () => {
  try {
    const res: any = await request.get('/user/student/page', { params: { page: 1, pageSize: 300 } })
    const list: any[] = res?.records || res || []
    students.value = list.map((s: any) => ({
      id: s.id,
      realName: s.realName || '',
      className: s.className || '',
      moralScore: s.moralScore,
    }))
  } catch (_) { students.value = [] }
}

const activeStudent = computed(() => students.value.find((s) => s.id === selectedStudentId.value))

const loadComment = async () => {
  if (!selectedStudentId.value) {
    content.value = ''
    aiDraft.value = ''
    editing.value = false
    summary.value = null
    currentStudentName.value = ''
    return
  }
  loadingComment.value = true
  currentStudentName.value = activeStudent.value?.realName || ''
  try {
    const [comment, sum]: any[] = await Promise.all([
      getTermComment(selectedStudentId.value, term.value),
      getFiveEduSummary({ studentId: selectedStudentId.value, semester: term.value }).catch(() => null),
    ])
    summary.value = sum || null
    if (comment) {
      editing.value = true
      content.value = comment.content || ''
      aiDraft.value = comment.aiDraft || ''
    } else {
      editing.value = false
      content.value = ''
      aiDraft.value = ''
    }
  } catch (e: any) { message.error(e.message) } finally { loadingComment.value = false }
}

const selectStudent = (id: number) => {
  selectedStudentId.value = id
  loadComment()
}

const handleTermChange = () => { loadComment() }

const generateDraft = async () => {
  if (!selectedStudentId.value) { message.warning('请先选择学生'); return }
  generating.value = true
  try {
    // generateAi 仅在 POST 生效（后端返回 {studentId,term,id}，草稿存 doc.aiDraft、content 预填），
    // 故先 POST 生成，再 GET 回读最新草稿与预填正文。
    await saveTermComment({
      studentId: selectedStudentId.value,
      term: term.value,
      generateAi: true,
      content: content.value || '',
    }, false)
    const fresh: any = await getTermComment(selectedStudentId.value, term.value)
    editing.value = true
    aiDraft.value = fresh?.aiDraft || ''
    if (fresh?.content) content.value = fresh.content
    message.success('AI 草稿已生成')
  } catch (e: any) { message.error(e.message || '生成失败') } finally { generating.value = false }
}

const handleSave = async () => {
  if (!selectedStudentId.value) { message.warning('请先选择学生'); return }
  if (!content.value.trim()) { message.warning('评语内容不能为空'); return }
  saving.value = true
  try {
    const res: any = await saveTermComment({
      studentId: selectedStudentId.value,
      term: term.value,
      content: content.value,
      source: aiDraft.value ? 'ai' : 'manual',
      aiDraft: aiDraft.value || undefined,
    }, editing.value)
    editing.value = true
    if (res?.aiDraft) aiDraft.value = res.aiDraft
    message.success('保存成功')
  } catch (e: any) { message.error(e.message || '保存失败') } finally { saving.value = false }
}

const dimensionDefs = [
  { key: 'de', label: '德', color: '#18a058' },
  { key: 'zhi', label: '智', color: '#2080f0' },
  { key: 'ti', label: '体', color: '#f0a020' },
  { key: 'mei', label: '美', color: '#d03050' },
  { key: 'lao', label: '劳', color: '#7c3aed' },
]

const doPrint = () => { window.print() }

onMounted(loadStudents)
</script>

<template>
  <div>
    <div class="mb-4 flex items-center justify-between">
      <div>
        <h2 class="text-2xl font-bold">学期评语</h2>
        <p class="text-gray-500 mt-1">教师手写 + AI 草稿辅助，可浏览器打印导出</p>
      </div>
      <n-space class="no-print">
        <n-button @click="loadComment">
          <template #icon><n-icon><refresh-outline /></n-icon></template>
          刷新
        </n-button>
        <n-button type="primary" secondary @click="doPrint">
          <template #icon><n-icon><print-outline /></n-icon></template>
          打印/导出
        </n-button>
      </n-space>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4">
      <!-- 左：学生列表 -->
      <n-card class="no-print" style="min-height: 520px">
        <template #header>
          <div class="flex items-center gap-2">
            <n-icon size="20" color="#2080F0"><person-outline /></n-icon>
            <span class="font-semibold">学生列表</span>
          </div>
        </template>
        <n-input v-model:value="studentKeyword" placeholder="搜索姓名/班级" clearable class="mb-3" />
        <div class="student-list">
          <div
            v-for="s in filteredStudents"
            :key="s.id"
            class="student-item"
            :class="{ active: selectedStudentId === s.id }"
            @click="selectStudent(s.id)"
          >
            <span class="font-medium">{{ s.realName }}</span>
            <span class="text-xs text-gray-400 ml-2">{{ s.className }}</span>
          </div>
          <n-empty v-if="filteredStudents.length === 0" description="暂无学生" size="small" />
        </div>
      </n-card>

      <!-- 右：编辑区 -->
      <n-card>
        <div class="flex items-center gap-3 mb-4 flex-wrap no-print">
          <n-select v-model:value="term" :options="semesterOpts" placeholder="学期" style="width: 190px" @update:value="handleTermChange" />
          <n-tag v-if="currentStudentName" type="primary" size="small">{{ currentStudentName }}</n-tag>
          <n-tag v-if="editing" type="success" size="small">已有评语</n-tag>
          <div class="flex-1" />
          <n-space v-if="canEdit">
            <n-button type="warning" secondary :loading="generating" :disabled="!selectedStudentId" @click="generateDraft">
              <template #icon><n-icon><sparkles-outline /></n-icon></template>
              AI 生成草稿
            </n-button>
            <n-button type="success" :loading="saving" :disabled="!selectedStudentId" @click="handleSave">
              <template #icon><n-icon><save-outline /></n-icon></template>
              保存
            </n-button>
          </n-space>
        </div>

        <div v-if="!selectedStudentId">
          <n-empty description="请从左侧选择学生" />
        </div>
        <n-spin v-else-if="loadingComment" class="py-16 flex justify-center" />
        <div v-else>
          <!-- 打印页：卡片式评语 -->
          <div class="print-sheet">
            <div class="print-header">
              <h3>{{ currentStudentName }} · 学期评语</h3>
              <span>{{ term }}</span>
            </div>

            <!-- 五育汇总与德育分只读参考 -->
            <div class="reference-bar no-print">
              <span class="text-gray-500 text-sm mr-2">五育参考：</span>
              <n-space size="small">
                <template v-if="summary?.fiveEdu">
                  <n-tag v-for="d in dimensionDefs" :key="d.key" size="small" :color="{ color: d.color + '18', textColor: d.color }">
                    {{ d.label }} {{ Number((summary.fiveEdu as any)[d.key] || 0) }}
                  </n-tag>
                </template>
                <span v-else class="text-gray-400 text-sm">暂无</span>
              </n-space>
              <span class="text-gray-500 text-sm ml-4">德育分：{{ activeStudent?.moralScore ?? '-' }}</span>
            </div>

            <n-input
              v-model:value="content"
              type="textarea"
              :disabled="!canEdit"
              :autosize="{ minRows: 10, maxRows: 24 }"
              :placeholder="canEdit ? '在这里手写评语，或点击「AI 生成草稿」后修改...' : '评语只读'"
            />

            <div v-if="aiDraft" class="mt-4 no-print">
              <div class="text-sm text-gray-500 mb-1">AI 草稿（最近一次）</div>
              <div class="p-3 rounded-lg bg-gray-50 dark:bg-gray-800 text-sm whitespace-pre-wrap">{{ aiDraft }}</div>
            </div>
          </div>
        </div>
      </n-card>
    </div>
  </div>
</template>

<style scoped>
.student-list { max-height: 560px; overflow-y: auto; }
.student-item {
  padding: 9px 10px; border-radius: 8px; cursor: pointer; margin-bottom: 4px;
  transition: background 0.15s;
}
.student-item:hover { background: rgba(32, 128, 240, 0.08); }
.student-item.active { background: rgba(32, 128, 240, 0.16); }
.print-sheet { padding: 8px 4px; }
.print-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; }
.print-header h3 { font-size: 18px; font-weight: 700; }
.print-header span { color: #888; font-size: 13px; }
.reference-bar { display: flex; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
</style>

<style>
@media print {
  .n-layout-sider, .n-layout-header, .no-print { display: none !important; }
  .n-layout-content { padding: 0 !important; background: #fff !important; }
  .print-sheet { border: 1px solid #ddd; border-radius: 8px; padding: 24px; }
  .print-header { border-bottom: 2px solid #333; padding-bottom: 8px; }
  .n-input__textarea-el { border: none !important; box-shadow: none !important; background: transparent !important; }
}
</style>
