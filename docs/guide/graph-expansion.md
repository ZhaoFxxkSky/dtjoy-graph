---
title: 按需加载子图
description: 在 Vue 和 React 的 GraphCanvas 中从远程接口展开邻居，取消请求、重试失败的节点，并保留其他分支共用的节点与连线。
---

<script setup>
import GraphExpansionDemo from '../.vitepress/demos/GraphExpansionDemo.vue'
</script>

# 按需加载子图

图很大时，可以先显示入口节点。用户展开某个节点时，`graphExpansionPlugin` 才向应用请求它的邻居。已有数据只需控制显隐时，使用[折叠与展开](./folding.md)或[筛选](./filtering.md)即可。

示例默认选中支付服务。点「展开邻居」，看新节点从支付服务移向空位。再右键点库存服务，选择「展开邻居」。两个服务共用风控服务，收起其中一个后，另一个仍能访问风控服务。

<ClientOnly>
  <GraphExpansionDemo />
</ClientOnly>

示例从本站请求 JSON 文件。移动端可以点选节点后操作底栏。点「命令」并选择「收起全部邻居」回到最初的三个节点。

## 接入数据源

将下面的代码保存为 `explorer.ts`，把请求地址换成自己的接口。分包使用时，三个入口分别为 `@dtjoy-graph/interaction`、`@dtjoy-graph/interaction/plugins` 和 `@dtjoy-graph/interaction/expansion`。

```ts
import { createGraphInstance, type StrataData } from 'dtjoy-graph/headless'
import { createGraphPluginHost } from 'dtjoy-graph/plugins'
import { graphExpansionPlugin, type GraphFragment } from 'dtjoy-graph/expansion'

export function createExplorer(data: StrataData) {
  const graph = createGraphInstance(data)
  const plugins = createGraphPluginHost(graph)
  const expansion = plugins.use(graphExpansionPlugin({
    async load(id, { signal }): Promise<GraphFragment> {
      const response = await fetch('/api/neighbors/' + encodeURIComponent(id), { signal })
      if (!response.ok) throw new Error('加载邻居失败 ' + response.status)
      return response.json()
    },
  }))
  return { graph, plugins, expansion }
}
```

每次响应只需包含新增节点和连线。下面的连线从已有的 `pay` 指向新节点，`service` 层已经在原图中。如果返回新的层，放进可选的 `layers` 数组。

```json
{
  "nodes": [{ "id": "risk", "layer": "service", "label": "风控服务" }],
  "relations": [{ "source": "pay", "target": "risk" }]
}
```

## 接入画布

下面两个组件接收同一格式的初始数据。需要多个画布共享请求和展开状态时，在共同的父组件中创建一次 `createExplorer`，把同一份 `graph` 和 `plugins` 传给它们。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import type { StrataData } from 'dtjoy-graph/headless'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { createExplorer } from './explorer'

const props = defineProps<{ data: StrataData }>()
const session = shallowRef<ReturnType<typeof createExplorer>>()
watch(() => props.data, (data, _, onCleanup) => {
  const next = createExplorer(data)
  session.value = next
  onCleanup(next.plugins.dispose)
}, { immediate: true })
</script>

<template>
  <GraphCanvas v-if="session" :instance="session.graph" :plugins="session.plugins"
    command-palette incremental :motion="true"
    locale="zh-CN" style="height: 420px" @graph-error="console.error" />
</template>
```

```tsx [React]
import { useEffect, useState } from 'react'
import type { StrataData } from 'dtjoy-graph/headless'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import 'dtjoy-graph/react/workspace.css'
import { createExplorer } from './explorer'

export function Explorer({ data }: { data: StrataData }) {
  const [session, setSession] = useState<ReturnType<typeof createExplorer>>()
  useEffect(() => {
    const next = createExplorer(data)
    setSession(next)
    return next.plugins.dispose
  }, [data])
  if (!session) return null
  return <GraphCanvas instance={session.graph} plugins={session.plugins}
    commandPalette incremental motion
    locale="zh-CN" style={{ height: 420 }} onGraphError={console.error} />
}
```

:::

## 保持展开前的位置

`incremental` 让画布记住已有节点的二维中心。配合 `motion`，新节点从最近的已有邻居出发，连线随节点移动。收起时，移除的节点立刻退出选区与命中检测。动画结束前调用 `getPositions()` 也能拿到最终坐标。

自动取景会随分支大小调整。手动平移或缩放后，画布会保留你的视角。如果新节点在屏幕外，点「适应画布」或调用 `fit()` 查看全图。布局参数、显式坐标和三维视图的处理见[保留已有位置](./layout.md#保留已有位置)。

## 控制加载和回收

底栏和命令面板作用于单选节点。右键菜单作用于点击的节点，保留原选区。可以用 `toolbar: false` 隐藏底栏的三个按钮，或提供纯函数 `canExpand(id, state)` 排除叶子节点。

| 接口 | 行为 |
| --- | --- |
| `await expansion.expand(id)` | 加载成功返回 `true`。同一节点共享请求，不同节点可并发。节点不存在、已展开、不可展开或请求被取消时返回 `false`。 |
| `expansion.cancel(id)` | 立即结束等待并通过 `AbortSignal` 通知加载器取消请求。加载器忽略信号时，迟到的响应也会被丢弃。 |
| `expansion.collapse(id)` | 收起分支并取消已失去入口的后续请求。其他分支所需的节点、连线、父节点和层会保留。 |
| `expansion.collapseAll()` | 取消所有加载，清除失败记录，恢复本轮展开前的图数据。 |
| `expansion.status(id)` | 返回 `idle`、`loading`、`expanded` 或 `error`。接口返回空数组也算已展开，收起后可再次请求。 |
| `expansion.error(id)` | 获取最近一次加载错误。再次展开该节点即可重试。 |
| `expansion.loadingIds`、`expansion.expandedIds` | 读取当前加载和展开的节点列表。自定义面板可通过 `plugins.subscribe` 更新。 |

## 数据一致性

- 每个响应按节点 ID、层 ID 和连线 ID 合并。未提供连线 ID 时使用 `source|type|target`。相同记录沿用原图的标签和属性。节点归属层、父节点、节点类型或连线端点等信息冲突时，整次加载失败。
- 每次合并默认最多保留 60 个节点、200 条连线，匹配 `GraphCanvas` 的容量。无界面场景可以通过 `maxNodes`、`maxRelations` 调整。超出上限或数据校验失败时，保留当前图，可以先收起其他分支再重试。
- 展开和收起会保留 2D / 3D 模式以及仍有效的选区。筛选条件继续生效，因此新节点可能暂时不可见。数据变化会重置[浏览历史](./graph-plugins.md#后退和前进)和[绑定编辑器的撤销历史](./graph-instance.md#批量编辑与撤销)。
- 通过 `graph.update({ data })` 替换图数据后，插件取消旧请求，以新数据为起点。卸载插件会停止请求，保留已合并的数据。如需还原，请先调用 `expansion.collapseAll()`。
