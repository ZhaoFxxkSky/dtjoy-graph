# Vue 3 二维工作区

从 `dtjoy-graph/vue/workspace` 引入原生 Vue 3.5 组件，并在应用入口加载一次 `dtjoy-graph/vue/workspace.css`。这两个组件都无需 WebGL，也不依赖 React。

- `WorkspaceOverview` 用 Canvas 2D 浏览全图，适合搜索定位、检查邻接关系和浏览大图。
- `WorkspaceCanvas` 用 SVG 查看或编辑局部图，支持自定义节点、连线和分组框，最多显示 60 个节点、200 条关系。更大的图可先用 `extractNeighborhood` 提取子图。

想先看效果，可以直接打开配置器的[连线属性](/playground.md?panel=edge)或[分组框](/playground.md?panel=frames)。选好颜色和流速后，点击「导出源码」下载 `App.vue`。完整操作见[画布设计指南](/guide/canvas-design.md)。

## 从全图定位到局部

把下面的单文件组件放到 Vue 项目中。上方全图控制局部图的中心，下方画布可独立选择节点和连线。拖动「支付处理」标题可以一起移动支付服务和支付流水。再点击上方的订单服务，下方只显示一跳内的节点，框标题会变成 `1/2`，支付流水的位置仍会保留。

```vue
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import {
  extractNeighborhood, type StrataData, type WorkspaceEdgeStyle, type WorkspaceFrame,
  type WorkspaceNodeStyle, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import {
  WorkspaceCanvas, WorkspaceOverview, workspaceTokens, type WorkspaceCanvasHandle,
} from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

const data = shallowRef<StrataData>({
  version: 2,
  layers: [{ id: 'api', name: '服务' }, { id: 'db', name: '存储' }],
  nodes: [
    { id: 'order', label: '订单服务', layer: 'api' },
    { id: 'pay', label: '支付服务', layer: 'api' },
    { id: 'ledger', label: '支付流水', layer: 'db' },
  ],
  relations: [
    { id: 'charge', source: 'order', target: 'pay', label: '扣款' },
    { id: 'record', source: 'pay', target: 'ledger', label: '写入' },
  ],
})
const root = ref('pay')
const ids = ref([root.value])
const edgeId = ref<string>()
const canvas = shallowRef<WorkspaceCanvasHandle>()
const focus = ref<string>()
const key = ref(0)
const tokens = workspaceTokens('ocean', true)
const local = computed(() => extractNeighborhood(data.value, {
  root: root.value, direction: 'both', maxHops: 1, maxNodes: 12,
}).data)
const positions = shallowRef(new Map<string, WorkspacePosition>())
const nodeStyles = new Map<string, WorkspaceNodeStyle>([
  ['order', { shape: 'rect', template: 'compact' }],
  ['pay', { shape: 'pill', color: '#087c73', icon: 'service', template: 'detail' }],
  ['ledger', { shape: 'round', color: '#7652b4', icon: 'database', template: 'card' }],
])
const edgeStyles = new Map<string, WorkspaceEdgeStyle>([
  ['charge', { color: '#087c73', width: 3, flow: 'normal' }],
  ['record', { color: '#7652b4', pattern: 'dashed', width: 2.5, flow: 'slow' }],
])
const frames = new Map<string, WorkspaceFrame>([
  ['payment', { title: '支付处理', color: '#087c73', members: ['pay', 'ledger'] }],
])

function selectNodes(next: string[]) {
  ids.value = next
  edgeId.value = undefined
}
function openNode(id: string) {
  root.value = id
  selectNodes([id])
}
function locate() {
  focus.value = root.value
  key.value++
}
function save(points: Map<string, WorkspacePosition> | null) {
  const next = new Map(positions.value)
  local.value.nodes.forEach(node => next.delete(node.id))
  points?.forEach((p, id) => next.set(id, p))
  positions.value = next
}
</script>

<template>
  <button type="button" @click="locate">定位 {{ root }}</button>
  <WorkspaceOverview :data="data" :tokens="tokens" locale="zh-CN"
    :selected-id="root" :focus-id="focus" :focus-key="key"
    style="height: 360px" @select="openNode" />
  <button type="button" :disabled="ids.length < 2" @click="canvas?.align('top')">顶端对齐</button>
  <button type="button" :disabled="!ids.length" @click="canvas?.resolveOverlaps({ ids })">整理选中节点</button>
  <button type="button" @click="canvas?.zoom(1 / 1.5)">缩小</button>
  <button type="button" @click="canvas?.zoom(1.5)">放大</button>
  <button type="button" @click="canvas?.focusNode(root)">居中当前节点</button>
  <button type="button" @click="canvas?.fit()">适应画布</button>
  <WorkspaceCanvas ref="canvas" minimap hide-controls :data="local" :positions="positions" :tokens="tokens"
    :node-styles="nodeStyles" :edge-styles="edgeStyles" :frames="frames"
    routing="orthogonal" snap :snap-threshold="6" :read-only="false" locale="zh-CN"
    :selected-ids="ids" :edge-id="edgeId" style="height: 360px"
    @selection-change="selectNodes" @edge="edgeId = $event" @positions="save" />
</template>
```

## 数据和外观

两个组件都必传 `data: StrataData`。更新数据时替换对象，更新坐标时替换 `Map`。通过 `layout` 指定 `layered`、`grid`、`radial`、`tree` 或 `force` 布局及方向、间距和中心。传入 `layout.previous` 可[保留原有坐标](guide/layout.md)。`positions` 按节点 ID 覆盖自动布局。建议大图使用 `shallowRef`，避免 Vue 为整个图创建深层代理。

默认使用英文和浅色背景。指定 `locale="zh-CN"` 使用中文，深色界面传 `:light="false"`。可直接传部分 `tokens`，也可调用 `workspaceTokens(theme, light, overrides)` 生成完整配色。主题可选 `default`、`ocean`、`sunset`、`orchid`。样式仅作用于当前实例。容器可通过原生 `class` 和 `style` 设置尺寸，默认最小高度为 320px。

## 全图浏览

点击节点触发 `@select(id)`，传入 `selectedId` 可控制选中。改变 `focusId` 会居中放大该节点，重复定位同一节点时更新 `focusKey`。拖动平移，滚轮或双指缩放。画布获得焦点后可用方向键平移、加减键缩放、Home 键适应全图、Enter 键选中离视口中心最近的节点。

`showEdges` 和 `showLabels` 默认为真，普通标签在放大后逐步显示。显式的 `layerColors` 优先于 `tokens.layerColors`。每次绘制完成后，`@metrics` 返回 `WorkspaceOverviewMetrics`。

| 字段 | 含义 |
| --- | --- |
| `layoutMs` | 最近一次布局及场景索引耗时，单位为毫秒 |
| `drawMs` | 本帧 CPU 提交绘制指令的耗时，单位为毫秒，不含显卡显示时间 |
| `visibleNodes`、`drawnEdges` | 当前视口可见节点和实际绘制的关系数 |
| `zoom` | 每个布局单位对应的 CSS 像素数 |

服务端渲染可输出画布容器、图谱统计和控件。浏览器挂载后才请求 Canvas 2D 上下文，创建失败时显示说明、节点与关系数量及前 6 个可选择的节点。

## 局部编辑

在编辑模式下给局部画布传入 `onConnect`，即可从节点右侧圆点拖出连线。通过 `connectionRules` 定义校验，`onConnectRejected` 接收拒绝原因。配置 `ports.inputs` 和 `ports.outputs` 后，将回调的第三个参数展开到新关系中即可保存端口名称。详见[连线规则](./guide/connections.md)和[多端口与改接](./guide/ports.md)。

默认只读。点击节点或关系分别触发 `@select(id)`、`@edge(id)`。传入 `selectedId`、`selectedIds` 或 `edgeId` 后，宿主负责同步选择，`edgeId` 优先。上例采用受控多选，点击关系会先触发 `@selection-change` 清空节点选择，再触发 `@edge`。重新选择节点时，`selectNodes` 会清空之前选中的关系。

打开编辑后，拖动结束或方向键移动会触发 `@positions`，包含输入图内全部节点的坐标。按住 Shift 可加大键盘步长。传入 `:locked-ids="['pay']"` 后，支付节点仍可选中、连线和作为对齐基准。点击「自动布局」时保留锁定坐标和折叠隐藏的坐标，无需保留时返回 `null`，可见节点全部锁定时只适应视图。未提供 `positions` 时组件自行保存位置。只读时可用方向键切换节点，两种模式下都可用 Enter 或空格选中。

使用 `v-model:collapsed-ids` 按节点的 `parent` [折叠与展开分支](guide/folding.md)。计数包含每一级后代，收起期间移动其他节点不会丢失隐藏节点的位置。

## 小地图与自定义工具栏

给 `WorkspaceCanvas` 加上 `minimap`，小地图会显示当前局部图的卡片、选中状态和视窗范围。点击缩略节点会将对应卡片居中，点击空白处则居中到点击位置。拖动视窗框可连续平移。关闭 `showEdges` 时小地图也会隐藏连线。

小地图通常在右下角，画布容器宽度不超过 580px 时移至右上角。容器宽高变化后，视窗框会按实际可见范围更新。

`minimap` 和 `hideControls` 都默认关闭，互相独立。上例用 `hide-controls` 隐藏内置工具栏，改用画布上方的按钮。移除该属性即可恢复工具栏。小地图和模板引用的导航方法在只读模式下也可使用。

按 Tab 聚焦小地图后，可用以下按键。焦点在节点上时，方向键仍按节点的编辑或选择规则处理。

| 按键 | 小地图操作 |
| --- | --- |
| 方向键 | 沿对应方向平移当前可见宽度或高度的 20% |
| Shift + 方向键 | 将平移步长增至 60% |
| `+` 或 `=` | 放大至当前的 1.5 倍 |
| `-` | 缩小至当前的 2/3 |
| Home 或 `0` | 适应当前子图 |
| Esc | 停止拖动小地图视窗，保留已完成的平移 |

上例的 `canvas` 是 `WorkspaceCanvasHandle` 模板引用。挂载后可调用以下方法。它们只改变视图，保留 DOM 焦点、选区和节点坐标，不触发 `@select`、`@selection-change` 或 `@positions`。

- `zoom(factor: number): void` 以当前视窗中心为基准按倍数缩放。适应子图时为 100%，缩放范围为 25% 到 1000%。空图、非正数或非有限数时忽略调用。
- `focusNode(id, { duration: 360 })` 将当前子图中的节点居中，尽量保留放大倍率并让卡片完整可见。时长单位为毫秒，省略或启用减少动态效果时立即居中。找到节点时返回 `true`，节点不可见时返回 `false` 并保留视图。切换子图后要立即定位，请先 `await nextTick()` 等待 Vue 更新组件。
- `fit(): void` 取消当前手势，重置平移和缩放，保留手动位置。上例若要清除当前子图的手动位置，可调用 `save(null)`。

## 节点样式与插槽

`WorkspaceCanvas` 接受可选的 `nodeStyles?: ReadonlyMap<string, WorkspaceNodeStyle>`，键为原始节点 ID。Vue 模板中写作 `:node-styles="nodeStyles"`。样式和位置分别保存，更新样式时替换 Map。可以直接使用 `readGraphWorkspace(file).view.nodeStyles` 恢复工作区中的样式。

| 字段 | 可选值和显示效果 |
| --- | --- |
| `shape` | `rect` 近直角、`round` 圆角、`pill` 胶囊形。默认使用 `round`。 |
| `color` | 六位十六进制颜色，如 `#087c73`。节点颜色优先于图层配色。 |
| `icon` | `auto`、`app`、`service`、`database`、`people`、`chart`、`cloud`。省略时显示色条。显式指定 `auto` 会按节点的 `type` 匹配图标，`table` 使用数据库图标，未匹配时使用服务图标。 |
| `template` | `card` 显示名称和图层，`compact` 仅显示名称，`detail` 额外显示节点 ID，`business` 从节点属性读取状态和指标。详见[业务卡片](./guide/business-cards.md)。 |

四种模板共用 **146 × 60** 的卡片框，切换模板不会改变连线避障或吸附使用的尺寸。设置 `:show-labels="false"` 后，默认卡片隐藏图层和 ID，保留名称，同时隐藏连线标签。

要自定义卡片内容，可在上例的 `WorkspaceCanvas` 内加入 `#node`。插槽优先于内置图标和文字模板，边框形状、节点颜色、选中样式和键盘交互仍然有效。下面的插槽用圆点表示节点颜色，详情卡片的第二行显示 ID。

用 `#badge` 在卡片右上角绘制 SVG 角标，`#node-actions` 在单选节点旁放置 HTML 操作栏。三个插槽都能读取 `locked`、`collapsed` 和 `readOnly`。见[自定义节点与操作栏](./guide/node-actions.md)。

用 `#edge-label` 自定义所有连线标签，原点在标签中心。按类型定义节点、连线样式或点选行为时，传入 [`extensions`](./guide/node-actions.md#按类型扩展节点与连线)。类型专用的 `label` 优先于通用插槽。

```vue
<template #node="{ node, name, layerName, color, style }">
  <circle cx="-54" cy="0" r="5" :fill="color" />
  <text x="-41" y="-3" font-size="14">{{ name }}</text>
  <text x="-41" y="15" font-size="11" :fill="color">
    {{ style?.template === 'detail' ? node.id : layerName }}
  </text>
</template>
```

插槽参数类型是 `WorkspaceNodeRenderProps`。其中 `style` 为该节点可选的 `WorkspaceNodeStyle`，`color` 为已计算的显示颜色。另有 `selected`、`width`、`height` 可用于调整选中状态和排版。插槽内容使用 SVG 元素，原点位于卡片中心。服务端直接输出 SVG 及插槽内容。

## 连线样式与流动效果

`edgeStyles?: ReadonlyMap<string, WorkspaceEdgeStyle>` 按原始关系 ID 设置外观，模板中用 `:edge-styles="edgeStyles"`。有显式 ID 时直接用它，如上例的 `charge`。没有 ID 时用 `dtjoy-graph/headless` 的 `relationId(relation)` 取得键。相同端点、相同类型的多条连线应各自指定稳定 ID。

| 字段 | 取值与效果 |
| --- | --- |
| `color` | 六位十六进制颜色，如 `#087c73`。省略时随主题和选中状态变化。 |
| `pattern` | `solid` 实线、`dashed` 虚线、`dotted` 点线，默认实线。 |
| `width` | 1 到 6，支持小数。省略时随选中状态调整。 |
| `flow` | 省略时对应配置器的「自动」，选中连线或其端点时显示流动虚线。`off` 关闭动画。`slow`、`normal`、`fast` 让粒子持续从起点移向终点，每次行程约为 3.8、2.3、1.2 秒。 |

服务端输出静态 SVG。浏览器挂载后按系统的「减少动态效果」偏好启停动画。设置 `:show-labels="false"` 只隐藏连线标签和内置节点辅助文字。设置 `:show-edges="false"` 会隐藏连线和粒子，分组框仍然可见。

## 分组框与局部图

`frames?: ReadonlyMap<string, WorkspaceFrame>` 的键为分组框 ID。每个框用 `title`、`color` 和 `members` 指定标题、颜色和原始节点 ID 列表。分组框只描述画布上的视觉分区，不改变节点的图层、业务分组或父子关系。

- 画布按当前传入的子图计算边界。成员全部显示时，标题显示成员数。只显示部分成员时显示「可见数/总数」。没有成员在子图内时隐藏该框。
- 点击标题或聚焦后按 Enter、空格，`@selection-change` 会返回框内所有可见成员的 ID。未传选择属性时，组件自行选中这些节点。若只用 `selectedId` 控制单选，还会触发 `@select` 返回首个可见成员。
- 编辑模式下拖动框标题可整组移动，保留成员间距。松开时通过 `@positions` 返回当前子图全部节点的位置，再通知成员选择。只读时仍可选择成员。拖动单张卡片跨过边界不会改变成员列表。

要保存上例的画布，请使用全图并保留完整的 Map。工作区要求框 ID 和标题非空白、颜色为六位十六进制、至少有一个成员，每个节点最多属于一个框。更新设置时替换相应的 Map。

```ts
import { createGraphWorkspace, readGraphWorkspace } from 'dtjoy-graph/headless'

const file = createGraphWorkspace(data.value, {
  positions: positions.value, nodeStyles, edgeStyles, frames,
  theme: 'ocean', routing: 'orthogonal', canvas: { light: true, snap: true },
})
const { view } = readGraphWorkspace(JSON.parse(JSON.stringify(file)))
// 将 view.edgeStyles 和 view.frames 传回画布。旧文件可能省略这两项。
```

## 正交连线与吸附

默认使用 `routing="curve"` 绘制曲线。改为 `routing="orthogonal"` 后，连线沿水平和垂直方向绕开可见卡片。需要命名端口绕行和圆角路径时，使用 `routing="smart"`，通过模板引用调用 `getRoutingReport()` 查看[路线报告](./components/canvas.md#智能避障)。卡片重叠或空间不足时，路由可能穿过卡片，相应的 `.ec-edge` 上会标记 `data-blocked="true"`。可以拖开卡片再检查连线。保存工作区时把 `routing` 传给 `createGraphWorkspace`，重新载入时将同名字段传回组件。

`snap` 默认关闭。编辑时开启它，拖动节点靠近其他卡片的边缘或中心会显示辅助线并吸附。按住 Alt 可暂时自由拖动，松开 Alt 恢复吸附。`snapThreshold` 默认是 6 个 CSS 像素，缩放画布不改变屏幕上的触发距离。方向键始终按步长移动，方便精调。

## 多选、对齐和分布

传入 `selectedIds` 启用受控多选，并用 `@selection-change` 接收新的 ID 数组。普通点击选中一个节点，按住 Shift、Ctrl 或 ⌘ 点击可逐个增减。键盘也可以组合这些修饰键与 Enter 或空格。拖动选中的任一节点会整体移动当前选择，保留节点间距。多选优先于 `selectedId`，切换到节点选择时请清空宿主管理的 `edgeId`。

模板引用上的 `align(command, anchorId?: string)` 接受 `WorkspaceAlignment` 命令，只处理可见的选中节点。

- `left`、`center`、`right`、`top`、`middle`、`bottom` 默认以选区为基准。在上例中选中支付服务和支付流水，调用 `canvas.value?.align('top', 'pay')` 会固定支付服务，按两张卡片的实际高度对齐顶边。若指定的基准节点不可见或未选中，对齐返回 `false`。
- `distributeX` 和 `distributeY` 忽略 `anchorId`，保持首尾卡片位置并均分间隙。

坐标变化时触发一次 `@positions` 并返回 `true`。只读、选择不足、分布空间不足或位置没有变化时返回 `false`。

`getPositions(): Map<string, WorkspacePosition>` 返回可见节点的坐标副本，包含自动布局结果和拖动中的预览位置。修改副本不会改变画布。上例可在组件挂载后调用 `if (canvas.value) save(canvas.value.getPositions())` 把自动布局结果合并进宿主管理的位置表。

## 整理重叠节点

上例的「整理选中节点」只移动选区内的未锁定卡片。在 Vue 脚本中用 `canvas.value?.resolveOverlaps({ ids: ids.value, preview: true })` 预览效果。省略 `ids` 时考虑全部可见节点，传 `[]` 只统计重叠。额外的 `lockedIds` 与画布上的位置锁同时生效。`gap` 默认为 12 个画布单位。

预览和只读模式只返回[整理方案](headless.zh-CN.md#整理重叠节点)。确认后去掉 `preview` 再调用，有位移时触发一次 `@positions`，包含全部可见节点的坐标。任一目标坐标的绝对值达到或超过 `1e12` 时，Vue 画布会在提交前抛出 `RangeError`。

## 右键与键盘菜单

给局部画布绑定 `@menu="openMenu"`，在宿主应用中决定展示哪些操作。回调接收三个参数 `x`、`y` 和 `hit`。右键点击时，前两个参数是指针相对浏览器视口的 CSS 像素坐标，可用于定位 `position: fixed` 的菜单。焦点位于节点、连线或画布上时，按 Shift + F10 或键盘菜单键（`ContextMenu`）会以焦点元素的中心作为菜单位置。

```ts
import { shallowRef } from 'vue'

type Hit = { node?: string, edge?: string }
const menu = shallowRef<{ x: number, y: number, hit: Hit, target: string }>()

function openMenu(x: number, y: number, hit: Hit) {
  const target = hit.node !== undefined ? '节点 ' + hit.node
    : hit.edge !== undefined ? '连线 ' + hit.edge : '画布背景'
  menu.value = { x, y, hit, target }
}
```

命中节点时收到 `{ node: id }`，命中连线时收到 `{ edge: id }`，空白处和分组框标题收到 `{}`。打开菜单不会改变当前选择。处理命令时请核对 `hit`，尤其是用户右键点击了选区外的节点时。未监听 `@menu` 时保留浏览器原生菜单。

[订单履约示例](../examples/vue/src/live.ts) 演示动态更新、切换视图、主题及保存布局。服务拓扑中的「正交连线」和「智能吸附」可独立切换，示例默认开启智能吸附。

[English](./vue-workspace.md)
