---
title: 节点分组与批量编辑
description: 在 Vue 和 React 画布中把多个节点加入分组框，统一改色、改形状、锁定位置，并用一次撤销恢复整个选区。
---

<script setup>
import SelectionDemo from '../.vitepress/demos/SelectionDemo.vue'
</script>

# 节点分组与批量编辑

分组框用于给节点加标题和颜色。需要多层嵌套、收起后汇集外部连线，或把包含关系保存进图数据时，请使用[嵌套容器](./graph-containers.md)。

支付服务和库存服务已选中。点 **批量编辑**，选择 **新建分组** 并输入「核心服务」，将节点形状设为「胶囊」、节点位置设为「锁定」。点 **应用更改** 后试试 **撤销**，分组、形状和位置锁会一起恢复。

<ClientOnly>
  <SelectionDemo />
</ClientOnly>

点分组标题可选中可见成员。按住 Shift 点节点可增减选区，手机上也可以用示例上方的快捷按钮。选择「移出分组」只移出选中的节点，最后一个成员离开后空框自动删除，节点和连线保留。

## Vue 与 React 接入

给 [GraphCanvas](/components/graph.md) 开启 `selectionTools`，设置 `readOnly` 为 `false`，并接收 `selectionEdit` 事件。每次应用只需把 `changes` 里的字段一起合入当前视图。没有选中节点、只读、筛选预览和三维模式下，内置面板都不可用。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { shallowRef } from 'vue'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/vue/graph'
import type { StrataData, WorkspaceView, WorkspaceSelectionResult } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const graph = shallowRef<GraphCanvasHandle>()
const view = shallowRef<WorkspaceView>({ positions: new Map(), nodeStyles: new Map() })
function apply({ changes }: WorkspaceSelectionResult) {
  view.value = { ...view.value, ...changes }
}
</script>

<template>
  <GraphCanvas ref="graph" :data="data" :read-only="false" selection-tools
    :positions="view.positions" :node-styles="view.nodeStyles"
    :frames="view.frames" :locked-ids="view.lockedIds"
    @selection-edit="apply" @positions="view = { ...view, positions: $event ?? new Map() }"
    locale="zh-CN" style="height: 480px" />
</template>
```
```tsx [React]
import { useRef, useState } from 'react'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import type { StrataData, WorkspaceView } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function OrderGraph({ data }: { data: StrataData }) {
  const graph = useRef<GraphCanvasHandle>(null)
  const [view, setView] = useState<WorkspaceView>(() => ({
    positions: new Map(), nodeStyles: new Map(),
  }))
  return <GraphCanvas handleRef={graph} data={data} view={view} selectionTools readOnly={false}
    onSelectionEdit={({ changes }) => setView(prev => ({ ...prev, ...changes }))}
    onPositions={positions => setView(prev => ({ ...prev, positions: positions ?? new Map() }))}
    locale="zh-CN" style={{ height: 480 }} />
}
```
:::

React 如果另传了 `lockedIds`，它会覆盖 `view.lockedIds`，请同步更新该属性。示例统一从 `view` 读取位置锁。

## 自定义工具栏

[WorkspaceCanvas](/components/canvas.md) 和 GraphCanvas 都提供 `editSelection()`。下面的代码放在上例的点击处理函数里。预览只计算结果。提交时如有实际变化，组件会发出一次事件，调用方无需再次合并返回值。

::: code-group
```ts [Vue]
const edit = { style: { color: '#087864' }, locked: true }
const preview = graph.value?.editSelection(edit, { preview: true })
if (preview?.changedIds.length) graph.value?.editSelection(edit)
```
```ts [React]
const edit = { style: { color: '#087864' }, locked: true }
const preview = graph.current?.editSelection(edit, { preview: true })
if (preview?.changedIds.length) graph.current?.editSelection(edit)
```
:::

| `WorkspaceSelectionEdit` 字段 | 行为 |
| --- | --- |
| `frame: { action: 'create', title, color }` | 新建分组。可传唯一的 `id`，省略时生成可用 ID。 |
| `frame: { action: 'add', id }` | 加入已有分组，保留原有成员。创建和加入时都可显式传 `move: true`，允许从其他框移入。 |
| `frame: { action: 'update', title, color }` | 更新整组的名称或颜色。必须完整选中一个框的全部成员。 |
| `frame: { action: 'remove' }` | 将选中节点移出各自的分组，自动清理空框。 |
| `style` | 合并 [节点样式](/components/canvas.md)。`{ color: null }` 只清除颜色，`null` 清除全部样式覆盖。 |
| `locked` | `true` 锁定位置，`false` 解锁。锁定节点仍可改样式和分组。 |

折叠后只编辑可见选区，隐藏成员仍保留在原框。分组框只改变二维工作区的展示，不改变图数据中的父子关系、业务图层和三维布局。空选区或禁止提交时实例方法返回 `null`。没有实际变化时 `changedIds` 为空，不发事件。

## 一步撤销

使用 `GraphCanvas` 时，可以直接接入[工作区编辑器](./graph-containers.md#统一撤销与重做)，让批量编辑与拖动、改接等操作共同撤销。下面演示应用自行管理工作区快照的方式。

使用 `editWorkspaceSelection(data, view, ids, edit)` 可以脱离画布批量编辑。将返回的 `changes` 合成一个[工作区快照](/guide/workspaces.md)，只提交一次。下面的例子假设两个节点都还没加入分组。

```ts
import { createGraphWorkspace, createWorkspaceHistory, editWorkspaceSelection,
  readGraphWorkspace, type StrataData, type WorkspaceView } from 'dtjoy-graph/headless'

export function groupServices(data: StrataData, view: WorkspaceView) {
  const history = createWorkspaceHistory(createGraphWorkspace(data, view))
  const result = editWorkspaceSelection(data, view, ['pay', 'stock'], {
    frame: { action: 'create', title: '核心服务', color: '#087864' },
    style: { shape: 'pill' },
    locked: true,
  })
  history.commit(createGraphWorkspace(data, { ...view, ...result.changes }), history.revision)
  history.undo(history.revision)
  return readGraphWorkspace(history.snapshot()).view
}
```

独立函数要求明确传入非空的有效节点 ID。无效颜色、失效 ID 或分组冲突会在提交前抛出 `TypeError`，传入的数据和视图保持不变。分组冲突可用 `WorkspaceFrameError` 的 `code` 和 `frameId` 定位。
