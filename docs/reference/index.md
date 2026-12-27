# API 参考

本页和大多数示例使用[全量包](/guide/installation.md)的导入路径。若项目安装了独立分包，可按下表查找对应入口。下载、依赖配置和完整路径见[分包安装与迁移](/guide/packages.md)。

| 任务 | 全量包入口 | 分包入口 |
| --- | --- | --- |
| 图分析、校验与同步 | `dtjoy-graph/headless` | `@dtjoy-graph/core/headless` |
| 三维引擎 | `dtjoy-graph` | `@dtjoy-graph/core` |
| Vue 二维画布 | `dtjoy-graph/vue/workspace` | `@dtjoy-graph/vue/workspace` |
| React 二维画布 | `dtjoy-graph/react/workspace` | `@dtjoy-graph/react/workspace` |
| 图片导出 | `dtjoy-graph/workspace-image` | `@dtjoy-graph/workspace-image` |

二维画布样式跟随组件路径。例如，使用 `@dtjoy-graph/vue/workspace` 时，同时引入 `@dtjoy-graph/vue/workspace.css`。只做数据计算时，使用对应的 `headless` 入口即可。

## 画布与框架

| 导入路径 | 常用导出 | 文档 |
| --- | --- | --- |
| `dtjoy-graph/vue/workspace` | WorkspaceCanvas、WorkspaceCanvasHandle、WorkspaceOverview、workspaceTokens | [Vue 二维画布](/vue-workspace.zh-CN.md) |
| `dtjoy-graph/react/workspace` | WorkspaceCanvas、WorkspaceOverview、workspaceTokens | [React 二维画布](/workspace.zh-CN.md) |
| `dtjoy-graph/workspace-image` | exportWorkspaceImage、WorkspaceImageOptions、WorkspaceImageResult、WorkspaceImageError | [导出图片与演示](/guide/sharing.md) |
| `dtjoy-graph/vue` | StrataCanvas | [Vue 三维画布](/vue.zh-CN.md) |
| `dtjoy-graph/react` | StrataCanvas、LayerList、NodeTip | [React 组件与 Hooks](/react.zh-CN.md) |
| `dtjoy-graph` | Strata、StrataData、StrataOptions | [引擎与事件](/api.zh-CN.md) |

Vue 和 React 二维画布都要加载各自入口同路径的 `workspace.css`。图片导出模块无需额外样式，在浏览器里接收已挂载的 `WorkspaceCanvas` 主 SVG 或其容器。React 三维面板有独立的 `dtjoy-graph/react/styles.css`。Vue 三维画布内置基础样式。

## 节点素材与连线

使用 [`workspaceBusinessCard(node, style, locale)`](/guide/business-cards.md) 读取完整的状态、状态色类型、指标名称和指标值。无渲染服务也可以通过 `@dtjoy-graph/core/headless` 直接使用它。界面截断只影响卡片上的显示。

从 `@dtjoy-graph/core/headless` 或 `dtjoy-graph/headless` 引入 [`createWorkspaceNodeCatalog`](/guide/node-palette.md) 和 [`validateWorkspaceConnection`](/guide/connections.md)。前者合并并复制模板，后者在新建关系前返回首个问题。

同一入口还提供 [`reconnectWorkspaceRelation`](/guide/ports.md)。改接时传入原连线 ID、新的起点和终点、校验规则以及可选的 `WorkspacePortSelection`。通过 `result.ok` 区分成功时的新图 `result.data` 和失败原因 `result.issue`。

## 数据和计算

```ts
import { validate, createAnalysisIndex } from 'dtjoy-graph/headless'
import type { StrataData } from 'dtjoy-graph/headless'

export function trace(graph: StrataData, source: string, target: string) {
  const error = validate(graph).find(issue => issue.level === 'error')
  if (error) throw new Error(error.message)
  return createAnalysisIndex(graph).shortestPath({ source, target })
}
```

| 任务 | 方法或类型 | 说明 |
| --- | --- | --- |
| 建模 | `StrataData`、`NodeSpec`、`RelationSpec` | [v2 图数据](/data.zh-CN.md) |
| 搜索与子图 | `searchNodes`、`extractNeighborhood` | [无渲染分析](/headless.zh-CN.md) |
| 路径与影响 | `createAnalysisIndex` | [可操作示例](/examples/analysis.md) |
| 编辑与历史 | `createGraphEditor`、`createWorkspaceHistory` | [工作区历史](/workspace.zh-CN.md) |
| 布局 | `layoutWorkspace`、`createWorkspaceLayoutRunner` | [Worker 布局](/workspace-worker.zh-CN.md) |
| 路由 | `createWorkspaceRouter` | [自动避障](/workspace-routing.zh-CN.md) |
| 对齐 | `snapWorkspace`、`alignWorkspace` | [参考线与分布](/workspace-align.zh-CN.md) |
| 更新 | `createWorkspacePatchStore` | [修订与增量更新](/workspace-patch.zh-CN.md) |

## 工作区持久化

用 `createGraphWorkspace(data, view)` 生成可序列化快照，用 `readGraphWorkspace(input)` 读回并校验。下面三个方法都从 headless 入口导入。

- [createWorkspaceSync](/workspace-sync.zh-CN.md) 维护基准版本、本地草稿和待解决的远端版本。
- [createHttpWorkspaceStorage](/workspace-http.zh-CN.md) 通过 ETag 和 If-Match 保存工作区。
- [mergeGraphWorkspaces](/workspace-merge.zh-CN.md) 合并不冲突的改动，并返回需要人工选择的字段。

## 插件与外观

[插件接口](/plugins.zh-CN.md)覆盖路径回放、版本对比和映射审计。使用 `dtjoy-graph/diff` 和 `dtjoy-graph/react/diff` 前需安装可选的 kgdiff 依赖。[主题和国际化](/theming-and-i18n.zh-CN.md)介绍颜色、文案与语言回退规则。
