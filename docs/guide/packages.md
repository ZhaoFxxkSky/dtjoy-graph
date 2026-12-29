# 分包安装与迁移

全量包 `dtjoy-graph` 和分包提供相同的组件。每个项目选择一种导入方式，避免重复加载引擎和样式。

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

## 单独安装图分析或图片导出

这两个包相互独立，按需要选择一个即可。

::: code-group

```sh [pnpm]
# 图分析
pnpm add @dtjoy-graph/core

# 图片导出
pnpm add @dtjoy-graph/workspace-image
```

```sh [npm]
# 图分析
npm install @dtjoy-graph/core

# 图片导出
npm install @dtjoy-graph/workspace-image
```

:::

在 Node.js 或浏览器里从 `@dtjoy-graph/core/headless` 导入 `validate`、`shortestPath` 和 `layoutWorkspace`，参阅[路径与影响分析](/examples/analysis.md)。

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
