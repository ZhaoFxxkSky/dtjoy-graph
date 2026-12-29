---
title: 图实例与状态同步
description: 用无框架依赖的图实例管理图数据、选区、折叠、筛选和 2D / 3D 模式，在 Vue 和 React 的 GraphCanvas 之间同步状态。
---

# 图实例与状态同步

一个画布只需传 `data`。需要让多个画布、外部工具栏或属性面板操作同一张图时，创建一个 `GraphInstance`，给每个 `GraphCanvas` 传入同一个 `instance`。实例可以在 Node.js 中创建和更新。

## 创建实例

```ts
import { createGraphInstance, type StrataData } from 'dtjoy-graph/headless'

export function createDiagram(data: StrataData) {
  const graph = createGraphInstance(data, { mode: '2d' })
  const stop = graph.subscribe(({ previous, current, changed, source }) => {
    console.log(source, previous.revision, current.revision, changed)
  })
  return { graph, stop }
}
```

由宿主创建一次并传给下方组件。宿主销毁时调用 `stop()`，释放上面注册的日志监听。画布会自动管理自己的订阅。在服务端渲染时，为每个请求单独创建实例。

## Vue 与 React 接入

下面两个组件都接收同一个类型的 `graph`。主画布可切换 2D 和 3D，第二张画布固定为 2D。选中节点、筛选或折叠时，两张画布同步更新。缩放和移动镜头只影响当前画布。要使用 3D，请先按[安装说明](/guide/installation.md)安装 `three`。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import type { GraphInstance } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ graph: GraphInstance }>()
</script>

<template>
  <button @click="graph.update({ selectedIds: [], filter: null })">
    取消选择并清除筛选
  </button>
  <GraphCanvas :instance="graph" search filterable locale="zh-CN"
    style="height: 420px" />
  <GraphCanvas :instance="graph" mode="2d" hide-mode-controls
    locale="zh-CN" style="height: 260px" />
</template>
```

```tsx [React]
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import type { GraphInstance } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Diagram({ graph }: { graph: GraphInstance }) {
  return <>
    <button onClick={() => graph.update({ selectedIds: [], filter: null })}>
      取消选择并清除筛选
    </button>
    <GraphCanvas instance={graph} search filterable locale="zh-CN"
      style={{ height: 420 }} />
    <GraphCanvas instance={graph} mode="2d" hideModeControls
      locale="zh-CN" style={{ height: 260 }} />
  </>
}
```

:::

使用[独立分包](/guide/packages.md)时，从 `@dtjoy-graph/interaction` 导入实例与类型，画布和样式从对应的 `@dtjoy-graph/vue` 或 `@dtjoy-graph/react` 子路径导入。已有的 `@dtjoy-graph/core/headless` 导入也可以保留。

要在多个画布中共用业务操作，或退回上一次选区与筛选，参见[插件命令与浏览历史](./graph-plugins.md)。

## 批量编辑与撤销

多个画布共用一份数据时，在宿主中只创建一个 `bindGraphEditor(graph)`，让所有工具栏共用它。一次 `apply` 可以同时新增节点、建立连线并选中新节点。每个画布都只收到一次更新。

把下面的代码保存为 `session.ts`。示例使用[分包指南中的交易图](/guide/packages.md#校验数据)，要求已有 `shop` 层和 `pay` 节点。

```ts
import { createGraphInstance, bindGraphEditor, type StrataData } from 'dtjoy-graph/headless'

export function createSession(data: StrataData) {
  const graph = createGraphInstance(data)
  const editor = bindGraphEditor(graph, { historyLimit: 50 })
  function addLog() {
    if (graph.has('node', 'log')) return
    editor.apply([
      { type: 'addNode', node: { id: 'log', label: '支付日志', layer: 'shop' } },
      { type: 'addRelation', relation: { source: 'pay', target: 'log' } },
    ], { selectedIds: ['log'] })
  }
  return { graph, editor, addLog }
}

export type Session = ReturnType<typeof createSession>
```

宿主调用一次 `createSession(data)`。将返回值传给下方组件，也可以将其中的 `graph` 传给其他画布。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import type { Session } from './session'

defineProps<{ session: Session }>()
</script>

<template>
  <button @click="session.addLog()">添加日志节点</button>
  <button @click="session.editor.undo()">撤销</button>
  <button @click="session.editor.redo()">重做</button>
  <GraphCanvas :instance="session.graph" mode="2d" hide-mode-controls style="height: 360px" />
</template>
```

```tsx [React]
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import 'dtjoy-graph/react/workspace.css'
import type { Session } from './session'

export function Editor({ session }: { session: Session }) {
  return <>
    <button onClick={session.addLog}>添加日志节点</button>
    <button onClick={() => session.editor.undo()}>撤销</button>
    <button onClick={() => session.editor.redo()}>重做</button>
    <GraphCanvas instance={session.graph} mode="2d" hideModeControls style={{ height: 360 }} />
  </>
}
```

:::

- `apply(edits, selection?)` 的第二个参数可以传 `{ selectedIds: ['log'] }` 或 `{ edgeId: 'call' }`。数据没有变化时，选区也保持不变。校验失败或 `beforeCommit` 抛错时，整批操作取消，保留重做记录。
- `undo()` 和 `redo()` 恢复数据和当时的选区，镜头与 2D / 3D 模式保持当前值。折叠和筛选会根据有效节点重新校验。没有可用历史时返回当前快照。
- `canUndo`、`canRedo` 是同步读取的布尔值。需要更新按钮状态时，在 `graph.subscribe` 中读取它们。订阅回调报错发生在提交之后，已发布的变更依然有效。
- 宿主用 `graph.update({ data: newData })` 替换整份数据后，原编辑历史失效。要让画布的坐标、样式、分组与图结构共同撤销，请使用[工作区编辑器](./graph-containers.md#统一撤销与重做)。自行管理文件版本时可用[工作区历史](/workspace.zh-CN.md)。

独立分包项目从 `@dtjoy-graph/editor` 导入 `bindGraphEditor`。只需要在服务端编辑数据时可以直接使用 `createGraphEditor(data)`。

## 状态与事件

| API | 行为 |
| --- | --- |
| `createGraphInstance(data, initial?)` | 校验图数据，按初始选区、筛选、折叠和模式创建实例。初始 `revision` 为 0。 |
| `graph.getSnapshot()` | 同步读取 `GraphState`。没有新提交时返回相同引用。 |
| `graph.has(kind, id)` | 在原始图中查找节点（`'node'`）或连线（`'edge'`），返回布尔值。复用实例索引，折叠和筛选不会改变查询结果。 |
| `graph.update(patch)` | 一次提交多个字段，返回更新后的快照。非法数据或参数会使整次更新失败。相同状态不递增版本，也不发通知。 |
| `graph.subscribe(listener)` | 每次提交后同步通知一次，返回取消订阅函数。`GraphChange` 包含 `previous`、`current`、`changed` 和 `source`。 |

`source` 为 `api` 或 `canvas`。例如搜索折叠分支内的节点，画布会在同一次提交中展开父级并更新选区。其他画布读取新快照时不会重复触发操作事件。监听器内不能同步再次提交。如果监听器抛错，其他监听器仍会收到通知，最后以 `AggregateError` 报告，已提交的快照保留。

| `GraphUpdate` 字段 | 规则 |
| --- | --- |
| `data` | 用新对象替换整张图，自动清理失效的节点、边、折叠父级和筛选起点。数据按引用共享，请勿原地修改。 |
| `selectedIds` | 节点 ID 数组，按传入顺序去重。选择节点会清除已选边，传 `[]` 清空整个选区。 |
| `edgeId` | 选边时清空节点选区。传 `null` 取消选边。不能同时提交非空节点选区和边 ID。 |
| `collapsedIds` | 只保留原图中有子节点的 ID。空数组展开全部。 |
| `filter` | [筛选条件](/guide/filtering.md)或 `null`。筛选隐藏节点时保留原图的选区。空的 `roots` 数组匹配零个节点。 |
| `mode` | 请求 `'2d'` 或 `'3d'`。每张画布独立处理过渡、资源加载和可用性。 |

## 受控参数

- `data` 和 `instance` 二选一。原有 `data` 接入方式继续可用。两种方式的参数类型分别为 `GraphCanvasProps` 和 `GraphInstanceCanvasProps`。
- 显式传入的 `mode`、`filter` 或 `collapsedIds` 由宿主管理。`selectedIds` 和 `edgeId` 共用一个选区，任一参数受控时整组选区交给宿主。Vue 的 `selectedId` 也遵循此规则。
- 受控字段的交互仍触发组件事件，由宿主决定是否回写。其他字段通过实例同步。仅监听实例事件时，不需要在组件回调里重复调用 `update`。
- 相机、卡片坐标、样式和编辑历史由画布或宿主管理。要保存镜头请使用[视图快照](/guide/bookmarks.md)。编辑后可将新的图数据提交给实例。实时读数使用[指标源](/guide/live-metrics.md)单独更新。
