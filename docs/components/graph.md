---
title: GraphCanvas 二维与三维
description: 同一张图在可编辑的二维拓扑和三维分层间切换。支持 Vue 和 React、受控选区、路径高亮和可反向播放的过渡。
---

<script setup>
import GraphDemo from '../.vitepress/demos/GraphDemo.vue'
</script>

# GraphCanvas 二维与三维

需要在拓扑编辑和三维分层间切换时，使用同一个画布保留选区、路径和二维位置。

## 交互示例

选中“库存服务”，点击 **定位选中节点** 后切到 **3D**。镜头会跟随选中节点。开启 **慢放**，试试在过渡中途切回 **2D**。

<ClientOnly>
  <GraphDemo />
</ClientOnly>

## 快速接入

先[安装依赖](/guide/installation.md)，包括 `three`。组件默认以二维启动，首次进入三维才加载引擎。下例接收一份 [StrataData](/data.zh-CN.md)，可以直接传入下方的 `commerce`。无需自己控制模式时，省略模式绑定即可使用内置按钮。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { ref } from 'vue'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/vue/graph'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const mode = ref<GraphMode>('2d')
const ids = ref<string[]>([])
</script>

<template>
  <GraphCanvas v-model:mode="mode" :data="data" :transition="{ duration: 600 }"
    :selected-ids="ids" @selection-change="ids = $event"
    :read-only="false" light locale="zh-CN" style="height: 420px" />
</template>
```

```tsx [React]
import { useState } from 'react'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/react/graph'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Diagram({ data }: { data: StrataData }) {
  const [mode, setMode] = useState<GraphMode>('2d')
  const [ids, setIds] = useState<string[]>([])
  return <GraphCanvas mode={mode} onModeChange={setMode}
    data={data} transition={{ duration: 600 }}
    selectedIds={ids} onSelect={setIds}
    readOnly={false} light locale="zh-CN" style={{ height: 420 }} />
}
```

:::

::: details 两个框架共用的订单数据与分层布局
<<< @/.vitepress/demos/commerce.ts
:::

分包项目从 `@dtjoy-graph/vue/graph` 或 `@dtjoy-graph/react/graph` 导入，样式也换成对应分包的 `workspace.css`。详见[分包安装](/guide/packages.md)。

## API 参数与事件 {#参数与事件}

| 参数 | 用法 |
| --- | --- |
| `data` / `instance` | 二选一。传入 `StrataData` 或[共享图实例](/guide/graph-instance.md)，同步数据、模式、选区、折叠和筛选。 |
| `plugins` | 可选的 [GraphPluginHost](/guide/graph-plugins.md)。与 `instance` 配套使用，支持后退、前进、[按需加载子图](/guide/graph-expansion.md)和业务命令。 |
| `workspaceEditor` | 可选的[工作区编辑器](/guide/graph-containers.md#统一撤销与重做)。与 `instance` 配套，管理位置、锁定、样式、分组框和连线编辑。Vue 模板写 `workspace-editor`。需要版本保存时传入[会话的编辑器](/guide/workspace-session.md)。 |
| `showEdges`、`showLabels` | 默认显示连线和二维次要文本。关闭标签时保留节点名称。显式属性优先于工作区内保存的显示设置。 |
| `commandPalette` | 与 `plugins` 配套使用。开启[命令面板](/guide/graph-plugins.md#命令入口)和画布内的 `Ctrl+K` / `⌘K`，默认关闭。Vue 模板写 `command-palette`。 |
| `onMenu` | 自定义右键回调 `(x, y, hit)`，优先于插件菜单。`x`、`y` 为视口坐标，`hit` 为 `{ node }`、`{ edge }` 或 `{}`。3D 支持节点和空白处。 |
| `mode` | 目标模式为 `'2d'` 或 `'3d'`。Vue 用 `v-model:mode`，React 用 `mode` 和 `onModeChange`。 |
| `transition.duration` | 单程毫秒数，默认 600。传 0 立即切换。系统开启减少动态效果时自动跳过动画。 |
| `incremental` | 默认关闭。[保留已有位置](/guide/layout.md#保留已有位置)和手动二维视角。三维视图会尝试局部插入同层新节点。 |
| `showContainers`、`moveSubtrees` | 分别开启[嵌套容器边界和整体移动](/guide/graph-containers.md)，默认均关闭。创建与解散命令通过 `graphContainerPlugin` 安装。 |
| `containerDrop` | 传入 `{ containers, layout: { columns: 2 } }` 即可[拖拽归组并排列成员](/guide/graph-containers.md#拖拽归组)。二维视图可调用 `arrangeContainer(id, options)` 手动排列，三维视图返回 `null`。 |
| `motion` | [统一控制画布动画](/guide/layout.md#控制画布动画)。`false` 关闭过渡，`true` 开启二维布局与增删动画。`motion.transition` 用于设置未指定 `transition.duration` 时的切换时长。 |
| `pathIds` | 按顺序传入节点 ID，同时标出路径节点与相邻节点间的正向连线。平行边会一起高亮。 |
| `search` | 默认关闭。传 `true` 启用[搜索与定位](/guide/search.md)，或传 `{ from?: string, fuzzy?: boolean }` 指定路径起点和是否接受间隔匹配。 |
| `@locate` / `onLocate` | 选中搜索结果时收到 `WorkspaceLocation`，包含 `id`、`expandedIds`、`collapsedIds` 和有向最短路径 `path`。清除搜索时收到 `null`，恢复 `pathIds`。 |
| `filterable` | 默认关闭。开启后显示[筛选与隔离工具栏](/guide/filtering.md)，支持选区隔离和一键恢复。 |
| `bookmarks` | 默认关闭。传 `true` 开启[视图收藏](/guide/bookmarks.md)，传 `{ storageKey: 'orders:v2' }` 可保留到下次访问。 |
| `selectionTools` | 默认关闭。开启[批量编辑](/guide/selection.md)后，可在二维编辑模式下创建分组、调整样式和锁定选区，需要接收 `selectionEdit` 事件。 |
| `edgeTools` | 默认关闭。开启[连线编辑](/guide/edge-editing.md)后可改接端口、重置路径和批量调整连线外观。提供 `@edge-edit` 或 `onEdgeEdit` 接收结果。 |
| `metrics` | 可选的 `WorkspaceMetricStore`。在 2D 卡片和 3D 标签显示同一份[实时指标与告警](/guide/live-metrics.md)，刷新时保持镜头和选区。 |
| `filter` | 传 `WorkspaceFilter` 进入只读预览，传 `null` 恢复。省略时由内置工具栏管理。也可以不显示工具栏，只用外部按钮控制。 |
| `v-model:filter` / `onFilterChange` | 接收下一组条件或 `null`。Vue 也可以用 `@filter-change` 监听工具栏操作。 |
| `spatialLayout` | 可选的三维布局函数，类型为 `LayoutProvider`。上例的 `serviceLayout` 用它指定各层上的落点。 |
| `hideModeControls` | 隐藏内置切换和重置视角按钮，适合由外部工具栏控制模式。 |
| `@graph-error` / `onGraphError` | 加载失败、数据无法渲染或 WebGL 上下文丢失时收到原因。组件保留二维工作区并请求切回 `'2d'`。 |

二维编辑沿用 [WorkspaceCanvas 的参数和事件](/components/canvas.md#props)。两种视图共享数据、选区和路径，三维点选会通过同一套选择事件返回节点 ID。筛选和分析结果由应用保存，传入筛选后的图和路径即可，[变更影响分析](/examples/analysis.md)展示了完整流程。

## 跨视图样式与定位

`GraphCanvas` 会把图层颜色、节点颜色、连线宽度、线型和流动设置带到 3D。需要单独定义三维外观时，在原有 [`extensions`](/guide/node-actions.md#按类型扩展节点与连线) 上增加 `spatial` 回调。下面的组件使用上方订单数据中的 `service` 节点和 `call` 关系。点按钮只移动镜头，选区保持不变。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { shallowRef } from 'vue'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/vue/graph'
import type { WorkspaceExtensions } from 'dtjoy-graph/vue/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{ data: StrataData }>()
const graph = shallowRef<GraphCanvasHandle>()
const nodeStyles = new Map([['orders', { color: '#b75012' }]])
const extensions: WorkspaceExtensions = {
  nodes: new Map([['service', {
    spatial: ({ name, selected }) => ({
      label: name, badge: selected ? 'API' : '', scale: 1.15,
    }),
  }]]),
  edges: new Map([['call', {
    style: { width: 2, pattern: 'dashed' },
    spatial: ({ highlighted }) => ({ arc: highlighted ? 3 : 1 }),
  }]]),
}
</script>

<template>
  <button @click="graph?.focusNode('orders', { duration: 360 })">定位订单服务</button>
  <GraphCanvas ref="graph" :data="data" :extensions="extensions"
    :node-styles="nodeStyles" light locale="zh-CN" style="height: 420px" />
</template>
```

```tsx [React]
import { useRef } from 'react'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import type { WorkspaceExtensions } from 'dtjoy-graph/react/workspace'
import type { StrataData, WorkspaceView } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

const view: WorkspaceView = {
  positions: new Map(),
  nodeStyles: new Map([['orders', { color: '#b75012' }]]),
}
const extensions: WorkspaceExtensions = {
  nodes: new Map([['service', {
    spatial: ({ name, selected }) => ({
      label: name, badge: selected ? 'API' : '', scale: 1.15,
    }),
  }]]),
  edges: new Map([['call', {
    style: { width: 2, pattern: 'dashed' },
    spatial: ({ highlighted }) => ({ arc: highlighted ? 3 : 1 }),
  }]]),
}

export function ServiceDiagram({ data }: { data: StrataData }) {
  const graph = useRef<GraphCanvasHandle>(null)
  return <>
    <button onClick={() => graph.current?.focusNode('orders', { duration: 360 })}>
      定位订单服务
    </button>
    <GraphCanvas handleRef={graph} data={data} extensions={extensions}
      view={view} light locale="zh-CN" style={{ height: 420 }} />
  </>
}
```
:::

| 配置 | 三维行为 |
| --- | --- |
| `nodes.get(type).spatial` | 接收 `WorkspaceSpatialNodeProps`，可返回 `label`、`badge`、`color`、`ring` 和 `scale`。缩放倍数限制在 0.25 到 4。`highlighted` 表示命中路径或属于选中连线的端点。 |
| `edges.get(type).spatial` | 接收 `WorkspaceSpatialEdgeProps`，可返回 `color`、`width`、`pattern`、`flow` 和 `arc`。`arc` 为控制点相对直线的高度。`highlighted` 表示路径高亮，未指定路径时表示关联选中节点。 |
| `nodes.get(type).onActivate` | 两种视图都在点选节点时调用。返回 `false` 可保留原选区。三维点空白处清空选区。连线点选、端口与折点编辑仍在二维完成。 |

回调在更新图或选区时求值，避免在每个渲染帧调用业务代码。优先级从高到低为按 ID 指定的样式、`spatial` 返回值、类型默认样式和主题。为保证两种视图颜色一致，请使用 `#rrggbb`。告警色和选中高亮会额外叠加。SVG 插槽、路径装饰与 HTML 操作栏仅在二维显示。

## 实例方法

`focusNode(id, { duration })` 使用毫秒，省略时立即定位。二维调用会在下次进入三维时对准该节点一次。三维调用会同步准备二维镜头。定位成功返回 `true`，切换过程中或目标不可见时返回 `false`。目标在折叠分支内时，可先用[搜索定位](/guide/search.md)展开分支。

使用 `editSelection(edit, options?)` 对可见选区预览或提交一批更改。参见[自定义工具栏](/guide/selection.md#自定义工具栏)。

二维视图支持 [`extensions`](/guide/node-actions.md#按类型扩展节点与连线) 按类型绘制节点、连线和标签，也可拦截默认点选。选择单个节点时，可以通过 Vue 的 `#node-actions` 或 React 的 `renderNodeActions` 提供 [HTML 操作栏](/guide/node-actions.md)。按钮会跟随节点移动，进入三维时隐藏。

Vue 通过组件 `ref`、React 通过 `handleRef` 获取 `GraphCanvasHandle`。调用 `captureView()` 读取快照，调用 `await restoreView(snapshot)` 恢复。只操作二维视角时，可用 `getCamera()` 读取中心坐标和缩放，`setCamera(null)` 恢复自动适配。参见[双框架代码和返回值](/guide/bookmarks.md#快照接口)。

## 切换时保留什么

- **二维布局**保留拖动位置、缩放和平移。组件按当前屏幕坐标计算起点。连线端点跟随节点，二维自定义卡片和端口在三维中由节点标记和空间连线替代。
- **三维相机**在回到二维时缓存。同一份数据再次进入三维会恢复视角。回到二维后释放 WebGL 实例。
- **搜索定位**会让两个视图各跟随新目标一次，之后可以手动调整视角。启用搜索且采用默认三维布局时，可见子节点拥有独立位置。自定义 `spatialLayout` 沿用引擎的父子排布。
- **图规模**沿用局部画布限制，最多 60 个节点、200 条关系。更大的图可先用 [WorkspaceOverview](/components/overview.md) 选取局部。

位置编辑在二维进行，三维用于旋转、缩放和选点。仅需二维编辑时可以直接用 [WorkspaceCanvas](/components/canvas.md)，仅需三维引擎与插件时可用 [StrataCanvas](/components/strata.md)。

数据包含 `parent` 时，传入 [collapsedIds](/guide/folding.md) 可让两种视图显示相同的子图。用二维卡片上的按钮折叠分支，也可以由应用在三维模式中更新列表。未传入时，二维展示全部节点，三维沿用引擎默认的收起状态。启用搜索且未传入折叠列表时，两种视图均展开全部节点。
