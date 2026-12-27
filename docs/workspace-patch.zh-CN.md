# 批量更新工作区图数据

当监控面板持续收到服务状态、耗时或名称变化时，可以为当前这张 v2 图创建一个 `createWorkspacePatchStore`。每次把同一批更新交给 `apply`，再用返回的 `data` 刷新视图。组件主入口和 `dtjoy-graph/headless` 都导出这套接口。

## 接收一批状态更新

```ts
import {
  createWorkspacePatchStore, relationId, WorkspaceHistoryError,
  type GraphEdit, type StrataData,
} from 'dtjoy-graph/headless'

const graph: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: '服务' }],
  nodes: [
    { id: 'billing', layer: 'service', label: '账单' },
    { id: 'payments', layer: 'service', label: '支付', attrs: { owner: '交易组' } },
  ],
  relations: [{ source: 'billing', target: 'payments', type: 'calls' }],
}
const store = createWorkspacePatchStore(graph)
const base = store.revision
const previous = store.snapshot()
const payment = store.getNode('payments')!
const changes: readonly GraphEdit[] = [
  {
    type: 'updateNode', id: payment.id,
    changes: { label: { 'zh-CN': '支付服务', en: 'Payments' }, attrs: { ...payment.attrs, p95: 81 } },
  },
  {
    type: 'updateRelation', id: relationId(previous.relations[0]),
    changes: { attrs: { requestsPerSecond: 240 } },
  },
]
const result = store.apply(changes, base)
console.log(result.revision, result.stats.nodesUpdated, result.stats.relationsUpdated) // 1 1 1
console.log(previous.nodes[0] === result.data.nodes[0]) // true
console.log(store.getNode('payments')?.attrs?.owner) // 交易组

try {
  store.apply({ type: 'removeNode', id: 'payments' }, base)
} catch (error) {
  if (!(error instanceof WorkspaceHistoryError) || error.code !== 'stale') throw error
  console.log(store.revision, store.data.nodes.length) // 1 2
}
```

异步请求发出时就记录它基于的修订号。收到回复后，把这个值传给 `apply`。如果期间已有新提交，先取最新快照再核对或重新计算修改。直接把旧请求的版本换成最新值重试，可能覆盖刚刚收到的更新。

## 快照、索引与修订

| `WorkspacePatchStore` 成员 | 行为 |
|---|---|
| `revision` | 从 0 开始。整批产生变化才加 1，空批次、净结果相同或失败都保持原值。 |
| `data`、`snapshot()` | 返回同一份冻结的 `StrataData` 快照。输入图和提交的补丁均会复制，未变化的记录复用旧引用。 |
| `getNode(id)`、`getRelation(id)` | 通过索引读取当前记录，找不到时返回 `undefined`。关系有显式 id 时用该 id，未指定时用 `relationId(relation)`。 |
| `apply(edit, expectedRevision)` | 接受单个 `GraphEdit` 或只读数组，返回 `WorkspacePatchResult`，含 `data`、`revision` 和 `stats`。操作按顺序执行，最终图通过校验后整批生效。 |

修订号只在当前实例内有效。打开另一张图或替换数据源时需要创建新实例，并让旧请求失效。多用户持久化时，服务端仍需独立检查版本和权限。

## 结构变更与统计

六种操作沿用[图编辑器](headless.zh-CN.md#编辑图数据)的约定。用 `addNode`、`addRelation` 新增，用 `updateNode`、`updateRelation` 替换指定字段，用 `removeNode`、`removeRelation` 删除。一次可以先新增关系再补齐端点，更新或删除的目标则必须在该步已经存在。

- `changes` 中的字段整体替换，传入 `undefined` 可清除可选字段。需要保留原属性时，像上例一样展开原 `attrs` 再覆盖指定键。名称支持字符串和多语言对象，属性使用 JSON 对象，数值必须有限。
- 节点 id 固定。修改关系端点或类型时，编辑器会保留原 id，必要时将其写为显式 id。可通过 `changes.id` 改成新的唯一关系 id。
- 删除节点会一并删除全部入边、出边、平行边和自环，并清除直接子节点的 `parent`。子节点和更深的后代仍在图中。
- `WorkspacePatchStats` 按提交前后的 id 统计净变化。节点计数为 `nodesAdded`、`nodesUpdated`、`nodesRemoved`，关系计数为 `relationsAdded`、`relationsUpdated`、`relationsRemoved`。同一条记录多次更新只计一次，级联删除和解除父级也计入。关系改名计作删除旧 id 和新增新 id。仅行序变化也会推进修订号，此时六个计数可全为 0。

目标 id 不存在时抛出 `RangeError`。重复 id、无效操作、悬空关系、父级循环或跨层父子关系会触发 `TypeError`。修订号过期和重入写入会抛出 `WorkspaceHistoryError`，对应 `code` 为 `stale` 和 `busy`。任意一步失败都保留原快照、索引和修订号。

## 性能与接入边界

仅修改 `label` 或 `attrs` 时，存储器按 id 定位记录，同一批里每张有变化的表只浅复制一次。只更新节点时会复用整个关系数组，无需遍历关系做校验。这条路径仍有数组复制和补丁大小的开销，建议将同一帧的更新合批。

其他字段或结构变更会走编辑器的完整校验。此前的名称和属性改动按行合并，再与本批一起处理。长时间持续更新大量不同记录后，首次结构提交可能更慢。评估延迟时请分别测量这两类操作。

在源码仓库内构建组件后，运行 `pnpm bench:patch` 即可与关闭历史的 `createGraphEditor` 对照。每轮使用 1 万个节点和 3 万条关系，每批更新 25 个节点的名称与属性。预热 10 批后计时 100 批，再分别记录连续两次新增单个节点的耗时。脚本只计量 `apply`，建图、结果校验和界面渲染均不计入。默认跑 5 轮，摘要和逐批数据写入 `artifacts/patch-<主版本>.<次版本>.json`。

该接口只管理图数据。使用[工作区文件](headless.zh-CN.md#保存和恢复工作区)时，另行管理节点坐标、样式和分组框，并在保存前清理失效引用。若之前为旧快照创建了分析或邻域索引，查询新图前需重建相应索引。需要撤销和重做时可使用 `createGraphEditor` 或 `createWorkspaceHistory`。
