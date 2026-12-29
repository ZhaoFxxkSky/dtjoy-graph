# Vue 3 workspace

Both frameworks expose one output port per card by default when editing with `onConnect`. Define `ports.inputs` and `ports.outputs` on nodes to choose named endpoints. Spread the optional third callback argument into the new relation to save those choices. See [named ports, reconnection and node renderers](./guide/ports.md). Use `connectionRules` to disallow parallel edges or cycles, set degree limits, or supply an ordered list of synchronous checks. The canvas previews invalid links and calls `onConnectRejected(issue)` on a rejected attempt. The host still owns all graph updates. See the [connection guide](./guide/connections.md).

Import the native Vue 3.5 components from `dtjoy-graph/vue/workspace` and load `dtjoy-graph/vue/workspace.css` once. Both components work without React or WebGL. [中文](./vue-workspace.zh-CN.md)

- `WorkspaceOverview` draws a Canvas 2D overview for navigating a large graph.
- `WorkspaceCanvas` renders an editable SVG for up to 60 nodes and 200 relations. Use `extractNeighborhood` to show a smaller part of a larger graph.

Try the [edge controls](/playground.md?panel=edge) or [frame controls](/playground.md?panel=frames) in the Chinese playground. Choose **导出源码** and **Vue 3** to download an `App.vue` with your settings. The [canvas design guide](/guide/canvas-design.md) walks through the controls.

## Explore a graph and edit one neighborhood

Paste this component into a Vue project with the package installed. The overview sets the center of the neighborhood. The lower canvas has its own selection. Drag the **Payment processing** title to move both members, then click **Orders** in the overview. Only one member is within one hop of Orders, so the frame shows `1/2`. Return to **Payments** to see the ledger in its saved position.

```vue
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import {
  extractNeighborhood, type StrataData, type WorkspaceEdgeStyle, type WorkspaceFrame,
  type WorkspaceNodeStyle, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import {
  WorkspaceCanvas, WorkspaceOverview, workspaceTokens, type WorkspaceCanvasHandle,
} from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

const data = shallowRef<StrataData>({
  version: 2,
  layers: [{ id: 'api', name: 'Services' }, { id: 'db', name: 'Storage' }],
  nodes: [
    { id: 'order', label: 'Orders', layer: 'api' },
    { id: 'pay', label: 'Payments', layer: 'api' },
    { id: 'ledger', label: 'Ledger', layer: 'db' },
  ],
  relations: [
    { id: 'charge', source: 'order', target: 'pay', label: 'Charge' },
    { id: 'record', source: 'pay', target: 'ledger', label: 'Write' },
  ],
})
const root = ref('pay')
const ids = ref([root.value])
const edgeId = ref<string>()
const canvas = shallowRef<WorkspaceCanvasHandle>()
const focus = ref<string>()
const key = ref(0)
const tokens = workspaceTokens('ocean', true)
const local = computed(() => extractNeighborhood(data.value, {
  root: root.value, direction: 'both', maxHops: 1, maxNodes: 12,
}).data)
const positions = shallowRef(new Map<string, WorkspacePosition>())
const nodeStyles = new Map<string, WorkspaceNodeStyle>([
  ['order', { shape: 'rect', template: 'compact' }],
  ['pay', { shape: 'pill', color: '#087c73', icon: 'service', template: 'detail' }],
  ['ledger', { shape: 'round', color: '#7652b4', icon: 'database', template: 'card' }],
])
const edgeStyles = new Map<string, WorkspaceEdgeStyle>([
  ['charge', { color: '#087c73', width: 3, flow: 'normal' }],
  ['record', { color: '#7652b4', pattern: 'dashed', width: 2.5, flow: 'slow' }],
])
const frames = new Map<string, WorkspaceFrame>([
  ['payment', { title: 'Payment processing', color: '#087c73', members: ['pay', 'ledger'] }],
])

function selectNodes(next: string[]) {
  ids.value = next
  edgeId.value = undefined
}
function openNode(id: string) {
  root.value = id
  selectNodes([id])
}
function locate() {
  focus.value = root.value
  key.value++
}
function save(points: Map<string, WorkspacePosition> | null) {
  const next = new Map(positions.value)
  local.value.nodes.forEach(node => next.delete(node.id))
  points?.forEach((p, id) => next.set(id, p))
  positions.value = next
}
</script>

<template>
  <button type="button" @click="locate">Locate {{ root }}</button>
  <WorkspaceOverview :data="data" :tokens="tokens"
    :selected-id="root" :focus-id="focus" :focus-key="key"
    style="height: 360px" @select="openNode" />
  <button type="button" :disabled="ids.length < 2" @click="canvas?.align('top')">Align tops</button>
  <button type="button" :disabled="!ids.length" @click="canvas?.resolveOverlaps({ ids })">Separate selected cards</button>
  <button type="button" @click="canvas?.zoom(1 / 1.5)">Zoom out</button>
  <button type="button" @click="canvas?.zoom(1.5)">Zoom in</button>
  <button type="button" @click="canvas?.focusNode(root)">Center current node</button>
  <button type="button" @click="canvas?.fit()">Fit canvas</button>
  <WorkspaceCanvas ref="canvas" minimap hide-controls :data="local" :positions="positions" :tokens="tokens"
    :node-styles="nodeStyles" :edge-styles="edgeStyles" :frames="frames"
    routing="orthogonal" snap :snap-threshold="6" :read-only="false"
    :selected-ids="ids" :edge-id="edgeId" style="height: 360px"
    @selection-change="selectNodes" @edge="edgeId = $event" @positions="save" />
</template>
```

## Data, appearance and navigation

Both components require `data: StrataData`. Replace the graph or the relevant map when updating it. Use `shallowRef` for large graphs. The `layout` prop accepts `layered`, `grid`, `radial`, `tree` or `force` as its mode. Set `layout.previous` to the last position map to preserve existing centers during layout. Entries in `positions` override automatic layout by node ID.

English and a light background are the defaults. Set `locale="zh-CN"` for Chinese and `:light="false"` for dark mode. Pass partial `tokens` or use `workspaceTokens(theme, light, overrides)` to make an instance-specific palette. Themes include `default`, `ocean`, `sunset` and `orchid`.

The overview emits `@select(id)`. Set `focusId` to center a node and increment `focusKey` to locate it again. Drag to pan or pinch to zoom. With the canvas focused, use the arrow keys to pan, + and − to zoom, Home to fit the graph and Enter to select the node closest to the center.

The overview emits `@metrics` with `layoutMs`, `drawMs`, `visibleNodes`, `drawnEdges` and `zoom`. Drawing time measures CPU submission. The browser requests its 2D context after mount. Server rendering produces the container and controls.

## Minimap and custom controls

Set `minimap` on `WorkspaceCanvas` to show the cards, selection and viewport of the current neighborhood. Click a miniature node to center its card or click empty space to center the view at that point. Drag the viewport to pan. Setting `:show-edges="false"` hides connections on both views.

The minimap sits in the bottom right and moves to the top right when the canvas container is 580px wide or narrower. Its viewport rectangle tracks the visible area when the container resizes.

`minimap` and `hideControls` are independent and both default to `false`. The example uses `hide-controls` to replace the built-in toolbar with the buttons above the canvas. Remove this attribute to restore the toolbar. Navigation works in read-only mode too.

Press Tab to focus the minimap. These shortcuts apply while it has focus. With focus on a node, arrow keys still move or select cards.

| Key | Minimap action |
| --- | --- |
| Arrow keys | Pan by 20% of the visible width or height. |
| Shift + arrow keys | Pan by 60% instead. |
| `+` or `=` | Zoom in by a factor of 1.5. |
| `-` | Zoom out to two thirds of the current scale. |
| Home or `0` | Fit the current neighborhood. |
| Escape | Stop dragging the viewport at its current position. |

After mount, call the navigation methods on the `WorkspaceCanvasHandle` template ref. These methods preserve DOM focus, selection and node coordinates. They do not emit `@select`, `@selection-change` or `@positions`.

- `zoom(factor: number): void` multiplies the scale around the current viewport center. The fitted view is 100% and the range is 25% to 1000%. Empty graphs, nonpositive factors and nonfinite factors have no effect.
- `focusNode(id, { duration: 360 })` centers a node over 360 ms, adjusting zoom to keep its card in view. Omit the options for immediate centering. Reduced motion also skips the animation. It returns `true` on success. A hidden or absent ID returns `false` and leaves the view unchanged. After changing the neighborhood, call `await nextTick()` before targeting a newly rendered node.
- `fit(): void` cancels the active gesture and fits the current layout while preserving manual positions. In this example, call `save(null)` to clear the neighborhood's manual coordinates.

## Cards and slots

Pass a `ReadonlyMap<string, WorkspaceNodeStyle>` through `:node-styles`. Each key identifies an original node. Each style field is optional.

| Field | Values |
| --- | --- |
| `shape` | `rect`, `round` (default) or `pill` |
| `color` | A six-digit hex color such as `#087c73`. This overrides the layer color. |
| `icon` | `auto`, `app`, `service`, `database`, `people`, `chart` or `cloud`. Omit for a color bar. Explicit `auto` uses the node type, maps `table` to `database` and falls back to `service`. |
| `template` | `card` shows the name and layer, `compact` only the name, `detail` adds the node ID and [`business`](./guide/business-cards.md) reads a status and metric from the node attributes. |

All templates share a **146 × 60** box. The `#node` slot replaces the built-in icon and text. Shape, color, selection and keyboard handling remain active. Place SVG elements relative to the card center. The slot receives `WorkspaceNodeRenderProps`, including the optional style, resolved color, selection state and dimensions.

Use `#badge` for SVG at the top right of the card and `#node-actions` for HTML controls on the single selected node. The slots share `locked`, `collapsed` and `readOnly`. Press Alt+Enter on the selected node to enter the [action group](./guide/node-actions.md), then Escape to return.

```vue
<template #node="{ node, name, layerName, color, style }">
  <circle cx="-54" cy="0" r="5" :fill="color" />
  <text x="-41" y="-3" font-size="14">{{ name }}</text>
  <text x="-41" y="15" font-size="11" :fill="color">
    {{ style?.template === 'detail' ? node.id : layerName }}
  </text>
</template>
```

## Edge appearance and motion

`edgeStyles?: ReadonlyMap<string, WorkspaceEdgeStyle>` uses the original relation ID as its key. For relations without an explicit ID, use `relationId(relation)` from `dtjoy-graph/headless`. Give parallel relations with the same type and endpoints distinct, stable IDs.

| Field | Behavior |
| --- | --- |
| `color` | A six-digit hex color. Omit to follow the theme and selection. |
| `pattern` | `solid` (default), `dashed` or `dotted` |
| `width` | 1 through 6, including fractions. Omit for selection-dependent width. |
| `flow` | Omit for automatic moving dashes on selected edges or edges touching selected nodes. Use `off` to disable motion. The `slow`, `normal` and `fast` presets move a particle from source to target in about 3.8, 2.3 and 1.2 seconds respectively. |

Server rendering produces static SVG. After mount, the canvas follows the system's reduced motion preference. Set `:show-labels="false"` to hide edge captions and secondary card text. Set `:show-edges="false"` to hide the edges and particles while keeping frames visible.

Routing defaults to `curve`. Set `routing="orthogonal"` to route around visible cards. Set `routing="smart"` for rounded routes around named ports and call `getRoutingReport()` on the template ref to inspect blocked edges. If space is tight, a path may intersect a card. Look for `.ec-edge[data-blocked="true"]` and move nearby cards farther apart.

## Frames and partial graphs

`frames?: ReadonlyMap<string, WorkspaceFrame>` maps a frame ID to a title, hex color and list of original node IDs. Frames group cards visually and leave graph groups and parent relationships unchanged.

- Only members in the supplied graph affect the bounds. The title shows the member count or a fraction such as `1/2` in a partial graph. A frame with no visible members is hidden.
- Click the title or focus it and press Enter or Space. The canvas emits `@selection-change` with the visible members. Without selection props the canvas selects them internally. In controlled single selection with `selectedId`, `@select` also reports the first visible member.
- Drag the title in edit mode to move the visible members together. On release, `@positions` supplies the full set of visible coordinates before the membership selection event. Read-only mode allows selection. Moving a card across a frame boundary leaves its membership unchanged.

Save the full graph and maps even when you show a neighborhood. A workspace requires nonblank frame IDs and titles, six-digit hex colors and at least one member per frame. Each node can belong to at most one frame. Continue from the example above to [save and reopen the workspace](./headless.md#save-and-reopen-a-workspace).

```ts
import { createGraphWorkspace, readGraphWorkspace } from 'dtjoy-graph/headless'

const file = createGraphWorkspace(data.value, {
  positions: positions.value, nodeStyles, edgeStyles, frames,
  theme: 'ocean', routing: 'orthogonal', canvas: { light: true, snap: true },
})
const { view } = readGraphWorkspace(JSON.parse(JSON.stringify(file)))
// Pass view.edgeStyles and view.frames to the canvas. Older files can omit both.
```

## Selection, editing and keyboard controls

The SVG canvas defaults to read-only. A node click emits `@select(id)` and a relation click emits `@edge(id)`. Any selection prop makes the host responsible for updating selection. `edgeId` takes precedence over `selectedIds`, which takes precedence over `selectedId`. Clear the old edge ID when switching back to nodes.

With `selectedIds`, use `@selection-change` to receive the updated list. Hold Shift, Ctrl or ⌘ while clicking or pressing Enter or Space to toggle members. Selecting an edge sends an empty node list before `@edge`.

Set `:read-only="false"` to move cards. The arrow keys move a card or selection by 10 layout units, or 40 with Shift. In read-only mode arrows select neighboring cards. Enable `snap` to align edges and centers while dragging. The default `snapThreshold` is 6 CSS pixels. Hold Alt to bypass snapping.

With controlled `positions`, replace overrides after `@positions`. Pass `:locked-ids="['pay']"` to keep a card stationary while allowing selection, connections and alignment to that card. Auto layout emits locked and folded positions, or `null` when neither is present. When all visible nodes are locked it only fits the view. Without controlled positions, the canvas manages its own overrides.

Use `v-model:collapsed-ids` to toggle branches defined by `parent`. Each parent shows its total descendant count. Position events include hidden nodes so edits survive a round trip.

The `WorkspaceCanvasHandle` template ref exposes these methods for working with coordinates.

| Method | Effect |
| --- | --- |
| `align(command, anchorId?: string)` | Align two or more selected cards with `left`, `center`, `right`, `top`, `middle` or `bottom`. Use `distributeX` or `distributeY` with at least three cards and enough space. A change emits one positions event and returns `true`. |
| `resolveOverlaps(options?)` | Separate overlapping cards. A move emits one `@positions` event with all visible coordinates. Preview and read-only calls only return a [placement plan](headless.md#resolve-overlapping-cards). |
| `getPositions()` | Copy visible coordinates into a new map, including automatic positions and a drag in progress. |

Alignment uses the selection bounds by default. In the example above, select `pay` and `ledger`, then call `canvas.value?.align('top', 'pay')`. The payment card stays in place and the ledger moves so their top edges match, even if their heights differ. Alignment returns `false` if the specified anchor is hidden or unselected. Distribution ignores `anchorId` and keeps both endpoints fixed.

To preview the selection button's effect in a Vue script, call `canvas.value?.resolveOverlaps({ ids: ids.value, preview: true })`. Omit `ids` to include all visible cards or pass `[]` to count overlaps without moving any cards. Extra `lockedIds` apply alongside the canvas locks. The default `gap` is 12 canvas units. Committing a position with an absolute coordinate of `1e12` or more throws `RangeError`.

To provide a context menu, bind `@menu="openMenu"`. The handler receives `(x, y, hit)` in viewport CSS pixels on right click, Shift + F10 or the Context Menu key. A node gives `{ node: id }`, an edge gives `{ edge: id }`, and the background or a frame title gives `{}`. Opening the menu preserves selection. Without a handler the browser menu stays available.
