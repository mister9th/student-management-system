<script setup lang="ts">
import { computed } from 'vue'
import { NTree, NEmpty } from 'naive-ui'
import type { TreeOption } from 'naive-ui'
import type { PermissionPayload } from '@/types/api'
import {
  buildTree,
  toTreeOptions,
  buildIndex,
  expandCheckedKeys,
  leafCodesFromChecked,
} from '@/utils/permission-tree'

/**
 * 可复用权限树：目录 payload -> n-tree，受控勾选态通过 checkedKeys / update:checkedKeys 双向绑定。
 * 同时暴露权限码与勾选态互转方法，供角色授权 / 单用户授权两页保存时剔除分组容器 key。
 */
const props = defineProps<{
  payload: PermissionPayload
  checkedKeys: Array<string | number>
}>()

const emit = defineEmits<{
  'update:checkedKeys': [keys: Array<string | number>]
}>()

const treeData = computed<TreeOption[]>(() => toTreeOptions(buildTree(props.payload)))
const index = computed(() => buildIndex(buildTree(props.payload)))

const handleChecked = (keys: Array<string | number>) => emit('update:checkedKeys', keys)

/** 权限码 -> 勾选态（叶子全选时补勾父分组） */
const codesToChecked = (codes: string[]): string[] => expandCheckedKeys(codes, index.value)
/** 勾选态 -> 真实权限码（剔除分组容器 key） */
const checkedToCodes = (keys: Array<string | number>): string[] => leafCodesFromChecked(keys, index.value)
/** 是否为树内已知叶子码（用于保留树外权限码，如 *:*） */
const isKnownLeaf = (code: string): boolean => index.value.allLeafKeys.has(code)

defineExpose({ codesToChecked, checkedToCodes, isKnownLeaf })
</script>

<template>
  <n-tree
    v-if="treeData.length"
    block-line
    checkable
    cascade
    default-expand-all
    :data="treeData"
    :checked-keys="checkedKeys"
    @update:checked-keys="handleChecked"
  />
  <n-empty v-else description="暂无权限树数据" />
</template>
