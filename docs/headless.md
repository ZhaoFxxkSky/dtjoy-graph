# Headless use

[简体中文](headless.zh-CN.md)

This page shows how to use validation, layout and bridge computation from `dtjoy-graph/headless` without rendering: in Node, in a Worker, or to feed your own renderer.

```ts
import { validate, resolve, layoutStrata, bridgesOf, stageOf } from 'dtjoy-graph/headless'
```

`dtjoy-graph/headless` depends only on `d3-force` at runtime and uses no browser globals or Three.js. The equivalent scoped entry is `@dtjoy-graph/core/headless`.

For [standalone computation](./guide/packages.md#单独安装计算包), use `@dtjoy-graph/model` for validation, `@dtjoy-graph/algorithm` for analysis and `@dtjoy-graph/layout` for placement. The 2D entry `@dtjoy-graph/layout/workspace` skips loading the multilayer force solver.

## What is in it

Use `bindGraphEditor(graph)` for one edit history across linked viewers. Each changed batch publishes its graph data and selection together. `apply`, `undo` and `redo` return the current `GraphState`. See [shared editing](./guide/graph-instance.md#批量编辑与撤销).

| Export | Purpose |
|---|---|
| `validate(data, { locale? })` | List of `DataIssue`. Never throws. See [data.md](data.md#validation). |
| `normalize(data, { nodeStyles?, palette?, locale? })` | `{ data: Normalized, issues }`. Drops broken items, fills defaults, keeps everything else (children and their relations included). Names given per language are picked in `locale` (default `'en'`), so `Normalized` and `Resolved` hold plain strings; see [data.md](data.md#names-in-several-languages). |
| `project(normalized, expanded?, opts?)` | `Resolved`: the graph to draw for a set of expanded node ids. Folds children into ancestors and rolls up their relations. `opts.childLimit` (default `CHILD_LIMIT`, 40): children without relations beyond it stay folded, counted in the parent's `more`. `opts.fold` gives that set directly. |
| `foldBeyondLimit(versions, expanded, limit?)` | The children that `childLimit` leaves folded, decided once over several versions of the data (a child is drawn in all or none). Pass the result as `project(v, expanded, { fold })` for each version when comparing. |
| `resolve(data, opts?)` | `normalize` + `project` with everything collapsed: `{ resolved, issues }`. |
| `relationId(relation)` | The id a relation gets when it has none: `source\|type\|target`. |
| `createNeighborhoodIndex(data)` | Reuse a validated [neighborhood index](#neighborhoods) across queries on the same graph. |
| `extractNeighborhood(data, query)` | [Find a neighborhood](#neighborhoods) and return a renderable v2 graph. |
| `searchNodes(data, options?)` | [Search nodes](#search-nodes) by id or name and filter by layer and type. |
| `locateWorkspaceNode(data, id, options?)` | Find the ancestors to expand for a node and its shortest path. |
| `editWorkspaceSelection(data, state, ids, edit)` | Prepare frame membership, node appearance and position locks together. Merge the returned changes into a single workspace history entry. |
| `createGraphInstance(data, initial?)` | Share [graph state](guide/graph-instance.md) between viewers. Read with `getSnapshot()`, commit related changes with `update(patch)` and observe revisions with `subscribe(listener)`. |
| `editWorkspaceEdges(data, styles, ids, edit, rules?)` | Reconnect one edge, change its waypoints or style multiple edges. Adopt the returned data and edgeStyles together. |
| `createWorkspaceMetricStore(data)` | Apply batches of [live readings](guide/live-metrics.md) for a fixed set of node IDs. Ignore stale sequences and keep metrics separate from workspace data. Format a reading with `workspaceMetricCard(metric, locale)`. |
| `manualWorkspaceRoute(data, edge, boxes, waypoints, original?)` | Route a polyline through 1–16 world points. Returns undefined for automatic routing or a projected endpoint. |
| `readGraphView(value)` / `resolveGraphView(data, value)` | Validate and copy a versioned GraphCanvas view. The second function also removes stale references without widening an empty neighborhood. |
| `filterWorkspace(data, filter?)` | Filter by `query`, `layers`, `types` and `relationTypes`, then traverse from optional `roots` using `direction` and `maxHops`. Returns the induced graph in source order, `hiddenIds` and minimum `distances` from the eligible roots. |
| `createGraphEditor(data, options?)` | [Edit a graph](#edit-a-graph) with validation, batch updates, undo and redo. |
| `createGraphWorkspace(data, view?)`, `readGraphWorkspace(input)` | [Save and reopen a workspace](#save-and-reopen-a-workspace) with graph data, card positions, styles, frames and canvas settings. |
| `createAnalysisIndex(data)` | Reuse one index for [shortest paths, cycles and impact](#shortest-paths-and-cycles) on the same graph. |
| `shortestPath(data, query)`, `findCycles(data, options?)` | Run a single [path or cycle query](#shortest-paths-and-cycles) and inspect the relation ids. |
| `traceImpact(data, query)`, `impactPath(result, id)` | [Trace dependencies](#dependency-impact) and recover a path to one hit. |
| `createImpactReport(data, query, revision, selected?)`, `readImpactReport(input, data, revision)` | [Save and reopen an impact report](#save-and-reopen-an-impact-report) against a specific graph revision. |
| `compareImpact(before, after)` | [Compare two impact results](#compare-impact-across-revisions) by node id and path evidence. |
| `groupImpact(data, result, grouping)` | [Summarize impact by group](#summarize-impact-by-group) with direct and overlapping coverage. |
| `DEFAULT_NODE_STYLES` | Built-in `type` → shape table. |
| `layoutStrata(resolved, { radius?, anchor?, mode?, spec? })` | Deterministic layout: `StrataLayout`. Same input, same output. |
| `layoutToJSON(layout)`, `layoutFromJSON(json)` | Store a `StrataLayout` as JSON (its two `Map`s become arrays) and read it back. |
| `checkLayout(resolved, layout, locale?)` | Whether a layout can be used for this graph: `null`, or a `layout-incomplete` issue. |
| `isFatal(issue)` | `true` for an issue that makes the whole input unusable (wrong `version`). |
| `placeChildren(layout, resolved)` | Adds expanded children around their parents to a collapsed layout without moving anything else. |
| `unionData(a, b)` | Union of two `Resolved` graphs (used for version comparison). |
| `stageOf({ radii, mix, secondaryScale?, spread? })` | Per-layer scale, brightness and height for a hero weighting. |
| `scaleAt(d, secondaryScale?)`, `levelAt(d)` | Scale and brightness of a layer `d` steps from the hero. |
| `bridgesOf(layerOf, cross, hidden)` | Connections across hidden layers. |
| `auditMappings(data, opts?)` | Whether each relation of the upper layer can be walked through joins of the lower layer, whether each join is accounted for above, and which nodes have no mapping. See [Audit the mappings](#audit-the-mappings). |
| `DARK`, `LIGHT`, `createTheme`, `backdropOf`, `inkOf`, `MESSAGES`, `message`, `localeOf`, `DEFAULT_LOCALE`, `StrataError` | Theme and language data. `pickText(value, locale)` picks a `LocalizedText` the way `normalize` does; `isLocalizedText(value)` says whether it is usable. |
| the contract types | The input (`StrataData`, `LayerSpec`, `NodeSpec`, `RelationSpec`, `GroupingSpec`, `GroupSpec`, `NodeStyle`, `NodeShape`, `LocalizedText`, `Attrs`, `AttrValue`, `DataIssue`) and what the functions above take and return (`Normalized`, `NormalNode`, `NormalRelation`, `Resolved`, `ResolvedLayer`, `ResolvedNode`, `ResolvedEdge`, `ResolvedLink`, `ResolvedGroup`, `StrataLayout`, `StrataLayoutJSON`, `LayoutMode`, `LayoutScope`, `LayerArrangement`, `LayoutAlignment`, `LayoutSpec`, `LayoutOptions`, `TreeLayoutOptions`, `TreeOrientation`, `HierarchyOptions`, `HierarchyOrientation`, `PinPosition`, `RelationVisibility`, `PlacedNode`, `MappingBlock`, `BlockType`, `LinkClass`, `GroupTerritory`, and for the audit `AuditOptions`, `MappingAudit`, `RelationAudit`, `JoinAudit`, `JoinPath`). The per-frame render types (`Looks`, `NodeLook`, `EdgeLook`, `BaseNode`, …) are only in `dtjoy-graph/internals`. |

## Validate in CI

```ts
// check-model.ts — run with tsx, or directly with a Node version that strips TypeScript types
import { readFileSync } from 'node:fs'
import { validate, type StrataData } from 'dtjoy-graph/headless'

const data = JSON.parse(readFileSync('model.json', 'utf8')) as StrataData
const issues = validate(data)
for (const i of issues) console.log(`${i.level}\t${i.code}\t${i.id ?? ''}\t${i.message}`)
process.exit(issues.some((i) => i.level === 'error') ? 1 : 0)
```

## Run the layout in Node

```ts
import { resolve, layoutStrata } from 'dtjoy-graph/headless'

const { resolved, issues } = resolve(data)
const layout = layoutStrata(resolved, { radius: 26, anchor: 'onto' })

for (const [id, n] of layout.nodes) {
  // n.layer: layer index (0 = top); n.x, n.z: plate coordinates, plate centre at (0, 0); n.r: radius
  console.log(id, n.layer, n.x.toFixed(2), n.z.toFixed(2))
}
layout.radii      // plate radius per layer
layout.anchor     // index of the anchor layer
layout.blocks     // correspondence blocks: { type, anchors, aligned, center, … }
layout.linkClass  // mapping id → 'primary' | 'inner' | 'outer'
layout.groups     // sector per group of the anchor layer's grouping
```

`LayoutOptions`:

| Option | Default | Meaning |
|---|---|---|
| `radius` | `26` | Plate radius of the anchor layer, in world units. |
| `anchor` | layer with the most mappings | Anchor layer id (the `anchor` option of `Strata`). Called `primary` in 0.1. |
| `mode` | `'force'` | Arrangement of the graph (the `layoutMode` option of `Strata`): `'force'` stacks the layers (anchor force-laid in its sectors, the rest aligned by mappings); `'grid'`, `'concentric'` and `'tree'` lay nodes of all layers in one shared plane — the result has `flat: true`, no blocks, and every mapping is `'primary'`. |
| `spec` | — | Explicit `LayoutSpec`, taking precedence over `mode`. For example, `{ scope: 'layers', algorithm: 'grid', arrangement: 'stack', alignment: 'none' }` computes an independent grid per layer and keeps the layers stacked; `grid` can be replaced with `concentric` or `tree`; `arrangement` can be changed to `side-by-side`, in which case `LayerFrame.offset` describes each layer's scene-space offset. Trees also accept `tree.orientation`: `radial`, `left-right`, `right-left`, `top-bottom` or `bottom-top`. `hierarchy` accepts `hierarchy.orientation` for LR/RL/TB/BT and returns reversed relation ids in `layout.hierarchy.reversed`. Unsupported combinations throw `Unsupported layoutSpec`. |

`Strata` itself uses `radius = 26 × max(1, √(n / 110))`, where `n` is the node count of the largest layer, so large graphs get larger plates. Pass the same value if you want identical coordinates; a `layout` provider receives exactly these options as `defaults`.

## Precompute the layout, hand it to `Strata`

The layout is deterministic but not free for thousands of nodes. `Strata` can compute large layouts in a Web Worker (the `layoutWorker` option, see [api.md](api.md#large-graphs-layout-in-a-web-worker)), so the page does not freeze; to skip the wait too, compute it once (on the server, at build time), store it, and inject it:

```ts
// on the server or at build time
import { resolve, layoutStrata, layoutToJSON } from 'dtjoy-graph/headless'
const { resolved } = resolve(data)
const json = JSON.stringify(layoutToJSON(layoutStrata(resolved, { radius: 26, anchor: 'onto' })))

// in the browser
import { Strata } from 'dtjoy-graph'
import { layoutFromJSON } from 'dtjoy-graph/headless'
const cached = layoutFromJSON(JSON.parse(json))
const strata = new Strata(host, { anchor: 'onto', layout: () => cached })
strata.setData(data) // [] when the cached layout covers every node
```

The provider is called for the collapsed graph (and, with the diff plugin, for the union of two versions; return `null` there to let the engine compute it). If the layout misses a node or does not match the layers, `setData` returns a `layout-incomplete` warning and computes the layout itself. Expanded children are added on top with `placeChildren`. `layoutFromJSON` throws a `TypeError` when the JSON is not a layout written by `layoutToJSON` (format 1).

Verified in Node 24: the two-layer snippet below runs from the built package and prints a one-to-one block.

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

## Draw it yourself

`Resolved` + `StrataLayout` are all you need for a 2D or server-side rendering. Each layer is a plate; place layer `i` at some vertical offset and draw:

```ts
import { resolve, layoutStrata, type StrataData } from 'dtjoy-graph/headless'

/** Labels and colors come from the data: escape them before they go into markup */
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function toSvg(data: StrataData, layerGap = 70): string {
  const { resolved } = resolve(data)
  const layout = layoutStrata(resolved)
  const R = Math.max(...layout.radii)
  // squash each plate vertically to fake a tilted view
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

Labels, ids and colors are whatever the data says. Escape them, as `esc` does above, before you put them into SVG or HTML: an unescaped label such as `</title><script>…</script>` would run when the SVG is inlined into a page or opened on its own.

Expanded children: `project(normalize(data).data, ['tbl:company'])` gives the graph with that table open, and `placeChildren(collapsedLayout, projected)` adds the field positions to the collapsed layout, as a card next to each expanded table.

## Audit the mappings

`auditMappings` answers the two questions of a two-layer model: for each relation of the ontology, which tables can you join to follow it; and for each foreign key, does the ontology say why it is there. It works on everything collapsed: mappings and foreign keys between fields count for their tables.

```ts
import { auditMappings } from 'dtjoy-graph/headless'

const audit = auditMappings(data) // upper 'onto', lower 'table' (the adjacent pair with the most mappings)
for (const r of audit.relations) {
  if (r.status === 'joined') console.log(r.id, r.paths.map((p) => p.nodes.join(' → ')))
  else console.log(r.id, r.status) // 'unreachable' or 'unmapped'
}
const orphans = audit.joins.filter((j) => j.coverage === 'unused')
```

The rules:

- **Walkable.** An upper relation A–B is `joined` when some lower node A maps onto and some lower node B maps onto are connected by at most `maxHops` joins (default 3). Both on the same node is 0 joins. Joins are relations of the lower layer whose `type` is in `joinTypes` (default `['fk']`), in either direction. `unreachable`: both ends are mapped, no path is short enough. `unmapped`: an end maps onto nothing.
- **Only the shortest paths.** `paths` holds the paths with the fewest joins, at most `maxPaths` (default 3), heaviest mappings first (the weight is the mapping weight at each end). Longer paths are not added to fill up: once a short one exists, longer ones are mostly detours.
- **No unmapped bridges.** A path does not pass through a lower node that nothing above maps onto (a dimension table, a staging table): such tables join unrelated tables and would hide gaps. `throughUnmapped: true` allows it.
- **Join coverage**, for each join: `direct` when nodes mapped onto its two ends are related above (`direct` lists those relations); `via-path` when it is only walked by a reported path (`usedBy`); `unused` otherwise.
- `unmappedUpper` / `unmappedLower`: nodes with no mapping between the two layers.

`upper` and `lower` pick the layers (layer ids); giving one takes the adjacent layer for the other. Unknown or equal layers throw `StrataError('audit-layers')`. The result is plain JSON. Relation and join ids are those of `project(normalize(data))`, so a relation rolled up from fields has the id `source|type|target` of its tables. `maxHops` in the result records the limit used.

To see the gaps on the map, use the audit plugin ([`dtjoy-graph/audit`](plugins.md#mapping-audit-dtjoy-graphaudit)) and its list panel ([`<AuditPanel>`](react.md#auditpanel-dtjoy-graphreactaudit)).

## Bridges across hidden layers

`bridgesOf` answers "if layer X were hidden, what would connect to what?". With metrics → ontology → tables, hiding the ontology layer connects each metric to the tables it finally lands on. The weight is the number of distinct intermediate paths.

It works on indexes:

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
  console.log(`${ids[b.s]} → ${ids[b.t]} via ${b.weight} path(s)`)
}
```

Rules: only cross-layer mappings are chained (relations inside the hidden layer are not followed); chains always go downward, so they never come back to the same layer; several hidden layers in a row are chained too. A node above that reaches nothing below gets no bridge, which makes this an end-to-end gap check.

## Hero proportions

`stageOf` is the pure function behind the hero/supporting-layer sizes:

```ts
stageOf({ radii: [26, 20], mix: [1, 0] })
// { scales: [1, 0.728], levels: [1, 0.5], sides: [0, 1], heights: [9.35, -9.35], tightness: 0.84 }
```

`scales[1]` is 0.728, not 0.56, because sizes are relative to the hero's radius: the second plate is drawn at 0.56 × 26 = 14.56 world units, which is 0.728 of its own radius 20. See [design.md](design.md) for the rules.

## Limits

- An injected layout must be for the same data: positions are looked up by node id, layers by index.
- Indexes in `StrataLayout` (`layer`, `group`, `blocks`) refer to the `Resolved` you passed in, not to ids.

## Neighborhoods

```ts
import { extractNeighborhood, type StrataData } from 'dtjoy-graph/headless'

export function paymentNeighborhood(data: StrataData) {
  const { data: graph, nodes, truncated } = extractNeighborhood(data, {
    root: 'payment', direction: 'both', maxHops: 2, maxNodes: 60,
  })
  return { graph, nodes, truncated }
}
```

Run the query on the full graph each time the center changes. Pass `graph` to `strata.setData` or `<StrataCanvas data={graph} />`. See the [explorer](../demo/src/Explorer.tsx) for pointer selection, search and a keyboard-accessible edge table.

- Set `direction` to `incoming` to follow an edge from target to source, `outgoing` for source to target, or `both` to allow either at each step. The original edge directions are preserved.
- `maxHops` is a required nonnegative integer. Zero selects only the root. Optional `maxNodes` is a positive integer including the root. The result lists `{ id, distance }` in shortest-distance order with node ID as the tie-breaker. `truncated` means an otherwise reachable node was excluded by a limit.
- Supply a nonempty `types` array to restrict both traversal and returned edges. Omitting it includes untyped edges. Every matching edge between selected endpoints stays in original order, including back edges, self-loops and parallel edges. The returned edges can exceed the traversal steps. Use `traceImpact` for directed evidence.
- Containment never counts as an edge. A child whose parent was omitted becomes a top-level node and inherits missing memberships from the nearest eligible ancestors. Empty layers are dropped. Group definitions, translations and attributes remain in memory. Treat nested label and attribute objects as read-only. The [demo export](data.md#local-json-import) separately selects the fields to save.
- An invalid query, unknown root or graph error throws. Use `validate` for individual issues. The function reads the original graph on each call, even with a small limit.

For repeated queries, build a bidirectional index once per immutable graph. It validates on construction. Each query uses the same rules and output order as `extractNeighborhood`, including all grouping definitions. Keep the source and shared nested values read-only. Build a fresh index when replacing the graph or changing names. The previous index continues to refer to the previous graph.

```ts
import { createNeighborhoodIndex, type StrataData } from 'dtjoy-graph/headless'

export function neighborhoods(data: StrataData, roots: string[]) {
  const index = createNeighborhoodIndex(data)
  return roots.map(root => index.query({ root, direction: 'both', maxHops: 2, maxNodes: 60 }))
}
```

## Search nodes

`searchNodes` scans the original node list, including folded children. It searches ids and all translations of each name. A user can enter a Chinese name and see the matching English label. The search skips attributes and relations. For external graph data, run `validate(data)` separately.

```ts
import { searchNodes, type SearchOptions, type StrataData } from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'db', name: 'Database' }],
  nodes: [
    { id: 'tbl:orders', layer: 'db', type: 'table', label: 'Orders' },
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

- Whitespace separates terms. By default each term must match a substring of the id or one of the labels. Matching uses Unicode NFKC normalization and lowercasing. An empty query matches every node that passes the filters.
- `layers` and `types` accept exact, case-sensitive strings. A node must satisfy both filters when supplied. Omit a filter to allow all values. An empty array matches nothing.
- `locale` picks the output label through `pickText`, with the node id as a fallback. Each `SearchHit` contains `id`, `label`, `layer` and, when present, `type`.
- `SearchResult.total` counts all matches. `hits` follows input order by default. Omit `limit` for all matches or pass `0` to count only. An invalid limit raises `RangeError`. It must be a non-negative safe integer. Invalid filter, query or locale types raise `TypeError`.
- `fuzzy: true` matches characters in order, allowing gaps. Exact matches rank first, followed by prefixes, substrings and abbreviations. Scores add across terms. Ties preserve input order. The limit applies after ranking.

Call `locateWorkspaceNode(data, id, { from, collapsedIds })` after choosing a hit. The result includes the target `id`, the ancestors to open in `expandedIds`, the remaining `collapsedIds` and a directed shortest `path` from the optional source. An absent or disconnected source yields a null path. A missing target returns `null`. The graph and input list stay unchanged.

## Edit a graph

Add a payments service and connect it to billing in one step. A single undo removes both changes. Both `dtjoy-graph/headless` and `dtjoy-graph` export `createGraphEditor` and the types `GraphEditor`, `GraphEditorOptions` and `GraphEdit`.

```ts
import { createGraphEditor, relationId, type GraphEdit, type StrataData } from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: 'Services' }],
  nodes: [{ id: 'billing', label: 'Billing', layer: 'service' }],
  relations: [],
}
const editor = createGraphEditor(data, {
  historyLimit: 10,
  beforeCommit(next) {
    if (next.nodes.length > 100) throw new RangeError('Service limit reached')
  },
})
const edits: readonly GraphEdit[] = [
  { type: 'addNode', node: { id: 'payments', label: 'Payments', layer: 'service' } },
  { type: 'addRelation', relation: { source: 'billing', target: 'payments', type: 'calls' } },
]
const linked = editor.apply(edits)
console.log(linked.nodes.length, editor.canUndo) // 2 true
console.log(editor.undo().nodes.length, editor.canRedo) // 1 true
const id = relationId(editor.redo().relations[0])
editor.apply({ type: 'updateRelation', id, changes: { type: 'reads' } })
console.log(editor.data.relations[0].id) // billing|calls|payments
```

`apply` accepts one edit or a readonly array. It runs the edits in order, validates the resulting graph and commits the whole batch as one history entry. A failure leaves the current graph and both history stacks intact.

| Operation | Fields and effects |
|---|---|
| `addNode`, `addRelation` | Supply a `node` (`NodeSpec`) or `relation` (`RelationSpec`). Give parallel relations distinct ids when they share endpoints and type. |
| `updateNode`, `updateRelation` | Pass `id` and `changes`. Each field replaces the old value, including nested objects such as `attrs`. Node ids are fixed. Look up relations with `relationId`. Changing endpoints or type preserves the old id, writing it explicitly if needed. Supply a unique `changes.id` to rename a relation. |
| `removeNode`, `removeRelation` | Pass `id`. Removing a node also removes its incoming and outgoing relations and self-loops. Its direct children lose their `parent` and remain in the graph with their descendants. |

- The editor copies the input graph and edits with `structuredClone`. The `StrataData` snapshots exposed by `editor.data`, `apply`, `undo` and `redo` are frozen and can share unchanged records. Rebuild analysis and neighborhood indexes for each new snapshot.
- The initial graph and each changed batch must pass `validate` without errors or duplicate relation ids, including generated ids. Other warnings are allowed. Invalid edits and duplicate ids throw `TypeError`. Updating or removing an unknown id throws `RangeError`.
- Use a synchronous `beforeCommit(next)` for application rules. It runs once after built-in validation on a changed batch. Throw to reject the batch. Do not change `next` or call the editor's editing methods inside the callback. Initialization, unchanged edits, undo and redo skip it.
- `historyLimit` counts transactions and defaults to 50. Use 0 to disable history. Values outside the non-negative safe integers throw `RangeError`. Check `canUndo` and `canRedo` to enable controls. When no step is available, the method returns the current snapshot. A new commit clears redo history. Empty or unchanged batches preserve it.

## Resolve overlapping cards

After importing saved coordinates, call `resolveWorkspaceOverlaps(boxes, options?)` to calculate new positions. For each `WorkspaceBox`, provide its center `x`, `y` and actual width `w` and height `h` in canvas units.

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

The payment card stays in place. The stock card moves down 34 units, leaving 12 units between the cards. The input stays unchanged. Only card rectangles count, and touching edges are allowed.

- `WorkspaceOverlapOptions.ids` lists the cards that may move. Omit it to consider all cards or pass `[]` to count overlaps without moving anything. Cards outside this list and those in `lockedIds` are fixed obstacles.
- `gap` defaults to 12 and must be finite and non-negative. It applies to relocated cards only, so existing narrow gaps can remain.
- `WorkspaceOverlapResult.positions` includes the center of every input card. Both `overlaps` and `remaining` count pairs. If any fixed cards still overlap, `firstRemaining` identifies the first pair by ID.

## Save and reopen a workspace

To reopen an edited graph with the cards in the same places, save a workspace. Pass the complete v2 graph or the current `editor.data`. Both `dtjoy-graph/headless` and `dtjoy-graph` export the workspace functions and types.

```ts
import {
  createGraphWorkspace, readGraphWorkspace, relationId, workspaceTokens,
  type StrataData, type WorkspaceView,
} from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: 'Services' }],
  nodes: [
    { id: 'billing', label: 'Billing', layer: 'service' },
    { id: 'payments', label: 'Payments', layer: 'service' },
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
  title: 'Checkout', color: '#0369ad', members: ['billing', 'payments'],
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

`createGraphWorkspace` accepts a partial `WorkspaceView` and returns a JSON-compatible `GraphWorkspace`. The file keeps `schema: 'dtjoy-graph/workspace-v1'`, the complete `data` and the two required arrays `positions` and `nodeStyles`. Each map becomes an array in insertion order with an `id` per item. Pass the parsed object to `readGraphWorkspace` to restore the maps. Each call copies the graph and view, including frame members.

Older v1 files still open. Omitted `theme`, `routing`, `canvas`, `frames` and `edgeStyles` stay absent. An explicitly empty map becomes `[]`. Use six-digit hex colors such as `#0369ad` throughout.

| View field | Values and keys |
|---|---|
| `positions` | Keyed by node id. A `WorkspacePosition` requires finite `x` and `y`. |
| `nodeStyles` | Keyed by node id. All `WorkspaceNodeStyle` fields are optional. Set `color`, `shape` (`rect`, `round`, `pill`), `template` (`card`, `compact`, `detail`, `business`), [business card](./guide/business-cards.md) fields `statusKey`, `metricKey`, `metricLabel` or `icon` (`auto`, `app`, `service`, `database`, `people`, `chart`, `cloud`). |
| `edgeStyles` | Use `relationId` on the original relation. All `WorkspaceEdgeStyle` fields are optional. Set `color`, `pattern` (`solid`, `dashed`, `dotted`), `width` (1 through 6, including fractions) or `flow` (`off`, `slow`, `normal`, `fast`). |
| `frames` | Each `WorkspaceFrame` needs a nonblank map key and `title`, a `color` and at least one node id in `members`. A node may appear only once across all frames. Frames leave graph groups and parent relationships unchanged. |
| `theme` | `WorkspaceTheme` accepts `default`, `ocean`, `sunset` or `orchid`. |
| `routing` | `WorkspaceRouting` accepts `curve`, `orthogonal` or `smart` (0.30+). |
| `canvas` | Optional `WorkspaceCanvasSettings` on both `WorkspaceView` and `GraphWorkspace`. Each setting is optional. |

- Invalid workspaces throw `TypeError`. Keep ids unique within each array and use existing node and relation ids from the full graph. After deletions, remove stale entries, frame members and any frames left empty. Extra fields on view entries are ignored.
- Supply JSON-compatible graph data. Creation omits optional object fields set to `undefined`. The graph must pass `validate` without errors, `duplicate-*` or `bad-*` issues, including duplicate generated relation ids, invalid labels or out-of-range weights. Self-loops are allowed. If present, `title` must be a string, `attrs` an object and a relation's `primary` a boolean.
- A workspace includes the full graph, including attributes and translations. Check sensitive fields before sharing. Undo history stays in the editor. Apply your application's file size limit before parsing untrusted JSON.

### Restore the canvas in your application

Keep `theme` and `routing` alongside `canvas`. The saved settings describe the view. The host application decides who can edit. Both workspace functions ignore extra keys such as `editable` and `readOnly` in `canvas`.

| Setting | Accepted values |
|---|---|
| `mode` | `layered`, `grid`, `radial`, `tree` or `force` |
| `direction` | `LR`, `TB`, `RL` or `BT` |
| `light` | Boolean. Use the light palette when true. |
| `snap` | Boolean. Snap cards to alignment guides while dragging. |
| `showEdges` | Boolean. Show relations. |
| `showLabels` | Boolean. Show extra node text and relation labels. |

An explicit `{}` stays empty. Missing settings and settings with value `undefined` are omitted. Invalid values such as `"false"` or `null` throw `TypeError`. Supply defaults when restoring a view so that a saved `false` still takes effect.

This example continues from `reopened` above. In a Vue host, bind the returned props with `<WorkspaceCanvas v-bind="canvasProps" />`. The example opens in read-only mode. Pass your application's permission check to `propsForCanvas` to allow editing.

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

`mergeGraphWorkspaces(base, local, remote, choices?)` merges canvas settings field by field. If one person changes `mode` and another hides labels, both changes survive. Different edits to the same field produce a conflict with `section` equal to `'canvas'` and `field` set to the setting name. Use the returned `key` in the choices map. Theme and routing merge independently.

## Shortest paths and cycles

Which dependencies connect the dashboard to payments? Could a payment retry lead back to billing? The same graph can answer both questions. Import these functions from `dtjoy-graph/headless` in Node or a Worker. The main `dtjoy-graph` entry also exports them.

```ts
import {
  createAnalysisIndex, shortestPath, findCycles, impactPath, type StrataData,
} from 'dtjoy-graph/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: 'Services' }],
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

// A type filter excludes the untyped edge from billing to payments.
console.log(shortestPath(data, { ...route, types: ['reads'] })) // null
console.log(findCycles(data, { types: ['reads', 'retry'] }))   // []
```

Use `shortestPath` or `findCycles` for a single query. For repeated queries, build a `GraphAnalysisIndex` once per graph revision. Keep its input immutable and rebuild it when the graph changes. Queries follow the original relations before folding. A node's `parent` adds no traversal edge.

### Read a path

`index.shortestPath(query)` accepts a `ShortestPathQuery`. The default `outgoing` follows arrows, `incoming` reverses traversal and `both` allows either direction at each step. The fewest hops win regardless of weight. Node ids and then relation ids break ties in string order, so the parallel edge `read-a` wins even though it appears second.

In a `GraphPath`, `relations[i]` connects `nodes[i]` and `nodes[i + 1]`. Reverse traversal preserves the original relation id. Identical endpoints yield one node and no relations. An unreachable target yields `null`. Give parallel edges distinct ids. When a generated id repeats, only the first edge with that id is kept.

### Check a cycle

`index.cycles(options?)` accepts `CycleOptions`. It returns one `GraphCycle` per directed strongly connected component containing a cycle, including a singleton with a self-loop. Each group lists its sorted `members`. Groups are ordered by their smallest member id. The `witness` is one directed `GraphPath` that starts and ends at that id. In a group with multiple members, it visits at least one other member and may skip some.

### Trace impact with the same index

`index.impact(query)` takes an `AnalysisImpactQuery` with a required `incoming` or `outgoing` direction. It returns the same `ImpactResult` as [dependency impact](#dependency-impact). Optional `maxHops` and `maxResults` are non-negative safe integers. The root does not count toward `maxResults`.

All three index methods accept optional `types`. Omit it to include every relation, even one without a type. A supplied list must contain at least one string and matches exact types. Graph validation errors and malformed queries throw `TypeError`. Unknown node ids and invalid limits throw `RangeError`. Use `validate(data)` for the full list of graph issues.

## Dependency impact

`traceImpact(data, {root, direction, types, maxHops?, maxResults?})` follows the selected relation types before folding. If consumers point to dependencies, use `incoming` to find consumers and `outgoing` to find dependencies.

`ImpactResult.hits` excludes the root. Each `ImpactHit` records the node `id`, shortest `distance`, predecessor `via` and original relation id `relation`. Node and relation ids break ties. The relation type list must contain at least one string. Optional limits must be non-negative safe integers. `truncated` is true only when a reachable node was omitted. `impactPath(result, id)` returns node ids from root to target, or `[]` for a missing target. Graph errors, invalid queries and unknown roots throw. Use `validate(data)` for graph diagnostics.

## Save and reopen an impact report

In this example a dashboard reads from billing, which depends on payments. The edges point from consumer to dependency. An incoming traversal from payments finds both consumers. The selected dashboard can be reopened on the same graph revision.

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

// The recipient supplies the graph and its expected revision independently.
const input: unknown = JSON.parse(json)
const restored = readImpactReport(input, data, revision)
if (restored.selected !== undefined) {
  console.log(impactPath(restored.result, restored.selected))
  // ['payments', 'billing', 'sales_dashboard']
}
```

`ImpactReport` stores `format: 1`, the caller's non-blank `revision`, the query, the computed result and an optional `selected` id. It omits labels, attributes and the graph itself. Review ids, relation types and the revision before sharing because these strings can carry business information.

Pass a parsed JSON value to `readImpactReport`. Use the revision associated with your local graph. Change that revision whenever the graph changes. The reader rejects unknown fields, unsupported formats, revision mismatches and invalid queries. It reruns the query, checks the root, truncation flag, hit order and every hit field, then returns the recomputed report. A selected node must be a returned hit. The root and results excluded by a limit cannot be selected.

Handle parsing and validation errors before applying any selection. This check establishes that the result agrees with the supplied graph and rules. It cannot verify who authored the report or detect changes that leave the query result unchanged.

## Compare impact across revisions

Run the same query on each graph revision. The payments example below adds an invoice service and replaces the id of the relation from billing to payments. The sales dashboard still reads from billing. Its path also uses the replaced relation, so both billing and the dashboard appear in `changed`.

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

`compareImpact` accepts two complete `ImpactResult` values. For saved reports, pass each report's `result` after verifying it against its own graph revision. Keep the same traversal direction, relation types and limits across revisions. These rules are stored in `ImpactQuery` and cannot be checked from the results alone.

The returned `ImpactDiff` partitions the hit ids into four lists.

| Field | Meaning |
|---|---|
| `added` | Only reachable in the later result. |
| `removed` | Only reachable in the earlier result. |
| `changed` | Reachable in both, with a change in distance, predecessor or relation id anywhere on the chosen path. |
| `unchanged` | Reachable in both through the same sequence of nodes and relations. |

`removed` follows the earlier hit order. The other lists follow the later hit order. Label edits alone do not change the evidence. Different roots or a `truncated` result on either side raise `RangeError`. Retry both traversals without limits to compare complete results. Malformed evidence, including duplicate ids, missing predecessors, inconsistent distances and cycles, raises `TypeError`.

## Summarize impact by group

Use `groupImpact(after, current, 'domain')` with the graph that produced the result. The third argument is the grouping dimension id. The returned `ImpactGroup[]` follows the group's declaration order and includes empty groups. Each `id` is the original group id within that dimension.

- `direct` lists hits assigned to this group. If a node lacks a valid assignment, it inherits the closest containing node's valid group. Each hit has at most one direct group in a dimension.
- `hits` also includes hits covered through nested groups and containing nodes. Both lists preserve hit order and count each id once per group. The same hit may occur in several groups.

In the example the group counts add up to six, but there are only three distinct hits. Use `current.hits.length` for the total returned by the query, including ungrouped hits. A truncated result can still be grouped. Label those counts as partial whenever `current.truncated` is true. An unknown dimension, root or hit id raises `RangeError`.
