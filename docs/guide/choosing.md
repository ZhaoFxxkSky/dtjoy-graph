<script setup>
import { withBase } from 'vitepress'
import ComponentArt from '../.vitepress/theme/ComponentArt.vue'
</script>

# 选择组件

四种画布共用一份 [图数据](/data.zh-CN.md)，都提供 Vue 和 React 示例。点击组件即可试用、复制代码或查看参数。

## 按任务选择

<div class="dt-choices">
  <a v-for="[id,task,name,description] in [
    ['graph','在二维和三维间切换','GraphCanvas','在二维排版，到三维查看分层。切换时保留选区、路径与二维位置。'],
    ['canvas','编辑局部拓扑','WorkspaceCanvas','拖动卡片、锁定位置、设置连线避障。每张图最多 60 个节点、200 条关系。'],
    ['overview','浏览整张大图','WorkspaceOverview','用 Canvas 2D 平移、缩放、搜索定位，再把选中的节点交给局部画布编辑。'],
    ['strata','追踪跨层关系','StrataCanvas','用 Three.js 分层展示业务、服务和数据表，查看跨层映射。需要 WebGL 2。'],
  ]" :key="id" :href="withBase('/components/' + id + '.html')">
    <ComponentArt :id="id" />
    <span><strong>{{ task }}</strong><code>{{ name }}</code><small>{{ description }}</small></span>
    <span aria-hidden="true">→</span>
  </a>
</div>

只做[路径与影响分析](/examples/analysis.md)或[多人保存与冲突合并](/examples/sync.md)，可直接用 `headless`，无需挂载画布。持久化服务由宿主提供。

## 按框架导入

二维画布和总览共用同一套框架样式，每个应用只需加载一次。三维组件使用独立入口。以下代码列出可用导入，接入时只保留页面需要的部分。

::: code-group

```ts [Vue]
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import { WorkspaceCanvas, WorkspaceOverview } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

import { StrataCanvas } from 'dtjoy-graph/vue'
```

```ts [React]
import { GraphCanvas } from 'dtjoy-graph/react/graph'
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

原生 JavaScript 页面可按[三维入门](/getting-started.zh-CN.md)将 `Strata` 挂到指定元素，离开页面时调用 `dispose()`。

### Vue 和 React 的二维交互

两个框架接收相同的 `StrataData`，在选择事件、坐标和自定义内容方面沿用各自的组件接口。

| 局部画布用法 | Vue | React |
| --- | --- | --- |
| 受控多选 | `:selected-ids` 和 `@selection-change` | `selectedIds` 和 `onSelect` |
| 开启拖动和吸附 | `:read-only="false" snap` | `readOnly={false} snap` |
| 保存布局 | 传 `positions`，监听 `@positions` | 传 `view.positions`，监听 `onPositions` |
| 自定义节点 | `#node` 插槽 | `renderNode` 回调 |
| [状态角标与操作栏](/guide/node-actions.md) | `#badge` 和 `#node-actions` | `renderBadge` 和 `renderNodeActions` |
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

第一次接入可先[安装组件](/guide/installation.md)，用示例数据[画出第一张图](/guide/quick-start.md)。
