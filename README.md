# dtjoy-graph

[简体中文](README.zh-CN.md) · [Getting started](docs/getting-started.md) · [Examples](examples/README.md)

**Embeddable multilayer graphs for services, tables and dashboards.** Group nodes by domain, trace dependencies and compare potential impacts using Three.js, React, Vue or the headless entry.

## pnpm workspace

Display a status and metric with [business cards](docs/guide/business-cards.md). Build a [business node catalog](docs/guide/node-palette.md) and share [connection rules](docs/guide/connections.md) between Vue, React and headless applications. Use [named ports and reconnection](docs/guide/ports.md) to change an endpoint while keeping the relation ID and attributes.

The [package guide](docs/guide/packages.md) covers the four local packages. Use `@dtjoy-graph/core/headless` for analysis, `@dtjoy-graph/vue/workspace` or `@dtjoy-graph/react/workspace` for a 2D canvas and `@dtjoy-graph/workspace-image` for static image export. The existing `dtjoy-graph` archive still works on its own. Choose one package layout per application.

```sh
pnpm install --frozen-lockfile
pnpm --filter @dtjoy-graph/vue... build
pnpm --filter @dtjoy-graph/vue test
pnpm build
pnpm check:packages --offline
```

Run `pnpm pack:packages` to create the four archives in `artifacts/`. The [node palette](http://127.0.0.1:5174/playground.html?panel=palette) supports drag and drop, click and keyboard insertion. Choose 分包 in the source dialog to generate scoped imports.

## Component documentation

[Quick start](docs/guide/quick-start.md) · [Choosing a component](docs/guide/choosing.md) · [Examples](docs/examples/index.md) · [API index](docs/reference/index.md)

Run `pnpm install` and `pnpm docs:dev` in the repository root to open the [Chinese VitePress site](http://127.0.0.1:5174/). Use the [canvas playground](http://127.0.0.1:5174/playground.html) to load a local v2 graph, adjust layout and theme, and export a Vue or React component with the current data and positions.

Download a [workspace file](docs/guide/workspaces.md) with Ctrl/⌘ + S and reopen it with Ctrl/⌘ + O. The playground can also keep one draft in the current tab’s session storage if you enable it.

[Open the editor with a minimap](http://127.0.0.1:5174/playground.html?panel=edge&map=1) or [present the payment flow](http://127.0.0.1:5174/playground.html?panel=edge&mode=present). Use the [image export API](docs/guide/sharing.md) in Vue or React. A viewport SVG can include off-screen text. Choose PNG when sharing only visible pixels.

```ts
import { exportWorkspaceImage } from 'dtjoy-graph/workspace-image'

// Run after mounting a workspace in the browser.
const canvas = document.querySelector<SVGSVGElement>('svg.ec-canvas')!
const { blob, width, height } = await exportWorkspaceImage(canvas, { format: 'png', scale: 2 })
```

Try the [payment flow example](http://127.0.0.1:5174/guide/canvas-design.html). Change the speed of the payment path, style an individual edge and manage frame membership. The playground exports both maps to Vue and React. See the [Vue workspace API](docs/vue-workspace.md).

Try the [node inspector](http://127.0.0.1:5174/playground.html?panel=node) to change card styles, duplicate a selection with its internal links, or connect two nodes. The generated components include the node styles. The inspector and context menu are part of the playground.

`pnpm docs:build` generates `docs/.vitepress/dist/` and checks internal links. Run `pnpm docs:preview --port 4174` to preview the build. For subdirectory hosting, set `DOCS_BASE` to the mount path (e.g. `/dtjoy-graph/`) for the build, preview and tests.

## Versioned saves

[Try concurrent editing](http://localhost:5207/?view=components&panel=sync). Rename a service in one tab and change its team in another. Save both edits and inspect the proposed merge. Changing the same field prompts a choice. In this example, drafts live in the current tab and saved versions are shared via IndexedDB.

The main and headless entries expose `createWorkspaceSync`, `createHttpWorkspaceStorage` and `mergeGraphWorkspaces`. The [workspace example](examples/workspace/README.md) also includes a loopback HTTP server that persists a workspace with conditional writes.

## Topology editor

[Open the payment flow](http://localhost:5207/?view=explore&analysis=edit&lang=en&studio=1). Shift-click Billing, then use Ctrl+D to duplicate the two services with their internal edge. Undo with Ctrl+Z. Add a database from the node library, hold Alt to bypass snapping, or press `?` to see shortcuts.

[React editing guide](docs/workspace.md#topology-editing) · [Vue workspace](docs/vue-workspace.zh-CN.md) · [Routing](docs/workspace-routing.zh-CN.md) · [Alignment](docs/workspace-align.zh-CN.md)

## Live Vue workspace

[Open the order flow](http://localhost:5207/live.html) to step through simulated latency updates, add a refund branch, reposition a service and export the workspace. The [Vue example](examples/vue/src/live.ts) uses SVG slots, a Canvas overview and revision-checked batches. See the [Vue guide](docs/vue.md) for the 2D and 3D entry points.

React and Vue share four light and dark palettes. The large graph demo runs layout in a dedicated worker and falls back to the main thread if necessary. See the [layout and patch examples](docs/workspace.md#layout-and-customization).

## Large graphs

Open the [overview](http://localhost:5207/?view=components&panel=scale) for a 10,000-node, 30,000-edge example. Switch layouts, search for `svc-03501`, focus a node or edit its local SVG neighborhood. The sample accepts local v2 graphs and v1 workspaces. See the [component and benchmark guide](docs/workspace.md#large-graphs).

## Embed a component

Open the [interactive payments example](http://localhost:5207/?view=components) with the dev server running. The host renders SVG service cards, shows simulated latency, rejects cycles and controls edit mode. Use the code tab for React, Vue and history snippets. After building the package, run `pnpm build:workspace` to create standalone offline HTML pages for React and Vue.

- [React SVG workspace](docs/workspace.md) · [example](examples/workspace) · no WebGL needed
- [Vue 3 WebGL canvas](docs/vue.md) · [example](examples/vue) · no React needed
- [React WebGL canvas and hooks](docs/react.md)

## Local demo

Use Node 24 and pnpm 11.25.0. Run `pnpm install --frozen-lockfile` and `pnpm dev`, then open the [service dependency example](http://localhost:5207/?data=dependency&layers=3&layout=force&lang=en). Choose **Explore payments table impact** to see the number of dependents change from five to six. Select the sales dashboard to follow its dependency on billing and the payments table. These are potential impacts under the selected relation rules.

Open the [motion demo](http://localhost:5207/?data=dependency&layers=3&layout=force&lang=en&motion=demo) to see a single wave travel from the payments table after the graph appears. Click a node to change the starting point. The controls let you replay the entrance, stop the wave or switch motion off. Use `?motion=off` for a static start. The system's reduced motion preference takes priority. See the [motion API](docs/api.md#motion).

Press `/` in the overview to search by name or ID. Filter by layer and type, then use the arrow keys and Enter to locate a result. Collapse Commerce before opening the impact panel to see four hits on the folded service node. Choose **Changes only** to isolate the new Invoice service. Select a dependent to reveal its path and inspect the relation types and IDs. Reopen an exported JSON report in the same demo with the same layer count to replay the path. The demo switches to a searchable text view when WebGL is unavailable.

![The sales dashboard depends on the payments table through billing](docs/images/payments-layers.png)

## Canvas styles and motion

Open the [payment flow workspace](http://localhost:5207/?view=explore&analysis=edit&lang=en&studio=1). Particles follow the four edges from Payments through Billing, Alerts and Events DB to Archive. Select an edge to set its width, pattern, color and particle speed. The particles pause when the system prefers reduced motion.

Choose standard, compact or detailed cards for one or more selected nodes. Change icons, colors and shapes, or switch the canvas theme between Jade, Ocean, Orchid and Sunset. Click a frame title to select its visible members or drag the title to move them. Create group and Manage group let you assign, detach and ungroup cards. Each node can belong to one canvas group. These presentation settings leave graph containment and analysis unchanged.

Workspace v1 files from 0.11 can be opened directly. Older readers ignore new fields and drop those settings on re-save. The offline editor opens the styled example. Use the regular editor link below for the default palette.

## Graph editor

Open the [editor](http://localhost:5207/?view=explore&analysis=edit&lang=en). Drag the port on the right of Payments onto Archive, enter an edge type, and apply. Switch to Shortest path to see the route drop from four hops to one. Return to Edit and press Ctrl+Z to undo or Ctrl+Shift+Z to redo. Add edge offers keyboard-accessible endpoint selectors. Press / to find any node.

New graph starts with one node. Save graph downloads the full current v2 graph, including imported attributes, groups and translated labels. Simple edge lists retain only fields selected at import. Creating or importing another graph clears history.

Shift-click cards or turn on Box select and drag across blank space. Move, style or delete a selection as one undoable edit. Ctrl+A selects visible cards. Right-click a node or an edge for contextual actions. Drag on the minimap to navigate a zoomed view.

Choose **Workspace → Download workspace** to keep manual positions and styles alongside the complete graph. Use **Open workspace** to restore it. The demo accepts workspaces up to 4 MiB with graph data up to 2 MiB. Undo history, zoom and selections stay in the current session. [Workspace API](docs/headless.md#save-and-reopen-a-workspace)

Autosave is off by default. Enabling it stores one local draft including all graph attributes. Others using the browser may be able to access it. After reloading, restore the draft from Workspace and enable autosave again if needed. Deleting the draft removes the local copy only. Download a workspace if storage is blocked or full.

The canvas displays up to 18 nodes and 50 edges. Search the full graph and use the sidebar to select incident edges outside this view. The saved graph must fit the [import limits](docs/data.md), including the 2 MiB limit after conversion from an edge list. Failed edits leave the current graph and undo history intact. See the [headless editing API](docs/headless.md#edit-a-graph).

## Graph analysis

Run `pnpm build:analysis` to create separate, self-contained offline HTML pages for analysis and editing under `artifacts`. With the development server running, open [shortest paths](http://localhost:5207/?view=explore&analysis=path&lang=en), [impact](http://localhost:5207/?view=explore&analysis=impact&lang=en) or [cycles](http://localhost:5207/?view=explore&analysis=cycles&lang=en). The three tools share the imported graph and query its unfolded data.

- **Shortest paths** count edges. Search for source and target by name or ID, or click a node to change the target. The sample follows four edges from Payments to Archive through Billing, Alerts and Events DB.
- **Impact** follows incoming or outgoing edges. Select any hit to inspect original relation IDs. Reachability alone does not establish operational impact.
- **Cycles** lists cyclic strongly connected components, with one directed witness per component. This includes singleton self-loops.

The canvas shows up to 60 nodes and 800 edges. Larger results show the selected path or the edge table. Download a PNG of the current canvas or export a printable HTML report, an analysis JSON file with query and evidence, or a reimportable v2 evidence graph. Reports include IDs and names in the current language and omit attributes and groups. See the [headless API](docs/headless.md#shortest-paths-and-cycles).

## Explore your own graph

Open the [local explorer](http://localhost:5207/?view=explore&lang=en), choose **Import JSON** and paste a [node and edge list or a v2 graph](docs/data.md#local-json-import). Choose **Map fields** to preview custom columns before importing. Press `/` to pick any node, follow incoming or outgoing edges, and compare the graph with the edge table. Files stay in the browser. The download keeps IDs and displayed labels, so check both before sharing.

Use [`extractNeighborhood`](docs/headless.md#neighborhoods) in your own app to produce the same graph without the demo or WebGL.

## Integration examples

- [React service viewer](examples/impact/README.md) lets users change the root, inspect direct and indirect impact and replay a path. Run `pnpm build`, then `pnpm --filter dtjoy-graph-example-impact dev`.
- [Node revision check](examples/headless/README.md) detects changed evidence even when the number of hits stays the same. After building, run `pnpm --filter dtjoy-graph-example-headless demo`.
- [10,000-node demo](http://localhost:5207/?lang=en&stress=8333&worker=1&layout=force) measures renaming, local insertion and mapping updates. With a Playwright browser installed, run `pnpm bench:10k` to record five runs and their medians.
- [Continuous updates](http://localhost:5207/?lang=en&stress=8333&worker=1&layout=force&bench=stream) runs [`updateNodeLabels`](docs/api.md#live-name-updates) once per frame, adds a chain of 16 tables and queries 100 roots with [`createNeighborhoodIndex`](docs/headless.md#neighborhoods). Use `pnpm bench:stream` to verify old coordinates and query results.
- [WebGL animation check](scripts/check-motion.mjs) runs with `pnpm check:motion`. It verifies positions, edge progress and interrupted playback on a 10,000-node graph. Install Playwright Chromium or set `PLAYWRIGHT_CHANNEL=msedge` to use Edge.

## Features

- **Keep the graph interactive during updates.** Pass [`{ cooperative: true, view: snapshot }`](docs/api.md#cooperative-updates-and-cancellation) to `setData` to yield between stages and restore a view for just that submission. Call `cancelLayout()` to keep the current graph. The live demo shows per-stage timings. Compare with `pnpm bench:stream --sync`.
- **Keep positions across updates.** Label edits reuse the layout. Eligible force layouts can insert small batches near existing nodes. Inspect [`layoutInfo.strategy`](docs/api.md#keeping-positions-across-updates) to see what ran.
- **Arrange layers and groups.** Grid, concentric, tree, force and directed hierarchy layouts, nested group folding, pinned positions and side-by-side views.
- **Trace dependencies.** Use `traceImpact` to compute shortest distances and `impactPath` to inspect one supporting route.
- **Aligned layers.** Correspondence blocks (one-to-one, one-to-many, many-to-one, many-to-many) are aligned vertically. The layout is deterministic.
- **Hero and supporting layers.** One layer fills the view; the others shrink and dim. Switch the hero, follow the selection, or blend continuously with per-layer weights.
- **Hidden layers with bridges.** Hide a middle layer and the layers it separated get dashed lines through it: metrics connect straight to the tables they land on.
- **Containment.** Nodes contain children (tables contain fields). Children are folded by default and their relations roll up to the parent with summed weights; double-click to expand.
- **Path replay** (plugin). A question walks through the ontology and down into the tables, step by step.
- **Version comparison** (plugin). Semantic diff of two versions with [kgdiff](https://github.com/iiwish/kgdiff): added, removed, renamed, merged, re-mapped. Replayable.
- **Mapping audit** (plugin). Which ontology relations cannot be walked through foreign keys, which foreign keys the ontology does not account for, which nodes have no mapping: gaps marked on the map and listed in a panel.
- **React components.** `<StrataCanvas>`, hooks and panels (layer list, hero slider, path list, diff panel, audit panel).
- **Per-instance language and theme.** English and Simplified Chinese; every theme colour can be overridden.
- **Headless entry.** Validation, layout and bridge computation without three.js, for Node or Workers.
- **View state by id.** `strata.view` / `setView()` round-trip through JSON, URLs included.

## Install

Local alpha. This package has not been published to npm. Run these commands in the source directory.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm pack
```

Copy the generated tarball to the root of your application, then run the following command.

```sh
npm install ./dtjoy-graph-0.25.0-alpha.0.tgz three
```

Install `react react-dom` for React. Only the diff entries require the `@kgdiff/*` peers.

## Quick start

The host element needs a size; the canvas fills it.

```ts
import { Strata, type StrataData } from 'dtjoy-graph'

const data: StrataData = {
  version: 2,
  layers: [
    { id: 'onto', name: 'Ontology' },
    { id: 'table', name: 'Tables' },
  ],
  nodes: [
    { id: 'onto:company', layer: 'onto', label: 'Company' },
    { id: 'onto:person', layer: 'onto', label: 'Person' },
    { id: 'tbl:company', layer: 'table', label: 'company', type: 'table' },
    { id: 'tbl:person', layer: 'table', label: 'person', type: 'table' },
  ],
  relations: [
    { source: 'onto:person', target: 'onto:company', type: 'works-for' },
    { source: 'tbl:person', target: 'tbl:company', type: 'fk' },
    { source: 'onto:company', target: 'tbl:company', type: 'maps-to' },
    { source: 'onto:person', target: 'tbl:person', type: 'maps-to' },
  ],
}

const strata = new Strata(document.getElementById('graph')!, { hero: 'onto' })
const issues = strata.setData(data) // problems found in the data; [] when clean
// later: strata.dispose()
```

With React (`npm install react react-dom` as well):

```tsx
import { LayerList, StrataCanvas } from 'dtjoy-graph/react'
import 'dtjoy-graph/react/styles.css'

export function Graph() {
  return (
    <StrataCanvas data={data} options={{ hero: 'onto' }} style={{ height: 600 }}>
      <aside className="kgs-panel" style={{ position: 'absolute', left: 16, top: 16, width: 200, padding: 8 }}>
        <LayerList />
      </aside>
    </StrataCanvas>
  )
}
```

## Headless impact analysis

```ts
import { createImpactReport, impactPath, readImpactReport } from 'dtjoy-graph/headless'

const report = createImpactReport(data, {
  root: 'tbl:company',
  types: ['maps-to', 'works-for'],
  direction: 'incoming',
}, 'example-v1', 'onto:person')
const json = JSON.stringify(report)
const restored = readImpactReport(JSON.parse(json), data, 'example-v1')
console.log(impactPath(restored.result, 'onto:person'))
// ['tbl:company', 'onto:company', 'onto:person']
```

Reuse `data` from the quick start. Starting at the company table, the query reaches the company and then the person who works there. Import checks the revision and recomputes the evidence. Review the node and relation IDs before sharing a report.

Use `compareImpact` to compare complete paths, `groupImpact` to count hits by group and [`impactBadgesPlugin`](docs/api.md#hit-counts-on-folded-nodes) to label folded nodes on the canvas.

## Add what you need

**Path replay** (`dtjoy-graph/path`, nothing extra to install):

```ts
import { pathPlugin } from 'dtjoy-graph/path'

const path = strata.use(pathPlugin())
path.play(['onto:person', 'onto:company', 'tbl:company'])
path.on('step', ({ ids, reached }) => console.log(`${reached}/${ids.length}`))
```

**Version comparison** (`dtjoy-graph/diff`, also `npm install @kgdiff/core @kgdiff/scene @kgdiff/compute`; adds three WebAssembly files, about 1.9 MB):

```ts
import { diffPlugin } from 'dtjoy-graph/diff'

const diff = strata.use(diffPlugin())
const result = await diff.show(before, after) // null if superseded
diff.play(true)
diff.exit()
```

Vite 8, webpack 5 and Next.js 16 need no configuration. Vite 6 (dev server), Rollup, esbuild and Parcel 2 need a few lines each; see [Bundlers](docs/getting-started.md#bundlers).

**Mapping audit** (`dtjoy-graph/audit`, nothing extra to install): which ontology relations cannot be walked through foreign keys, which foreign keys nothing accounts for, which nodes have no mapping, drawn on the map.

```ts
import { auditPlugin } from 'dtjoy-graph/audit'

const audit = strata.use(auditPlugin())
const result = audit.show() // also as plain JSON: auditMappings in dtjoy-graph/headless
audit.select({ kind: 'relation', id: result!.relations[0].id })
```

**Headless** (`dtjoy-graph/headless`, no three.js needed at runtime):

```ts
import { validate, resolve, layoutStrata } from 'dtjoy-graph/headless'

const issues = validate(data)
const layout = layoutStrata(resolve(data).resolved) // positions, blocks, mapping classes
```

## Data contract at a glance

Four flat lists: `layers` (top to bottom), `nodes`, `relations`, optional `groupings`.

- A relation between two nodes of the same layer stays in that layer; between layers it is a mapping. There is one relation type.
- `parent` means "contained in" (a field in a table). Relations on folded children roll up to the parent, weights summed.
- `weight` and `primary` on mappings decide which mapping aligns a block.
- `type` says what a node is; the `nodeStyles` option decides its shape.
- `setData` and `validate` return issues with stable codes (`duplicate-node`, `dangling-relation`, …) instead of throwing.

Full reference: [docs/data.md](docs/data.md).

## Documentation

| Page | Contents |
|---|---|
| [Getting started](docs/getting-started.md) | Install, minimal page, sizing, cleanup, common problems |
| [Data contract](docs/data.md) | Layers, nodes, relations, groupings, containment, all validation codes |
| [API](docs/api.md) | `Strata` members, options, view state, events, camera shots |
| [Plugins](docs/plugins.md) | Path replay, version comparison, mapping audit, writing your own plugin |
| [React](docs/react.md) | `<StrataCanvas>`, hooks, panels, CSS variables, SSR |
| [Theming and languages](docs/theming-and-i18n.md) | `locale`, `setLocale`, registering a language, `setTheme`, every theme field |
| [Headless](docs/headless.md) | Validation, layout, mapping audit and bridges without rendering |
| [Design](docs/design.md) | The rules behind alignment, composition and visuals |
| [Examples](examples) | Runnable vanilla, React, diff and custom-plugin examples |

## Entry points

| Import | Contents | Needs |
|---|---|---|
| `dtjoy-graph` | `Strata`, plugin contract, everything in `headless` | `three` |
| `dtjoy-graph/path` | `pathPlugin()` | `three` |
| `dtjoy-graph/diff` | `diffPlugin()`, kgdiff adapter | `three`, `@kgdiff/*` |
| `dtjoy-graph/audit` | `auditPlugin()` | `three` |
| `dtjoy-graph/headless` | validate, normalize, layout, mapping audit, proportions, bridges, types | — |
| `dtjoy-graph/internals` | model, styler, renderer types for take-over plugins (**not covered by semver**) | `three` |
| `dtjoy-graph/react` | `<StrataCanvas>`, hooks, panels | `three`, `react` |
| `dtjoy-graph/vue/workspace` | Vue SVG and Canvas 2D. Import `dtjoy-graph/vue/workspace.css` once | `vue` |
| `dtjoy-graph/workspace-worker` | Dedicated module worker for 2D layout | None |
| `dtjoy-graph/vue` | Vue 3 `<StrataCanvas>`, events and slots | `three`, `vue` |
| `dtjoy-graph/react/workspace` | Canvas `<WorkspaceOverview>` and SVG `<WorkspaceCanvas>` | `react` |
| `dtjoy-graph/react/workspace.css` | Required SVG workspace styles | — |
| `dtjoy-graph/react/path` | `<PathList>` | `three`, `react` |
| `dtjoy-graph/react/diff` | `<DiffPanel>` | `three`, `react`, `@kgdiff/*` |
| `dtjoy-graph/react/audit` | `<AuditPanel>` | `three`, `react` |
| `dtjoy-graph/react/styles.css` | optional panel styles | — |

## Support and contributions

3D rendering requires WebGL. Use the React or Vue fallback, a headless result list or the SVG workspace when unavailable. See [Contributing](CONTRIBUTING.md) and the [Changelog](CHANGELOG.md).

## Origin and license

Derived from [iiwish/kgstrata](https://github.com/iiwish/kgstrata) · [MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
