<script setup lang="ts">
import { ref, onMounted, h } from 'vue'
import {
  NCard, NDataTable, NButton, NIcon, NSpace, NInput, NSelect, NTag,
  useMessage,
} from 'naive-ui'
import { RefreshOutline, ListOutline } from '@vicons/ionicons5'
import type { DataTableColumns } from 'naive-ui'
import request from '@/utils/request'

const message = useMessage()
const data = ref<any[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(10)
const loading = ref(false)
const searchModule = ref('')

// 列宽分配：用户名/模块保留 82/84（admin、teacher2、四字模块名完整显示）；
// 从 ID/请求方式/状态/耗时/时间等固定列各挤出一点，连同收紧的 IP，
// 全部让给弹性的「操作」「请求URL」。完整内容仍可 hover tooltip 查看。
const columns: DataTableColumns<any> = [
  { title: 'ID', key: 'id', width: 44 },
  { title: '用户名', key: 'username', width: 88, ellipsis: { tooltip: true } },
  { title: '模块', key: 'module', width: 84, ellipsis: { tooltip: true } },
  { title: '操作', key: 'operation', ellipsis: { tooltip: true } },
  { title: '请求方式', key: 'requestMethod', width: 68 },
  { title: '请求URL', key: 'requestUrl', ellipsis: { tooltip: true } },
  {
    title: '状态', key: 'status', width: 52,
    render: (row) => h(NTag, { size: 'small', type: row.status === 1 ? 'success' : 'error' },
      { default: () => row.status === 1 ? '成功' : '失败' }),
  },
  { title: 'IP', key: 'ip', width: 72, ellipsis: { tooltip: true } },
  { title: '耗时(ms)', key: 'duration', width: 58 },
  { title: '操作时间', key: 'createTime', width: 149, render: (row) => h('span', { style: 'white-space: nowrap' }, row.createTime) },
]

const loadData = async () => {
  loading.value = true
  try {
    const res: any = await request.get('/user/oper-log/page', { params: { page: page.value, pageSize: pageSize.value, module: searchModule.value || undefined } })
    data.value = res.records || []
    total.value = res.total || 0
  } catch (e: any) { message.error(e.message) } finally { loading.value = false }
}

onMounted(loadData)
</script>

<template>
  <div>
    <n-card>
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <n-icon size="22" color="#2080F0"><list-outline /></n-icon>
          <h3 class="text-lg font-semibold">操作日志</h3>
        </div>
        <n-button @click="loadData">
          <template #icon><n-icon><refresh-outline /></n-icon></template>
          刷新
        </n-button>
      </div>
      <div class="flex items-center gap-3 mb-4">
        <n-input v-model:value="searchModule" placeholder="搜索模块" clearable style="width: 240px" @keyup.enter="loadData" />
        <n-button type="primary" @click="loadData">搜索</n-button>
      </div>
      <n-data-table
        :columns="columns"
        :data="data"
        :loading="loading"
        :pagination="{ page: page, pageSize: pageSize, pageSizes: [10, 20, 50, 100], showSizePicker: true, showQuickJumper: true, prefix: ({ itemCount }: any) => `共 ${itemCount} 条`, onChange: (p: number) => { page = p; loadData() }, onUpdatePageSize: (size: number) => { pageSize = size; page = 1; loadData() } }"
        :bordered="false"
        :single-line="false"
        :max-height="600"
      />
    </n-card>
  </div>
</template>