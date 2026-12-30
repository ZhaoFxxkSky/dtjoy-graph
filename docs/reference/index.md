<script setup>
import ApiLookup from '../.vitepress/theme/ApiLookup.vue'
</script>

# API 参考

输入名称或用途跳转到对应文档，例如 `getRoutingReport`、`NodeSpec` 或“保存”。需要运行示例时，可以从[组件总览](/guide/choosing.md)开始。

<ApiLookup />

## 画布与框架

| 组件 | 组件接口 | Vue | React |
| --- | --- | --- | --- |
| [GraphCanvas](/components/graph.md) | [参数与事件](/components/graph.md#参数与事件) | [v-model:mode](/components/graph.md#快速接入) | [onModeChange](/components/graph.md#快速接入) |
| [WorkspaceCanvas](/components/canvas.md) | [Props](/components/canvas.md#props) · [事件](/components/canvas.md#事件) | [局部编辑](/vue-workspace.zh-CN.md#局部编辑) | [拓扑编辑](/workspace.zh-CN.md#拓扑编辑) |
| [WorkspaceOverview](/components/overview.md) | [Props](/components/overview.md#props) · [事件](/components/overview.md#事件) | [全图浏览](/vue-workspace.zh-CN.md#全图浏览) | [大图总览](/workspace.zh-CN.md#大图总览) |
| [StrataCanvas](/components/strata.md) | [参数与事件](/components/strata.md#常用参数与事件) | [三维画布](/vue.zh-CN.md) | [组件与 Hooks](/react.zh-CN.md) |

## 画布实例方法 {#局部画布方法}

局部画布的 Vue 组件通过模板引用暴露 `WorkspaceCanvasHandle`，React 使用 `handleRef`。需要跨二维和三维定位时，请使用 `GraphCanvasHandle`。

| 任务 | 实例方法 | 相关接口 |
| --- | --- | --- |
| [跨视图定位](/components/graph.md#跨视图样式与定位) | `focusNode()` 在二维和三维中定位 | `GraphCanvasHandle` |
| [读取并锁定位置](/components/canvas.md#锁定节点位置) | `getPositions()` 读取坐标，配合 `lockedIds` 使用 | [createGraphWorkspace](/guide/workspaces.md) |
| [对齐与分布](/components/canvas.md#多选与对齐) | `align(command, anchorId?)` | [alignWorkspace](/workspace-align.zh-CN.md#对齐与分布命令) |
| [整理重叠](/components/canvas.md#整理重叠节点) | `resolveOverlaps(options?)` | [resolveWorkspaceOverlaps](/headless.zh-CN.md#整理重叠节点) |
| [智能避障](/components/canvas.md#智能避障) | `getRoutingReport()` | [createSmartWorkspaceRouter](/workspace-routing.zh-CN.md#智能绕行与路线报告) |

## 节点素材与连线

| 任务 | 入口 |
| --- | --- |
| 定制节点、连线和操作栏 | [WorkspaceExtensions](/guide/node-actions.md#按类型扩展节点与连线) |
| 设置增删、重排和视图过渡动画 | [WorkspaceMotionOptions](/guide/layout.md#控制画布动画) |
| 合并内置模板和业务模板 | [createWorkspaceNodeCatalog](/guide/node-palette.md) |
| 读取状态、颜色、指标和数值 | [workspaceBusinessCard](/guide/business-cards.md) |
| 在新建关系前检查端口、环路等约束 | [validateWorkspaceConnection](/guide/connections.md#校验-api) |
| 修改已有连线的端点并返回结果或失败原因 | [reconnectWorkspaceRelation](/guide/ports.md#在应用或服务端校验改接) |
| 从已挂载的画布导出 PNG 或 SVG | [exportWorkspaceImage](/guide/sharing.md#在业务项目中导出图片) |

扩展和动画类型来自 Vue 或 React 的 `workspace` 入口。节点和连线函数从 `dtjoy-graph/headless` 导入，图片导出从 `dtjoy-graph/workspace-image` 导入。

## 数据和计算

::: details 示例 · 校验数据并查询最短路径

```ts
import { validate, createAnalysisIndex } from 'dtjoy-graph/headless'
import type { StrataData } from 'dtjoy-graph/headless'

export function trace(graph: StrataData, source: string, target: string) {
  const error = validate(graph).find(issue => issue.level === 'error')
  if (error) throw new Error(error.message)
  return createAnalysisIndex(graph).shortestPath({ source, target })
}
```

:::

| 任务 | 方法或类型 | 说明 |
| --- | --- | --- |
| 数据格式 | [StrataData](./fields.md#stratadata)、[LayerSpec](./fields.md#layerspec) | [图数据格式](/data.zh-CN.md) |
| 节点与连线 | [NodeSpec](./fields.md#nodespec)、[RelationSpec](./fields.md#relationspec) | [命名端口](/guide/ports.md) |
| 校验 | [validate](./issues.md)、[DataIssue](./issues.md#返回值) | [校验问题码](./issues.md#问题码速查) |
| 实例 | `createGraphInstance`、`GraphState`、`GraphUpdate`、`GraphChange` | [图实例与状态同步](/guide/graph-instance.md#状态与事件) |
| 共享编辑 | `bindGraphEditor`、`BoundGraphEditor`、`GraphEditSelection` | [批量编辑与撤销](/guide/graph-instance.md#批量编辑与撤销) |
| 自绘画布手势 | `attachGraphGestures`、`GraphGestureOptions`、`GesturePoint` | [平移、缩放与点选](/guide/packages.md#自绘画布手势) |
| 搜索与子图 | `searchNodes`、`extractNeighborhood` | [无渲染分析](/headless.zh-CN.md) |
| 路径与影响 | `createAnalysisIndex` | [可操作示例](/examples/analysis.md) |
| 编辑与历史 | `createGraphEditor`、`createWorkspaceHistory` | [工作区历史](/workspace.zh-CN.md) |
| 布局 | `layoutWorkspace`、`createWorkspaceLayoutRunner` | [Worker 布局](/workspace-worker.zh-CN.md) |
| 路由 | `createWorkspaceRouter`、`createSmartWorkspaceRouter` | [正交与智能避障](/workspace-routing.zh-CN.md) |
| 对齐 | `snapWorkspace`、`alignWorkspace` | [参考线与分布](/workspace-align.zh-CN.md) |
| 更新 | `createWorkspacePatchStore` | [修订与增量更新](/workspace-patch.zh-CN.md) |
| 监控 | `createWorkspaceMetricStore`、`workspaceMetricCard` | [实时指标与告警](/guide/live-metrics.md#更新规则) |

## 工作区持久化

| 任务 | 方法 | 入口 |
| --- | --- | --- |
| 工作区文件 | [createGraphWorkspace、readGraphWorkspace](/guide/workspaces.md) | `headless` |
| 保存与自动保存 | [createWorkspaceSession](/guide/workspace-session.md) | `session` |
| 恢复未确认的草稿 | [restoreWorkspaceSession](/guide/workspace-session.md#恢复未确认的修改) | `session` |
| 本地持久化 | [openIndexedDBWorkspaceStorage](/guide/workspace-session.md#在浏览器中保存) | `indexeddb` |
| 列出、读取和还原旧版 | [listArchivedVersions、loadArchivedVersion、restore](/guide/workspace-versions.md) | `indexeddb` 和 `session` |
| 管理版本和冲突 | [createWorkspaceSync](/workspace-sync.zh-CN.md) | `headless` |
| 用 ETag 条件保存 | [createHttpWorkspaceStorage](/workspace-http.zh-CN.md) | `headless` |
| 三方合并 | [mergeGraphWorkspaces](/workspace-merge.zh-CN.md) | `headless` |

## 插件与外观

| 任务 | 入口 |
| --- | --- |
| 路径回放、版本对比和映射审计 | [Strata 插件接口](/plugins.zh-CN.md) |
| 注册命令、快捷键与工具栏 | [GraphPluginHost](/guide/graph-plugins.md) |
| 配色、文案与语言回退 | [主题与国际化](/theming-and-i18n.zh-CN.md) |

使用 `dtjoy-graph/diff` 和 `dtjoy-graph/react/diff` 前需[安装可选依赖](/guide/installation.md#已有项目的版本要求)。

## 模块与导入路径

本页使用[全量包](/guide/installation.md)的导入路径。使用分包时，按[迁移对照表](/guide/packages.md#迁移已有项目)替换导入路径。

| 全量包入口 | 常用导出 |
| --- | --- |
| `dtjoy-graph/vue/graph` 或 `dtjoy-graph/react/graph` | [GraphCanvas](/components/graph.md#快速接入) |
| `dtjoy-graph/session` | [工作区会话](/guide/workspace-session.md) |
| `dtjoy-graph/indexeddb` | [本地存储与历史归档](/guide/workspace-versions.md) |
| `dtjoy-graph/vue/workspace` 或 `dtjoy-graph/react/workspace` | WorkspaceCanvas、WorkspaceOverview、workspaceTokens |
| `dtjoy-graph/vue` 或 `dtjoy-graph/react` | StrataCanvas，React 还提供 LayerList 和 NodeTip |
| `dtjoy-graph` | [Strata、StrataData、StrataOptions](/api.zh-CN.md) |
| `dtjoy-graph/headless` | 校验、分析、布局和同步函数 |
| `dtjoy-graph/workspace-image` | exportWorkspaceImage、WorkspaceImageOptions、WorkspaceImageResult、WorkspaceImageError |

使用[独立计算包](/guide/packages.md#单独安装计算包)时，校验选 `@dtjoy-graph/model`，分析选 `@dtjoy-graph/algorithm`，布局选 `@dtjoy-graph/layout`。

二维组件需要引入同路径的 `workspace.css`，React 三维面板使用 `dtjoy-graph/react/styles.css`。完整示例见[按框架导入](/guide/choosing.md#按框架导入)。
