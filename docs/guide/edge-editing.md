---
title: 连线编辑与手动路径
description: 用 Vue 和 React 编辑连线端点与路径，对选区内的连线批量设置颜色、宽度、线型和流速。
---

<script setup>
import EdgeEditDemo from '../.vitepress/demos/EdgeEditDemo.vue'
</script>

# 连线编辑与手动路径

拖动「写入」线上的实心圆点，或拖出一个 **＋** 添加控制点。点 **编辑连线**，把终点换成「审计日志」，选择「实时」端口，勾选「恢复自动路径」再应用。点 **撤销**，原来的端口和路径会一起恢复。

<ClientOnly>
  <EdgeEditDemo />
</ClientOnly>

## 操作方法

| 目的 | 操作 |
| --- | --- |
| 修改路径 | 选中连线，拖动圆点。拖动时按 Esc 取消，松开才提交。双击实心点或按 Delete 删除。 |
| 键盘微调 | 用 Tab 聚焦 ＋，按 Enter 或空格插入。方向键每次移动 1 个画布单位，按住 Shift 移动 10 个单位。 |
| 修改端点 | 在「编辑连线」中更换起点、终点或命名端口。改接会保留原 ID、标签、属性、样式和控制点。 |
| 批量改色 | 按住 Shift 选中多个节点，编辑范围默认为选区内部。也可以切到「全部可见连线」。只有当前连线能改接或重置路径。 |

示例禁止自环、同端口的同向重复连接和有向环。试着把「写入」的终点设为「支付服务」，面板会说明原因并禁用应用按钮。更多规则见[端口与连线规则](/guide/connections.md)。

## Vue 与 React 接入

开启 `edgeTools` 并设置 `readOnly` 为 `false`。每次提交时，将新的 `data` 和 `edgeStyles` 一起交给组件。下面的示例用 `initialData` 初始化，连线 ID 由 `relationId` 决定。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { shallowRef } from 'vue'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import type { StrataData, WorkspaceEdgeResult, WorkspaceEdgeStyle } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const props = defineProps<{ initialData: StrataData }>()
const state = shallowRef({
  data: props.initialData,
  edgeStyles: new Map<string, WorkspaceEdgeStyle>(),
})
function apply({ data, edgeStyles }: WorkspaceEdgeResult) {
  state.value = { data, edgeStyles }
}
</script>

<template>
  <GraphCanvas :data="state.data" :edge-styles="state.edgeStyles"
    edge-tools :read-only="false" locale="zh-CN"
    :connection-rules="{ allowSelf: false, acyclic: true }"
    style="height: 480px" @edge-edit="apply" />
</template>
```

```tsx [React]
import { useState } from 'react'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import type { StrataData, WorkspaceEdgeResult, WorkspaceView } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Editor({ initialData }: { initialData: StrataData }) {
  const [state, setState] = useState<{ data: StrataData, view: WorkspaceView }>(() => ({
    data: initialData,
    view: { positions: new Map(), nodeStyles: new Map() },
  }))
  function apply({ data, edgeStyles }: WorkspaceEdgeResult) {
    setState(prev => ({ data, view: { ...prev.view, edgeStyles } }))
  }
  return <GraphCanvas data={state.data} view={state.view}
    edgeTools readOnly={false} locale="zh-CN"
    connectionRules={{ allowSelf: false, acyclic: true }}
    style={{ height: 480 }} onEdgeEdit={apply} />
}
```
:::

仅使用 [WorkspaceCanvas](/components/canvas.md) 时，提供编辑回调并打开编辑模式即可拖动控制点。`GraphCanvas` 的面板在只读、筛选预览、切换动画和三维模式中禁用。折叠后临时指向父节点的连线不参与改接和批量编辑。回到二维并展开节点，手动路径仍在。

## 自定义路径与保存

`edgeStyles` 中的 `waypoints` 按起点到终点的顺序存储 1 至 16 个控制点。坐标使用二维画布单位，范围为 −100000 至 100000。缩放和移动视口不会改变它们。手动路径优先于自动路由，拖动节点时控制点留在原处。命名端口保留水平进出段。使用 `smart` 时可通过 `getRoutingReport()` 检查遮挡。

以下逻辑供 Vue 和 React 共用。一次提交同时保存改接、样式和路径，方便[撤销与重做](/guide/workspaces.md)。

```ts
import {
  createGraphWorkspace, createWorkspaceHistory, editWorkspaceEdges,
  type StrataData, type WorkspaceView,
} from 'dtjoy-graph/headless'

export function reroute(data: StrataData, view: WorkspaceView) {
  const history = createWorkspaceHistory(createGraphWorkspace(data, view))
  const result = editWorkspaceEdges(data, view.edgeStyles, ['write'], {
    reconnect: { source: 'pay', sourcePort: '入账', target: 'audit', targetPort: '实时' },
    waypoints: [{ x: -72, y: 30 }, { x: 70, y: 30 }],
    style: { pattern: 'dashed', width: 3, flow: 'slow' },
  }, { allowSelf: false, acyclic: true })
  if (result.changedIds.length) {
    const next = createGraphWorkspace(result.data, { ...view, edgeStyles: result.edgeStyles })
    history.commit(next, history.revision)
  }
  return history
}
```

- 传入多个连线 ID 时只能修改 `style`。`style: { color: null }` 清除颜色覆盖，`style: null` 清除全部外观覆盖并保留路径。
- 用 `waypoints: null` 恢复自动路由。旧工作区没有该字段时继续按原规则布线。
- 改接违反规则时会抛出 `WorkspaceReconnectError`。读取 `error.issue.code` 和 `error.issue.message` 可在宿主界面展示原因。输入的图和样式表保持原样。
