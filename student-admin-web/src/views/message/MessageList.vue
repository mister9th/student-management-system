<script setup lang="ts">
import { ref, computed, onMounted, h } from 'vue'
import { NCard, NDataTable, NButton, NIcon, NSpace, NTag, NModal, NForm, NFormItem, NInput, NSelect, NTabs, NTabPane, NPopconfirm, useMessage } from 'naive-ui'
import { RefreshOutline, CheckmarkOutline, TrashOutline, NotificationsOutline, SendOutline } from '@vicons/ionicons5'
import type { DataTableColumns } from 'naive-ui'
import request from '@/utils/request'
import { useAuthStore } from '@/store/auth'
import { gradeOptions } from '@/utils/k12'

interface MessageVO { id: number; title: string; content: string; messageType: string; isRead: number; createTime: string }
interface BatchReceiver { receiverId: number; receiverName: string; isRead: number; readTime: string }
interface MessageBatch {
  batchId: string
  title: string
  targetType: string
  targetDesc: string
  senderId: number
  senderName: string
  total: number
  readCount: number
  unreadCount: number
  createTime: string
  receivers: BatchReceiver[]
}
const message = useMessage()
const authStore = useAuthStore()
const data = ref<MessageVO[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const detailModal = ref(false)
const currentMsg = ref<MessageVO | null>(null)

// 批次视图（我的发送）
const activeTab = ref('inbox')
const batches = ref<MessageBatch[]>([])
const batchesLoading = ref(false)
const batchModal = ref(false)
const currentBatch = ref<MessageBatch | null>(null)
const isGradeLeader = computed(() => authStore.roles.includes('ROLE_GRADE_LEADER'))
const canViewSent = computed(() => authStore.roles.includes('ROLE_ADMIN') || isGradeLeader.value)

// 发送消息弹窗：四种接收方式（全体教师 / 按年级 / 按科目 / 按班主任）
const sendModal = ref(false)
const targetType = ref('all')
const targetValue = ref<any>(null)
const sendForm = ref({ title: '', content: '', messageType: 'system' })
const targetTypeOptions = [
  { label: '全体教师', value: 'all' },
  { label: '按年级', value: 'grade' },
  { label: '按科目', value: 'subject' },
  { label: '按班主任', value: 'headTeacher' },
]
// 年级组长仅允许「按年级」，其它方式前端隐藏（越界仍由后端 403 兜底）
const availableTargetTypeOptions = computed(() =>
  isGradeLeader.value ? targetTypeOptions.filter((o) => o.value === 'grade') : targetTypeOptions,
)
const gradeOpts = gradeOptions(null)
// 年级组长：有 manageGrades 时只列管辖年级；没有则显示全部，由后端兜底 403
const sendGradeOptions = computed(() => {
  const manageGrades = (authStore.userInfo as any)?.manageGrades
  if (isGradeLeader.value && Array.isArray(manageGrades) && manageGrades.length) {
    const grades = manageGrades.map(Number)
    return gradeOpts.filter((o) => grades.includes(o.value))
  }
  return gradeOpts
})
const subjectOptions = ref<{ label: string; value: string }[]>([])
const headTeacherOptions = ref<{ label: string; value: number }[]>([])

const loadSendOptions = async () => {
  try {
    const [courses, classRes]: any[] = await Promise.all([
      request.get('/course/list'),
      request.get('/class/page', { params: { page: 1, pageSize: 999 } }),
    ])
    const courseList: any[] = courses || []
    const courseNames = new Set<string>()
    courseList.forEach((c: any) => { if (c.courseName) courseNames.add(c.courseName) })
    subjectOptions.value = Array.from(courseNames).map((n) => ({ label: n, value: n }))
    const classList: any[] = classRes?.records || []
    const headTeachers = new Map<number, string>()
    classList.forEach((cl: any) => {
      if (cl.headTeacherId != null) headTeachers.set(cl.headTeacherId, cl.headTeacherName || String(cl.headTeacherId))
    })
    headTeacherOptions.value = Array.from(headTeachers, ([value, label]) => ({ label, value }))
  } catch (_) {}
}

const openSend = () => {
  sendForm.value = { title: '', content: '', messageType: 'system' }
  targetType.value = isGradeLeader.value ? 'grade' : 'all'
  targetValue.value = null
  loadSendOptions()
  sendModal.value = true
}

const doSend = async () => {
  if (!sendForm.value.title || !sendForm.value.content) {
    message.warning('请完善发送信息')
    return
  }
  if (targetType.value !== 'all' && (targetValue.value == null || targetValue.value === '')) {
    message.warning('请选择接收对象')
    return
  }
  try {
    const res: any = await request.post('/message/send-all', {
      targetType: targetType.value,
      targetValue: targetType.value === 'all' ? undefined : targetValue.value,
      title: sendForm.value.title,
      content: sendForm.value.content,
      messageType: 'system',
    })
    if (res?.count === 0) {
      message.warning('发送完成，但没有匹配的接收人')
    } else {
      message.success(`发送成功，已通知 ${res?.count ?? 0} 人`)
    }
    sendModal.value = false
    await loadData()
    if (canViewSent.value) await loadBatches()
  } catch (e: any) {
    message.error(e?.response?.data?.message || (e?.response?.status === 403 ? '仅管理员或年级组长可发送通知' : e.message))
  }
}

const columns: DataTableColumns<MessageVO> = [
  { title: '标题', key: 'title', width: 220, ellipsis: true },
  { title: '内容', key: 'content', ellipsis: true },
  {
    title: '类型', key: 'messageType', width: 80,
    render: (row) => h(NTag, { size: 'small', type: row.messageType === 'system' ? 'info' : row.messageType === 'warning' ? 'warning' : 'primary' }, () => row.messageType),
  },
  {
    title: '状态', key: 'isRead', width: 70,
    render: (row) => h(NTag, { type: row.isRead ? 'success' : 'error', size: 'small' }, () => row.isRead ? '已读' : '未读'),
  },
  // 时间列刚好容纳 yyyy-MM-dd HH:mm:ss（19字符约需150px），省下的宽度给标题
  { title: '时间', key: 'createTime', width: 155,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.createTime || '-') },
  {
    title: '操作', key: 'actions', width: 230, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, () => [
      h(NButton, { size: 'tiny', type: 'primary', onClick: () => viewDetail(row) }, { default: () => '查看' }),
      !row.isRead ? h(NButton, { size: 'tiny', type: 'success', onClick: () => markAsRead(row.id) }, { default: () => '标为已读', icon: () => h(CheckmarkOutline) }) : null,
      h(NButton, { size: 'tiny', type: 'error', onClick: () => remove(row.id) }, { default: () => '删除', icon: () => h(TrashOutline) }),
    ]),
  },
]

// 「我的发送」批次列表：接收人数灰、已读绿、未读橙
const batchColumns: DataTableColumns<MessageBatch> = [
  { title: '标题', key: 'title', width: 200, ellipsis: true },
  { title: '发送范围', key: 'targetDesc', width: 130,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.targetDesc || '-') },
  { title: '接收人数', key: 'total', width: 90,
    render: (row) => h(NTag, { size: 'small', type: 'default', bordered: false }, { default: () => String(row.total) }) },
  { title: '已读', key: 'readCount', width: 78,
    render: (row) => h(NTag, { size: 'small', type: 'success' }, { default: () => String(row.readCount) }) },
  { title: '未读', key: 'unreadCount', width: 78,
    render: (row) => h(NTag, { size: 'small', type: 'warning' }, { default: () => String(row.unreadCount) }) },
  // 时间列刚好容纳 yyyy-MM-dd HH:mm:ss（19字符约需150px），nowrap 防止折行
  { title: '时间', key: 'createTime', width: 155,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.createTime || '-') },
  {
    title: '操作', key: 'actions', width: 150, fixed: 'right',
    render: (row) => h(NSpace, { size: 4, wrap: false }, { default: () => [
      h(NButton, { size: 'tiny', type: 'primary', onClick: () => viewBatch(row) }, { default: () => '查看' }),
      h(NPopconfirm, { onPositiveClick: () => deleteBatch(row) }, {
        default: () => '删除该发送记录？所有接收人的此条通知都会删除',
        trigger: () => h(NButton, { size: 'tiny', type: 'error' }, { default: () => '删除' }),
      }),
    ] }),
  },
]

// 批次接收人明细：已读绿、未读灰
const receiverColumns: DataTableColumns<BatchReceiver> = [
  { title: '姓名', key: 'receiverName', width: 140,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.receiverName || `用户${row.receiverId}`) },
  { title: '是否已读', key: 'isRead', width: 100,
    render: (row) => h(NTag, { size: 'small', type: row.isRead ? 'success' : 'default' }, { default: () => row.isRead ? '已读' : '未读' }) },
  { title: '阅读时间', key: 'readTime', ellipsis: true,
    render: (row) => h('span', { style: 'white-space:nowrap' }, row.readTime || '-') },
]

const loadBatches = async () => {
  batchesLoading.value = true
  try {
    const res: any = await request.get('/message/batches')
    batches.value = Array.isArray(res) ? res : (res?.list || res?.records || [])
  } catch (e: any) { message.error(e.message || '加载发送记录失败') } finally { batchesLoading.value = false }
}

const viewBatch = (row: MessageBatch) => {
  currentBatch.value = row
  batchModal.value = true
}

// 删除发送批次：软删该 batchId 下全部接收人的消息
const deleteBatch = async (row: MessageBatch) => {
  try {
    const res: any = await request.delete(`/message/batch/${encodeURIComponent(row.batchId)}`)
    message.success(`已删除 ${res?.deleted || 0} 条通知`)
    if (batchModal.value && currentBatch.value?.batchId === row.batchId) batchModal.value = false
    await loadBatches()
  } catch (e: any) { message.error(e.message || '删除失败') }
}

const onTabChange = (tab: string) => {
  if (tab === 'sent') loadBatches()
}

const refresh = () => {
  if (activeTab.value === 'sent') loadBatches()
  else loadData()
}

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/message/page', { params: { page: page.value, pageSize: pageSize.value, receiverId: authStore.userInfo?.id } })
    data.value = res.records || []
    total.value = res.total || 0
  } catch (e: any) { message.error(e.message || '请求失败，请检查后端服务是否已启动') } finally { loading.value = false }
}

const viewDetail = (row: MessageVO) => {
  currentMsg.value = row
  detailModal.value = true
}

const markAsRead = async (id: number) => {
  try {
    await request.put(`/message/${id}/read`)
    message.success('已标记为已读')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const remove = async (id: number) => {
  try {
    await request.delete(`/message/${id}`)
    message.success('删除成功')
    await loadData()
  } catch (e: any) { message.error(e.message) }
}

const markAllRead = async () => {
  try {
    await request.put('/message/read-all')
    message.success('全部标为已读')
    loadData()
  } catch (e: any) { message.error(e.message) }
}

onMounted(loadData)
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><notifications-outline /></n-icon>
          <h3 class="text-lg font-semibold">消息通知</h3>
        </div>
        <n-space>
          <n-button type="success" @click="openSend">
            <template #icon><n-icon><send-outline /></n-icon></template>
            发送消息
          </n-button>
          <n-button v-if="activeTab === 'inbox'" @click="markAllRead">
            <template #icon><n-icon><checkmark-outline /></n-icon></template>
            全部已读
          </n-button>
          <n-button @click="refresh">
            <template #icon><n-icon><refresh-outline /></n-icon></template>
            刷新
          </n-button>
        </n-space>
      </div>

      <n-tabs v-model:value="activeTab" type="line" animated @update:value="onTabChange">
        <n-tab-pane name="inbox" tab="收件箱">
          <n-data-table
            :columns="columns"
            :data="data"
            :loading="loading"
            :pagination="{ page: page, pageSize: pageSize, pageSizes: [10, 20, 50, 100], showSizePicker: true, showQuickJumper: true, prefix: ({ itemCount }: any) => `共 ${itemCount} 条`, onChange: (p: number) => { page = p; loadData() }, onUpdatePageSize: (size: number) => { pageSize = size; page = 1; loadData() } }"
            :bordered="false"
            :single-line="false"
            :scroll-x="900"
          />
        </n-tab-pane>
        <n-tab-pane v-if="canViewSent" name="sent" tab="我的发送">
          <n-data-table
            :columns="batchColumns"
            :data="batches"
            :loading="batchesLoading"
            :bordered="false"
            :single-line="false"
            :scroll-x="840"
            size="small"
          />
        </n-tab-pane>
      </n-tabs>
    </n-card>

    <n-modal v-model:show="sendModal" title="发送消息" preset="card" style="width: 500px">
      <n-form label-placement="top">
        <n-form-item label="接收方式">
          <n-select v-model:value="targetType" :options="availableTargetTypeOptions" @update:value="targetValue = null" />
        </n-form-item>
        <n-form-item v-if="targetType === 'grade'" label="年级">
          <n-select v-model:value="targetValue" :options="sendGradeOptions" clearable filterable placeholder="选择年级" />
        </n-form-item>
        <n-form-item v-else-if="targetType === 'subject'" label="科目">
          <n-select v-model:value="targetValue" :options="subjectOptions" clearable filterable placeholder="选择科目" />
        </n-form-item>
        <n-form-item v-else-if="targetType === 'headTeacher'" label="班主任">
          <n-select v-model:value="targetValue" :options="headTeacherOptions" clearable filterable placeholder="选择班主任" />
        </n-form-item>
        <n-form-item label="标题">
          <n-input v-model:value="sendForm.title" placeholder="消息标题" />
        </n-form-item>
        <n-form-item label="内容">
          <n-input v-model:value="sendForm.content" type="textarea" :rows="4" placeholder="消息内容" />
        </n-form-item>
      </n-form>
      <template #footer>
        <n-space justify="end">
          <n-button @click="sendModal = false">取消</n-button>
          <n-button type="success" @click="doSend">发送</n-button>
        </n-space>
      </template>
    </n-modal>

    <n-modal v-model:show="detailModal" title="消息详情" preset="card" style="width: 500px">
      <div v-if="currentMsg">
        <div class="mb-4">
          <span class="text-sm text-gray-500">标题</span>
          <p class="font-semibold text-base">{{ currentMsg.title }}</p>
        </div>
        <div class="mb-4">
          <span class="text-sm text-gray-500">内容</span>
          <p class="mt-1 text-gray-700 dark:text-gray-300">{{ currentMsg.content }}</p>
        </div>
        <div class="flex gap-4">
          <div>
            <span class="text-sm text-gray-500">类型</span>
            <p><n-tag size="small" :type="currentMsg.messageType === 'system' ? 'info' : 'warning'">{{ currentMsg.messageType }}</n-tag></p>
          </div>
          <div>
            <span class="text-sm text-gray-500">时间</span>
            <p class="text-sm">{{ currentMsg.createTime }}</p>
          </div>
        </div>
      </div>
      <template #footer>
        <n-button @click="detailModal = false">关闭</n-button>
      </template>
    </n-modal>

    <n-modal v-model:show="batchModal" :title="currentBatch ? `${currentBatch.title} - 接收明细` : '接收明细'" preset="card" style="width: 760px">
      <div v-if="currentBatch" class="flex items-center gap-3 mb-3 flex-wrap text-sm text-gray-500">
        <n-tag size="small" type="info">{{ currentBatch.targetDesc || '-' }}</n-tag>
        <span>接收 {{ currentBatch.total }} 人</span>
        <n-tag size="small" type="success">已读 {{ currentBatch.readCount }}</n-tag>
        <n-tag size="small" type="warning">未读 {{ currentBatch.unreadCount }}</n-tag>
      </div>
      <n-data-table
        :columns="receiverColumns"
        :data="currentBatch?.receivers || []"
        :bordered="false"
        :single-line="false"
        :scroll-x="420"
        size="small"
      />
      <template #footer>
        <n-button @click="batchModal = false">关闭</n-button>
      </template>
    </n-modal>
  </div>
</template>
