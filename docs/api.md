# Strata engine API

[简体中文](api.zh-CN.md) · [Data model](data.md) · [Plugins](plugins.md) · [React](react.md) · [Vue](vue.md)

This page covers the 3D engine, including its options, public methods, view state, events and camera shots.

```ts
import { Strata, StrataError, type StrataOptions, type StrataView } from 'dtjoy-graph'
```

## `new Strata(host, options?)`

```ts
constructor(host: HTMLElement, options?: StrataOptions)
```

Creates the WebGL canvas inside `host` and starts the animation loop. Nothing is drawn until `setData`.

Throws `StrataError` with `code: 'webgl-unavailable'` if no WebGL context can be created. In that case nothing has been attached to the page; the original error is on `cause`.

`options` is read once. `locale`, `messages`, `theme`, `labels` and `colorBy` have setters (`setLocale`, `setTheme`, `setLabels`, `setColorBy`). To change an option that has no setter (`nodeStyles`, `anchor`, `layout`, `layoutWorker`, `secondaryScale`), dispose the instance and create a new one.

## `StrataOptions`

| Option | Type | Default | Meaning |
|---|---|---|---|
| `motion` | `boolean` | `true` | Allow animations. The system preference `prefers-reduced-motion: reduce` always takes precedence, including changes while the graph is open. |
| `hero` | `string` | the anchor layer | Layer id that is the hero: full size, full brightness. The others shrink and dim. Ignored when `heroMix` is given. Without it the hero is the anchor layer (`anchor`, or the layer with the most mappings). |
| `heroMix` | `Record<string, number>` | — | Per-layer hero weight 0..1 (layer id → weight). `1` is full size, `0` is a supporting layer; layers not listed count as 0. The layer with the largest weight is the hero. |
| `follow` | `boolean` | `false` | The hero follows what you ask about: selecting a node makes its layer the hero; plugins can follow too (the path reaching a layer, a selected change). `setFollow` changes it later. |
| `secondaryScale` | `number` | `0.56` | Size of the layer next to the hero, relative to the hero. Clamped to 0.2..1. Layers further away get smaller (×0.72 per step, at least 0.24). |
| `anchor` | `string` | layer with the most mappings | Layer id used as the layout anchor: it is laid out by force simulation, the others are aligned to it. Same as `LayoutOptions.anchor` and `StrataLayout.anchor` in [headless.md](headless.md). |
| `layoutMode` | `'force' \| 'grid' \| 'concentric' \| 'tree' \| 'hierarchy'` | `'force'` | How the graph is arranged. `'force'` stacks the layers: force simulation in the anchor layer's group sectors, the other layers aligned by their mappings. The others are flat — nodes of **all** layers share one plane and a single shared plate is drawn: `'grid'` rows and columns ordered by group and degree, `'concentric'` rings out from the highest-degree node, `'tree'` a radial tree of all relations (intra-layer and mappings alike). In flat modes mappings are plain in-plane edges, and hero weighting and layer spacing do not apply. Same as `LayoutOptions.mode` in [headless.md](headless.md). Ignored when `layout` injects one. |
| `layoutSpec` | `LayoutSpec` | — | Explicit layout request with independent `scope` (graph / layer / group), `algorithm`, `arrangement` and `alignment`. In addition to the four legacy presets, per-layer algorithms support `stack` and `side-by-side` with `alignment: 'none'`. Side-by-side uses real content widths and `LayerFrame.offset`; nodes, plates, relations, picking and cameras share the same scene transform. It focuses the hero layer by default, animates offsets and camera transitions, and keeps a full-row overview available. Precedence: injected `layout` > `layoutSpec` > `layoutMode`. With `scope: 'groups'`, each group is laid out independently and composed by `arrangement`; group bounds and offsets are returned in `groupFrames`, and `grouping` selects the grouping dimension. `GroupSpec.parent` supports nested groups, while cross-group ordering uses connection strength and barycentric order. Use `setLayoutSpec(spec)` to change it later. The legacy `setLayoutMode()` clears it and restores the legacy preset. For trees, `tree.orientation` supports `radial`, `left-right` (LR), `right-left` (RL), `top-bottom` (TB) and `bottom-top` (BT). `hierarchy` is the directed DAG layout: use `hierarchy.orientation` for LR/RL/TB/BT; relation ids reversed by cycle breaking are recorded. |
| `layout` | `LayoutProvider` | — | Inject a precomputed layout. See [Injecting a layout](#injecting-a-layout). |
| `layoutWorker` | `boolean \| number` | `false` | Opt in to laying out large graphs in a Web Worker. `true`: from 300 top-level nodes (all layers together); a number: your own threshold (`0` = try a worker for every full layout); `false`: always on the main thread, as in 0.3. When the worker runs, `setData` returns before drawing completes. See [Large graphs](#large-graphs-layout-in-a-web-worker). |
| `hidden` | `string[]` | `[]` | Layer ids hidden at start. |
| `pins` | `Record<string, { x: number; z: number }>` | — | Fixed local positions by node id. Dragging pins a node automatically; `pinNode`, `unpinNode` and `setPins` are also available. Pins survive layout changes, workers, expansion and `view` serialization. |
| `relationVisibility` | `'all' \| 'adjacent' \| 'selected'` | `'all'` | Which relations are emphasized at rest: all, hero and neighbours, or the current node only. Change later with `setRelationVisibility`, without relayout. |
| `expanded` | `string[]` | `[]` | Node ids expanded at start (their children are drawn). |
| `colorBy` | `Record<string, string>` | each layer's own grouping | Colour a layer by another grouping than the one it is laid out by (layer id → grouping id); positions stay. `setColorBy` changes it later. See [Colouring by another grouping](#colouring-by-another-grouping). |
| `childLimit` | `number` | `40` | Most children an expanded node draws. Children with a relation are always drawn; those without fill up to the limit in data order and the rest stay folded (the parent's name ends with `+N`). `Infinity` draws all. See [data.md](data.md#containment-and-roll-up). |
| `labels` | `LabelOptions` | `auto` everywhere | Which names are drawn: a mode, overrides per layer, node type and node, a limit per screen and the widest name. `setLabels` changes it later. See [Labels](#labels). |
| `nodeStyles` | `Record<string, NodeStyle>` | built-ins | Node `type` → `{ shape?, mono?, childNoun? }`. Merged over `DEFAULT_NODE_STYLES`. See [data.md](data.md#nodes-nodespec). |
| `locale` | `Locale` (`string`) | `'en'` | Language of issue messages, error messages, panel and plugin text. Built in: `'en'`, `'zh-CN'`; others need `registerLocale` first. Codes do not change. `setLocale` changes it later. |
| `messages` | `Partial<Record<MessageKey, string>>` | — | Overrides single texts for this instance, whatever the language. See [theming-and-i18n.md](theming-and-i18n.md). |
| `theme` | `DeepPartial<Theme>` | `DARK` | Overrides applied on top of the dark theme for this instance. `setTheme` changes it later. See [theming-and-i18n.md](theming-and-i18n.md). |

"Hero" only applies when there are at least two layers. With one layer there is no hero, and `setHero`, `setHeroMix` do nothing (they still return the current `HeroInfo`, with `id: null`).

### Labels

```ts
type LabelMode = 'auto' | 'always' | 'hover'
interface LabelOptions {
  mode?: LabelMode                    // default 'auto'
  layers?: Record<string, LabelMode>  // layer id → mode
  types?: Record<string, LabelMode>   // node type → mode
  nodes?: Record<string, LabelMode>   // node id → mode
  max?: number                        // names on screen at most, default 160
  maxWidth?: number                   // widest name in CSS px, longer ones end in '…'; default 160, 0 = never cut
}
```

What each mode means at rest (pointing at a node always shows its name and its neighbours'):

| Mode | Hero layer | Supporting layers |
|---|---|---|
| `auto` | The 40 to 60 most important names of each layer (60 % of the layer, at least 40, at most about 60); a layer of up to 40 nodes shows every name. Focusing a layer (single layer) shows all its names. | The 8 most important names and the hubs, fainter; the rest fade out. Two steps or more away from the hero: none. |
| `always` | Always. | Always, a little fainter. |
| `hover` | Only while it or a neighbour is pointed at (also on a focused layer). | Same. |

The most specific rule wins: `nodes`, then `types`, then `layers`, then `mode`. Unknown values count as not given. Importance is `NodeSpec.importance`, or the node's rank by degree in its layer (expanded children: among their siblings). Names that would overlap on screen still give way to each other, more important first (`always` names go first), and at most `max` are drawn. Expanded children (fields) follow the same rules; under `auto` their names show while their parent is expanded. Plugin modes that draw their own names (comparing, auditing) keep their own rules.

Long names are cut to `maxWidth` CSS pixels (measured at the focus distance, so nearer names grow with the rest of the label) and end in an ellipsis: one long table name such as `ods_external_data_procurement_contract_detail` would otherwise span half the screen and push every name around it out. Names are cut between characters as the reader sees them, so CJK text, accents and emoji are never split. The node you point at or select, the neighbours it lights up and the nodes of a played path show their full names; so do the nodes the audit answers with and the pointed-at or selected node while comparing. Collision avoidance uses the width actually drawn. `maxWidth: 0` (or `Infinity`) never cuts.

```ts
new Strata(host, {
  labels: {
    layers: { catalog: 'always' },     // a small catalog layer: every name, also as a supporting layer
    types: { field: 'hover' },         // field names only on hover
    nodes: { 'onto:company': 'always' },
  },
})
strata.setLabels({ mode: 'always', max: 300 })
strata.setLabels({ maxWidth: 240 })     // allow longer names
```

### Colouring by another grouping

A layer's grouping (`LayerSpec.grouping`) does two things: it colours the nodes, and on the anchor layer it divides the plate into sectors that the layout fills. Switching "colour by domain" to "colour by status" by changing the data would lay everything out again, and the picture the reader has learnt is gone. `colorBy` changes only the colour:

```ts
new Strata(host, { colorBy: { table: 'system' } })   // tables coloured by system, still placed by domain
strata.setColorBy({ table: 'status' })                // recolour; nothing moves
strata.setColorBy({})                                 // back to each layer's own grouping
strata.colorBy                                        // { onto: 'domain', table: 'status' }
```

- **Moves nothing.** Positions, territories, selection, hidden layers, expanded nodes and the camera stay. The layout is not recomputed.
- **Follows the colour grouping:** node colours, line ends, halos, the plate's dot grid and wash, group emphasis (`highlightGroup`, pointing at a node), `NodeInfo.group` / `groupName` in hover and select events, and the path plugin's colours. An expanded child with no group of its own there follows the card rule, as without `colorBy`: a mapped child takes the colour its target is drawn with now, a foreign key its parent's, the rest none (grey); any other node with no group in that grouping gets the neutral colour. An emphasized group (`highlightGroup`) that no layer is coloured by any more is cleared.
- **Territories stay where the layout put them.** The group names written on the anchor plate mark the sectors of its layout grouping. While the anchor layer is coloured by another grouping they turn grey: they say *where*, the colour says *what*. The wash under the nodes follows the colour grouping, so it shows where each colour gathers inside the sectors.
- Layers not listed, and unknown layer or grouping ids, use their own grouping. The map is kept across `setData`. `strata.colorBy` lists every layer that has a grouping, with the grouping its colours come from; it is also in `StrataView` and the `colorBy` event, so a legend can follow it.
- Group colours do not depend on `colorBy`: every group of every grouping takes its colour (its own `color`, otherwise the next palette colour in data order) when the data is loaded.
- Plugin modes keep their own colours (comparing and auditing grey most of the map); the audit draws the colours of the layout grouping.

## Properties

| Member | Type | Meaning |
|---|---|---|
| `locale` | `Locale` (getter) | The instance's current language. |
| `messages` | `Partial<Record<MessageKey, string>>` (getter) | The per-instance text overrides. |
| `theme` | `Theme` (getter) | The resolved theme (`createTheme(options.theme)`, or the last `setTheme`). |
| `labels` | `LabelOptions` (getter) | The label rules (`options.labels`, or the last `setLabels`). A copy. |
| `colorBy` | `Record<string, string>` (getter) | The grouping each layer is coloured by (layer id → grouping id), for every layer that has one; empty before `setData`. A new object each time. |
| `reducedMotion` | `boolean` (readonly) | Currently `true` if the app has disabled motion or the system requests reduced motion. Idle rotation stops and path replay jumps to the end. |
| `transitioning` | `boolean` (readonly) | Whether nodes are entering or moving between layouts. Camera flights and plugin playback are excluded. |
| `data` | `StrataData \| null` (getter) | The current read-only graph, including changes from `updateNodeLabels`. While a background layout runs it is still the previous data. |
| `layoutInfo` | `LayoutInfo \| null` (getter) | Where the last `setData`'s layout stands (the `layout` event carries the same); `null` before any data. See [Large graphs](#large-graphs-layout-in-a-web-worker). |
| `mode` | `string \| null` (getter) | Name of the plugin whose mode has taken over the frame (`'diff'` while comparing), or `null`. |
| `layers` | `LayerInfo[]` (getter) | Each layer, whether it is visible, and its number of top-level nodes. |
| `hero` | `HeroInfo` (getter) | Current hero, follow flag and weights (the `hero` event carries the same). Not to be confused with the option `hero`, the layer id to start with. |
| `follow` | `boolean` (getter) | Whether the hero follows the selection (`setFollow`). |
| `spread` | `number` (getter) | Layer spacing multiplier (`setSpread`). |
| `inset` | `{ top, right, bottom, left }` (getter) | Space covered by panels, in CSS pixels (`setInset`). A copy. |
| `expanded` | `string[]` (getter) | Expanded nodes that actually have children (the `expanded` event carries the same). |
| `collapsedGroups` | `string[]` (getter) | Group ids currently collapsed into aggregate nodes. |
| `selected` | `string \| null` (getter) | The selected node's id (`select`). |
| `focus` | `string \| null` (getter) | The focused layer's id (`focusLayer`; the `focus` event carries the same). Only with one layer; `null` with several. |
| `group` | `string \| null` (getter) | The emphasized group, `"grouping/group"` (`highlightGroup`). |
| `view` | `StrataView` (getter) | Everything needed to restore the current view, by id; a new object each time. See [`StrataView`](#strataview). |

```ts
interface LayerInfo {
  id: string
  name: string
  visible: boolean
  count: number                  // top-level nodes (folded or expanded children not counted)
}
interface HeroInfo {
  id: string | null              // layer with the largest weight; null with a single layer
  follow: boolean
  mix: Record<string, number>    // layer id → weight 0..1
}
```

## Methods

### Data

| Method | Returns | Meaning |
|---|---|---|
| `setData(data: StrataData, options?: SetDataOptions)` | `DataIssue[]` | Validates, drops broken items, lays out and draws. Returns the issues (empty when clean). Resets selection, focus and any plugin mode; keeps hidden layers and expanded nodes by id. Emits `hero`, `layers`, `expanded`. If the whole input is unusable (wrong `version`: an `error` without `id`, see `isFatal`), nothing changes: the view and `strata.data` stay as they were and only the issues are returned. An unusable injected layout adds a `layout-incomplete` warning. When `layoutWorker` runs a full layout in a Web Worker, the issues come back at once, the new data is drawn later (see [Large graphs](#large-graphs-layout-in-a-web-worker)). |
| `updateNodeLabels(changes: Readonly<Record<string, LocalizedText>>)` | `number` | Replace names by original node ID. Returns the number of changed nodes synchronously. Preserves selection, pins, camera and expansion. |
| `cancelLayout()` | `boolean` | Cancel a pending worker or cooperative update and discard the queued view. Returns true on cancellation and false if idle or disposed. |
| `ready()` | `Promise<void>` | Resolves immediately if idle. Follows the latest accepted update. Resolves on completion, failure, cancellation or disposal. Never rejects. Check `layoutInfo?.error`. |

#### Live name updates

For a graph with nodes `payment` and `ledger`, leave any plugin takeover mode and wait for layout before editing.

```ts
await strata.ready()
const changed = strata.updateNodeLabels({
  payment: { en: 'Payments', 'zh-CN': '支付服务' },
  ledger: 'Ledger',
})
```

- Each localized name replaces all its translations. The input and previous snapshots stay unchanged. Start subsequent edits from the latest `strata.data`. Resubmitting an older graph restores its names. Use `setData` for changes to relations, hierarchy or attributes.
- Returns 0 before loading data, after disposal or for a no-op. Throws during background layout or plugin takeover. Unknown, rejected or duplicate IDs raise `RangeError`. Invalid names raise `TypeError`. Validation failures leave the entire batch untouched.
- A commit notifies plugins of a `model` change, emits `layers` and refreshes affected `hover` and `select` events. Edits inside a listener update the graph immediately and defer notifications until the current dispatch finishes. The next frame draws the new names. Layout stays unchanged and `layoutInfo` still describes the last `setData`.

### Motion

Graph updates match IDs to positions from the previous frame. Children start at their parent and additions appear near an existing neighbor. Removed nodes disappear immediately. For full replacements and expansion, nodes snap to their targets if either model exceeds 8,000 nodes or 20,000 edges. Layout reuse and incremental insertions can still animate changed elements. Disabling motion takes a running path or comparison replay to the end.

| Method | Returns | Meaning |
|---|---|---|
| `setMotion(enabled: boolean)` | `void` | Change the app's motion preference. Turning motion off immediately finishes node transitions and camera flights. Turning it on respects the current system preference. |
| `replayEntrance(duration = 1.15)` | `boolean` | Replay the current graph's entrance without reloading data, changing selection or moving the camera. Returns `true` when playback starts. A non-positive or non-finite duration in seconds throws `RangeError`. |

`replayEntrance()` returns `false` while layout is pending, during a node drag, while a plugin controls the scene, or when motion is disabled. It also returns `false` for an empty, unloaded or disposed graph. `await strata.ready()` waits for layout to settle. Node transitions may still be running when it resolves.

### Plugins

| Method | Returns | Meaning |
|---|---|---|
| `use<Api>(plugin: StrataPlugin<Api>)` | `Api` | Installs a plugin and returns its API. Installing two plugins with the same `name` throws `StrataError('plugin-installed')`. After `dispose`, a plugin with a known name returns the existing API instead of throwing. |

#### Propagating a selection with `ripplePlugin()`

Install the plugin once per instance. This example follows incoming edges for two hops from a clicked node. The wave leaves selection and camera position unchanged.

```ts
import { ripplePlugin, type RippleOptions } from 'dtjoy-graph'

const ripple = strata.use(ripplePlugin())
const options: RippleOptions = { direction: 'incoming', maxHops: 2 }
const unsubscribe = strata.on('select', ({ source, node }) => {
  if (source !== 'pointer') return
  if (node) ripple.play(node.id, options)
  else ripple.stop()
})
```

- `RippleApi.play(root, options?)` returns `true` when a wave starts, replacing any current wave. A folded root uses its visible ancestor. The wave skips hidden layers and reaches each node once, following the shortest visible paths.
- `direction` defaults to `'both'` and also accepts `'incoming'` or `'outgoing'`. `maxHops` defaults to 3 and must be a non-negative safe integer. Zero pulses only the root. `duration` defaults to 2.5 seconds for the whole wave and must be positive and finite.
- Invalid options, an unknown or hidden root, an unavailable graph, plugin takeover or reduced motion return `false`. Read `ripple.playing` for the current state. Call `ripple.stop()` to end playback or `unsubscribe()` to detach the example's click listener.
- Changing the model, theme or visible layers, entering a plugin mode, disabling motion or disposing the instance stops playback. Enabling motion again leaves the wave stopped.

### Hero and layers

| Method | Returns | Meaning |
|---|---|---|
| `setHero(layer: string)` | `HeroInfo` | Makes this layer the hero (weight 1, others 0) and its "home". Ignored for hidden or unknown layers, and with a single layer. Reframes the camera. Returns the hero state after the call: if `id` is not `layer`, nothing changed. |
| `setHeroMix(mix: Record<string, number>)` | `HeroInfo` | Continuous version: sets each layer's weight 0..1 (values are clamped). Missing layers **and hidden layers** count as 0. If every weight ends up 0 (for example only hidden layers got weight), the call is treated as empty and the current hero keeps weight 1. Returns the hero state after the call; its `mix` is what actually applies. |
| `setFollow(on: boolean)` | `HeroInfo` | Turns "the hero follows the selection" on or off. Emits `hero`; returns the hero state after the call. |
| `setLayerVisible(layer: string, visible: boolean)` | `LayerInfo \| null` | Shows or hides a layer. Returns that layer's `LayerInfo` after the call, or `null` for an unknown layer. The last visible layer cannot be hidden: then the result still has `visible: true`. Hidden layers fade out; layers they separated get dashed **bridge** lines; a hidden hero hands over to the nearest visible layer. Emits `layers` (and `hero` if the hero changed). |
| `focusLayer(layer: string \| null)` | `void` | With one layer: focuses it (frames it; `strata.focus` and the `focus` event carry its id), `null` releases. With several layers "which layer am I looking at" is the hero, so it is the same as `setHero(layer)`, and `null` returns to the hero's home: nothing is focused, no `focus` event (a `hero` event instead). See [design.md](design.md#clicking-a-layer). |
| `setSpread(s: number)` | `void` | Multiplier for the distance between layers (default 1). Read it back with `spread`. |

### Nodes and groups

| Method | Returns | Meaning |
|---|---|---|
| `select(id: string \| null)` | `void` | Selects a node by id (`null` clears; an unknown id clears too). A folded child selects its drawn ancestor. Takes the same path as a click: emits `select` with `source: 'api'`, and with `follow` on the node's layer becomes the hero (the camera reframes only if the user has not moved it). |
| `expand(id: string, on = true)` | `void` | Expands (or with `false` collapses) one node. |
| `setExpanded(ids: Iterable<string>)` | `void` | Sets the full set of expanded nodes; everything else collapses. Top-level positions do not change. Emits `expanded` and `hover(null)`. |
| `setGroupCollapsed(id: string, collapsed: boolean)` | `void` | Collapses or expands a group. Collapsing aggregates its descendants into one node per layer and remaps relation endpoints along the `GroupSpec.parent` chain. When parent and child are both collapsed only the outer aggregate is shown; the child state returns when the parent is expanded. Full and bare ids are accepted, and double-clicking an aggregate expands it. Emits `groupCollapsed`. |
| `toggleGroup(id: string)` | `void` | Toggles a group between expanded and aggregated display. |
| `highlightGroup(id: string \| null)` | `void` | Emphasizes one group: `"grouping/group"`, or a bare group id (looked up first in groupings chosen with `colorBy`, then in the groupings layers are coloured by, then in any). `null` clears. |
| `setColorBy(colorBy: Record<string, string>)` | `void` | Colours layers by another grouping (layer id → grouping id) without laying out again; replaces the previous map, `{}` returns every layer to its own grouping. Unknown ids are ignored. Plugins get `onChange('model')`; emits `colorBy` when the result changed. See [Colouring by another grouping](#colouring-by-another-grouping). |

### Camera

| Method | Returns | Meaning |
|---|---|---|
| `fitNodes(ids: readonly string[])` | `void` | Frame nodes without changing selection or layout. Folded nodes use their visible ancestor or aggregate. Hidden layers and unknown ids are ignored. |
| `shot(name: ShotName, opts?: ShotOptions)` | `void` | Moves the camera. See [Shots](#shots). `opts.layer` is a layer id, used by `'layer'`. `opts.duration` is in seconds (default 1.3); `0` jumps. |
| `setInset(inset: Inset)` | `void` | Space in CSS pixels covered by panels on each side: `{ top?, right?, bottom?, left? }`, missing sides are 0 (`setInset({})` clears). Shots centre the picture in the remaining area. An axis where panels cover 60% or more is ignored. |

```ts
interface ShotOptions { layer?: string; duration?: number }
interface Inset { top?: number; right?: number; bottom?: number; left?: number }
```

### Language, theme and labels

| Method | Returns | Meaning |
|---|---|---|
| `setLocale(locale: Locale, messages?)` | `void` | Switches the language; with `messages`, also replaces the text overrides. Later issue messages, errors, tooltip nouns and React panels follow. Names given per language ([`LocalizedText`](data.md#names-in-several-languages)) are picked again and redrawn without a new layout; selection, expanded nodes and camera stay. Emits `locale`; when there are such names, also `layers`, then `hover` and `select` (source `'api'`) again for the hovered and selected node with the new names (not while a mode draws). The diff plugin re-compares in the new language unless it was given its own `locale`. Issues already returned are not rewritten. |
| `text(key: MessageKey, vars?)` | `string` | One text in the instance's language, with its overrides. |
| `setTheme(overrides: DeepPartial<Theme>)` | `void` | Replaces the theme. `overrides` apply on top of `DARK` (on top of `LIGHT` with `scheme: 'light'`), like the option (so `setTheme({})` returns to `DARK`). Rebuilds the clear colour, backdrop, plates, label atlas and node and line colours (group colours are re-taken from the new palette). Layout, selection, hidden layers, expanded nodes and camera do not change. Plugins get `onChange('theme')`; emits `theme`. |
| `setLabels(labels: LabelOptions)` | `void` | Replaces the label rules (`setLabels({})` returns to `auto` everywhere). Takes effect on the next frame; layout, selection and camera do not change. See [Labels](#labels). |

### View state

| Method | Returns | Meaning |
|---|---|---|
| `setView(view: Partial<StrataView>)` | `void` | Restores a view (read it with the `view` getter). Every field is optional; layers and nodes that no longer exist are skipped. Emits `hero` and `layers`. |

### Events and cleanup

| Method | Returns | Meaning |
|---|---|---|
| `on(event, cb)` | `() => void` | Subscribes to a core event. Returns the unsubscribe function. |
| `dispose()` | `void` | Stops the loop, frees GPU resources, removes the canvas, drops the WebGL context, calls plugin dispose hooks and clears listeners. Safe to call more than once; afterwards every other method is a no-op. |

## `StrataView`

```ts
interface StrataView {
  heroMix: Record<string, number> // layer id → hero weight (as StrataOptions.heroMix / setHeroMix)
  follow: boolean
  hidden: string[]               // hidden layer ids
  expanded: string[]             // expanded node ids
  collapsedGroups?: string[]     // groups represented by aggregate nodes
  pins?: Record<string, { x: number; z: number }> // fixed node positions
  expandedLayer?: string | null  // layer expanded for focused presentation
  colorBy: Record<string, string> // layer id → grouping its colours come from (strata.colorBy)
  selected: string | null        // selected node id
  group: string | null           // emphasized group, "grouping/group"
  focus: string | null           // focused layer (single-layer case only)
  spread: number
  camera: { position: [number, number, number]; target: [number, number, number] }
  // plus one field per plugin that registered a view slot, e.g. `path?: string[] | null`
}
```

It is plain JSON. Store it, put it in a URL, restore it elsewhere:

```ts
const view = strata.view
localStorage.setItem('view', JSON.stringify(view))
// later
strata.setView(JSON.parse(localStorage.getItem('view')!))
// or just part of it
strata.setView({ hidden: ['onto'], selected: 'tbl:company' })
```

`setView` applies fields in this order: `follow`, `spread`, `expanded`, `colorBy`, `hidden`, `heroMix`, `pins`, `collapsedGroups`, `expandedLayer`, `focus`, `group`, plugin slots, `selected`, `camera`. If `camera` is missing and the user has not moved the camera, it reframes the overview.

Restoring `selected` emits `select` with `source: 'api'`, but does **not** follow the hero or move the camera: it restores state, it is not the user asking about a node.

The path plugin adds `path`, the diff plugin adds `diff` and the audit plugin adds `audit` (see [plugins.md](plugins.md)). Plugin keys must not clash with the core keys above.

## Events

Subscribe with `strata.on(name, cb)`; the callback receives the value in the second column.

| Event | Payload | Emitted when |
|---|---|---|
| `hover` | `HoverInfo \| null` | The pointer enters a node, moves over it, or leaves (`null`). Also `null` after expand/collapse and when a mode takes over. Only the pointer causes hovers, so there is no `source`. |
| `select` | `SelectInfo` | The selection changed: a click (pointer up without dragging; `source: 'pointer'`), or `select()`, `ctx.select()`, `setView({ selected })` (`source: 'api'`). `node` is `null` when the selection was cleared (empty space, clicking the selected node again, `select(null)`). For pointer selections `pointer.hit` tells the two clicks apart: the node under the pointer, `null` on empty space. |
| `tick` | `number` | Every rendered frame, with the engine clock in seconds. |
| `motion` | `boolean` | Fires only when the effective motion setting changes. The payload is `true` when animations are enabled, equal to `!strata.reducedMotion`. |
| `focus` | `string \| null` | The focused layer changed (one layer only): `focusLayer()`, `setView({ focus })`, the top shot (focuses the layer, or clears focus before stacking), a mode taking over while a layer is focused (`null`). The payload is always the new `strata.focus`. |
| `hero` | `HeroInfo` | The hero, its weights or the follow flag change; after `setData` and `setView`. |
| `layers` | `LayerInfo[]` | Visibility or aggregate node counts change; after `setData`, `setView`, and group collapse/expansion; when a mode takes over or releases; after `setLocale` when layer names are given per language. |
| `expanded` | `string[]` | The set of expanded nodes changes (the new `strata.expanded`); after `setData`. |
| `groupCollapsed` | `{ id: string; collapsed: boolean }` | `setGroupCollapsed` or `toggleGroup` actually changed a group's aggregation state; also after double-clicking an aggregate to expand it. |
| `contextlost` | `null` | The WebGL context was lost. The loop is paused. |
| `contextrestored` | `null` | The context is back; resources are re-uploaded and the loop resumes. |
| `locale` | `Locale` | `setLocale()` was called. |
| `theme` | `Theme` | `setTheme()` was called; the new full theme. |
| `layout` | `LayoutInfo` | Worker and cooperative updates emit `pending: true` on start. Completion, failure or explicit cancellation emits `pending: false`. Synchronous updates emit only a completion event. |
| `colorBy` | `Record<string, string>` | The grouping a layer is coloured by changed (`setColorBy`, `setView`); after `setData`. The new `strata.colorBy`. |

```ts
interface NodeInfo {
  id: string                 // node id
  label: string              // as drawn, in the current language (a diff mode may show a new name)
  type: string | null        // the node's type (entity, table, field…); null when the data gives none
  layer: string              // layer id
  layerName: string          // layer name, in the current language
  group: string | null       // group id, "grouping/group", in the grouping its layer is coloured by
  groupName: string | null   // group name, in the current language
  folds: number              // number of folded children; > 0 means it can be expanded
  childNoun: string | null   // what those children are called (NodeStyle.childNoun, in the current language)
  expanded: boolean
}
interface HoverInfo extends NodeInfo {
  pointer: { x: number; y: number }  // pointer position in CSS pixels, relative to the canvas
}
interface SelectInfo {
  node: NodeInfo | null      // the selected node; null = selection cleared
  source: 'pointer' | 'api'
  pointer: { x: number; y: number; hit: string | null } | null  // null for 'api'; hit: node under the pointer, null = empty space
}
```

Plugins have their own events on their own API (`path.on('step')`, `diff.on('enter' | 'exit')`, `audit.on('enter' | 'exit' | 'select')`).

## Shots

```ts
type ShotName = 'overview' | 'top' | 'layer'
```

| Call | Result |
|---|---|
| `shot('overview')` | Frames all visible layers. With a hero, the hero fills the view and the supporting layers show above or below it. |
| `shot('top')` | With several layers: the **stack** view. Layers are pressed together (spacing near zero) and seen from straight above, so matching relations overlap. Leaves the stack on the next other shot, `setHeroMix`, `setSpread` or hero change. With one layer: a top-down map of that layer. |
| `shot('layer', { layer: id })` | Frames one layer, by layer id. Unknown ids do nothing. |

Framing a path or a single change belongs to the plugins (`path.shot(opts?)`, `diff.shot(hunkId, opts?)`, both with `{ duration? }`).

## Errors

`StrataError extends Error` and adds a stable `code`. The `message` follows the instance's `locale`.

| `code` | Thrown by |
|---|---|
| `webgl-unavailable` | `new Strata()` |
| `plugin-installed` | `use()` with a name already installed |
| `view-core-key` | a plugin's `ctx.registerView()` with a core key (`heroMix`, `follow`, …) |
| `view-key-taken` | a plugin's `ctx.registerView()` with a key another plugin registered |
| `locale-builtin` | `registerLocale('en' \| 'zh-CN', …)` |
| `audit-layers` | `auditMappings()` with unknown or equal layers, or data with fewer than two layers (`dtjoy-graph/headless`; the message follows `opts.locale`) |

Data problems are not thrown; they are returned by `setData` / `validate` as `DataIssue` (see [data.md](data.md#validation)).

## Injecting a layout

```ts
type LayoutProvider = (data: Resolved, defaults: LayoutOptions) => StrataLayout | null | undefined
```

The engine asks `options.layout` whenever it lays out a graph: the collapsed normal view on `setData`, and the union of both versions in the diff plugin (`ctx.layoutOf`). Return a `StrataLayout` to use it, or `null` / `undefined` to let the engine compute it. `defaults` is what the engine would pass to `layoutStrata` (plate radius, `anchor`), so `layoutStrata(data, defaults)` reproduces the built-in result.

A returned layout must place every node of `data` on its own layer and have one radius per layer (`checkLayout`). Otherwise `setData` returns a `layout-incomplete` warning (with the first missing node as `id`) and the engine computes the layout itself. Expanded children are always added on top of the given layout with `placeChildren`; top-level positions do not move.

```ts
import { layoutFromJSON } from 'dtjoy-graph/headless'

const cached = layoutFromJSON(await (await fetch('/layout.json')).json()) // written with layoutToJSON on the server
const strata = new Strata(host, { layout: () => cached })
strata.setData(data)
```

### Keeping positions across updates

`setData` compares the folded graph with the last committed one. Await `strata.ready()`, check `strata.layoutInfo?.error`, then inspect `strategy`.

- `reuse` keeps coordinates for label and display changes, refreshing importance values where needed.
- `insert` places new nodes near their neighbours and keeps existing coordinates. A stacked or global flat force layout accepts up to `min(64, max(4, ceil(N / 10)))` additions per update, where N is the previous layout size. Each connected component of same-layer additions needs one edge to an existing node on that layer. Whole chains can be added together. Placement proceeds by hop from the old graph, breaking ties by ID. A missing connection or insufficient space triggers full layout for the batch. Existing relations, mappings, layers and groups must stay unchanged.
- `injected` uses a validated external layout.
- `full` computes a complete layout. Check `reason` for details such as `mappings` for changes across layers or `no-space` when no placement fits. Group layouts, side-by-side views, folded groups and pinned additions also require a full layout for insertions.

If your layout provider sometimes returns no layout, `setData(data, { reuseFallback: true })` lets the built-in planner try `reuse` or `insert` on those updates. The provider still runs first. A previously committed external layout always requires a fresh built-in layout before reuse. The option defaults to `false`.

By default, reuse and insertion complete synchronously with `worker: false`. The engine still validates and normalizes the data and updates the model and renderer. The usual `setData` resets for selection and plugin modes still apply. Keep node, group and relation ids stable.

### Cooperative updates and cancellation

Use `cooperative: true` to give the browser opportunities to handle input while updating large graphs. Try the [live demo](http://localhost:5207/?lang=en&stress=8333&worker=1&layout=force&bench=stream). Read the timings only after verifying that the desired graph committed.

```ts
const issues = strata.setData(next, {
  cooperative: true,
  view: { selected: 'payment', spread: 1.2 },
})
await strata.ready()
if (strata.data === next && !strata.layoutInfo?.error) {
  console.table(strata.layoutInfo?.timings)
}
```

- Keep inputs and view snapshots immutable. Validation, projection and local layout planning remain synchronous. The engine yields before building the model and before updating the renderer. The old graph remains interactive until the swap. An individual phase can still block. Enable `layoutWorker` too for expensive full layouts.
- Pass `view` to bind a snapshot to this submission. Pending `setView` patches merge into it, with later fields taking precedence. Internal restarts for layout or collapsed group changes retain it. A new valid `setData` discards it. Use `view: {}` to scope just the subsequent patches. If you omit `view`, unbound patches follow the next valid submission without an explicit view, as before.
- Call `strata.cancelLayout()` from a button handler to discard pending work. A successful cancellation keeps the previous graph and emits a layout event with `pending: false` and `error: 'cancelled'`. Already committed changes stay in place. Existing `ready()` waiters follow a superseding update and resolve on completion, cancellation, failure or disposal. Check both the error and graph identity.
- Successful updates expose `layoutInfo.timings` in milliseconds for normalization, projection, layout (including worker round trips), model creation and renderer submission. Total `ms` includes scheduling, notifications and view restoration. Measurements exclude GPU presentation. A pending update can have `worker: false`.

### Large graphs: layout in a Web Worker

The layout is the expensive part of `setData`: a few hundred milliseconds from about 300 nodes, seconds for ten thousand, during which the page does not respond. Opt in with `layoutWorker` (`true`: from 300 top-level nodes; a number: your own threshold) and `setData` can run full layouts in a Web Worker. It is off by default because `setData` then returns before the data is drawn, which changes what the next line of your code sees:

- `setData` validates and normalizes on the main thread and returns the issues at once (`layout-incomplete` included: the injected layout is checked first).
- The previous picture stays (or nothing, the first time). When the layout is done the new data is drawn in one step: `hero`, `layers`, `expanded`, then `layout` with `pending: false`, then `ready()` resolves.
- **Await `ready()` before mode, path or camera calls** (`diff.show`, `audit.show`, `path.play`, `select`, `shot`, `focusLayer`…). Until then they act on the previous data, and a mode started meanwhile ends when the new data is drawn, like any mode on `setData`. `setView` is the exception: called while a layout is pending, it is kept and applied once the new data is drawn (several calls are merged, later fields win).
- A newer `setData` replaces a pending one (the worker is stopped). `dispose` stops it too, and `ready()` resolves.
- If the layout fails, the previous picture stays and `layout` comes with `pending: false` and `error`; `ready()` resolves (it never rejects).
- Without `Worker` (tests, server rendering), with an injected layout, below the threshold, and when the worker cannot load (blocked by a Content Security Policy, a bundler that left the file out) the layout runs on the main thread. The result is the same; `layoutInfo.worker` says which happened.

```ts
interface LayoutInfo {
  strategy?: 'full' | 'reuse' | 'insert' | 'injected'
  reason?: 'initial' | 'provider' | 'layout' | 'layers' | 'groups' | 'mappings' | 'nodes' | 'relations' | 'mode' | 'batch' | 'no-neighbour' | 'no-space' | 'pinned'
  pending: boolean   // pending worker or cooperative update
  worker: boolean    // the layout ran in a Web Worker
  nodes: number      // top-level nodes laid out, all layers together
  ms: number         // from setData until drawn; 0 while pending
  cooperative?: boolean
  timings?: Readonly<import('dtjoy-graph').LayoutTimings>
  error?: string     // failure message, cancelled or disposed
}

const strata = new Strata(host, { layoutWorker: true })
strata.setData(data)            // returns the issues at once
await strata.ready()
if (!strata.layoutInfo?.error && strata.data === data) strata.select('c:order')
```

The worker is `dist/layout/worker.js` (d3-force bundled in, no imports), referenced as `new Worker(new URL('../layout/worker.js', import.meta.url), { type: 'module' })`, which Vite, webpack 5, Rollup with `@web/rollup-plugin-import-meta-assets`, Parcel and Next.js pick up without configuration. See [Bundlers](getting-started.md#bundlers). Plugins that lay out a graph themselves (`ctx.layoutOf`, used by the diff plugin for the union of two versions) still do it on the main thread.

### Caching a layout

The layout is deterministic: same data, same positions. To skip it on every load, compute it once where blocking does not matter (a build step, a server), store it as JSON and inject it:

```ts
// build step (Node)
import { resolve, layoutStrata, layoutToJSON } from 'dtjoy-graph/headless'
const { resolved } = resolve(data)
// the plate radius the engine uses: 26, grown with the largest layer's node count
const most = Math.max(...resolved.layers.map((l) => l.nodes.length))
const layout = layoutStrata(resolved, { radius: 26 * Math.max(1, Math.sqrt(most / 110)) })
writeFileSync('layout.json', JSON.stringify(layoutToJSON(layout)))

// browser
import { layoutFromJSON } from 'dtjoy-graph/headless'
const cached = layoutFromJSON(await (await fetch('/layout.json')).json())
const strata = new Strata(host, { layout: () => cached })
strata.setData(data) // drawn at once, no layout computed
```

An injected layout is checked against the data (`checkLayout`). When the data has changed since (a node the cached layout does not place), `setData` returns a `layout-incomplete` warning and computes the layout itself (in the worker for large graphs when `layoutWorker` is on); regenerate the cache then. Pass `anchor` to `layoutStrata` if you set the `anchor` option.

## Hit counts on folded nodes

Use the three-layer service dataset as `data` with an existing `strata` instance. Install once per instance and pass original hit IDs after the graph is ready.

```ts
import { impactBadgesPlugin, traceImpact } from 'dtjoy-graph'

const badges = strata.use(impactBadgesPlugin())
strata.setData(data)
await strata.ready()
if (!strata.layoutInfo?.error) {
  const result = traceImpact(data, {
    root: 'payments', direction: 'incoming', types: ['reads', 'depends', 'maps-to'],
  })
  badges.show(result.hits.map(hit => hit.id))
  strata.setGroupCollapsed('domain/commerce', true)
}
```

`show(ids)` replaces the previous set and deduplicates IDs. Each folded representative counts the hits folded into it on its own layer. The representative itself and unknown IDs do not contribute. Hidden layers show no badges. Labels update when the fold state or locale changes. Badges work alongside path replay and clear on `badges.clear()` or the next successful data replacement.

For counts that also include visible members, use `groupImpact` from the [headless entry](headless.md). To focus on changes, pass IDs from `compareImpact` to `show` while retaining the complete result for export.

## Other exports of `dtjoy-graph`

Besides `Strata` the core entry exports the plugin contract (`Emitter`, `StrataPlugin`, `StrataContext`, `StrataOverlay`, `StrataMode`, `ModeHandle`, `FrameInfo`, `PlatePoint`, `StrataChange`, `StrataEvents`, `ViewSlot`, `Spotlight`), the types `HeroInfo`, `HoverInfo`, `NodeInfo`, `SelectInfo`, `SelectSource`, `LayerInfo`, `LayoutInfo`, `LayoutProvider`, `ShotName`, `ShotOptions`, `Inset`, `PointerPosition`, `StrataOptions`, `StrataView`, `FitOptions`, `LabelOptions`, `LabelMode`, and everything in [`dtjoy-graph/headless`](headless.md).

It does not export the model, the styler, the renderer or the per-frame render types (`Looks`, `NodeLook`, `EdgeLook`, `BaseNode`, …). Those are in `dtjoy-graph/internals`, for plugins that take over the frame, and are **not covered by semver** (see [plugins.md](plugins.md#dtjoy-graphinternals)).
