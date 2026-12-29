# 分包安装与迁移

按任务选包。只做校验、图分析或布局的项目，可以直接在 Node.js、Worker 或浏览器里计算，无需引入画布、框架和 Three.js。

| 任务 | 直接安装 | 使用入口 |
| --- | --- | --- |
| 校验数据、解析节点和关系 | `@dtjoy-graph/model` | `validate`、`resolve` |
| 查路径、环路、邻域和变更影响 | `@dtjoy-graph/algorithm` | `shortestPath`、`findCycles`、`extractNeighborhood`、`traceImpact` |
| 生成二维坐标、对齐和整理重叠 | `@dtjoy-graph/layout` | 从 `@dtjoy-graph/layout/workspace` 导入 |
| 计算多层布局、保存布局结果 | `@dtjoy-graph/layout` | `layoutStrata`、`layoutToJSON` |
| 同步图实例、调用引擎或使用完整计算接口 | `@dtjoy-graph/core` | `createGraphInstance`、`@dtjoy-graph/core/headless` |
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
| `dtjoy-graph/workspace-worker` | `@dtjoy-graph/core/workspace-worker` |
| `dtjoy-graph` | `@dtjoy-graph/core` |
| `dtjoy-graph/path` | `@dtjoy-graph/core/path` |
| `dtjoy-graph/audit` | `@dtjoy-graph/core/audit` |
| `dtjoy-graph/diff` | `@dtjoy-graph/core/diff` |
| `dtjoy-graph/internals` | `@dtjoy-graph/core/internals` |
| `dtjoy-graph/vue` | `@dtjoy-graph/vue` |
| `dtjoy-graph/vue/graph` | `@dtjoy-graph/vue/graph` |
| `dtjoy-graph/vue/workspace` | `@dtjoy-graph/vue/workspace` |
| `dtjoy-graph/vue/workspace.css` | `@dtjoy-graph/vue/workspace.css` |
| `dtjoy-graph/react` | `@dtjoy-graph/react` |
| `dtjoy-graph/react/graph` | `@dtjoy-graph/react/graph` |
| `dtjoy-graph/react/workspace` | `@dtjoy-graph/react/workspace` |
| `dtjoy-graph/react/workspace.css` | `@dtjoy-graph/react/workspace.css` |
| `dtjoy-graph/react/styles.css` | `@dtjoy-graph/react/styles.css` |
| `dtjoy-graph/react/path` | `@dtjoy-graph/react/path` |
| `dtjoy-graph/react/audit` | `@dtjoy-graph/react/audit` |
| `dtjoy-graph/react/diff` | `@dtjoy-graph/react/diff` |
| `dtjoy-graph/workspace-image` | `@dtjoy-graph/workspace-image` |

- Vite 项目保留原有 Worker 参数，例如 `import LayoutWorker from '@dtjoy-graph/core/workspace-worker?worker&inline'`。
- 使用三维引擎或 `StrataCanvas` 时安装 `three`，版本范围为 `>=0.154.0 <0.200.0`。TypeScript 项目建议安装对应版本的 `@types/three`。
- 使用三维版本对比插件时，额外安装 `@kgdiff/core`、`@kgdiff/scene` 和 `@kgdiff/compute`，版本范围均为 `^0.12.3`。
