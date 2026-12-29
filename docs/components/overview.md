---
title: 全图总览 · WorkspaceOverview
description: 在 Vue 和 React 中接入 Canvas 2D 全图浏览，搜索定位节点、控制视口并读取实时绘制指标。
---

<script setup>
import { useData } from 'vitepress'
import OverviewDemo from '../.vitepress/demos/OverviewDemo.vue'

const { isDark } = useData()
</script>

# 全图总览 WorkspaceOverview

用 Canvas 2D 展示整张关系图，支持平移、缩放、点击命中和邻接高亮。适合先观察业务域之间的联系，再把感兴趣的局部图交给 [WorkspaceCanvas](./canvas.md) 编辑。

示例包含 **426 个节点、847 条关系**，颜色对应六个业务域。点击「定位」放大支付中心，或输入「库存服务 12」查找其他节点。拖动画布后再次定位，同一节点会重新居中。

<ClientOnly>
  <OverviewDemo :dark="isDark" />
</ClientOnly>

点击节点只改变选择。点击画布左下角的适配按钮可返回全图。底部数字来自当前设备实际绘制的结果，关闭连线后绘制条数会变为零。

:::: details 查看示例源码
将两个文件放在同一目录，在页面中引入 `OverviewDemo.vue`。示例使用 `searchNodes` 定位第一个匹配结果，数据和初始坐标均由本地代码生成。传入 `dark` 可切换配色。

::: code-group
<<< ../.vitepress/demos/OverviewDemo.vue [OverviewDemo.vue]

<<< ../.vitepress/demos/sample.ts [sample.ts]
:::
::::

## 快速接入

只展示全图时使用下方的 `overview` 入口。它支持缩放、平移和点选，运行时无需加载编辑器或三维引擎。与局部编辑画布共用 `workspace.css`。已有项目仍可从 `workspace` 导入同一个组件。

[安装组件](/guide/installation.md)后，按框架选择代码和样式入口。传入一份 `StrataData`，监听选中节点和绘制指标。选中与定位分开控制，查看详情时镜头保持原位。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceOverview, type WorkspaceOverviewMetrics } from 'dtjoy-graph/vue/overview'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const selected = ref<string>()
const target = ref<string>()
const sequence = ref(0)
const metrics = shallowRef<WorkspaceOverviewMetrics>()

function locate() {
  target.value = selected.value
  sequence.value++
}
</script>

<template>
  <button :disabled="!selected" @click="locate">定位选中节点</button>
  <WorkspaceOverview :data="data" :selected-id="selected"
    :focus-id="target" :focus-key="sequence" locale="zh-CN"
    style="height: 440px" @select="selected = $event" @metrics="metrics = $event" />
  <span>当前可见 {{ metrics?.visibleNodes ?? 0 }} 个节点</span>
</template>
```

```tsx [React]
import { useState } from 'react'
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceOverview, type WorkspaceOverviewMetrics } from 'dtjoy-graph/react/overview'
import 'dtjoy-graph/react/workspace.css'

export function Network({ data }: { data: StrataData }) {
  const [id, select] = useState<string>()
  const [metrics, report] = useState<WorkspaceOverviewMetrics>()
  return <>
    <WorkspaceOverview data={data} locale="zh-CN" style={{ height: 440 }}
      selectedId={id} onSelect={select} onMetrics={report} />
    <span>当前可见 {metrics?.visibleNodes ?? 0} 个节点</span>
  </>
}
```

:::

### React 接入

React 和 Vue 复用同一套全图绘制与镜头控制。React 用 `className` 和 `style` 设置外观，用函数接收选择和指标。两个入口都默认浅色，`onSelect` 接收单个 ID。

继续阅读 [Vue 全图与局部联动](/vue-workspace.zh-CN.md) 或 [React 工作区组件](/workspace.zh-CN.md)。

## Props

| 属性 | 类型和默认值 | 用途 |
| --- | --- | --- |
| `data` | `StrataData`，必传 | v2 图数据。替换引用后更新场景。 |
| `layout` | `WorkspaceLayoutOptions` | 自动排布未提供坐标的节点，默认按 `layered` 从左到右排列。 |
| `positions` | `ReadonlyMap<string, WorkspacePosition>` | 按节点 ID 覆盖自动布局。全部节点都有有效坐标时跳过自动布局。 |
| `selectedId` | `string` | 受控选中节点，同时强调相关连线。省略时组件维护选择。 |
| `focusId` | `string` | 目标变化时居中，并参考周围节点的密度决定放大倍率。 |
| `focusKey` | `number` | 改变该值可以再次定位相同的 `focusId`。 |
| `showLabels` | `boolean`，默认 `true` | 启用标签。缩小时优先显示选中节点，放大后逐步显示其他名称。 |
| `showEdges` | `boolean`，默认 `true` | 控制连线及其方向箭头。 |
| `layerColors` | `readonly string[]` | 按 `data.layers` 顺序循环使用颜色，优先于 `tokens.layerColors`。 |
| `tokens` | `WorkspaceTokens` | 覆盖背景、网格、强调色等配色，切换时保持镜头。 |
| `light` | `boolean`，默认 `true` | 设为 `false` 使用暗色外观。 |
| `locale` | `en` 或 `zh-CN` | 默认英文，影响节点名称、工具按钮和降级提示。 |

### 布局参数

`layout.mode` 支持 `layered`、`grid`、`radial`、`tree`、`force`。`direction` 可选 `LR`、`TB`、`RL` 或 `BT`。用 `gapX` 和 `gapY` 设置横纵中心间距。通过 `root` 指定树根、放射中心或力导向锚点。传入 `previous` 可[保留已有位置](/guide/layout.md)。

大型网络可以提前计算坐标并传入 `positions`。局部更新时替换 Map，保留其他节点原有的位置。需要在后台计算布局时，可使用 [工作区布局 Worker](/workspace-worker.zh-CN.md)。

## 事件

| Vue 事件 | React 回调 | 参数 |
| --- | --- | --- |
| `@select` | `onSelect` | 用户选中的单个节点 ID，类型为 `string`。 |
| `@metrics` | `onMetrics` | 每次完成绘制后返回 `WorkspaceOverviewMetrics`。 |

### 绘制指标

| 字段 | 说明 |
| --- | --- |
| `layoutMs` | 上次准备坐标和场景索引的耗时。平移和缩放时沿用该值。 |
| `drawMs` | 当前帧 CPU 提交 Canvas 绘制指令的耗时，不含显卡显示时间。 |
| `visibleNodes` | 与视口相交的节点数。 |
| `drawnEdges` | 与视口相交且已绘制的关系数，包括穿过视口的长边。 |
| `zoom` | 每个布局单位对应的 CSS 像素数，例如 `0.5` 对应 50% 缩放。 |

两个耗时字段均以毫秒计。组件会合并同一帧内的连续输入。更新统计面板时复用图数据和坐标，避免在每次 `metrics` 回调中重新创建布局。

## 交互与插槽

| 操作 | 鼠标、触屏或键盘 |
| --- | --- |
| 平移 | 拖动画布，或在画布获得焦点后使用方向键 |
| 缩放 | 滚轮、双指捏合、加减按钮或加减键 |
| 适应全图 | 适配按钮、Home 或数字 0 |
| 选中节点 | 点击或轻触，Enter 选择离视口中心最近的节点 |

全图在一个 Canvas 中批量绘制，没有逐节点插槽。需要展示图标、业务指标或自定义卡片时，可在选中后用 `extractNeighborhood` 提取局部图，再使用 [局部画布的节点插槽](./canvas.md#节点插槽)。

## 常见问题

### 为什么选中节点后画面没有移动？

`selectedId` 只改变高亮。需要移动视口时设置 `focusId`。如果目标 ID 与上次相同，递增 `focusKey` 即可重新定位。

### 为什么打开了标签仍有部分名称没显示？

缩小到全图时，普通节点名称会被隐藏。放大到局部后，组件优先绘制选中节点和邻接节点，跳过可能重叠的标签。可通过定位或进一步放大查看目标。

### 服务端渲染或无法创建 Canvas 时会怎样？

服务端输出包含图谱统计的画布标记与控件，挂载后才请求 Canvas 2D 上下文。创建失败时，组件显示提示和前 6 个可选择的节点。空图会直接显示空状态。
