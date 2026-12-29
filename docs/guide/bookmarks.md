---
title: 视图收藏与快照
description: 在 Vue 和 React 图谱组件中保存常用筛选、折叠、选区和镜头，在 2D 与 3D 之间恢复分析现场。
---

<script setup>
import BookmarkDemo from '../.vitepress/demos/BookmarkDemo.vue'
</script>

# 视图收藏与快照

点 **退款链路**，调整缩放，再点 **视图收藏**。输入「退款复核」并保存。切到 **支付概览**，重新打开收藏，点「退款复核」就能回到刚才的三个节点和镜头。

<ClientOnly>
  <BookmarkDemo />
</ClientOnly>

也可以切到 **3D**，旋转后另存一个视图，再从二维恢复它。切换过程中请等画面稳定后再保存。示例使用内存收藏，刷新页面后清空。

## Vue 与 React 接入

给 [GraphCanvas](/components/graph.md) 加上 `bookmarks` 即可开启。组件自行管理模式、选区和筛选条件。嵌套节点的折叠列表由业务页面持有，下面的写法会接收收藏恢复时的新列表。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/vue/graph'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const graph = shallowRef<GraphCanvasHandle>()
const collapsed = ref<string[]>([])
</script>

<template>
  <GraphCanvas ref="graph" :data="data" bookmarks filterable search
    v-model:collapsed-ids="collapsed" locale="zh-CN" style="height: 480px" />
</template>
```
```tsx [React]
import { useRef, useState } from 'react'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function OrderGraph({ data }: { data: StrataData }) {
  const graph = useRef<GraphCanvasHandle>(null)
  const [collapsed, setCollapsed] = useState<string[]>([])
  return <GraphCanvas handleRef={graph} data={data} bookmarks filterable search
    collapsedIds={collapsed} onCollapsedChange={setCollapsed}
    locale="zh-CN" style={{ height: 480 }} />
}
```
:::

### 刷新后保留收藏

将 `bookmarks` 换成带 `storageKey` 的对象即可写入当前浏览器的 `localStorage`。请用不同的键区分用户、项目和图数据版本。删除收藏也会更新对应的存储记录。

::: code-group
```vue [Vue]
<GraphCanvas :data="data" :bookmarks="{ storageKey: 'orders:v2' }" filterable />
```
```tsx [React]
<GraphCanvas data={data} bookmarks={{ storageKey: 'orders:v2' }} filterable />
```
:::

收藏包含用户填写的名称、筛选词和节点 ID。在共享设备或敏感业务中建议使用默认的内存模式。如果存储被禁用、空间不足、原记录损坏或检测到其他标签页写入，面板会提示本次修改只保留在当前组件内。

## 快照接口

无需打开内置面板也能通过实例保存和恢复。示例沿用上面的 `graph` 引用。快照可以直接用 `JSON.stringify` 序列化，读回时用 `readGraphView` 校验版本、筛选字段和镜头参数。

::: code-group
```ts [Vue]
import { readGraphView } from 'dtjoy-graph/headless'

function capture() {
  const view = graph.value?.captureView()
  return view ? JSON.stringify(view) : null
}

async function restore(json: string) {
  const view = readGraphView(JSON.parse(json))
  return await graph.value?.restoreView(view) ?? false
}
```
```ts [React]
import { readGraphView } from 'dtjoy-graph/headless'

// 在 OrderGraph 中使用
function capture() {
  const view = graph.current?.captureView()
  return view ? JSON.stringify(view) : null
}

async function restore(json: string) {
  const view = readGraphView(JSON.parse(json))
  return await graph.current?.restoreView(view) ?? false
}
```
:::

| 接口 | 行为 |
| --- | --- |
| `captureView()` | 返回独立的 `GraphViewSnapshot`。没有可见节点、正在切换或正在恢复时返回 `null`。 |
| `restoreView(snapshot)` | 返回 `Promise<boolean>`。成功后两个镜头均已更新。无匹配节点、调用被后一次恢复替代、受控状态未提交或三维不可用时返回 `false`。格式错误会拒绝 Promise。 |
| `readGraphView(value)` | 校验外部输入，返回副本。格式错误抛出 `TypeError`。 |
| `resolveGraphView(data, value)` | 校验后剔除已删除的节点、关系、无效折叠项和失效筛选起点。所有起点都失效时保留空列表，避免意外展示全图。 |

使用受控模式、筛选或选区时，要把对应事件中的值写回组件。未接收更新时，已发出的业务事件不会自动撤销。恢复期间请保持 `data` 引用稳定。

### 快照包含什么

- `mode`、`filter`、`selectedIds`、`edgeId` 和 `collapsedIds` 记录当前分析条件。即使筛选暂时展开了节点，也会保留原图的折叠列表。
- `camera2d` 保存画布中心的世界坐标和缩放比例。`null` 表示自动适配。`camera3d` 保存相机位置和目标点，第一次进入三维前为 `null`。
- 原始图、业务属性、节点位置编辑、撤销历史和临时搜索结果不写入快照。需要保存画布编辑时，请使用[工作区文件](/guide/workspaces.md)。
