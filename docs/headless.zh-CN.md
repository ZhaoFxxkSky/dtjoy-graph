# 不带渲染

[English](headless.md)

这篇讲怎么不渲染、只用 `dtjoy-graph/headless` 里的校验、布局和穿透计算：在 Node 里跑，在 Worker 里跑，或者交给你自己的渲染器。

```ts
import { validate, resolve, layoutStrata, bridgesOf, stageOf } from 'dtjoy-graph/headless'
```

`dtjoy-graph/headless` 运行时只依赖 `d3-force`，不会加载 Three.js 或访问浏览器全局对象。分包项目中对应的完整入口是 `@dtjoy-graph/core/headless`。

只用其中一部分时，可以[单独安装计算包](./guide/packages.md#单独安装计算包)。校验用 `@dtjoy-graph/model`，图分析用 `@dtjoy-graph/algorithm`，多层布局用 `@dtjoy-graph/layout`。二维入口 `@dtjoy-graph/layout/workspace` 无需加载多层布局的力导向求解器。

## 里面有什么

多个画布需要共用编辑历史时，用 `bindGraphEditor(graph)` 将编辑器绑定到图实例。`apply`、`undo` 和 `redo` 均返回当前 `GraphState`。详见[批量编辑与撤销](./guide/graph-instance.md#批量编辑与撤销)。

| 导出 | 用途 |
|---|---|
| `validate(data, { locale? })` | 返回 `DataIssue` 列表，不抛异常。见 [data.zh-CN.md](data.zh-CN.md#校验)。 |
| `normalize(data, { nodeStyles?, palette?, locale? })` | `{ data: Normalized, issues }`。丢掉有问题的项、补齐缺省，别的都留着（子节点和它们的关系也在）。按语言给的名字按 `locale`（缺省 `'en'`）挑，`Normalized`、`Resolved` 里都是字符串；见 [data.zh-CN.md](data.zh-CN.md#多种语言的名字)。 |
| `project(normalized, expanded?, opts?)` | `Resolved`：按展开了哪些节点生成要画的图。子节点收进祖先，关系上卷。`opts.childLimit`（缺省 `CHILD_LIMIT`，40）：超过它的不带关系的子节点仍收着，个数记在父节点的 `more` 上。`opts.fold` 直接给出这个集合。 |
| `foldBeyondLimit(versions, expanded, limit?)` | `childLimit` 让哪些子节点收着，在几版数据上一起定（一个子节点要么每版都画，要么都不画）。比较时对每一版 `project(v, expanded, { fold })`。 |
| `resolve(data, opts?)` | `normalize` 加上全部收起的 `project`：`{ resolved, issues }`。 |
| `relationId(relation)` | 关系没写 id 时得到的 id：`source\|type\|target`。 |
| `createNeighborhoodIndex(data)` | 在同一版图上多次查询[局部子图](#局部子图)，复用校验和邻接索引。 |
| `extractNeighborhood(data, query)` | 按距离截取[局部子图](#局部子图)，得到可直接渲染的 v2 数据。 |
| `searchNodes(data, options?)` | 按 id 或名称[搜索节点](#搜索节点)，支持按层和节点类型筛选。 |
| `locateWorkspaceNode(data, id, options?)` | 计算显示目标和最短路径所需展开的分支。 |
| `editWorkspaceSelection(data, state, ids, edit)` | [批量编辑选区](guide/selection.md#一步撤销)。将分组、样式和位置锁合并为一次工作区变更。 |
| `createGraphInstance(data, initial?)` | 创建[图实例](/guide/graph-instance.md)。通过 `getSnapshot()` 读取快照，`update(patch)` 一次更新多个字段，`subscribe(listener)` 订阅提交。 |
| `editWorkspaceEdges(data, styles, ids, edit, rules?)` | [编辑连线](guide/edge-editing.md)。单条改接和调整控制点，或批量设置样式。一起接收新的图数据和样式表。 |
| `createWorkspaceMetricStore(data)` | 按节点 ID 批量接收[实时读数](guide/live-metrics.md)，过滤旧消息。用 `workspaceMetricCard(metric, locale)` 格式化卡片。 |
| `manualWorkspaceRoute(data, edge, boxes, waypoints, original?)` | 经过 1 至 16 个画布坐标生成折线。无手动路径或端点已折叠投影时返回 `undefined`。 |
| `readGraphView(value)` / `resolveGraphView(data, value)` | 校验并复制[视图快照](guide/bookmarks.md#快照接口)。后者会根据当前图清理失效引用，保留空的筛选起点列表。 |
| `filterWorkspace(data, filter?)` | [组合筛选与隔离](guide/filtering.md#独立计算)。先筛选节点和关系，再按方向和跳数求多个起点的邻域并集，返回原始顺序的子图、隐藏 ID 和最短距离表。 |
| `createGraphEditor(data, options?)` | [编辑图数据](#编辑图数据)，支持批量提交、校验、撤销和重做。 |
| `createGraphWorkspace(data, view?)`、`readGraphWorkspace(input)` | [保存和恢复工作区](#保存和恢复工作区)，保留图数据、卡片位置、样式、分组框和画布设置。 |
| `createAnalysisIndex(data)` | 在同一版图上复用索引，查询[最短路径、环路和影响范围](#最短路径与环路)。 |
| `shortestPath(data, query)`、`findCycles(data, options?)` | 单次查询[路径或环路](#最短路径与环路)，按关系 id 核对每一步。 |
| `traceImpact(data, query)`、`impactPath(result, id)` | 做[影响分析](#影响分析)，还原到某个命中节点的路径。 |
| `createImpactReport(data, query, revision, selected?)`、`readImpactReport(input, data, revision)` | 在同一版图数据上[导出和导入影响报告](#导出和导入影响报告)。 |
| `compareImpact(before, after)` | 按节点 id 和路径证据[比较两版影响结果](#比较两版影响结果)。 |
| `groupImpact(data, result, grouping)` | [按分组汇总影响](#按分组汇总影响)，区分直接归属和覆盖范围。 |
| `DEFAULT_NODE_STYLES` | 内置的 `type` → 形状表。 |
| `layoutStrata(resolved, { radius?, anchor?, mode?, spec? })` | 确定性的布局，返回 `StrataLayout`。同样的输入，同样的输出。 |
| `layoutToJSON(layout)`、`layoutFromJSON(json)` | 把 `StrataLayout` 存成 JSON（两张 `Map` 换成数组），再读回来。 |
| `checkLayout(resolved, layout, locale?)` | 这份布局能不能用在这张图上：能用是 `null`，不能用是一条 `layout-incomplete`。 |
| `isFatal(issue)` | 整份数据用不了的问题（契约版本不对）是 `true`。 |
| `placeChildren(layout, resolved)` | 在全部收起的布局上，把展开的子节点围着父节点摆上，别的不动。 |
| `unionData(a, b)` | 两份 `Resolved` 的合集（对比两版时用）。 |
| `stageOf({ radii, mix, secondaryScale?, spread? })` | 按主角的分量算每层的缩放、亮度、高度。 |
| `scaleAt(d, secondaryScale?)`、`levelAt(d)` | 离主角 `d` 层远的层的缩放和亮度。 |
| `bridgesOf(layerOf, cross, hidden)` | 穿过隐藏层的连接。 |
| `auditMappings(data, opts?)` | 上层的每条关系能不能经下层的连接走通，下层的每条连接上层有没有交代，哪些节点没有映射。见[审计映射](#审计映射)。 |
| `DARK`、`LIGHT`、`createTheme`、`backdropOf`、`inkOf`、`MESSAGES`、`message`、`localeOf`、`DEFAULT_LOCALE`、`StrataError` | 主题和语言的数据。`pickText(value, locale)` 按 `normalize` 的办法挑 `LocalizedText`；`isLocalizedText(value)` 看它能不能用。 |
| 契约的类型 | 输入（`StrataData`、`LayerSpec`、`NodeSpec`、`RelationSpec`、`GroupingSpec`、`GroupSpec`、`NodeStyle`、`NodeShape`、`LocalizedText`、`Attrs`、`AttrValue`、`DataIssue`），和上面这些函数收、交的东西（`Normalized`、`NormalNode`、`NormalRelation`、`Resolved`、`ResolvedLayer`、`ResolvedNode`、`ResolvedEdge`、`ResolvedLink`、`ResolvedGroup`、`StrataLayout`、`StrataLayoutJSON`、`LayoutMode`、`LayoutScope`、`LayerArrangement`、`LayoutAlignment`、`LayoutSpec`、`LayoutOptions`、`TreeLayoutOptions`、`TreeOrientation`、`HierarchyOptions`、`HierarchyOrientation`、`PinPosition`、`RelationVisibility`、`PlacedNode`、`MappingBlock`、`BlockType`、`LinkClass`、`GroupTerritory`，审计的 `AuditOptions`、`MappingAudit`、`RelationAudit`、`JoinAudit`、`JoinPath`）。每帧画的样子（`Looks`、`NodeLook`、`EdgeLook`、`BaseNode`……）只在 `dtjoy-graph/internals`。 |

## 在 CI 里校验

```ts
// check-model.ts：用 tsx 跑，或者用能直接去掉 TypeScript 类型的 Node 版本跑
import { readFileSync } from 'node:fs'
import { validate, type StrataData } from 'dtjoy-graph/headless'

const data = JSON.parse(readFileSync('model.json', 'utf8')) as StrataData
const issues = validate(data, { locale: 'zh-CN' })
for (const i of issues) console.log(`${i.level}\t${i.code}\t${i.id ?? ''}\t${i.message}`)
process.exit(issues.some((i) => i.level === 'error') ? 1 : 0)
```

## 在 Node 里跑布局

```ts
import { resolve, layoutStrata } from 'dtjoy-graph/headless'

const { resolved, issues } = resolve(data)
const layout = layoutStrata(resolved, { radius: 26, anchor: 'onto' })

for (const [id, n] of layout.nodes) {
  // n.layer：层的下标（0 是最上面）；n.x、n.z：盘面坐标，盘心在 (0, 0)；n.r：半径
  console.log(id, n.layer, n.x.toFixed(2), n.z.toFixed(2))
}
layout.radii      // 每层盘面的半径
layout.anchor     // 基准层的下标
layout.blocks     // 对应块：{ type, anchors, aligned, center, … }
layout.linkClass  // 映射的 id → 'primary' | 'inner' | 'outer'
layout.groups     // 基准层那个分组维度里每个组的扇区
```

`LayoutOptions`：

| 选项 | 缺省 | 含义 |
|---|---|---|
| `radius` | `26` | 基准层盘面的半径（世界单位）。 |
| `anchor` | 映射最多的那层 | 基准层的 id（就是 `Strata` 的 `anchor` 选项）。0.1 里叫 `primary`。 |
| `mode` | `'force'` | 整张图的摆法（就是 `Strata` 的 `layoutMode` 选项）：`'force'` 分层叠放（基准层扇区力导，别的层按映射对齐）；`'grid'`、`'concentric'`、`'tree'` 把所有层的节点铺进同一平面——结果带 `flat: true`，没有对应块，映射线都是 `'primary'`。 |
| `spec` | — | 显式 `LayoutSpec`，优先于 `mode`。例如 `{ scope: 'layers', algorithm: 'grid', arrangement: 'stack', alignment: 'none' }` 表示每层独立网格后叠放；`grid` 也可换成 `concentric` 或 `tree`；`arrangement` 可改为 `side-by-side`，此时返回的 `LayerFrame.offset` 描述各层在场景中的并排偏移。树算法还可用 `tree.orientation` 选择 `radial`、`left-right`、`right-left`、`top-bottom`、`bottom-top`；`hierarchy` 可用 `hierarchy.orientation` 选择 LR、RL、TB、BT，并通过 `layout.hierarchy.reversed` 返回循环中反向的关系 id。不支持的组合会抛出 `Unsupported layoutSpec`。 |

`Strata` 自己用的是 `radius = 26 × max(1, √(n / 110))`，`n` 是最大那层的节点数，图越大盘越大。想得到一模一样的坐标，就传同样的值；注入布局的函数拿到的 `defaults` 就是这几项。

## 预先算好布局，交给 `Strata`

布局是确定的，但几千个节点时并不便宜。`Strata` 可以把大图的布局放到 Web Worker 里算（`layoutWorker` 选项，见 [api.zh-CN.md](api.zh-CN.md#大图在-web-worker-里布局)），页面不卡；连等都不想等，就算一次（服务端、构建时），存下来，再注入：

```ts
// 服务端或者构建时
import { resolve, layoutStrata, layoutToJSON } from 'dtjoy-graph/headless'
const { resolved } = resolve(data)
const json = JSON.stringify(layoutToJSON(layoutStrata(resolved, { radius: 26, anchor: 'onto' })))

// 浏览器里
import { Strata } from 'dtjoy-graph'
import { layoutFromJSON } from 'dtjoy-graph/headless'
const cached = layoutFromJSON(JSON.parse(json))
const strata = new Strata(host, { anchor: 'onto', layout: () => cached })
strata.setData(data) // 缓存的布局盖住了所有节点时返回 []
```

这个函数在布局全部收起的图时调（装了看变化插件时，两版的合集也会问它；那里返回 `null` 让引擎自己算）。布局缺节点、或者和层对不上时，`setData` 返回一条 `layout-incomplete`（warning），布局改为自己算。展开的子节点用 `placeChildren` 添在上面。JSON 不是 `layoutToJSON` 写的（格式 1）时，`layoutFromJSON` 抛 `TypeError`。

在 Node 24 里验证过：下面这段两层的数据从构建产物里跑，得到一个一对一的块。

```ts
const data: StrataData = {
  version: 2,
  layers: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
  nodes: [{ id: 'x', layer: 'a', label: 'X' }, { id: 'y', layer: 'b', label: 'Y' }],
  relations: [{ source: 'x', target: 'y' }],
}

const layout = layoutStrata(resolve(data).resolved)
layout.blocks.map((b) => b.type) // ['one-one']
layout.linkClass                  // Map { 'x||y' => 'primary' }
```

## 自己画

画 2D 图或者在服务端出图，有 `Resolved` 和 `StrataLayout` 就够了。每层是一个盘，第 `i` 层往下错开一段再画：

```ts
import { resolve, layoutStrata, type StrataData } from 'dtjoy-graph/headless'

/** 名字、颜色都来自数据：写进标记之前先转义 */
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function toSvg(data: StrataData, layerGap = 70): string {
  const { resolved } = resolve(data)
  const layout = layoutStrata(resolved)
  const R = Math.max(...layout.radii)
  // 把每个盘竖向压扁，假装是斜着看
  const at = (layer: number, x: number, z: number) => [x * 8 + R * 8, z * 3 + layer * layerGap + R * 3] as const
  const out: string[] = []
  for (const link of resolved.links) {
    const a = layout.nodes.get(link.source)!
    const b = layout.nodes.get(link.target)!
    const [x1, y1] = at(a.layer, a.x, a.z)
    const [x2, y2] = at(b.layer, b.x, b.z)
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#8b96b4" stroke-width="0.5"/>`)
  }
  resolved.layers.forEach((layer, li) => {
    for (const node of layer.nodes) {
      const p = layout.nodes.get(node.id)!
      const [x, y] = at(li, p.x, p.z)
      const color = resolved.groups[p.group]?.color ?? '#aab6d6'
      out.push(`<circle cx="${x}" cy="${y}" r="3" fill="${esc(color)}"><title>${esc(node.label)}</title></circle>`)
    }
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${R * 16} ${R * 6 + layerGap * resolved.layers.length}">${out.join('')}</svg>`
}
```

节点名、id、颜色都是数据里写什么就是什么。写进 SVG 或 HTML 之前要像上面的 `esc` 那样转义：不转义的话，名字写成 `</title><script>…</script>` 这样的，SVG 内联到页面里或者单独打开时就会执行。

展开的子节点：`project(normalize(data).data, ['tbl:company'])` 得到这张表展开后的图，`placeChildren(收起时的布局, 展开后的图)` 在收起时的布局上补上字段的位置：每张展开的表旁边一张卡片。

## 审计映射

`auditMappings` 回答两层模型的两个问题：本体里的每条关系，在物理层要连哪几张表才能走通；每条外键，本体里有没有说明它为什么在那儿。按全部收起来算：字段之间的映射和外键算在各自的表上。

```ts
import { auditMappings } from 'dtjoy-graph/headless'

const audit = auditMappings(data) // 上层 'onto'、下层 'table'（相邻两层里映射最多的那一对）
for (const r of audit.relations) {
  if (r.status === 'joined') console.log(r.id, r.paths.map((p) => p.nodes.join(' → ')))
  else console.log(r.id, r.status) // 'unreachable' 或 'unmapped'
}
const orphans = audit.joins.filter((j) => j.coverage === 'unused')
```

规则：

- **走得通。** 上层关系 A–B 是 `joined`：A 映射到的某个下层节点和 B 映射到的某个下层节点之间，最多 `maxHops` 条连接（默认 3）就连得上。两端在同一个节点上是 0 条。连接是下层里 `type` 在 `joinTypes`（默认 `['fk']`）里的关系，不管方向。`unreachable`：两端都有映射，但没有够短的路径。`unmapped`：有一端没映射到任何东西。
- **只给最短的。** `paths` 是连接最少的那些路径，最多 `maxPaths` 条（默认 3），两端映射的分量大的在前。不拿更长的路径凑数：有了短的，更长的多半是绕路。
- **没映射的节点不当桥。** 路径不经过上层没有任何东西映射到的下层节点（维表、临时表）：这种表会把不相干的表连起来，把缺口藏住。`throughUnmapped: true` 放开。
- **连接的覆盖**，每条连接一档：两端映射到的上层节点之间有直接关系是 `direct`（`direct` 列出这些关系）；只被给出的路径走到是 `via-path`（`usedBy`）；都不是就是 `unused`。
- `unmappedUpper` / `unmappedLower`：这两层之间没有映射的节点。

`upper`、`lower` 指定哪两层（层的 id）；只给一个，另一个取相邻的那层。层不存在或者两个一样，抛 `StrataError('audit-layers')`。结果是纯 JSON。关系和连接的 id 是 `project(normalize(data))` 里的，所以从字段上卷上来的关系，id 是两张表的 `source|type|target`。结果里的 `maxHops` 记着这次用的上限。

要在图上看缺口，用审计插件（[`dtjoy-graph/audit`](plugins.zh-CN.md#映射审计dtjoy-graphaudit)）和它的清单面板（[`<AuditPanel>`](react.zh-CN.md#auditpaneldtjoy-graphreactaudit)）。

## 穿过隐藏层的连接

`bridgesOf` 回答“如果把 X 层藏起来，什么会连到什么”。指标 → 本体 → 表三层时，隐藏本体层，每个指标就直接连到它最终落的表上；分量是经过了几条不同的中间路径。

它按下标算：

```ts
import { resolve, bridgesOf } from 'dtjoy-graph/headless'

const { resolved } = resolve(data)
const ids: string[] = []
const layerOf: number[] = []
resolved.layers.forEach((l, li) => l.nodes.forEach((n) => (ids.push(n.id), layerOf.push(li))))
const index = new Map(ids.map((id, i) => [id, i]))
const cross = resolved.links.map((k): [number, number] => [index.get(k.source)!, index.get(k.target)!])

const ontology = resolved.layers.findIndex((l) => l.id === 'onto')
for (const b of bridgesOf(layerOf, cross, new Set([ontology]))) {
  console.log(`${ids[b.s]} → ${ids[b.t]}，经过 ${b.weight} 条路径`)
}
```

规则：只接跨层的映射（不走隐藏层里层内的关系）；一路往下走，不会绕回同一层；连着隐藏几层也能接。上面的节点往下什么都落不到，就没有穿透线，所以这本身就是一次端到端的缺口检查。

## 主次的比例

主角、配角的大小背后是纯函数 `stageOf`：

```ts
stageOf({ radii: [26, 20], mix: [1, 0] })
// { scales: [1, 0.728], levels: [1, 0.5], sides: [0, 1], heights: [9.35, -9.35], tightness: 0.84 }
```

`scales[1]` 是 0.728 而不是 0.56，因为大小是相对主角的半径说的：第二个盘画成 0.56 × 26 = 14.56 个世界单位，是它自己半径 20 的 0.728。规则见 [design.zh-CN.md](design.zh-CN.md)。

## 限制

- 注入的布局要是同一份数据的：位置按节点的 id 找，层按下标对。
- `StrataLayout` 里的下标（`layer`、`group`、`blocks`）都是对你传进去的那份 `Resolved` 说的，不是 id。

## 局部子图

```ts
import { extractNeighborhood, type StrataData } from 'dtjoy-graph/headless'

export function paymentNeighborhood(data: StrataData) {
  const { data: graph, nodes, truncated } = extractNeighborhood(data, {
    root: 'payment', direction: 'both', maxHops: 2, maxNodes: 60,
  })
  return { graph, nodes, truncated }
}
```

切换中心时始终在完整数据上重新查询。将返回的 `graph` 传给 `strata.setData` 或 `<StrataCanvas data={graph} />`。参见[局部探索页面](../demo/src/Explorer.tsx)中的点击选点、搜索和键盘可用的关系列表。

- `direction` 必填。`incoming` 从终点走向起点，`outgoing` 从起点走向终点，`both` 允许每一步任选方向。输出保留原始边方向。
- `maxHops` 必填，为非负整数，0 表示只选中心。`maxNodes` 可选，为正整数，中心计入上限。`nodes` 中的 `{ id, distance }` 按最短距离、节点 ID 排序。只有上限确实挡住可达节点时 `truncated` 才为真。
- 可传非空数组 `types` 同时限制遍历和输出的关系类型。省略时包含无类型的边。选中节点间所有符合条件的关系按输入顺序保留，包含回边、自环和平行边。需要解释有向影响的证据时，用 `traceImpact`。
- 包含关系不参与遍历。未入选父节点的子节点提升为原层顶级节点，按维度向最近的有效祖先补齐缺失分组。移除空层，保留分组定义、多语言名称和属性。嵌套名称和属性对象按只读使用。[演示页下载](data.zh-CN.md#本地-json-导入)另行筛选字段。
- 查询参数无效、中心不存在或图数据有错误时会抛异常。需要逐条诊断时先用 `validate`。即使节点上限很小，每次调用也会读取原图。

反复切换中心时，按数据版本建一次双向索引。构造时校验整张图，查询时沿邻接关系访问。结果沿用 `extractNeighborhood` 的选择规则和顺序，仍会复制全部分组定义。原图和共享的嵌套值都应按只读使用。更换数据或改名后需用最新数据重建索引，旧索引仍指向旧版图。

```ts
import { createNeighborhoodIndex, type StrataData } from 'dtjoy-graph/headless'

export function neighborhoods(data: StrataData, roots: string[]) {
  const index = createNeighborhoodIndex(data)
  return roots.map(root => index.query({ root, direction: 'both', maxHops: 2, maxNodes: 60 }))
}
```

## 搜索节点

`searchNodes` 扫描原始节点列表，收起的子节点也能找到。搜索范围包括节点 id 和所有语言的名称，用户可以输入中文，看到英文显示名。搜索会跳过属性和关系。处理外部图数据时，另行调用 `validate(data)` 校验。

```ts
import { searchNodes, type SearchOptions, type StrataData } from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'db', name: '数据库' }],
  nodes: [
    { id: 'tbl:orders', layer: 'db', type: 'table', label: '订单' },
    { id: 'col:amount', layer: 'db', type: 'field', parent: 'tbl:orders',
      label: { en: 'Order amount', 'zh-CN': '订单金额' } },
  ],
  relations: [],
}
const options: SearchOptions = {
  query: 'COL 金额', layers: ['db'], types: ['field'], locale: 'en', limit: 5,
}
const { total, hits } = searchNodes(data, options)
console.log(total, hits[0]?.id, hits[0]?.label) // 1 col:amount Order amount
```

- 查询按空白分词。每个词都要在 id 或任一译名中找到，可以分别命中不同字段。匹配前会做 Unicode NFKC 规范化并转为小写，因此全半角和英文大小写都能匹配。留空时返回符合筛选条件的全部节点。
- `layers` 和 `types` 按区分大小写的完整字符串匹配。同时传入时，节点必须满足两项条件。省略一项表示该项不限，传入空数组表示该项没有匹配。
- `locale` 通过 `pickText` 选择显示名，名称不可用时回退到节点 id。每个 `SearchHit` 带有 `id`、`label`、`layer`，有类型时还带 `type`。
- `SearchResult.total` 是全部命中数。`hits` 默认按节点输入顺序返回。省略 `limit` 时返回全部，传 `0` 只统计数量。`limit` 必须是非负安全整数，否则抛出 `RangeError`。筛选项、查询词或语言参数类型错误时抛出 `TypeError`。
- `fuzzy: true` 允许按顺序跳过部分字符。按完整匹配、前缀、连续片段和间隔匹配评分，多个词取分数之和。同分保留输入顺序，排序后再应用 `limit`。

选中结果后调用 `locateWorkspaceNode(data, id, { from, collapsedIds })`。返回值含目标 `id`、需要展开的祖先 `expandedIds`、仍收起的 `collapsedIds` 及从 `from` 出发的有向最短路径 `path`。起点缺失或不可达时 `path` 为 `null`。目标不存在时整个结果为 `null`。原图和传入的列表保持不变。

## 编辑图数据

把新增支付服务和建立账单到支付的调用关系放在同一批次，一次撤销就能同时回退这两项改动。`dtjoy-graph/headless` 和主入口 `dtjoy-graph` 都导出 `createGraphEditor` 以及类型 `GraphEditor`、`GraphEditorOptions`、`GraphEdit`。

```ts
import { createGraphEditor, relationId, type GraphEdit, type StrataData } from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: '服务' }],
  nodes: [{ id: 'billing', label: '账单', layer: 'service' }],
  relations: [],
}
const editor = createGraphEditor(data, {
  historyLimit: 10,
  beforeCommit(next) {
    if (next.nodes.length > 100) throw new RangeError('服务数量超限')
  },
})
const edits: readonly GraphEdit[] = [
  { type: 'addNode', node: { id: 'payments', label: '支付', layer: 'service' } },
  { type: 'addRelation', relation: { source: 'billing', target: 'payments', type: 'calls' } },
]
const linked = editor.apply(edits)
console.log(linked.nodes.length, editor.canUndo) // 2 true
console.log(editor.undo().nodes.length, editor.canRedo) // 1 true
const id = relationId(editor.redo().relations[0])
editor.apply({ type: 'updateRelation', id, changes: { type: 'reads' } })
console.log(editor.data.relations[0].id) // billing|calls|payments
```

`apply` 接受单条操作或只读数组。编辑器按顺序执行，校验最终图，再把整批改动记为一步。任何一步失败，当前图、撤销记录和重做记录都保持原样。

| 操作 | 参数与行为 |
|---|---|
| `addNode`、`addRelation` | 传入 `node`（`NodeSpec`）或 `relation`（`RelationSpec`）。起点、终点和类型都相同的平行边需要各自唯一的 id。 |
| `updateNode`、`updateRelation` | 传入 `id` 和 `changes`。每个字段整体替换，包括 `attrs` 等嵌套对象。节点 id 不可更改。用 `relationId` 取得关系 id。修改端点或类型时保留原 id，必要时显式写入。给出唯一的 `changes.id` 可以更改关系 id。 |
| `removeNode`、`removeRelation` | 传入 `id`。删除节点会一并移除它的入边、出边和自环。直接子节点解除 `parent` 关联，子节点及其后代仍留在图中。 |

- 编辑器用 `structuredClone` 复制初始数据和编辑内容。`editor.data` 和 `apply`、`undo`、`redo` 返回的 `StrataData` 都是冻结的快照，不同版本可以共享未修改的记录。切换快照后，请为当前图重建分析索引和局部子图索引。
- 初始图和每批有改动的结果都需要通过 `validate`，不能有错误或重复的关系 id，包括自动生成的 id。其他警告允许保留。无效操作或重复 id 抛出 `TypeError`。更新或删除不存在的 id 抛出 `RangeError`。
- 可用同步回调 `beforeCommit(next)` 检查业务规则。每批有改动的结果通过内置校验后会调用一次，抛出异常就能拒绝整批提交。回调内不能修改 `next` 或调用编辑器的写入方法。初始化、无变化的操作、撤销和重做都会跳过回调。
- `historyLimit` 按批次计数，默认保留 50 步，设为 0 可禁用历史记录。传入非负安全整数以外的值会抛出 `RangeError`。可用 `canUndo`、`canRedo` 控制按钮状态。没有可用记录时，撤销或重做会返回当前快照。新提交会清空重做记录，空批次或结果无变化时保留重做记录。

## 整理重叠节点

导入已有坐标后，调用 `resolveWorkspaceOverlaps(boxes, options?)` 计算一份新坐标表。每个 `WorkspaceBox` 都用画布单位表示中心 `x`、`y` 和实际宽高 `w`、`h`。

```ts
import { resolveWorkspaceOverlaps, type WorkspaceBox } from 'dtjoy-graph/headless'

const boxes = new Map<string, WorkspaceBox>([
  ['pay',   { x: 0, y: -48, w: 146, h: 60 }],
  ['stock', { x: 0, y: -10, w: 146, h: 60 }],
])
const plan = resolveWorkspaceOverlaps(boxes, { lockedIds: ['pay'] })
console.log(plan.overlaps, plan.remaining) // 1 0
console.log(plan.movedIds) // ['stock']
console.log(plan.positions.get('stock')) // { x: 0, y: 24 }
```

这里支付服务保持原位，库存服务下移 34 个单位，两张卡片之间留下 12 个单位的空隙。输入保持原样。只检测卡片矩形，边缘相接不算重叠。

- `WorkspaceOverlapOptions.ids` 指定允许移动的节点。省略时考虑所有卡片，传 `[]` 只统计重叠。选区外的节点和 `lockedIds` 中的节点都是固定障碍。
- `gap` 默认为 12，须为有限非负数。只给移开的卡片留白，原有的窄间距会保留。
- `WorkspaceOverlapResult.positions` 包含所有输入卡片的中心坐标。`overlaps` 和 `remaining` 按重叠的节点对计数。若仍有重叠，`firstRemaining` 给出第一对无法移动的节点 ID。

## 保存和恢复工作区

如果希望下次打开图谱时保留卡片的位置和样式，可以把完整的 v2 图或当前的 `editor.data` 保存为工作区。`dtjoy-graph/headless` 和主入口 `dtjoy-graph` 都导出工作区函数与类型。

```ts
import {
  createGraphWorkspace, readGraphWorkspace, relationId, workspaceTokens,
  type StrataData, type WorkspaceView,
} from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: '服务' }],
  nodes: [
    { id: 'billing', label: '账单', layer: 'service' },
    { id: 'payments', label: '支付', layer: 'service' },
  ],
  relations: [{ source: 'billing', target: 'payments', type: 'calls' }],
}
const view: WorkspaceView = { positions: new Map(), nodeStyles: new Map(), theme: 'ocean' }
view.routing = 'orthogonal'
view.canvas = {
  mode: 'layered', direction: 'TB', light: false,
  snap: true, showEdges: true, showLabels: false,
}
view.positions.set('payments', { x: 320, y: -24 })
view.nodeStyles.set('payments', {
  color: '#0369ad', shape: 'pill', template: 'compact', icon: 'service',
})
const edge = relationId(data.relations[0])
view.edgeStyles = new Map()
view.edgeStyles.set(edge, { pattern: 'dashed', width: 2.5, flow: 'slow' })
view.frames = new Map()
view.frames.set('checkout', {
  title: '结账', color: '#0369ad', members: ['billing', 'payments'],
})

const text = JSON.stringify(createGraphWorkspace(data, view))
const input: unknown = JSON.parse(text)
const reopened = readGraphWorkspace(input)
console.log(reopened.data.nodes.length) // 2
console.log(reopened.view.positions.get('payments')?.x) // 320
console.log(reopened.view.nodeStyles.get('payments')?.shape) // pill
console.log(reopened.view.edgeStyles?.get(edge)?.flow) // slow
console.log(reopened.view.frames?.get('checkout')?.members.length) // 2
console.log(reopened.view.theme) // ocean
console.log(reopened.view.canvas?.showLabels) // false
```

`createGraphWorkspace` 允许只传入部分 `WorkspaceView` 字段，返回可写入 JSON 的 `GraphWorkspace`。文件沿用 `schema: 'dtjoy-graph/workspace-v1'`，包含完整的 `data` 和必填数组 `positions`、`nodeStyles`。每张 Map 按插入顺序转成数组，每项带一个 `id`。把 JSON 解析后的对象传给 `readGraphWorkspace` 即可恢复各张 Map。创建与读取都会复制图数据、视图和分组框成员列表。

旧版 v1 文件仍能打开。省略的 `theme`、`routing`、`canvas`、`frames`、`edgeStyles` 不会自动补入。显式传入空 Map 会得到 `[]`。颜色统一使用 `#0369ad` 这样的六位十六进制色值。

| 视图字段 | 键和取值 |
|---|---|
| `positions` | 以节点 id 为键。`WorkspacePosition` 的 `x`、`y` 必须是有限数值。 |
| `nodeStyles` | 以节点 id 为键。`WorkspaceNodeStyle` 的字段均可选，支持 `color`、`shape`（`rect`、`round`、`pill`）、`template`（`card`、`compact`、`detail`、`business`）、[业务卡片](./guide/business-cards.md)的 `statusKey`、`metricKey`、`metricLabel` 和 `icon`（`auto`、`app`、`service`、`database`、`people`、`chart`、`cloud`）。 |
| `edgeStyles` | 用 `relationId` 取得原图关系的 id 作为键。`WorkspaceEdgeStyle` 的字段均可选，支持 `color`、`pattern`（`solid`、`dashed`、`dotted`）、`width`（1 到 6，含端点，允许小数）和 `flow`（`off`、`slow`、`normal`、`fast`）。 |
| `frames` | 每个 `WorkspaceFrame` 的键和 `title` 都必须是非空白字符串，还要提供 `color`，并在 `members` 中列出至少一个节点 id。每个节点在全部分组框中最多出现一次。分组框不会改变图数据中的分组和父子关系。 |
| `theme` | `WorkspaceTheme` 可取 `default`、`ocean`、`sunset` 或 `orchid`。 |
| `routing` | `WorkspaceRouting` 可取 `curve`、`orthogonal` 或 `smart`（0.30 起）。 |
| `canvas` | `WorkspaceView` 和 `GraphWorkspace` 都接受可选的 `WorkspaceCanvasSettings`，其中每个字段都可省略。 |

- 工作区无效时会抛出 `TypeError`。同一数组内的 id 不能重复，引用的节点和关系必须存在于完整图中。删除节点或关系后，保存前请移除失效的视图记录、分组框成员和变空的分组框。视图条目中的额外字段会被忽略。
- 图数据要能保存为 JSON。创建时会省略值为 `undefined` 的可选对象字段。`validate` 的结果不能包含错误、`duplicate-*` 或 `bad-*` 问题，例如自动生成的关系 id 重复、名称无效、权重超出范围。自环可以保留。如有 `title`、`attrs` 或关系的 `primary` 字段，它们的类型依次为字符串、对象和布尔值。
- 工作区包含完整图谱及其属性和多语言名称，分享前请检查敏感字段。撤销历史仅保留在编辑器中。读取外部文件时，建议在解析 JSON 前按应用需求限制文件大小。

### 在宿主应用中恢复画布

`theme` 和 `routing` 与 `canvas` 同级。工作区只保存画布偏好，编辑权限由宿主应用决定。创建和读取工作区时都会忽略 `canvas` 中的额外字段，例如 `editable` 和 `readOnly`。

| 设置 | 可选值和效果 |
|---|---|
| `mode` | `layered` 分层、`grid` 网格、`radial` 放射、`tree` 树形、`force` 力导向 |
| `direction` | `LR` 从左到右、`TB` 从上到下、`RL` 从右到左、`BT` 从下到上 |
| `light` | 布尔值，开启后使用浅色配色 |
| `snap` | 布尔值，开启后拖动卡片时吸附对齐 |
| `showEdges` | 布尔值，控制是否显示连线 |
| `showLabels` | 布尔值，控制是否显示节点辅助文字和连线标签 |

显式传入的 `{}` 会保留。省略或值为 `undefined` 的字段不会写入文件。传入 `"false"`、`null` 等错误值会抛出 `TypeError`。恢复时用 `??` 设置默认值，可以保留用户主动关闭的选项。

下面沿用上例的 `reopened`。在 [Vue 局部画布](./vue-workspace.zh-CN.md) 中用 `<WorkspaceCanvas v-bind="canvasProps" />` 绑定这些属性。示例以只读方式打开，需要编辑时将宿主的权限判断结果传给 `propsForCanvas`。

```ts
function propsForCanvas(canEdit: boolean) {
  const { data, view } = reopened
  const { canvas = {}, routing = 'curve' } = view
  const { mode = 'layered', direction = 'LR', light = true } = canvas
  return {
    data, positions: view.positions, nodeStyles: view.nodeStyles,
    layout: { mode, direction }, routing, light,
    tokens: workspaceTokens(view.theme, light),
    snap: canvas.snap ?? false,
    showEdges: canvas.showEdges ?? true,
    showLabels: canvas.showLabels ?? true,
    readOnly: !canEdit,
  }
}
const canvasProps = propsForCanvas(false)
```

调用 `mergeGraphWorkspaces(base, local, remote, choices?)` 时，画布设置逐个字段合并。一人切换布局，另一人隐藏标签，两项修改都会保留。若双方对同一字段做出不同修改，冲突的 `section` 为 `'canvas'`，`field` 为设置名称。用返回的 `key` 记录选择。主题与路由分别独立合并。详见[工作区三方合并](./workspace-merge.zh-CN.md)。

## 最短路径与环路

看板通过哪些服务依赖支付？支付重试会不会再次调用账单服务？下面用同一张图回答这两个问题。在 Node 或 Worker 中可从 `dtjoy-graph/headless` 导入这些函数，主入口 `dtjoy-graph` 也提供同名导出。

```ts
import {
  createAnalysisIndex, shortestPath, findCycles, impactPath, type StrataData,
} from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: '服务' }],
  nodes: ['dashboard', 'billing', 'payments', 'alerts'].map(id => ({
    id, label: id, layer: 'service',
  })),
  relations: [
    { id: 'read-z', source: 'dashboard', target: 'billing', type: 'reads' },
    { id: 'read-a', source: 'dashboard', target: 'billing', type: 'reads' },
    { source: 'billing', target: 'payments' },
    { id: 'retry', source: 'payments', target: 'billing', type: 'retry' },
    { id: 'loop', source: 'alerts', target: 'alerts', type: 'checks' },
  ],
}

const route = { source: 'dashboard', target: 'payments' }
const index = createAnalysisIndex(data)
const path = index.shortestPath(route)
console.log(path?.nodes)     // ['dashboard', 'billing', 'payments']
console.log(path?.relations) // ['read-a', 'billing||payments']

for (const { members, witness } of index.cycles()) {
  console.log(members, witness.nodes, witness.relations)
}
// ['alerts']              ['alerts', 'alerts']                ['loop']
// ['billing', 'payments'] ['billing', 'payments', 'billing'] ['billing||payments', 'retry']

const result = index.impact({ root: 'payments', direction: 'incoming' })
console.log(impactPath(result, 'dashboard')) // ['payments', 'billing', 'dashboard']

// 指定类型后，账单到支付的那条无类型关系会被排除。
console.log(shortestPath(data, { ...route, types: ['reads'] })) // null
console.log(findCycles(data, { types: ['reads', 'retry'] }))   // []
```

只查一次可以直接调用 `shortestPath` 或 `findCycles`。连续查询时，每版图构建一次 `GraphAnalysisIndex`。保持输入不变，换版后重建索引。查询使用折叠前的原始关系，节点的 `parent` 不会额外增加一条可走的边。

### 读懂一条路径

给 `index.shortestPath(query)` 传入 `ShortestPathQuery`。默认沿箭头走（`outgoing`），也可逆向走（`incoming`）或在每一步任选方向（`both`）。按跳数取最短路径，权重不参与计算。并列时先按节点 id、再按关系 id 的字符串顺序决定，所以示例里的平行边会选排在输入第二位的 `read-a`。

返回的 `GraphPath` 中，`relations[i]` 连接 `nodes[i]` 和 `nodes[i + 1]`，逆向走时仍用原关系 id。起终点相同时返回单个节点和空关系列表。终点不可达时返回 `null`。请为平行边分别指定不同的 id。自动生成的 id 重复时，只保留该 id 对应的第一条关系。

### 核对环路

给 `index.cycles(options?)` 传入可选的 `CycleOptions`。每个含环的有向强连通分量返回一个 `GraphCycle`，单节点自环也算。组内的 `members` 按 id 升序排列，各组按最小成员 id 排序。每组给出一条可核对的有向路径 `witness`，类型为 `GraphPath`，起点是最小成员 id，末尾重复起点。若组内有多个成员，路径至少经过一个其他成员，但可能只覆盖全组的一部分。

### 复用索引查影响范围

给 `index.impact(query)` 传入 `AnalysisImpactQuery`，方向必填，可选 `incoming` 或 `outgoing`。返回与[影响分析](#影响分析)相同的 `ImpactResult`。可选的 `maxHops` 和 `maxResults` 都是非负安全整数，根节点不占 `maxResults` 名额。

三个索引方法都可省略 `types`，此时所有关系都参与，包括没有类型的关系。提供时须传至少含一个字符串的数组，按类型精确匹配。图校验有错误或查询格式不正确时抛出 `TypeError`，节点 id 不存在或上限无效时抛出 `RangeError`。完整的图数据问题可用 `validate(data)` 查看。

## 影响分析

`traceImpact(data, {root, direction, types, maxHops?, maxResults?})` 在分组和折叠前按指定关系类型搜索。使用方指向依赖时，选 `incoming` 反查使用方，选 `outgoing` 寻找依赖。只根据已提供的边判断，不推断外键语义。

`ImpactResult.hits` 不含起点。每个 `ImpactHit` 记录节点 `id`、最短距离 `distance`、更靠近起点的前驱 `via` 和原关系 id `relation`。并列时按节点和关系 id 稳定选取一条路径。关系类型列表至少包含一个字符串。上限省略则不限，传入时必须为非负安全整数。只有实际漏掉可达节点时 `truncated` 才为 `true`。`impactPath(result, id)` 返回从起点到目标的节点 id 序列，查不到返回 `[]`。图中有错误、查询无效或起点不存在时会抛错，可先用 `validate(data)` 诊断。

## 导出和导入影响报告

销售看板读取账单服务的数据，账单服务又依赖支付服务。示例中的边由使用方指向依赖。从支付服务沿入边反查，可以找到这两个使用方。保存报告时选中销售看板，接收方就能在相同版本的图上恢复这条路径。

```ts
import {
  createImpactReport, readImpactReport, impactPath,
  type ImpactQuery, type StrataData,
} from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'app', name: 'Applications' }],
  nodes: ['payments', 'billing', 'sales_dashboard'].map(id => ({ id, layer: 'app', label: id })),
  relations: [
    { id: 'bill-pay', source: 'billing', target: 'payments', type: 'depends' },
    { id: 'sales-bill', source: 'sales_dashboard', target: 'billing', type: 'reads' },
  ],
}
const revision = 'catalog-42'
const query: ImpactQuery = {
  root: 'payments', direction: 'incoming', types: ['depends', 'reads'], maxHops: 2,
}
const report = createImpactReport(data, query, revision, 'sales_dashboard')
const json = JSON.stringify(report)

// 接收方自己提供本地图数据及其对应的版本号。
const input: unknown = JSON.parse(json)
const restored = readImpactReport(input, data, revision)
if (restored.selected !== undefined) {
  console.log(impactPath(restored.result, restored.selected))
  // ['payments', 'billing', 'sales_dashboard']
}
```

`ImpactReport` 保存 `format: 1`、调用方提供的非空白版本号 `revision`、查询规则、计算结果和可选的 `selected`。报告省略了名称、属性和图数据本身。节点和关系 id、关系类型、版本号仍可能含有业务信息，分享前请检查。

`readImpactReport` 接收解析后的 JSON 值。传入本地图数据对应的版本号，图数据更新时应同步更新版本号。导入时会拒绝额外字段、不支持的格式、版本不匹配或无效查询。函数会在本地图上重新执行查询，核对起点、截断标记、命中顺序和每个命中的全部字段，通过后返回重算得到的报告。`selected` 必须是实际返回的命中 id，不能选起点或因上限而省略的节点。

应用选中状态前，先处理 JSON 解析和导入校验的异常。校验只能确认结果与给定的图和查询规则一致。它无法核实作者身份，也无法识别对本次查询结果没有影响的改动。

## 比较两版影响结果

对两版图数据分别执行同一条查询。下面沿用支付服务的例子，新版增加发票服务，并替换了账单服务到支付服务这条关系的 id。销售看板仍然读取账单服务，但它的路径也经过了被替换的关系，所以账单服务和销售看板都会出现在 `changed` 中。

```ts
import {
  compareImpact, groupImpact, traceImpact,
  type ImpactQuery, type StrataData,
} from 'dtjoy-graph/headless'

const before: StrataData = {
  version: 2,
  layers: [{ id: 'app', name: 'Applications' }],
  groupings: [{ id: 'domain', groups: [
    { id: 'all', name: 'All' },
    { id: 'commerce', name: 'Commerce', parent: 'all' },
    { id: 'analytics', name: 'Analytics', parent: 'all' },
  ] }],
  nodes: [
    { id: 'payments', layer: 'app', label: 'Payments' },
    { id: 'billing', layer: 'app', label: 'Billing', groups: { domain: 'commerce' } },
    { id: 'sales_dashboard', layer: 'app', label: 'Sales', groups: { domain: 'analytics' } },
  ],
  relations: [
    { id: 'bill-pay', source: 'billing', target: 'payments', type: 'depends' },
    { id: 'sales-bill', source: 'sales_dashboard', target: 'billing', type: 'reads' },
  ],
}
const after = structuredClone(before)
after.relations[0]!.id = 'bill-pay-v2'
after.nodes.push({ id: 'invoice', layer: 'app', label: 'Invoice', groups: { domain: 'commerce' } })
after.relations.push({ id: 'inv-pay', source: 'invoice', target: 'payments', type: 'depends' })

const rules: ImpactQuery = { root: 'payments', direction: 'incoming', types: ['depends', 'reads'] }
const previous = traceImpact(before, rules)
const current = traceImpact(after, rules)
const diff = compareImpact(previous, current)
console.log(diff.added)   // ['invoice']
console.log(diff.changed) // ['billing', 'sales_dashboard']

const groups = groupImpact(after, current, 'domain')
console.log(groups.map(g => [g.id, g.direct.length, g.hits.length]))
// [['all', 0, 3], ['commerce', 2, 2], ['analytics', 1, 1]]
```

`compareImpact` 接收两份完整的 `ImpactResult`。使用已保存的报告时，先在各自对应的图版本上验证报告，再传入两份报告的 `result`。请确保两次查询使用相同的方向、关系类型和上限。这些规则保存在 `ImpactQuery` 中，单凭结果无法核对。

返回的 `ImpactDiff` 将命中 id 分为四类。

| 字段 | 含义 |
|---|---|
| `added` | 仅新版可达。 |
| `removed` | 仅旧版可达。 |
| `changed` | 两版均可达，所选证据路径上任一步的距离、前驱或关系 id 有变化。 |
| `unchanged` | 两版均可达，所选路径的节点和关系序列相同。 |

`removed` 保留旧版命中顺序，其余三项保留新版命中顺序。只改显示名不会改变路径证据。起点不同或任一版的 `truncated` 为 `true` 时会抛出 `RangeError`。遇到截断可移除上限，重新执行两次查询。证据中的 id 重复、前驱缺失、距离不连续或前驱链成环等问题会触发 `TypeError`。

## 按分组汇总影响

调用 `groupImpact(after, current, 'domain')` 时，图数据要与命中结果对应，第三个参数是分组维度 id。返回的 `ImpactGroup[]` 按组的声明顺序排列，保留空组。每项的 `id` 是该维度内的原始组 id。

- `direct` 列出直接归属本组的命中节点。若节点没有有效归属，则沿包含关系向上查找，继承最近一个有有效分组的祖先节点的归属。每个命中在同一维度至多直接归属一个组。
- `hits` 还包含子组和容器节点覆盖到的命中。两份列表都保留命中顺序，组内同一 id 只计一次。不同组的覆盖范围可以重叠。

示例中各组的 `hits.length` 相加为 6，实际只有 3 个命中节点。统计本次查询返回的总数请用 `current.hits.length`，其中也包含未分组节点。截断时仍可汇总已返回的命中，`current.truncated` 为 `true` 时应注明统计结果不完整。找不到分组维度、起点或命中节点时会抛出 `RangeError`。
