# React SVG workspace and history

Both frameworks expose one output port per card by default when editing with `onConnect`. Define `ports.inputs` and `ports.outputs` on nodes to choose named endpoints. Spread the optional third callback argument into the new relation to save those choices. Use `view.nodeStyles` to bind [business card fields](./guide/business-cards.md). See [named ports, reconnection and node renderers](./guide/ports.md). Use `connectionRules` to disallow parallel edges or cycles, set degree limits, or supply an ordered list of synchronous checks. The canvas previews invalid links and calls `onConnectRejected(issue)` on a rejected attempt. The host still owns all graph updates. See the [connection guide](./guide/connections.md).

[简体中文](workspace.zh-CN.md) · [Example](../examples/workspace) · [File format](headless.md)

Use React 18 or 19. The SVG entry supports SSR and loads no WebGL, Three.js, Vue or diff code. Three.js is still a package-level peer. For 3D, see [React](react.md) and [Vue](vue.md).

See the [installation guide](./guide/installation.md) for dependencies and stylesheet imports.

## Large graphs

Use [WorkspaceOverview](http://localhost:5207/?view=components&panel=scale) for full-graph navigation and WorkspaceCanvas for detailed SVG editing. The server renders a container and controls. Painting starts on client mount. Without Canvas 2D the component shows counts and up to six selectable nodes. The host can use searchNodes to access the full graph.


```tsx
import { useState } from 'react'
import { WorkspaceOverview } from 'dtjoy-graph/react/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Network({ data }: { data: StrataData }) {
  const [id, select] = useState<string>()
  const [focus, setFocus] = useState<{ id: string, seq: number }>()
  return <>
    <button disabled={id === undefined} onClick={() => {
      if (id !== undefined) setFocus(f => ({ id, seq: (f?.seq ?? 0) + 1 }))
    }}>Focus</button>
    <WorkspaceOverview data={data} style={{ height: 560 }}
      layout={{ mode: 'layered', direction: 'LR' }}
      selectedId={id} onSelect={select}
      focusId={focus?.id} focusKey={focus?.seq}
      onMetrics={({ drawMs, visibleNodes }) => console.log(drawMs, visibleNodes)} />
  </>
}
```

Validate external data before passing it to the canvas. Replace changed data and maps. Supplied positions override layout coordinates. A complete map skips automatic placement. The selectedId and onSelect props control highlighting. To recenter and zoom, change focusId or increment focusKey for the same target. showEdges, showLabels and light default to true. Labels become more detailed on zoom. Set layerColors in layer order and locale to en or zh-CN.

Pan by dragging or using the arrow keys. Zoom with the wheel, pinch or + and -. Home or 0 fits the graph. Enter selects the node nearest the viewport center. For local editing, use createNeighborhoodIndex and constrain both nodes and edges. Clearly indicate truncation in dense subgraphs.

### Layout and customization

Each workspace entry exports `workspaceTokens('ocean', true, { accent: '#02669c' })`. Pass the result to tokens and use the same light setting on both components. The default, ocean, sunset and orchid palettes each support light and dark mode. Store custom palette overrides and the light preference in the host. The workspace file preserves the standard theme name only.

In a Vite app, use a dedicated 2D worker and supply the resulting positions to the overview. Only the most recent request can finish. Older requests reject with AbortError. Worker failures cause main-thread fallback. Input validation and compact indexing happen on the caller's thread.

```ts
import LayoutWorker from 'dtjoy-graph/workspace-worker?worker&inline'
import { createWorkspaceLayoutRunner, createWorkspacePatchStore, type StrataData } from 'dtjoy-graph/headless'

export async function initialLayout(data: StrataData) {
  const runner = createWorkspaceLayoutRunner({ createWorker: () => new LayoutWorker() })
  try { return await runner.run(data, { mode: 'layered' }) }
  finally { runner.dispose() }
}

export function updates(data: StrataData) {
  const store = createWorkspacePatchStore(data)
  return (id: string, label: string, expectedRevision: number) =>
    store.apply({ type: 'updateNode', id, changes: { label } }, expectedRevision)
}
```

Each store starts at revision zero. Pass the revision that the caller read. Use the returned data for rendering and retain the returned revision for the next batch. The store rejects stale edits. Attribute updates replace the whole attrs object, so merge fields explicitly when needed. Structural edits validate the whole graph. Run `pnpm bench:patch` for both cases.

- Import `layoutWorkspace` from the main or headless entry. Pass a graph and optional mode (layered by default, radial, grid, tree or force), direction (LR, TB, RL or BT), root (tree, radial or force) and center spacing gapX and gapY. Defaults are 232 and 120 with lower bounds of 166 and 86. The result is a new Map in input node order. Pass a `previous` map to preserve the positions of matching IDs and place additions around them.
- Layered layout condenses strongly connected components, radial uses undirected hops, and grid provides quick placement. Long chains can produce very wide layouts. SVG editing ignores manual coordinates beyond 100,000 in absolute value. Computation runs on the calling thread. You can precompute positions in a worker.
- WorkspaceCanvas accepts layout for automatic positions. Without that prop the original compact placement is retained. Its tokens support trusted CSS colors for background, grid, card, border, text, muted, accent, active, edge and layerColors.
- renderBadge shares the renderNode props and paints from the card’s top right corner. renderEdgeLabel paints from the label center and receives relation, id, label, width, height, selected, near, small and style. Return null to hide the label. Rendering functions live in the host application.

### Measurements

onMetrics reports visibleNodes, drawnEdges, zoom (CSS pixels per layout unit), layoutMs and drawMs. Scene preparation includes computing missing positions and indexing edges. That value is reused on pan. Draw time covers CPU drawing commands and excludes GPU presentation, document loading and input generation.

After pnpm build and pnpm build:workspace, run `pnpm bench:overview --browser chromium --runs 5` with Playwright installed. Set PLAYWRIGHT_CHANNEL to msedge to use Edge. Firefox and WebKit are also supported. Reports in artifacts include raw readings and medians for separate pages. Only the domain example supplies fixed coordinates. workerWallMs includes input preparation, startup, computation and communication. sceneMs covers main-thread preparation after positioning. Results depend on hardware and graph structure.

## Embed a graph

```tsx
import { useState } from 'react'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import type { StrataData } from 'dtjoy-graph/headless'

export function Topology({ data }: { data: StrataData }) {
  const [ids, select] = useState<string[]>([])
  return <WorkspaceCanvas
    data={data} locale="en" light style={{ height: 480 }}
    selectedIds={ids} onSelect={select}
    renderNode={({ name, width, selected }) => (
      <text textAnchor="middle" y={4} fontSize={width < 120 ? 11 : 13}
        fill={selected ? '#006752' : '#183955'}>
        {Array.from(name).slice(0, 6).join('')}
      </text>
    )}
  />
}
```

Import the CSS once and size the parent. For a height below 320px also override minHeight. Use a distinct identifierPrefix per React root when server rendering multiple roots, matching it on hydration.

For direct Node SSR without a CSS loader, move `import 'dtjoy-graph/react/workspace.css'` to the browser entry. Only import the component and types on the server. Plain Node throws `ERR_UNKNOWN_FILE_EXTENSION` when it encounters a CSS import.

| Prop | Behavior |
| --- | --- |
| data | Valid v2 graph. Empty graphs and inputs above 60 nodes or 200 relations render a status message. The automatic layout uses a grid above 18 nodes or 50 relations. Pass a bounded neighborhood for large graphs. |
| view | Optional WorkspaceView. Replace changed maps and objects. The host controls positions when provided. Otherwise dragging updates internal positions. |
| readOnly | Defaults to true. Selection, zoom and pan are available. Editing enables node and frame dragging and layout reset. |
| selectedIds, edgeId | Either prop controls selection. The edge takes precedence. Use onSelect(ids) and onEdge(id) and clear the opposite selection when switching. |
| lockedIds | Position locks by node ID. Overrides `view.lockedIds`. Locked nodes remain selectable and connectable, and can serve as explicit alignment anchors. |
| collapsedIds, onCollapsedChange(ids) | Control branches defined by parent IDs. Parents display the number of descendants. Apply the requested array to update the visible graph. |
| onPositions(updates) | All input positions on drop. Auto layout sends locked and folded positions or null if there are none. With all visible nodes locked it just fits the view. Preserve coordinates outside the input graph. |
| onConnect(from, to, ports?) | Enables connection ports in edit mode. The host validates and applies changes. |
| onMenu(x, y, hit) | Viewport coordinates on right click or long press. Apply permission checks to host menu actions too. |
| renderNode | SVG children centered on the card, without pointer events. Receives node, name, layerName, width, height, small, selected, style, color, readOnly, locked and collapsed. |
| renderNodeActions | [HTML controls](./guide/node-actions.md) beside the single selected node. Receives the same props. Alt+Enter focuses a control and Escape returns to the node. |
| light, locale | Defaults to dark and en. Also supports zh-CN. Set themes, flow and frames through the view. Reduced motion takes priority. |

## Topology editing

Use a local graph of up to 60 nodes and 200 relations. Shift-click to select multiple cards. Align two or more cards, or distribute at least three. Arrow keys move the selection by one world unit while the canvas has focus. Hold Shift to move ten units.

~~~tsx
import { useRef } from 'react'
import { WorkspaceCanvas, type WorkspaceCanvasHandle } from 'dtjoy-graph/react/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Topology({ data }: { data: StrataData }) {
  const tools = useRef<WorkspaceCanvasHandle>(null)
  return <>
    <button onClick={() => tools.current?.align('middle')}>Align</button>
    <button onClick={() => tools.current?.align('distributeX')}>Distribute</button>
    <button onClick={() => tools.current?.resolveOverlaps()}>Separate cards</button>
    <button onClick={() => tools.current?.fit()}>Fit</button>
    <WorkspaceCanvas data={data} handleRef={tools} style={{ height: 520 }}
      readOnly={false} routing="orthogonal" snap snapThreshold={6} />
  </>
}
~~~

- The explicit `routing` prop takes precedence over `view.routing`. The default is `curve`. Orthogonal routes avoid card bounds where possible. Set `routing="smart"` for rounded routes around named ports and call `getRoutingReport()` through `handleRef` to inspect blocked edges. Overlapping cards can block all exits. A fallback path then carries `data-blocked="true"`. Edge crossings and label overlap remain possible.
- Snapping is opt-in. The threshold is measured in screen pixels and defaults to 6. Hold Alt during a drag to bypass it. Guides are transient.
- `handleRef.current?.focusNode(id, { duration: 360 })` centers a visible node over 360 ms. The default and reduced-motion behavior is immediate. A hidden or absent ID returns `false`.
- `handleRef` exposes `align(command, anchorId?: string)`, `nudge(dx, dy)`, `resolveOverlaps(options?)`, `getPositions()` and `fit()`. The first two return `false` when no change can be made. With a controlled view, merge the visible positions from `onPositions` into a new map. On reset, remove only visible entries.
- Alignment uses the selection bounds by default. Call `tools.current?.align('top', 'pay')` to keep `pay` in place and align the other selected cards to its top edge, even when their heights differ. Alignment returns `false` if the specified anchor is hidden or unselected. Distribution ignores `anchorId` and keeps both endpoints fixed.
- Save the routing choice in the view. Older files omit the property and retain curved edges. Older readers may drop the new field on save.

### Separate overlapping cards

The button above checks all visible cards. To preview a selection, use `tools.current?.resolveOverlaps({ ids: selectedIds, preview: true })`. Pass `ids: []` to count overlaps without moving any cards. Both the canvas locks and any extra `lockedIds` stay in effect. The default `gap` is 12 canvas units.

Preview and read-only calls only return a [placement plan](headless.md#resolve-overlapping-cards). To apply, call again without `preview`. A move emits one `onPositions` callback for all visible cards. If a proposed coordinate falls outside ±100,000, the editable canvas throws `RangeError` before committing.

### Templates and selection copies

~~~ts
import { copyWorkspaceSelection, createGraphEditor, workspaceNodeTemplates } from 'dtjoy-graph/headless'

const templates = workspaceNodeTemplates('zh-CN')
const editor = createGraphEditor(data)
const plan = copyWorkspaceSelection(data, view, selectedIds)
const next = { data: editor.apply(plan.edits), view: plan.view }
~~~

Each template has editable defaults for type, label, style and attributes. Supply a unique ID and a layer from your graph. Pass current positions for a placed copy, including those from `getPositions()` for auto-arranged cards. Copies keep internal edges and complete frames, and detach from external parents. Commit the graph and view together only after the edit batch succeeds. The node library and application-wide shortcuts belong to the [demo editor](../demo/src/EditSpace.tsx).

## History and saving

```ts
import {
  createGraphWorkspace, createWorkspaceHistory, WorkspaceHistoryError,
  type GraphWorkspace, type StrataData,
} from 'dtjoy-graph/headless'

export function session(data: StrataData, mayEdit: () => boolean) {
  const h = createWorkspaceHistory(createGraphWorkspace(data), {
    historyLimit: 10, canChange: () => mayEdit(),
  })
  async function save(write: (file: GraphWorkspace) => Promise<void>) {
    const rev = h.revision
    await write(h.snapshot())
    try {
      h.markSaved(rev)
      return true
    } catch (e) {
      if (e instanceof WorkspaceHistoryError && e.code === 'stale') return false
      throw e
    }
  }
  return { h, save }
}
```

Edit a detached copy from h.snapshot(). Pass the original revision to h.commit(next, revision), h.undo(revision) and h.redo(revision). They return a monotonically increasing revision. Identical serialized content or an empty stack leaves it unchanged. An optional synchronous canChange policy must return true on every transition, including undo and redo.

A WorkspaceHistoryError has code stale, denied or busy for an outdated revision, policy rejection or reentrant call. Invalid files throw TypeError. Rejections leave history intact. Dirty tracks serialized content against the last acknowledged snapshot, including array and property order.

## Production checks

1. Test real subgraphs on target devices, including keyboard, touch and reduced motion. The example uses simulated data. For telemetry, update overlays independently from complete workspace snapshots. Keep the default history of 20 only if it suits the memory budget. Zero disables undo.
2. Enforce user and tenant access, data validation and write preconditions on the server. Read-only mode and history protect in-page interactions. A revision belongs to a single history instance. Serialize writes or explicitly handle server version conflicts across tabs and clients.
3. A false return from save means a prior write may have reached the server while local edits continued. Reconcile against the server before retrying. Use a new history and key when switching documents.
4. The workspace stores all graph attributes. Review them before sharing. Host renderers and incident overlays stay in the app. Keep the license and notices with distributions.
