# 分包安装与迁移

按任务选包。只做校验、图分析或布局的项目，可以直接在 Node.js、Worker 或浏览器里计算，无需引入画布、框架和 Three.js。

| 任务 | 直接安装 | 使用入口 |
| --- | --- | --- |
| 校验数据、解析节点和关系 | `@dtjoy-graph/model` | `validate`、`resolve` |
| 查路径、环路、邻域和变更影响 | `@dtjoy-graph/algorithm` | `shortestPath`、`findCycles`、`extractNeighborhood`、`traceImpact` |
| 生成二维坐标、对齐和整理重叠 | `@dtjoy-graph/layout` | 从 `@dtjoy-graph/layout/workspace` 导入 |
| 计算多层布局、保存布局结果 | `@dtjoy-graph/layout` | `layoutStrata`、`layoutToJSON` |
| 同步选区、保存视图、处理手势 | `@dtjoy-graph/interaction` | `createGraphInstance`、`readGraphView`、`/gestures` |
| [浏览历史与插件命令](./graph-plugins.md) | `@dtjoy-graph/interaction` | 从 `@dtjoy-graph/interaction/plugins` 导入插件宿主和历史插件 |
| [按需加载子图](./graph-expansion.md) | `@dtjoy-graph/interaction` | 从 `@dtjoy-graph/interaction/expansion` 导入 `graphExpansionPlugin` |
| 批量修改、校验连线、撤销与重做 | `@dtjoy-graph/editor` | `createGraphEditor`、`bindGraphEditor`、`/connections` |
| [嵌套容器与整体移动](./graph-containers.md) | `@dtjoy-graph/editor` | 从 `@dtjoy-graph/editor/containers` 导入 `graphContainerPlugin` 和 `planGraphContainer` |
| [浏览器本地持久化](./workspace-session.md#在浏览器中保存) | `@dtjoy-graph/core` | 从 `@dtjoy-graph/core/indexeddb` 导入 `openIndexedDBWorkspaceStorage` |
| [历史版本与还原](./workspace-versions.md) | `@dtjoy-graph/core` | 存储启用 `retainVersions`，用 `session.restore()` 把旧内容作为一次编辑还原 |
| [保存工作区和处理版本冲突](./workspace-session.md) | `@dtjoy-graph/core` | 从 `@dtjoy-graph/core/session` 导入 `createWorkspaceSession` |
| 调用引擎或使用完整计算接口 | `@dtjoy-graph/core` | `@dtjoy-graph/core/headless` |
| 嵌入 Vue 或 React 画布 | `@dtjoy-graph/core` 加 `@dtjoy-graph/vue` 或 `@dtjoy-graph/react` | 见下方框架接入代码 |
| 浏览器导出 PNG 或 SVG | `@dtjoy-graph/workspace-image` | `exportWorkspaceImage` |

已有项目可以继续使用 `dtjoy-graph/headless` 或 `@dtjoy-graph/core/headless`。全量包和分包选择一套，避免重复加载引擎和样式。

> 分包尚未发布到 npm，以下命令在发布后可用。现在可在[画布配置器](/playground.md)选择「导出源码 → 分包」，预览完整接入代码。

## 安装 Vue 或 React 画布

在已有框架的项目中安装核心包和一个框架包。二维画布与全图总览无需安装 Three.js。框架版本见[依赖要求](./installation.md#已有项目的版本要求)。

::: code-group

```sh [pnpm · Vue]
pnpm add @dtjoy-graph/core @dtjoy-graph/vue
```

```sh [pnpm · React]
pnpm add @dtjoy-graph/core @dtjoy-graph/react
```

```sh [npm · Vue]
npm install @dtjoy-graph/core @dtjoy-graph/vue
```

```sh [npm · React]
npm install @dtjoy-graph/core @dtjoy-graph/react
```

:::

## 引入组件和样式

需要在二维和三维之间切换时，安装 `three` 并使用 [GraphCanvas](/components/graph.md)。它与同一框架的二维画布共用样式。

将[第一张图](./quick-start.md)中与图谱有关的三行导入换成以下代码，保留框架导入、数据和组件写法。

::: code-group

```ts [Vue]
import type { StrataData } from '@dtjoy-graph/core/headless'
import { WorkspaceCanvas } from '@dtjoy-graph/vue/workspace'
import '@dtjoy-graph/vue/workspace.css'
```

```ts [React]
import type { StrataData } from '@dtjoy-graph/core/headless'
import { WorkspaceCanvas } from '@dtjoy-graph/react/workspace'
import '@dtjoy-graph/react/workspace.css'
```

:::

## 单独安装计算包

下面每条命令可以单独执行。三个包使用同一份 [StrataData 数据结构](/data.zh-CN.md)。仅使用分析或布局时，包管理器会自动安装 `model`。只有直接从 `model` 导入时才需要单独声明它。

::: code-group

```sh [pnpm]
pnpm add @dtjoy-graph/model
pnpm add @dtjoy-graph/algorithm
pnpm add @dtjoy-graph/layout
```

```sh [npm]
npm install @dtjoy-graph/model
npm install @dtjoy-graph/algorithm
npm install @dtjoy-graph/layout
```

:::

### 校验数据

`model` 没有运行时依赖。以下数据也可以直接传给后面的分析和布局函数。

```ts
import { validate, type StrataData } from '@dtjoy-graph/model'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'shop', name: '交易' }],
  nodes: [
    { id: 'order', label: '订单', layer: 'shop' },
    { id: 'pay', label: '支付', layer: 'shop' },
  ],
  relations: [{ id: 'call', source: 'order', target: 'pay' }],
}

const issues = validate(data) // []
```

### 查找路径

`algorithm` 只依赖 `model`。查询同一张图上的多条路径时，可用 `createAnalysisIndex(data)` 复用索引。详见[路径与影响分析](/examples/analysis.md)。

```ts
import { shortestPath } from '@dtjoy-graph/algorithm'

const path = shortestPath(data, { source: 'order', target: 'pay' })
// path?.nodes 为 ['order', 'pay']，path?.relations 为 ['call']
```

### 计算二维或多层布局

二维入口直接接收原始数据，返回按节点 ID 索引的坐标。向 `previous` 传入上次的坐标，可在追加节点时保持已有位置。

```ts
import { layoutWorkspace } from '@dtjoy-graph/layout/workspace'

const positions = layoutWorkspace(data, { mode: 'tree', root: 'order' })
const payment = positions.get('pay') // { x, y }
```

安装 `layout` 会带上 `model` 和 `d3-force`。二维入口的五种布局均不会加载 `d3-force`。需要计算多层布局时，从主入口导入 `resolve` 和 `layoutStrata`，再将结果[保存为 JSON](/headless.zh-CN.md)。

```ts
import { layoutStrata, layoutToJSON, resolve } from '@dtjoy-graph/layout'

const layout = layoutStrata(resolve(data).resolved, { mode: 'force' })
const saved = layoutToJSON(layout)
```

## 选择展示、交互或编辑

只看全图时，使用框架包的 `overview` 入口。它和完整画布使用同一份样式，支持平移、缩放、选中与定位。框架包通过 `core` 安装完整依赖，浏览器加载这个入口时会跳过编辑事务、多层布局和 Three.js。

::: code-group

```ts [Vue]
import { WorkspaceOverview } from '@dtjoy-graph/vue/overview'
import '@dtjoy-graph/vue/workspace.css'
```

```ts [React]
import { WorkspaceOverview } from '@dtjoy-graph/react/overview'
import '@dtjoy-graph/react/workspace.css'
```

:::

查看[全图总览](/components/overview.md)了解参数。需要自建工具栏、跨画布同步或服务端编辑时，按任务安装下方的包。

```sh
# 跨画布同步、收藏视图或绑定自绘画布手势
pnpm add @dtjoy-graph/interaction

# 只编辑原始数据或校验连线
pnpm add @dtjoy-graph/editor

# 给共享实例增加编辑历史
pnpm add @dtjoy-graph/interaction @dtjoy-graph/editor
```

```ts
import { createGraphInstance, type StrataData } from '@dtjoy-graph/interaction'
import { bindGraphEditor } from '@dtjoy-graph/editor'

export function open(data: StrataData) {
  const graph = createGraphInstance(data)
  const editor = bindGraphEditor(graph)
  return { graph, editor }
}
```

将 `graph` 传给 Vue 或 React 的 `GraphCanvas`，用同一个 `editor` 提交数据和选区。参见[批量编辑与撤销](./graph-instance.md#批量编辑与撤销)。单独校验连接时可直接从 `@dtjoy-graph/editor/connections` 导入 `validateWorkspaceConnection`。

### 自绘画布手势

`@dtjoy-graph/interaction/gestures` 只处理指针和滚轮输入。以下函数可绑定到已有的 SVG 画布，将平移和双指缩放应用到绘图区的 `<g>` 元素。示例假设 SVG 使用 CSS 像素作为坐标单位。

```ts
import { attachGraphGestures } from '@dtjoy-graph/interaction/gestures'

export function attach(svg: SVGSVGElement, layer: SVGGElement) {
  let x = 0, y = 0, zoom = 1
  return attachGraphGestures(svg, {
    onTransform(factor, anchor, target) {
      const next = Math.max(0.1, Math.min(8, zoom * factor))
      x = target.x + (x - anchor.x) * (next / zoom)
      y = target.y + (y - anchor.y) * (next / zoom)
      zoom = next
      layer.setAttribute('transform', `translate(${x} ${y}) scale(${zoom})`)
    },
    onTap(point) {
      console.log('图内坐标', (point.x - x) / zoom, (point.y - y) / zoom)
    },
  })
}
```

在绑定元素上设置 `touch-action: none`。切换数据时调用返回对象的 `cancel()` 释放指针，卸载时调用 `dispose()` 移除监听。要让页面保留滚轮滚动，传入 `wheel: false`。内置总览已经绑定手势，无需重复注册。

## 单独安装图片导出

```sh
pnpm add @dtjoy-graph/workspace-image
```

图片导出包没有运行时依赖。浏览器中将已挂载的 `WorkspaceCanvas` 容器传给它，就能获取图片文件内容和像素尺寸。详见[导出图片与演示](/guide/sharing.md)。

```ts
import { exportWorkspaceImage } from '@dtjoy-graph/workspace-image'

export function exportDiagram(container: HTMLElement) {
  return exportWorkspaceImage(container, { format: 'png', area: 'all', scale: 2 })
}
```

## 迁移已有项目

在同一次变更中移除应用对 `dtjoy-graph` 的依赖、添加新包并更新导入。同步检查动态导入、CSS、Worker 和打包器别名。图数据和保存的工作区文件可沿用原格式，保留文件里的 `dtjoy-graph/workspace-v1` 标识。

| 全量包入口 | 分包入口 |
| --- | --- |
| `dtjoy-graph/headless` | `@dtjoy-graph/core/headless` |
| `dtjoy-graph/indexeddb` | `@dtjoy-graph/core/indexeddb` |
| `dtjoy-graph/session` | `@dtjoy-graph/core/session` |
| `dtjoy-graph/workspace-worker` | `@dtjoy-graph/core/workspace-worker` |
| `dtjoy-graph` | `@dtjoy-graph/core` |
| `dtjoy-graph/path` | `@dtjoy-graph/core/path` |
| `dtjoy-graph/audit` | `@dtjoy-graph/core/audit` |
| `dtjoy-graph/diff` | `@dtjoy-graph/core/diff` |
| `dtjoy-graph/internals` | `@dtjoy-graph/core/internals` |
| `dtjoy-graph/vue` | `@dtjoy-graph/vue` |
| `dtjoy-graph/vue/graph` | `@dtjoy-graph/vue/graph` |
| `dtjoy-graph/vue/workspace` | `@dtjoy-graph/vue/workspace` |
| `dtjoy-graph/vue/overview` | `@dtjoy-graph/vue/overview` |
| `dtjoy-graph/vue/workspace.css` | `@dtjoy-graph/vue/workspace.css` |
| `dtjoy-graph/react` | `@dtjoy-graph/react` |
| `dtjoy-graph/react/graph` | `@dtjoy-graph/react/graph` |
| `dtjoy-graph/react/workspace` | `@dtjoy-graph/react/workspace` |
| `dtjoy-graph/react/overview` | `@dtjoy-graph/react/overview` |
| `dtjoy-graph/react/workspace.css` | `@dtjoy-graph/react/workspace.css` |
| `dtjoy-graph/react/styles.css` | `@dtjoy-graph/react/styles.css` |
| `dtjoy-graph/react/path` | `@dtjoy-graph/react/path` |
| `dtjoy-graph/react/audit` | `@dtjoy-graph/react/audit` |
| `dtjoy-graph/react/diff` | `@dtjoy-graph/react/diff` |
| `dtjoy-graph/workspace-image` | `@dtjoy-graph/workspace-image` |

- Vite 项目保留原有 Worker 参数，例如 `import LayoutWorker from '@dtjoy-graph/core/workspace-worker?worker&inline'`。
- 使用三维引擎或 `StrataCanvas` 时安装 `three`，版本范围为 `>=0.154.0 <0.200.0`。TypeScript 项目建议安装对应版本的 `@types/three`。
- 使用三维版本对比插件时，额外安装 `@kgdiff/core`、`@kgdiff/scene` 和 `@kgdiff/compute`，版本范围均为 `^0.12.3`。
