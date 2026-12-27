# 选择组件

画订单到支付的调用链，先用 `WorkspaceCanvas`。如果首页要浏览全部服务，先用 `WorkspaceOverview` 找到目标，再打开局部画布。需要把业务层、服务层和物理表分层展示时，选择 `StrataCanvas`。

## 按任务选择

| 业务任务 | 推荐入口 | 能力与边界 |
| --- | --- | --- |
| [展示或调整局部拓扑](/components/canvas.md) | `WorkspaceCanvas` | SVG 卡片和连线，可选中、拖动、吸附、对齐。每张图最多 60 个节点、200 条关系。 |
| [从大图定位一个服务](/components/overview.md) | `WorkspaceOverview` | Canvas 2D 浏览全图，支持定位、平移、缩放和选中。可将选中的节点交给局部画布编辑。 |
| [追踪跨层映射](/components/strata.md) | `StrataCanvas` 或 `Strata` | 基于 Three.js 和 WebGL，适合分层、折叠、展开与跨层对应关系展示。 |
| [查询依赖和影响范围](/examples/analysis.md) | `dtjoy-graph/headless` | 在浏览器或 Node.js 里计算最短路径、环路和影响范围，无需渲染。 |
| [多人保存同一工作区](/examples/sync.md) | `dtjoy-graph/headless` | 保存图和视图，按版本提交，冲突后做三方合并。持久化服务由宿主提供。 |

## 按框架导入

二维画布和总览共用同一套框架样式，每个应用只需加载一次。三维组件使用独立入口。以下代码列出可用导入，接入时只保留页面需要的部分。

::: code-group

```ts [Vue]
import { WorkspaceCanvas, WorkspaceOverview } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

import { StrataCanvas } from 'dtjoy-graph/vue'
```

```ts [React]
import { WorkspaceCanvas, WorkspaceOverview } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

import { StrataCanvas } from 'dtjoy-graph/react'
import 'dtjoy-graph/react/styles.css'
```

```ts [无框架]
import { Strata } from 'dtjoy-graph'
import {
  createAnalysisIndex,
  extractNeighborhood,
  type StrataData,
} from 'dtjoy-graph/headless'
```

:::

如果只在服务端做校验或分析，直接从 `dtjoy-graph/headless` 导入所需函数。无需加载框架、创建画布或引入 CSS。原生 JavaScript 页面可按[三维入门](/getting-started.zh-CN.md)将 `Strata` 挂到指定元素，离开页面时调用 `dispose()`。

### Vue 和 React 的二维交互

两个框架接收相同的 `StrataData`，在选择事件、坐标和自定义内容方面沿用各自的组件接口。

| 局部画布用法 | Vue | React |
| --- | --- | --- |
| 受控多选 | `:selected-ids` 和 `@selection-change` | `selectedIds` 和 `onSelect` |
| 开启拖动和吸附 | `:read-only="false" snap` | `readOnly={false} snap` |
| 保存布局 | 传 `positions`，监听 `@positions` | 传 `view.positions`，监听 `onPositions` |
| 自定义节点 | `#node` 插槽 | `renderNode` 回调 |
| 执行对齐 | 通过模板引用调用 `align` | 通过 `handleRef` 调用 `align` |

更多用法见 [Vue 二维工作区](/vue-workspace.zh-CN.md)和 [React 二维工作区](/workspace.zh-CN.md)。

## 从全图进入局部编辑

以服务依赖页面为例，搜索或点选总览中的支付服务后，可提取与它直接相连的节点。下面的函数接收完整图和所选节点 ID。

```ts
import { extractNeighborhood, type StrataData } from 'dtjoy-graph/headless'

export function openDetail(graph: StrataData, selectedId: string) {
  const result = extractNeighborhood(graph, {
    root: selectedId,
    direction: 'both',
    maxHops: 1,
    maxNodes: 30,
  })
  if (result.data.relations.length > 200) {
    return { mode: 'overview' as const, message: '关系过多，请按关系类型缩小范围' }
  }
  return { mode: 'canvas' as const, data: result.data, truncated: result.truncated }
}
```

`maxNodes` 包含起点。节点少也可能有很多平行关系，所以这里单独检查关系数量。返回 `canvas` 时把 `data` 交给局部画布，若 `truncated` 为真，在页面提示当前只显示了部分可达节点。返回 `overview` 时可以留在总览，用 `types` 限定关系类型后重新查询。

局部编辑结束后，按节点 ID 将位置更新合并回全图。保存前保留完整业务图和未显示节点的坐标。需要频繁切换中心节点时，可复用 [邻域索引](/headless.zh-CN.md#局部子图)，原图换版后再重建。

第一次接入可从[安装](/guide/installation.md)和[快速开始](/guide/quick-start.md)开始，先确认一张小图能正确显示和选中。
