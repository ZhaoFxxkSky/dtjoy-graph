---
title: 筛选与隔离子图
description: 在 Vue 和 React 画布按图层、节点类型和关系类型筛选，隔离选中节点的上游和下游，恢复原图与镜头。
---

<script setup>
import FilterDemo from '../.vitepress/demos/FilterDemo.vue'
</script>

# 筛选与隔离子图

支付服务出了问题，哪些入口会受影响？点 **支付上游**，沿入边回看两跳，图中只剩商城前台、订单服务和支付服务。点 **下游写入** 可以看到支付服务直接写入交易流水，也会调用风控服务写入风控记录。

<ClientOnly>
  <FilterDemo />
</ClientOnly>

点 **恢复全图**，选中「订单服务」，再点 **隔离选中**。打开 **筛选**，将方向设为「下游」、跳数设为「2 跳」，勾选「调用」和「写入」。面板会预先显示节点和关系数量，点 **应用筛选** 后画布才更新。按 Esc 可以放弃本次修改。

切到 **3D**，试着旋转画布，再切换上面的两种预设。示例用 [spatialLayout](/components/graph.md#参数与事件) 固定服务和数据表在各层上的位置。默认三维布局会按筛选后的图重新计算。

## Vue 与 React 接入

给 [GraphCanvas](/components/graph.md) 加上 `filterable` 即可使用工具栏。省略 `filter` 时由组件保存筛选条件。需要在业务页面提供预设按钮时，像下面这样传入受控条件。示例接收完整图，支付服务的 ID 为 `pay`。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { shallowRef } from 'vue'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import type { StrataData, WorkspaceFilter } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const filter = shallowRef<WorkspaceFilter | null>(null)
const upstream: WorkspaceFilter = {
  roots: ['pay'], direction: 'incoming', maxHops: 2,
}
</script>

<template>
  <button @click="filter = upstream">支付上游</button>
  <button @click="filter = null">恢复全图</button>
  <GraphCanvas :data="data" v-model:filter="filter" filterable search
    locale="zh-CN" style="height: 460px" />
</template>
```

```tsx [React]
import { useState } from 'react'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import type { StrataData, WorkspaceFilter } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function PaymentGraph({ data }: { data: StrataData }) {
  const [filter, setFilter] = useState<WorkspaceFilter | null>(null)
  const upstream: WorkspaceFilter = {
    roots: ['pay'], direction: 'incoming', maxHops: 2,
  }
  return <>
    <button onClick={() => setFilter(upstream)}>支付上游</button>
    <button onClick={() => setFilter(null)}>恢复全图</button>
    <GraphCanvas data={data} filterable search light locale="zh-CN"
      filter={filter} onFilterChange={setFilter} style={{ height: 460 }} />
  </>
}
```
:::

## 组合条件

同一项选多个值时，匹配其中一个即可。不同项需要同时满足。比如图层选「服务层」和「存储层」，类型只选「数据表」，结果只保留这两层中的数据表。

| `WorkspaceFilter` 字段 | 含义 |
| --- | --- |
| `query`、`fuzzy` | 按名称和 ID 搜索。默认匹配连续片段，`fuzzy: true` 支持按顺序跳过字符。 |
| `layers`、`types` | 图层 ID、节点类型列表。按原始值精确匹配。 |
| `relationTypes` | 只沿这些类型的边查找邻居，结果也只画这些类型的边。单独使用时仍保留没有连线的节点。 |
| `roots` | 在符合条件的节点内，以一个或多个 ID 为起点求邻域并集。省略时不限制邻域。 |
| `direction` | `incoming` 沿入边找上游，`outgoing` 沿出边找下游，默认 `both` 双向。 |
| `maxHops` | 到任一起点的最短距离上限。默认 1，传 0 只留起点。 |

省略列表表示不限，传空数组表示不匹配任何值。失效或被排除的起点会被忽略。节点被排除后，遍历不会穿过它去寻找更远的节点。输出关系保留原方向，包括可见节点之间的平行边。

## 恢复视图

- 筛选临时展开命中的折叠节点，保留二维坐标，禁止位置编辑和新建连线。原始图与原来的 `collapsedIds` 不变。
- 筛选期间可以缩放、选择和[搜索](./search.md)，搜索范围限于当前结果。2D 和 3D 共用同一组条件。切换条件会清除临时搜索高亮。
- 点 **恢复全图** 或将 `filter` 设为 `null`，回到原来的节点、折叠状态和镜头。当前选区继续由选择事件管理。恢复后若选中节点处于折叠分支，展开该分支即可看到它。

## 独立计算

调用 `filterWorkspace` 可把结果交给列表、统计面板或二维 [WorkspaceCanvas](/components/canvas.md)。传给二维画布的 `data` 保持原图，`projection` 接收计算结果。移除 `projection` 即可退出预览。

```ts
import { filterWorkspace, type StrataData } from 'dtjoy-graph/headless'

export function paymentWrites(data: StrataData) {
  const result = filterWorkspace(data, {
    roots: ['pay'],
    direction: 'outgoing',
    maxHops: 2,
    relationTypes: ['调用', '写入'],
  })
  return {
    projection: result,
    hidden: result.hiddenIds.length,
    distance: result.distances.get('audit'),
  }
}
```

`result.data` 按原始顺序保留节点、关系和图层，`distances` 记录到最近起点的跳数。没有指定起点时距离表为空。结果会复用部分原始对象，请按只读数据使用。局部画布仍按完整输入检查 60 个节点、200 条关系的限制。处理大图时可先计算结果，再将足够小的 `result.data` 作为画布输入。
