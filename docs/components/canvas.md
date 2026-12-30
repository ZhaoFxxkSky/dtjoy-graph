---
title: WorkspaceCanvas 局部编辑
description: 用 Vue 或 React 在 SVG 上设置连线样式、流动动画和分组框，拖动节点、编辑布局并定制卡片。
---

<script setup>
import { useData } from 'vitepress'
import CanvasDemo from '../.vitepress/demos/CanvasDemo.vue'

const { isDark } = useData()
</script>

# WorkspaceCanvas 局部编辑

用 SVG 查看和编辑一小组节点。适合服务依赖、数据血缘和订单链路，每张图最多显示 **60 个节点、200 条关系**。更大的网络可以先用 [WorkspaceOverview](./overview.md) 定位。

## 交互示例

拖动「支付服务」，观察连线如何跟随卡片。切换「曲线」「正交」「智能」比较绕行效果。按住 Alt 拖动可临时关闭吸附，按住 Shift 点击可多选。要修改节点的模板、外形或图标，可直接[打开节点设计面板 →](/playground.md?panel=node)。

<ClientOnly>
  <CanvasDemo :dark="isDark" />
</ClientOnly>

## 快速接入

[安装组件](/guide/installation.md)后，按框架选择代码和样式入口。下面的示例允许拖动卡片，并将更新后的坐标保存在应用中。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { shallowRef } from 'vue'
import type { StrataData, WorkspaceEdgeStyle, WorkspaceFrame, WorkspacePosition } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'api', name: '服务' }],
  nodes: [
    { id: 'order', layer: 'api', label: '订单服务' },
    { id: 'pay', layer: 'api', label: '支付服务' },
  ],
  relations: [{ id: 'charge', source: 'order', target: 'pay', label: '扣款' }],
}
const positions = shallowRef(new Map<string, WorkspacePosition>())
const edgeStyles = new Map<string, WorkspaceEdgeStyle>([
  ['charge', { color: '#087c73', pattern: 'dashed', width: 2.5, flow: 'slow' }],
])
const frames = new Map<string, WorkspaceFrame>([
  ['checkout', { title: '结账服务', color: '#087c73', members: ['order', 'pay'] }],
])
function save(next: Map<string, WorkspacePosition> | null) {
  positions.value = next ?? new Map()
}
</script>

<template>
  <WorkspaceCanvas :data="data" :positions="positions" :read-only="false"
    :edge-styles="edgeStyles" :frames="frames"
    locale="zh-CN" routing="orthogonal" snap style="height: 380px"
    @positions="save" />
</template>
```

```tsx [React]
import { useState } from 'react'
import type { StrataData, WorkspaceView } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

export function Editor({ data }: { data: StrataData }) {
  const [ids, select] = useState<string[]>([])
  const [view, setView] = useState<WorkspaceView>({
    positions: new Map(), nodeStyles: new Map(),
  })
  return <WorkspaceCanvas data={data} view={view} light locale="zh-CN"
    readOnly={false} routing="orthogonal" snap selectedIds={ids} onSelect={select}
    onPositions={positions => setView(v => ({ ...v, positions: positions ?? new Map() }))} />
}
```

:::

### 框架差异 {#react-接入}

React 入口使用 `selectedIds` 和 `onSelect(ids)`。传入 `view` 时需提供 `positions`、`nodeStyles`，另可提供 `view.edgeStyles` 和 `view.frames`，格式与 Vue 示例中的 Map 相同。React 局部画布默认暗色，上例显式使用浅色。

通过 [`extensions`](/guide/node-actions.md#按类型扩展节点与连线) 按类型绘制节点、连线路径装饰和标签，并在点选前处理业务操作。通用连线标签在 Vue 中用 `#edge-label`，在 React 中用 `renderEdgeLabel`。两端都可[定制节点内容、角标和操作栏](/guide/node-actions.md)。

## API 属性 {#props}

Vue 模板使用短横线，例如 `:read-only="false"`。React 使用 `readOnly={false}`，并将坐标、样式和分组框放入 `view`。

| 属性 | 类型和默认值 | 用途 |
| --- | --- | --- |
| `data` | `StrataData`，必传 | 完整的 v2 图或已提取的局部图。 |
| `layout` | `WorkspaceLayoutOptions` | 默认按 `layered` 从左到右排列。也可选 `tree`、`force`、`grid`、`radial`，传入 `previous` 可[保留已有位置](/guide/layout.md)。 |
| `positions` / `view.positions` | `ReadonlyMap<string, WorkspacePosition>` | 按节点 ID 提供中心坐标。省略时由组件保留手动位置。 |
| `collapsedIds` | `readonly string[]` | 传入父节点 ID 收起其后代，传入空数组全部展开。用 [折叠与展开节点](/guide/folding.md) 中的绑定方式启用交互。 |
| `projection` | `WorkspaceFilterResult` | 预览由同一份 `data` 计算的[筛选结果](/guide/filtering.md#独立计算)，期间保留原图位置并暂停编辑和折叠。移除后恢复原视图。 |
| `lockedIds` | `readonly string[]` | 锁定指定节点的位置，仍允许选择、连线和查看菜单。 |
| `nodeStyles` / `view.nodeStyles` | `ReadonlyMap<string, WorkspaceNodeStyle>` | 按 ID 设置颜色、外形、图标和模板。见 [Vue 样式与菜单示例](/vue-workspace.zh-CN.md)。 |
| `extensions` | `WorkspaceExtensions` | 按类型注册[节点与连线扩展](/guide/node-actions.md#按类型扩展节点与连线)。`onActivate` 返回 `false` 可保留选区。 |
| `incremental` | `boolean` | 默认 `false`。按 ID [保留已有位置](/guide/layout.md#保留已有位置)和手动视角，为新增节点寻找空位。 |
| `showContainers` | `boolean` | 默认 `false`。为展开的 `type: 'container'` 父节点绘制[嵌套边界](/guide/graph-containers.md)。结合 `incremental` 时，新容器会优先在成员附近寻找空位。 |
| `moveSubtrees` | `boolean` | 默认 `false`。拖动父节点或用方向键移动时，子树跟随移动，包括收起的成员。锁定的分支保持原位。 |
| `containerDrop` | `WorkspaceContainerDrop` | 可选。传入 `{ containers }` 开启[拖拽归组](/guide/graph-containers.md#拖拽归组)。`layout` 可设置列数与间距，传 `false` 保留拖入位置。 |
| `motion` | `boolean` 或 `WorkspaceMotionOptions` | [控制重排、增删和连线动画](/guide/layout.md#控制画布动画)。省略时保留原有交互，`true` 开启布局过渡。 |
| `metrics` | `WorkspaceMetricStore` | 按节点 ID 推送[实时指标与告警](/guide/live-metrics.md)。两个框架都直接传给画布。 |
| `edgeStyles` / `view.edgeStyles` | `ReadonlyMap<string, WorkspaceEdgeStyle>` | 按 `relationId(relation)` 指定颜色、线型、宽度、流动效果和[路径控制点](/guide/edge-editing.md)。 |
| `frames` / `view.frames` | `ReadonlyMap<string, WorkspaceFrame>` | 按分组框 ID 提供标题、颜色和成员列表，自动包围局部图中的成员。 |
| `readOnly` | `boolean`，默认 `true` | 只读时可以选择、平移和缩放。设为 `false` 后可移动节点。 |
| `routing` | `curve`、`orthogonal` 或 `smart` | 默认曲线。智能路由提供圆角绕行、命名端口避障和路线报告。 |
| `snap` | `boolean`，默认 `false` | 拖动时吸附到其他卡片的中心或边缘，并显示辅助线。 |
| `snapThreshold` | `number`，默认 `6` | 吸附距离，单位为 CSS 像素，缩放画布时保持不变。 |
| `selectedId`（Vue） | `string` | 受控单选的节点 ID。 |
| `selectedIds` | `readonly string[]` | 启用受控多选，优先于 `selectedId`。 |
| `edgeId` | `string` | 受控关系 ID，优先于节点选择。可以通过 `relationId` 获取。 |
| `showEdges` | `boolean`，默认 `true` | 控制连线、关系标签和流动效果。关闭时分组框仍可见。 |
| `showLabels` | `boolean`，默认 `true` | 控制关系标签、内置卡片的层名称和详情 ID，保留节点名称和框标题。 |
| `tokens` | `WorkspaceTokens` | 为当前实例覆盖卡片、背景、连线或图层配色。 |
| `light` | `boolean` | Vue 默认浅色，React 默认暗色。 |
| `locale` | `en` 或 `zh-CN` | 默认英文，控制按钮和多语言字段的显示。 |

## API 事件 {#事件}

| Vue 事件 | React 回调 | 参数与触发时机 |
| --- | --- | --- |
| `@select` | — | `id: string`。普通点击或用 Enter、空格选中节点。仅使用 `selectedId` 单选时，选中分组框会返回首个可见成员。 |
| `@selection-change` | `onSelect` | `ids: string[]`。选择分组框时返回可见成员 ID。传入 `selectedIds` 后，单选、多选和改选关系也会通知宿主。 |
| `@selection-edit` | `onSelectionEdit` | `result: WorkspaceSelectionResult`。调用实例方法 [editSelection()](/guide/selection.md#自定义工具栏) 后一次收到分组、样式和位置锁的改动。预览或无变化时不触发。 |
| `@edge-edit` | `onEdgeEdit` | `result: WorkspaceEdgeResult`。在编辑模式启用控制点。将 `result.data` 和 `result.edgeStyles` 一起写回，参见[连线编辑](/guide/edge-editing.md)。 |
| `@edge` | `onEdge` | `id: string`。选择关系。 |
| `@positions` | `onPositions` | 坐标 `Map` 或 `null`。 移动后返回全部节点的位置，包括已折叠的后代。自动布局保留隐藏和锁定节点的坐标，无需保留时返回 `null`，可见节点全部锁定时只适应视图。 |
| `@update:collapsed-ids` | `onCollapsedChange` | `ids: string[]`。请求切换分支，返回下一组收起的父节点 ID。 |
| `@menu` | `onMenu` | `x, y, hit`。右键或键盘打开菜单。坐标相对视口，命中信息为 `{ node: id }`、`{ edge: id }`，空白处和分组框标题返回 `{}`。 |

当前选中状态可以由组件自行管理。传入选择属性后，宿主应同步相应事件。选择节点时清空旧的 `edgeId`，否则关系仍会优先高亮。

## 节点与连线

### 业务卡片

在[业务监控示例](/playground.md?panel=business)中，选中支付服务，修改「状态值」和「指标值」，点击「应用卡片」。两项修改可一起撤销。在「字段映射」中切换到 `owner` 就可以改为显示负责人，原来的延迟数据会保留。

使用 `template: 'business'` 开启内置渲染。Vue 传入 `nodeStyles`，React 传入 `view.nodeStyles`。完整代码和状态色说明见[业务卡片指南](/guide/business-cards.md)。

### 端口与连线规则

编辑模式下提供 `onConnect(from, to, ports?)`，每张卡片右侧默认显示一个输出端口。可以拖动、点选或用键盘建立连线。节点的 `ports.inputs` 和 `ports.outputs` 各支持 1 至 3 个命名端口。把回调中的 `ports` 展开到新关系中，即可保存实际选中的端口。

通过 `connectionRules` 设置有向环、同向重复、端点容量和自定义校验。拒绝时触发 `onConnectRejected(issue)`，由组件显示原因。两种框架都需要宿主在通过校验后更新图。用 `nodeRenderers` 按节点类型注册渲染器，可以让不同业务节点共用画布的拖动、选中和端口交互。

[试用支付接口](/playground.md?panel=ports) · [多端口与改接](/guide/ports.md) · [连线校验示例](/guide/connections.md)

### 连线样式和分组框

`WorkspaceEdgeStyle` 各字段均可省略。显式关系 ID 可直接作为键，没有 ID 时用 `dtjoy-graph/headless` 的 `relationId` 计算。两条相同端点、相同类型的关系应分别设置 ID。

| 字段 | 取值 |
| --- | --- |
| `color` | 六位十六进制颜色，如 `#087c73`。省略时跟随主题。 |
| `pattern` | `solid` 实线、`dashed` 虚线、`dotted` 点线。 |
| `width` | 1 到 6，可用小数。省略时随选中状态调整。 |
| `flow` | 省略表示「自动」。`off` 关闭动画，`slow`、`normal`、`fast` 分别对应三档粒子流速。 |

服务端渲染静态 SVG，挂载后根据系统的「减少动态效果」偏好控制动画。如果希望保留高亮又停用动画，设置 `flow: 'off'`。

`WorkspaceFrame` 包含非空白的 `title`、六位十六进制 `color` 和至少一个节点 ID 组成的 `members`。局部图只显示部分成员时，标题显示「可见数/总数」。没有可见成员时隐藏该框。

点击分组框标题或聚焦后按 Enter、空格，可选择框内可见成员。编辑模式下可拖动标题整体移动成员，按住 Alt 暂停吸附。要修改成员列表，请更新 `frames`。移动卡片不会自动改变分组。

### 节点插槽

`#node` 和 `renderNode` 替换默认图标和文字，保留边框、选中样式和交互。坐标原点是卡片中心，使用传入的宽度适配不同尺寸。

::: code-group
```vue [Vue]
<WorkspaceCanvas :data="data" locale="zh-CN">
  <template #node="{ name, layerName, color, selected, width }">
    <circle :cx="18 - width / 2" cy="0" :r="selected ? 7 : 5" :fill="color" />
    <text :x="27 - width / 2" y="-3" font-size="14" fill="var(--ec-ink)">{{ name }}</text>
    <text :x="27 - width / 2" y="15" font-size="11" :fill="color">{{ layerName }}</text>
  </template>
</WorkspaceCanvas>
```

```tsx [React]
<WorkspaceCanvas data={data} locale="zh-CN"
  renderNode={({ name, layerName, color, selected, width }) => <>
    <circle cx={18 - width / 2} cy={0} r={selected ? 7 : 5} fill={color} />
    <text x={27 - width / 2} y={-3} fontSize={14} fill="var(--ec-ink)">{name}</text>
    <text x={27 - width / 2} y={15} fontSize={11} fill={color}>{layerName}</text>
  </>}
/>
```
:::

插槽参数类型为 `WorkspaceNodeRenderProps`。可读取节点业务属性、样式、尺寸、锁定和只读状态。参见[节点操作栏与状态角标](/guide/node-actions.md#渲染参数)。

### 智能避障

打开[智能避障示例](/playground.md?panel=routing)，点击「核对流水」高亮跨越支付服务的路线。点击「模拟端口遮挡」，两条受阻的连线会显示为红色虚线。选择「检查节点重叠」和「应用整理」，观察路线恢复。切换连线样式不会移动卡片。

Vue 和 React 都可传入 `routing="smart"`。渲染后调用画布实例的 `getRoutingReport()`，按可见关系顺序获得 `{ id, blocked, obstacleIds }` 数组。其他模式返回空数组。`obstacleIds` 表示连接两张卡片中心的直线会穿过哪些卡片。只有 `blocked` 为真才表示没有找到安全通路，显示回退路径。连线之间仍可能交叉。

工作区保存智能模式需要 0.30 或更高版本。分享给旧版本前先切回曲线或正交模式。

## 位置与布局

### 锁定节点位置

打开[位置锁定示例](/playground.md?panel=lock)，拖动商城收银台。支付流水会跟着移动，带锁标记的支付服务会留在原位。点击「全部解锁」后可以一起拖动三张卡片。在配置器里也可以右键选择「锁定位置」，或在画布上按 `L`。混合选区第一次按 `L` 会锁住其余节点，再按一次全部解锁。

Vue 传入 `:locked-ids="['pay']"`，React 传入 `lockedIds={['pay']}` 或设置 `view.lockedIds`。拖动未锁定卡片、移动分组、按方向键和等距分布时，只移动未锁定节点。你仍可调用 `align('middle', 'pay')` 将其他选中卡片对齐到已锁定的支付服务。

位置锁只限制画布内的移动操作。宿主仍可主动替换坐标或删除节点。若要跨布局固定位置，请把锁定时从 `getPositions()` 读到的坐标连同 `lockedIds` 一起保存。复制出来的新卡片默认可移动，导出的静态图片不含锁图标。

### 多选与对齐

提供 `selectedIds` 和 `@selection-change` 后，按住 Shift、Ctrl 或 ⌘ 增减选择。拖动选中的可移动卡片时，选区内其余未锁定的卡片会一起移动。Vue 模板引用和 React 的 `handleRef` 都提供 `align(command, anchorId?: string)`。坐标变化时返回 `true`，并触发一次 `@positions` 或 `onPositions`。

在[对齐练习](/playground.md?panel=align)中试试切换基准。例如同时选中订单和支付服务，`align('top')` 会对齐到选区顶边，`align('top', 'pay')` 则保持支付服务原位，让订单服务的顶边与它对齐。若指定的基准节点不可见或未选中，对齐返回 `false`。等距分布始终忽略基准节点参数。

| 操作 | 命令 | 条件 |
| --- | --- | --- |
| 横向对齐 | `left`、`center`、`right` | 至少两个可见节点 |
| 纵向对齐 | `top`、`middle`、`bottom` | 至少两个可见节点 |
| 等距分布 | `distributeX`、`distributeY` | 至少三个可见节点，且首尾之间有足够空间 |

`WorkspaceCanvasHandle` 还提供 `getPositions()` 获取当前可见节点的位置副本，`fit()` 重新适应画布并保留手动位置。参见 [Vue 模板引用和坐标合并](/vue-workspace.zh-CN.md)及[不同高度卡片的对齐计算](/workspace-align.zh-CN.md)。

### 定位节点

Vue 模板引用和 React 的 `handleRef` 都可以调用 `focusNode(id, { duration: 360 })`，将可见卡片平滑移动到画布中央。时长单位为毫秒，省略时立即居中。节点缺失或已折叠时返回 `false`，视图保持原位。需要自动展开和路径高亮时，参见[搜索与定位](/guide/search.md)。

### 排列容器成员

调用 `arrangeContainer(id, { columns: 2, gap: 24 })`，以容器卡片为基准，在下方逐行排列直属子树。子树内包含锁定节点时，整块保持原位。传 `preview: true` 可获取 `positions` 和 `movedIds`，不触发坐标更新。详见[排列成员](/guide/graph-containers.md#排列成员)。

### 整理重叠节点

在[整理练习](/playground.md?panel=overlap)中对比全图和仅选中的结果。Vue 模板引用和 React 的 `handleRef` 都提供 `resolveOverlaps(options?)`，按当前可见卡片的矩形计算。边缘相接不算重叠，连线、标签和分组框不参与检测。

| 选项 | 用法 |
| --- | --- |
| `ids` | 省略时允许移动全图的未锁定节点。传入选区 ID 时，其余节点仍参与检测但留在原位。传 `[]` 只统计重叠。 |
| `lockedIds` | 追加本次操作需要固定的节点，已有位置锁仍然生效。 |
| `gap` | 移开卡片后预留的距离，默认 12 个画布单位，须为有限非负数。 |
| `preview` | 设为 `true` 或画布只读时，仅返回方案，保留当前视图和坐标。 |

返回的 `WorkspaceOverlapResult` 包含所有可见节点的目标坐标 `positions`、移动列表 `movedIds` 和整理前后的重叠对数 `overlaps`、`remaining`。两个节点都无法移动时，可通过 `firstRemaining` 定位第一对。确认后用同一组选项去掉 `preview` 再调用，组件按最新位置重新计算。有位移时通过 `@positions` 或 `onPositions` 一次回传所有可见坐标。

查看[配置器操作步骤](/guide/arrange.md#整理重叠节点)或[直接在 Node.js 中计算](/headless.zh-CN.md#整理重叠节点)。

:::: details 展开本站演示源码与布局数据
将两个文件放在同一目录，在页面中引入 `CanvasDemo.vue`。示例按容器宽度分别保存横排和竖排坐标，通过 `dark` 属性切换配色。所有数据都在浏览器本地。

::: code-group
<<< ../.vitepress/demos/CanvasDemo.vue [CanvasDemo.vue]

<<< ../.vitepress/demos/sample.ts [sample.ts]
:::
::::

## 画布配置器

在[画布配置器](/playground.md)里编辑数据和外观，下载 Vue 或 React 代码。属性面板、快捷菜单和撤销历史由配置器提供。

::: details 查看配置器操作与快捷键
[打开画布配置器](/playground.md)，从支付链路、数据血缘或服务部署中选择一张图，也可以点击「编辑数据」导入自己的 [v2 JSON](/data.zh-CN.md)。文件上限为 256 KiB。导入失败时原图会保留。

1. 选择分层、环形或网格布局，再调整方向、连线和配色。切换布局或方向会重新排列节点。
2. 点击「节点」或「连线」添加内容。点选节点可改名称、图层、模板、图标、颜色和外形。按住 Shift 多选后，可批量改样式、对齐或等距分布。
3. 在[连线属性](/playground.md?panel=edge)中选中「发起支付」，试改名称、线型、线宽、颜色和流动速度。「自动」跟随选中状态，「关闭」保持静止。选择慢速、常速或快速，可看到粒子沿箭头从起点流向终点。
4. 打开[分组框](/playground.md?panel=frames)，拖动「核心服务」标题一起移动支付和库存服务。要创建新框，可先多选尚未分组的节点，再点击「新建分组框」或在画布内按 Ctrl / ⌘ + G。每个节点只能属于一个框。「解散」保留成员和连线。
5. 右键打开菜单，或聚焦节点后按 Shift + F10。用 F2 重命名、Ctrl / ⌘ + D 复制、Delete 删除。复制会保留选区内部的连线和样式。选中框内全部成员时，分组框也会复制。
6. 撤销和重做可回看最近 30 步。「重置」恢复默认画布设置和自动布局，保留图、节点及连线样式和分组框。「恢复外观」只清除选中节点或连线的样式。

「下载数据」只保存图结构和属性。「导出源码」生成的 `App.vue` 或 `App.tsx` 还包含画布参数、节点及连线样式、分组框和手动位置，初始选中第一个节点。两种框架使用各自的默认卡片和工具栏，外观略有差异。完整操作见[画布设计指南](/guide/canvas-design.md)。

要批量搭建拓扑，可从[节点素材库](/guide/node-palette.md)拖入常用业务节点。「导出源码」可以选择[分包](/guide/packages.md)或全量包的导入方式。

在[启用小地图的配置器](/playground.md?panel=edge&map=1)中，点击「全屏」调整布局。评审时可以[直接演示交易流向图](/playground.md?panel=edge&mode=present)，也可以[导出 PNG 或 SVG](/guide/sharing.md)。小地图开关、全屏状态和演示进度只影响当前视图，不写入导出的源码。

要保留当前排版并在下次继续编辑，可点击「保存」下载[工作区文件](/guide/workspaces.md)。切换示例或打开另一份文件后，仍可通过撤销回到之前的状态。开启「自动暂存」后，刷新同一标签页会恢复最近的草稿。
:::

## 常见问题

### 为什么拖动结束后卡片回到了原位？

先检查编辑模式是否已开启。如果已传入 `positions`，还需要在 `@positions` 中替换坐标 Map。局部视图只返回输入子图中的坐标，保存到全图时应按 ID 合并，保留子图之外的记录。

### 为什么部分正交线仍会穿过卡片？

卡片重叠或空间不足时，组件会回退到可绘制的路径。可在开发者工具中查找 `.ec-edge[data-blocked="true"]`，拖开相邻卡片或增大布局间距后重新查看。

### 能用键盘编辑吗？

用 Tab 移动焦点，Enter 或空格选中节点。编辑模式下方向键移动 10 个布局单位，按住 Shift 移动 40 个单位。只读模式下方向键改为选择邻近节点。
