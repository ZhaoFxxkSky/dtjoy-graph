---
title: 自定义节点、连线与操作栏
description: 在 Vue 和 React 的二维画布上按类型绘制节点和连线，拦截点选，添加状态角标与 HTML 操作栏。
---

<script setup>
import NodeActionsDemo from '../.vitepress/demos/NodeActionsDemo.vue'
</script>

# 自定义节点、连线与操作栏

点支付服务旁的 **查看指标**，再点 **确认告警**。角标会记录处理状态，原始延迟仍保留。拖动卡片或缩放画布，看看操作栏如何跟随节点。示例使用模拟数据。

<ClientOnly>
  <NodeActionsDemo />
</ClientOnly>

## 选择扩展位置

| 要展示的内容 | Vue | React | 坐标与交互 |
| --- | --- | --- | --- |
| 名称、图标、趋势线 | `#node` | `renderNode` | SVG，原点在卡片中心。卡片保留拖动和选择行为。 |
| 连线标签 | `#edge-label` | `renderEdgeLabel` | SVG，原点在标签中心。返回完整的背景与文字。 |
| [按类型扩展节点与连线](#按类型扩展节点与连线) | `extensions` | `extensions` | 自定义节点内容、连线样式、路径装饰和点选行为。 |
| 状态点、计数 | `#badge` | `renderBadge` | SVG，原点在右上角。可叠加在内置卡片或自定义内容上。 |
| 按钮、输入框、链接 | `#node-actions` | `renderNodeActions` | HTML，位于 SVG 外。单选可见节点时出现，大小不随缩放改变。 |

[GraphCanvas](/components/graph.md) 的二维视图和 [WorkspaceCanvas](/components/canvas.md) 都支持这些扩展。若只需统一展示状态和指标，可以直接使用[业务卡片](/guide/business-cards.md)。

## Vue 与 React 接入

以下组件接收业务图数据。选中节点后，点「标记关注」切换星标。星标保存在宿主的状态里，换选其他节点后仍然保留。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { ref } from 'vue'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const stars = ref(new Set<string>())
function toggle(id: string) {
  if (stars.value.has(id)) stars.value.delete(id)
  else stars.value.add(id)
}
</script>

<template>
  <GraphCanvas :data="data" locale="zh-CN" style="height: 440px">
    <template #node="{ name, layerName, color, width }">
      <circle :cx="14 - width / 2" cy="0" r="4" :fill="color" />
      <text text-anchor="middle" y="-3" fill="var(--ec-ink)">{{ name }}</text>
      <text text-anchor="middle" y="15" font-size="11" :fill="color">{{ layerName }}</text>
    </template>
    <template #badge="{ node }">
      <text v-if="stars.has(node.id)" y="5" text-anchor="middle" fill="#bd7800">★</text>
    </template>
    <template #node-actions="{ node }">
      <button type="button" :aria-pressed="stars.has(node.id)" @click="toggle(node.id)">
        {{ stars.has(node.id) ? '取消关注' : '标记关注' }}
      </button>
    </template>
  </GraphCanvas>
</template>
```

```tsx [React]
import { useState } from 'react'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Services({ data }: { data: StrataData }) {
  const [stars, setStars] = useState(new Set<string>())
  function toggle(id: string) {
    setStars(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  return <GraphCanvas data={data} locale="zh-CN" style={{ height: 440 }}
    renderNode={({ name, layerName, color, width }) => <>
      <circle cx={14 - width / 2} cy={0} r={4} fill={color} />
      <text textAnchor="middle" y={-3} fill="var(--ec-ink)">{name}</text>
      <text textAnchor="middle" y={15} fontSize={11} fill={color}>{layerName}</text>
    </>}
    renderBadge={({ node }) => stars.has(node.id)
      ? <text y={5} textAnchor="middle" fill="#bd7800">★</text>
      : null}
    renderNodeActions={({ node }) =>
      <button type="button" aria-pressed={stars.has(node.id)} onClick={() => toggle(node.id)}>
        {stars.has(node.id) ? '取消关注' : '标记关注'}
      </button>}
  />
}
```
:::

## 按类型扩展节点与连线

下面给 `node.type` 为 `service` 的节点加上服务标记，给 `relation.type` 为 `calls` 的连线绘制双线。点击连线或聚焦后按 Enter，会在画布下方显示关系 ID，同时保留原选区。其他类型继续使用默认交互。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { h, ref } from 'vue'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import type { WorkspaceExtensions } from 'dtjoy-graph/vue/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const detail = ref('')
const extensions: WorkspaceExtensions = {
  nodes: new Map([['service', {
    render: ({ name, color }) =>
      h('text', { 'text-anchor': 'middle', fill: color }, '服务 · ' + name),
  }]]),
  edges: new Map([['calls', {
    style: { color: '#126859', width: 4 },
    overlay: ({ path }) => h('path', { d: path, fill: 'none', stroke: 'var(--ec-base)' }),
    label: ({ label }) => h('text', { 'text-anchor': 'middle', fill: '#126859' }, label),
    onActivate({ id }) {
      detail.value = id
      return false
    },
  }]]),
}
</script>

<template>
  <GraphCanvas :data="data" :extensions="extensions" locale="zh-CN" style="height: 440px" />
  <output v-if="detail">调用关系 {{ detail }}</output>
</template>
```

```tsx [React]
import { useMemo, useState } from 'react'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import type { WorkspaceExtensions } from 'dtjoy-graph/react/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function ServiceGraph({ data }: { data: StrataData }) {
  const [detail, setDetail] = useState('')
  const extensions = useMemo<WorkspaceExtensions>(() => ({
    nodes: new Map([['service', {
      render: ({ name, color }) =>
        <text textAnchor="middle" fill={color}>服务 · {name}</text>,
    }]]),
    edges: new Map([['calls', {
      style: { color: '#126859', width: 4 },
      overlay: ({ path }) => <path d={path} fill="none" stroke="var(--ec-base)" />,
      label: ({ label }) => <text textAnchor="middle" fill="#126859">{label}</text>,
      onActivate({ id }) {
        setDetail(id)
        return false
      },
    }]]),
  }), [])
  return <>
    <GraphCanvas data={data} extensions={extensions} locale="zh-CN" style={{ height: 440 }} />
    {detail && <output>调用关系 {detail}</output>}
  </>
}
```
:::

| 配置 | 行为 |
| --- | --- |
| `nodes.get(type).render` | 接收下方的 `WorkspaceNodeRenderProps`。优先于 `nodeRenderers`，之后依次使用通用插槽或回调、内置卡片。角标与操作栏独立显示。 |
| `edges.get(type).style` | 可设置 `color`、`width`、`pattern` 和 `flow`。按 ID 设置的样式逐项覆盖这些默认值。Vue 使用 `edgeStyles`，React 使用 `view.edgeStyles`。折点只由单条连线指定。 |
| `edges.get(type).overlay` | `WorkspaceEdgeOverlayProps` 提供端口和折点处理后的 SVG 路径 `path`、线宽 `strokeWidth`、路由 `routing`、受阻状态 `blocked` 和 `readOnly`。装饰与画布使用同一坐标系，鼠标事件穿透到原连线。 |
| `edges.get(type).label` | 优先于 `#edge-label` 或 `renderEdgeLabel`。`WorkspaceEdgeRenderProps` 提供 `id`、`relation`、`label`、`width`、`height`、`style`、`near`、`selected` 和 `small`。可用尺寸按原标签计算。 |
| `onActivate` | 节点和连线都可注册。回调收到 `id`、选择前的 `selected`、`readOnly` 和 `node` 或 `relation`。同步返回 `false` 会阻止本次默认点选。只读时仍能查看详情，修改操作由宿主禁用。 |

配置仅对传入的画布生效。更新时替换对应的 Map 和 `extensions` 对象。工作区文件不保存回调或类型默认值，重新打开时由宿主传入。`GraphCanvas` 切换到 3D 后保留选区、节点颜色、连线样式和节点点选回调。SVG 内容仅在二维绘制。使用 [`spatial` 定义三维样式](/components/graph.md#跨视图样式与定位)。

## 渲染参数

从对应框架的 `workspace` 入口导入 `WorkspaceNodeRenderProps`。三个扩展位置共享同一组参数。

| 字段 | 用法 |
| --- | --- |
| `node`、`name`、`layerName` | 读取节点、当前语言的名称和图层名称。用 `node.id` 关联业务状态。 |
| `color`、`style` | 解析后的节点颜色和可选样式。颜色可能是 CSS 变量，可直接传给 SVG 的 `fill`。 |
| `width`、`height`、`small` | 缩放前的卡片尺寸。React 窄屏使用紧凑卡片时 `small` 为真，Vue 固定为 146 × 60。 |
| `selected`、`collapsed` | 当前节点是否选中、是否折叠了下级。 |
| `metric` | 可选的 `WorkspaceMetric`。读取[实时指标](/guide/live-metrics.md)的 `label`、`value`、`tone` 和 `seq`。尚无读数或已清除时为 `undefined`。 |
| `locked`、`readOnly` | 位置是否锁定、画布是否只读。筛选预览也会设置 `readOnly`。宿主可保留详情按钮，自行禁用修改类操作。 |

## 键盘和导出

- 聚焦已选节点后按 **Alt + Enter**，焦点进入操作栏。按 **Esc** 返回节点。在输入框内可直接使用方向键和退格键。
- 多选、选中连线、节点移出视口或进入三维模式时，操作栏隐藏。需要保留的输入内容应由宿主按节点 ID 保存。
- [图片导出](/guide/sharing.md)包含受支持的 SVG 内容和角标。HTML 操作栏留在页面内。工作区文件不会保存渲染函数或宿主的按钮状态。
