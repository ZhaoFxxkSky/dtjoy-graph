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

使用[独立分包](/guide/packages.md)时，从 `@dtjoy-graph/core/headless` 导入实例与类型，画布和样式从对应的 `@dtjoy-graph/vue` 或 `@dtjoy-graph/react` 子路径导入。

## 状态与事件

| API | 行为 |
| --- | --- |
| `createGraphInstance(data, initial?)` | 校验图数据，按初始选区、筛选、折叠和模式创建实例。初始 `revision` 为 0。 |
| `graph.getSnapshot()` | 同步读取 `GraphState`。没有新提交时返回相同引用。 |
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
