---
title: 搜索与定位
description: 在二维和三维图中按名称或 ID 搜索节点，展开必要的父节点并查看有向最短路径。提供 Vue 和 React 示例。
---

<script setup>
import SearchDemo from '../.vitepress/demos/SearchDemo.vue'
</script>

# 搜索与定位

在右上角输入 **退处** 或 **rfnd**，按回车。画布会展开「清结算」，将「退款处理」移到中央。点「查看全图」可以看到从收银台出发的调用路径，「消息中心」仍保持收起。

<ClientOnly>
  <SearchDemo />
</ClientOnly>

切到 **3D**，再搜「短信」。切回 **2D** 时，「短信通知」仍然在中央。两种视图共用选区、折叠状态和路径。按 ↑ 或 ↓ 选择结果，按 Esc 关闭列表。点击搜索框里的 × 可清除搜索高亮，已经展开的分支和选区会保留。

## Vue 与 React 接入

给 [GraphCanvas](/components/graph.md) 添加 `search` 即可按节点 ID 和所有语言的名称查找。要显示调用路径，把起点 ID 传给 `search.from`。下面的组件接收完整的 `data`，以收银台 `checkout` 为起点，默认收起清结算 `settle` 的子节点。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import type { StrataData, WorkspaceLocation } from 'dtjoy-graph/headless'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const collapsed = ref(['settle'])
const result = shallowRef<WorkspaceLocation | null>(null)
</script>

<template>
  <GraphCanvas :data="data" locale="zh-CN" style="height: 420px"
    :search="{ from: 'checkout' }"
    v-model:collapsed-ids="collapsed"
    @locate="result = $event" />
  <output v-if="result">{{ result.path?.nodes.join(' → ') ?? result.id }}</output>
</template>
```

```tsx [React]
import { useState } from 'react'
import type { StrataData, WorkspaceLocation } from 'dtjoy-graph/headless'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import 'dtjoy-graph/react/workspace.css'

export function PaymentSearch({ data }: { data: StrataData }) {
  const [collapsed, setCollapsed] = useState(['settle'])
  const [result, setResult] = useState<WorkspaceLocation | null>(null)
  return <>
    <GraphCanvas data={data} light locale="zh-CN" style={{ height: 420 }}
      search={{ from: 'checkout' }}
      collapsedIds={collapsed} onCollapsedChange={setCollapsed}
      onLocate={setResult} />
    {result && <output>{result.path?.nodes.join(' → ') ?? result.id}</output>}
  </>
}
```
:::

- **匹配顺序**　输入 `rfnd` 可以按顺序跳过 `refund` 中的部分字母。完整匹配排在前面，其次是前缀、连续片段和间隔匹配。支持全半角和英文大小写，不做拼音转换或错别字纠正。传 `{ fuzzy: false }` 可限定为连续片段。
- **自动展开**　只展开目标和路径中各节点的必要祖先。如果传了 [collapsedIds](./folding.md)，请像上例一样接收更新。只传固定的折叠列表时，选到隐藏项会提示先展开父节点。
- **定位结果**　`@locate` 或 `onLocate` 返回目标 `id`、本次展开的 `expandedIds`、仍收起的 `collapsedIds` 和 `path`。路径沿关系方向计算，`nodes` 是节点 ID 序列，`relations` 是实际经过的关系 ID。起点缺失或不可达时 `path` 为 `null`，仍会定位目标。清除搜索时回调收到 `null`，恢复外部 `pathIds` 的高亮。

## 接入自己的搜索框

`searchNodes` 默认按连续片段匹配，结果保持原始顺序。传入 `fuzzy: true` 才会启用上面的匹配排序。`locateWorkspaceNode` 返回展开和定位所需的数据，目标不存在时返回 `null`。两者都不会修改原图。

```ts
import { searchNodes, locateWorkspaceNode, type StrataData } from 'dtjoy-graph/headless'

export function findPayment(data: StrataData, query: string, collapsedIds: string[]) {
  const { hits } = searchNodes(data, { query, fuzzy: true, limit: 8, locale: 'zh-CN' })
  const first = hits[0]
  return first ? locateWorkspaceNode(data, first.id, { from: 'checkout', collapsedIds }) : null
}
```

使用 [WorkspaceCanvas](/components/canvas.md) 时，先应用结果中的 `collapsedIds`，等画布更新后再调用 `focusNode(id, { duration: 360 })`。在二维画布上拖动或滚轮缩放可以中断移动。系统启用减少动态效果时直接居中。

## 大图搜索

内置搜索覆盖传给 `GraphCanvas` 的整张图，包括折叠的节点。画布上限按原图计算，为 60 个节点、200 条关系。更大规模时可在原图上调用 `searchNodes`，再用 [WorkspaceOverview](/components/overview.md) 或邻域查询展示命中位置。
