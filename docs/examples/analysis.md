---
aside: false
pageClass: dt-cases
title: 最短路径与影响分析
description: 用 dtjoy-graph 的图分析索引查找两个服务间的最短路径，再反向追溯一次数据表变更会影响哪些调用方。
---

<script setup>
import AnalysisDemo from '../.vitepress/demos/AnalysisDemo.vue'
</script>

# 最短路径与影响分析

库存表要调整字段，商城前台和商家后台会受影响吗？下面的图用箭头表示「调用方 → 依赖项」。**沿箭头找最短路径，逆着箭头找受影响的调用方。**

<ClientOnly>
  <AnalysisDemo />
</ClientOnly>

## 试一试

切换 **2D / 3D**，起终点、路径和过滤条件保持不变。在三维视图里拖动旋转、滚轮缩放。选择「起点」或「终点」，再点图中节点修改查询。

1. 保持默认终点「库存表」，点击「商家后台」。高亮路径会切换到商家后台，经订单服务、库存服务到达库存表，共 3 跳。
2. 把影响范围改为「仅 1 跳」。列表只剩直接读取库存表的库存服务。上方的路径保持不变，跳数限制只作用于影响分析。
3. 勾选「仅看服务调用」。连到库存表的读取关系被排除，路径不可达。将终点改为「库存服务」，即可看到保留下来的调用链。
4. 交换起点和终点，观察有向关系的变化。也可以选两个相同的节点，查看零跳路径。

## 用同一份索引回答两个问题

`createAnalysisIndex(data)` 接收完整的 `StrataData`。图数据不变时，切换起点、终点和过滤条件都可以复用该索引。更换数据版本后重新创建索引。

```ts
import { createAnalysisIndex, type StrataData } from 'dtjoy-graph/headless'

export function inspect(data: StrataData, source: string, target: string) {
  const index = createAnalysisIndex(data)
  const path = index.shortestPath({ source, target, direction: 'outgoing' })
  const impact = index.impact({ root: target, direction: 'incoming', maxHops: 2 })
  return { path, impact }
}
```

| 结果 | 在示例中的用途 |
| --- | --- |
| `path.nodes` | 按顺序显示节点名称。起终点相同时只含一个节点，不可达时整个 `path` 为 `null`。 |
| `path.relations` | 按原始关系 ID 高亮连线。数组长度就是跳数，关系权重不参与计算。 |
| `impact.hits` | 列出每个可达调用方及其最短距离，不含根节点。点击一项会把它设为新的起点。 |
| `impact.truncated` | 只有确实遗漏了可达节点才为 `true`。可据此提示用户放宽查询范围。 |

示例中的 `call` 表示服务调用，`read` 表示读取数据库。省略 `types` 会遍历所有关系，包括没有类型的边。勾选过滤条件时，两次查询都传入 `types: ['call']`。若数据中箭头从依赖项指向调用方，请相应交换查询方向。

## 在两个视图间共享选择

把选中的节点 ID 存在父组件中，二维画布用 `selectedId` 读取，三维画布在引擎准备好时调用 `select`。下面是最小示例，切换时只挂载一个视图。传入与上方同格式的 `data`，或者使用文末的订单数据。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { ref } from 'vue'
import { StrataCanvas } from 'dtjoy-graph/vue'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import type { StrataData } from 'dtjoy-graph'

const props = defineProps<{ data: StrataData }>()
const selected = ref(props.data.nodes[0]?.id)
const spatial = ref(false)
</script>

<template>
  <button @click="spatial = !spatial">{{ spatial ? '返回 2D' : '切到 3D' }}</button>
  <StrataCanvas v-if="spatial" :data="data" style="height: 420px"
    @ready="engine => engine.select(selected ?? null)"
    @select="event => selected = event.node?.id"
    @error="spatial = false" />
  <WorkspaceCanvas v-else :data="data" :selected-id="selected"
    @select="selected = $event" style="height: 420px" />
</template>
```

```tsx [React]
import { useState } from 'react'
import { StrataCanvas } from 'dtjoy-graph/react'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import 'dtjoy-graph/react/styles.css'
import type { StrataData } from 'dtjoy-graph'

export function Graph({ data }: { data: StrataData }) {
  const [selected, select] = useState<string | undefined>(data.nodes[0]?.id)
  const [spatial, setSpatial] = useState(false)
  return <>
    <button onClick={() => setSpatial(!spatial)}>
      {spatial ? '返回 2D' : '切到 3D'}
    </button>
    {spatial
      ? <StrataCanvas data={data} style={{ height: 420 }}
          onReady={engine => { engine.select(selected ?? null) }}
          onSelect={({ node }) => select(node?.id)}
          onError={() => setSpatial(false)} />
      : <WorkspaceCanvas data={data} style={{ height: 420 }}
          selectedIds={selected ? [selected] : []}
          onSelect={ids => select(ids[0])} />}
  </>
}
```

:::

在线示例额外保留了二维画布的平移与缩放，在三维首帧就绪后过渡。回到二维时缓存 `strata.view`，再次进入同一张图时用 `setView` 恢复镜头。浏览器不支持 WebGL 2 时可以继续使用二维视图。

::: details 订单数据和分层布局 · commerce.ts
<<< @/.vitepress/demos/commerce.ts
:::

## 相关参考

- [最短路径与环路](/headless.zh-CN.md#最短路径与环路) 介绍方向选项、关系 ID 和并列路径的选择规则。
- [影响分析](/headless.zh-CN.md#影响分析) 介绍如何还原影响路径、导出报告和比较两个图版本。
