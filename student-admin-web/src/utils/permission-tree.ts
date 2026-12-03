import type { TreeOption } from 'naive-ui'
import type { PermissionCatalogVO, PermissionNodeVO, PermissionPayload } from '@/types/api'

/**
 * 权限树公共逻辑（P9 抽取）：文案表 + 目录转树 + 勾选态与权限码互转。
 * PermissionManage（角色授权）与 UserPermissionManage（单用户授权）共用，避免两页口径分叉。
 */

/** 权限码 -> 中文说明（后端仅返回码表，展示文案在此收敛） */
export const PERMISSION_LABELS: Record<string, string> = {
  '*:*': '超级权限（全部）',
  dashboard: '工作台访问', 'dashboard:screen': '数据大屏',
  student: '学生管理模块', 'student:list': '查看学生列表', 'student:add': '新增学生',
  'student:edit': '编辑学生', 'student:delete': '删除学生', 'student:import': '导入学生',
  'student:export': '导出学生',
  teacher: '教师管理模块', 'teacher:list': '查看教师列表', 'teacher:add': '新增教师',
  'teacher:edit': '编辑教师', 'teacher:delete': '删除教师', 'teacher:import': '导入教师',
  class: '班级管理模块', 'class:list': '查看班级列表', 'class:add': '新增班级',
  'class:edit': '编辑班级', 'class:delete': '删除班级',
  course: '课程管理模块', 'course:list': '查看课程列表', 'course:add': '新增课程',
  'course:edit': '编辑课程', 'course:delete': '删除课程',
  exam: '考试管理模块', 'exam:list': '查看考试列表', 'exam:add': '新增考试',
  'exam:edit': '编辑考试', 'exam:delete': '删除考试',
  score: '成绩管理模块', 'score:list': '查看成绩列表', 'score:add': '新增成绩',
  'score:edit': '编辑成绩', 'score:delete': '删除成绩', 'score:ranking': '成绩排名',
  moral: '德育记录模块', 'moral:list': '查看德育记录', 'moral:add': '新增德育记录',
  'moral:edit': '编辑德育记录', 'moral:delete': '删除德育记录', 'moral:approve': '审批德育记录',
  group: '小组管理模块', 'group:list': '查看小组', 'group:add': '新增小组',
  'group:edit': '编辑小组', 'group:delete': '删除小组',
  inspection: '班级检查模块', 'inspection:list': '查看检查记录', 'inspection:add': '新增检查记录',
  'inspection:edit': '编辑检查记录', 'inspection:delete': '删除检查记录',
  redflag: '流动红旗模块', 'redflag:list': '查看流动红旗', 'redflag:add': '新增流动红旗',
  'redflag:edit': '编辑流动红旗',
  grade: '年段工作模块', 'grade:list': '查看年段工作', 'grade:add': '新增年段工作',
  'grade:edit': '编辑年段工作', 'grade-leader': '年级组长标识',
  fiveedu: '五育综评模块', 'fiveedu:list': '查看五育综评', 'fiveedu:add': '新增五育综评',
  'fiveedu:edit': '编辑五育综评', 'fiveedu:delete': '删除五育综评',
  homework: '作业管理模块', 'homework:list': '查看作业', 'homework:add': '布置作业',
  'homework:edit': '编辑作业', 'homework:delete': '删除作业', 'homework:submit': '提交作业',
  'homework:grade': '批改作业',
  selection: '选科走班模块', 'selection:list': '查看选科意愿', 'selection:add': '填报选科意愿',
  'selection:edit': '修改选科意愿', assignment: '走班分班模块', 'assignment:list': '查看分班',
  'assignment:add': '新增分班', 'assignment:edit': '编辑分班', 'assignment:delete': '删除分班',
  'assign-score': '赋分管理',
  timetable: '课表管理模块', 'timetable:list': '查看课表', 'timetable:add': '新增课表',
  'timetable:edit': '编辑课表', 'timetable:delete': '删除课表',
  message: '消息中心模块', 'message:list': '查看消息',
  notice: '公告管理',
  ai: 'AI 智能中心', 'ai:chat': 'AI 对话', termcomment: '学期评语模块',
  'termcomment:list': '查看学期评语', 'termcomment:add': '新增学期评语',
  'termcomment:edit': '编辑学期评语',
  file: '文件管理模块', 'file:list': '查看文件',
  'system:config': '系统设置', 'permission:manage': '权限管理',
}

const isCatalog = (payload: PermissionPayload): payload is PermissionCatalogVO =>
  !Array.isArray(payload) && Array.isArray((payload as PermissionCatalogVO)?.groups)

/** 兼容后端两种返回：直接树数组（grp_ 前缀容器 key）或分组目录（前端构造树，group: 前缀避同名冲突） */
export const buildTree = (payload: PermissionPayload): PermissionNodeVO[] => {
  if (Array.isArray(payload)) return payload
  if (!isCatalog(payload)) return []
  return (payload.groups || []).map((group) => ({
    key: `group:${group.group}`,
    label: group.label,
    children: (group.codes || []).map((code) => ({
      key: code,
      label: PERMISSION_LABELS[code] || code,
    })),
  }))
}

export const toTreeOptions = (nodes: PermissionNodeVO[]): TreeOption[] =>
  nodes.map((n) => ({
    key: n.key,
    label: n.label,
    children: n.children?.length ? toTreeOptions(n.children) : undefined,
  }))

export interface PermissionTreeIndex {
  /** 分组容器 key（cascade 勾选态中出现，保存时需剔除） */
  groupKeys: Set<string>
  /** 树内全部叶子权限码 */
  allLeafKeys: Set<string>
  /** 分组 key -> 其下全部叶子码 */
  groupLeaves: Map<string, string[]>
}

/** 建立树索引：收集分组容器、叶子码、分组-叶子映射 */
export const buildIndex = (nodes: PermissionNodeVO[]): PermissionTreeIndex => {
  const groupKeys = new Set<string>()
  const allLeafKeys = new Set<string>()
  const groupLeaves = new Map<string, string[]>()

  const collect = (list: PermissionNodeVO[]) => {
    for (const node of list) {
      if (!node.children?.length) {
        allLeafKeys.add(node.key)
        continue
      }
      groupKeys.add(node.key)
      const leaves: string[] = []
      const gather = (children: PermissionNodeVO[]) => {
        for (const child of children) {
          if (child.children?.length) gather(child.children)
          else {
            leaves.push(child.key)
            allLeafKeys.add(child.key)
          }
        }
      }
      gather(node.children)
      groupLeaves.set(node.key, leaves)
      collect(node.children)
    }
  }

  collect(nodes)
  return { groupKeys, allLeafKeys, groupLeaves }
}

/** 权限码回填为 n-tree 勾选态：某分组下叶子全选时同时勾上分组节点 */
export const expandCheckedKeys = (codes: string[], index: PermissionTreeIndex): string[] => {
  const leafSet = new Set(codes)
  const result = new Set(codes)
  let changed = true
  while (changed) {
    changed = false
    index.groupLeaves.forEach((leaves, key) => {
      if (!result.has(key) && leaves.length > 0 && leaves.every((leaf) => leafSet.has(leaf))) {
        result.add(key)
        changed = true
      }
    })
  }
  return Array.from(result)
}

/** n-tree 勾选态 -> 真实权限码（剔除 cascade 带出的分组容器 key） */
export const leafCodesFromChecked = (
  keys: Array<string | number>,
  index: PermissionTreeIndex,
): string[] => keys.map(String).filter((key) => !index.groupKeys.has(key))
