# dtjoy-graph changelog

## 0.57.0-alpha.0 · local preview

- Retain previous versions on demand with `retainVersions` in the IndexedDB adapter. Inspect metadata with `listArchivedVersions()` and read a previous workspace with `loadArchivedVersion(version)`. Archiving and pruning commit with the live write. The default leaves existing history untouched.
- Use `session.restore(expected, workspace)` to stage an older document as one undoable edit. A stale preview, unsaved draft or pending conflict cannot overwrite the live workspace. The next save checks the current version.
- Preview and restore prior content with the Vue and React examples in the version history guide. Run `pnpm check:guide-apps` after building to verify both package forms in isolated browser applications.
- `session.flush()` checks queued storage notifications before submitting remaining changes. A pending undo survives an overlapping save and refresh. Check for a clean, ready session before leaving.

## 0.56.0-alpha.0 · local preview

- Use `openIndexedDBWorkspaceStorage` from `dtjoy-graph/indexeddb` or `@dtjoy-graph/core/indexeddb` for a local, versioned document. Initialization and conditional writes are atomic across tabs. Existing demo documents keep their keys and version format.
- Pass `watch: store.subscribe` to a workspace session to refresh on external commits. Coalesce notifications during I/O, retain dirty edits as conflicts and detach the observer at disposal. Broadcast messages contain no document data.
- Save a portable, key-bound draft with `session.exportDraft(key)` and recover it with `restoreWorkspaceSession(key, draft, storage)`. An undo during an interrupted save survives reload, including when the previous request was already committed. Draft persistence remains opt-in.
- React workspace handles read the latest pointer position for overlap previews and position queries, even within the same drag event.
- Run `pnpm verify:release --all-browsers` to compare the full end-to-end suite across Chromium, Firefox and WebKit. An optional Edge or Chrome channel runs as an additional check.

## 0.55.0-alpha.0 · local preview

- Open a versioned workspace with `createWorkspaceSession` from `dtjoy-graph/session` or `@dtjoy-graph/core/session`. Bind the same instance, editor and plugin host to React or Vue. The optional entry needs no DOM, renderer or UI framework.
- Save by command, shortcut, API or bounded opt-in autosave. Acknowledgements apply to the submitted file, including when a later edit or undo happens before a response. Refresh can recognize a timed-out write without replacing newer local edits.
- Preview three-way merges and reject outdated resolutions. Choosing a result starts a new history against the remote version and does not write automatically.
- Both GraphCanvas adapters restore saved layout and display preferences. Explicit props take precedence. React WorkspaceCanvas now supports `showEdges` and `showLabels`.
- Reserve space for plugin commands during initial layout, stabilize accessible names during pending actions and fix command palette dismissal in WebKit.

## 0.54.0-alpha.0 · local preview

- Install `workspaceEditorPlugin(instance, options)` and pass its API to `GraphCanvas` as `workspaceEditor`. Vue and React bind position, selection and edge edits to a single undo and redo stack. View-only edits preserve graph identity and navigation.
- Pass the same editor to `graphContainerPlugin` to commit drop coordinates and membership in one step. External graph replacement clears history and drops obsolete overrides. Existing `bindGraphEditor` integrations retain graph-only history.
- Export detached workspace-v1 snapshots with `editor.snapshot()`. Track unsaved changes with `dirty` and acknowledge successful writes with `markSaved(revision)`. Subscriptions cover undo and redo without replaying canvas gesture callbacks.
- Run `pnpm verify:release` to check the staged source in isolation. The report includes the Git tree, archive consumers, strict TypeScript matrix, browser tests and VitePress checks. Both README examples now build and render against the packaged Vue and React adapters.

## 0.53.0-alpha.0 · local preview

- Opt into `containerDrop` in Vue and React to reparent siblings by dragging. Frozen hit areas, folded targets and live drop feedback use the existing container plugin. Rejected and cancelled drops publish no edits or positions.
- Call `arrangeContainer` to preview or apply a grid of child subtrees. Folded members participate, locked branches stay fixed and unrelated cards remain obstacles. Use `layoutWorkspaceContainer` from the layout workspace or headless entry to compute the same positions without a canvas.
- Dragging into a container arranges its members by default. Set `containerDrop.layout` to `false` to keep the drop coordinates. Editor history covers structure. Applications own coordinate history through the positions event.

## 0.52.0-alpha.0 · local preview

- Add `@dtjoy-graph/editor/containers` and `dtjoy-graph/containers`. Plan a batch or install `graphContainerPlugin` to create and dissolve same-layer containers, move siblings between them and use the shared editor history.
- Add opt-in `showContainers` and `moveSubtrees` in both canvas adapters. Display nested bounds, place new parents near their children in incremental mode and move visible and folded branches together. Locked branches keep their positions.
- `bindGraphEditor` exposes its `instance` for plugin ownership checks. Undo and redo restore lost folds when a parent or its last child returns. Existing folds keep the user's navigation choices.

## 0.51.0-alpha.0 · local preview

- Add opt-in `incremental` placement to Vue and React `WorkspaceCanvas` and `GraphCanvas`. Retain existing centers and manual 2D cameras when nodes arrive or disappear. Explicit positions and `layout.previous` take priority.
- With `motion` enabled, connected additions travel from their closest visible neighbor. Automatic bounds contract on removal while selection, routing and `getPositions()` immediately exclude deleted nodes.
- Allow compatible spatial updates to use the built-in incremental planner and native transitions. `setData(data, { reuseFallback: true })` opts layout providers into reuse when they return no layout. Committed external layouts remain isolated.

## 0.50.0-alpha.0 · local preview

- Add `graphExpansionPlugin` through `@dtjoy-graph/interaction/expansion` and `dtjoy-graph/expansion`. Load neighbors per node, share in-flight requests, cancel and retry in either framework.
- Merge validated fragments in a single graph commit. Collapse only unreachable records, including cyclic branches. Keep shared edges, endpoints and parents. Replacing source data invalidates outstanding requests.
- Add `pendingKey` to graph commands and `has(kind, id)` to plugin contexts. The default exclusion scope remains one command per host.
- Data changes reset graph navigation and bound editor histories. The default merged graph limits match `GraphCanvas` at 60 nodes and 200 relations.

## 0.49.0-alpha.0 · local preview

- Add a lazy `commandPalette` to the Vue and React `GraphCanvas` components. Find commands by label, plugin or ID, navigate with the keyboard and register focus-scoped shortcuts.
- Add `menu`, `shortcut` and `toolbar` to commands. `host.menu(target)` lists actions for a node, edge or canvas. `host.run(id, target)` checks membership and availability again before running the command.
- Preserve selection on secondary clicks. Spatial views now support node and background menus and respect application `onMenu` handlers. Edges are available in 2D.
- Update all packages together. Custom implementations of `GraphInstance` must implement `has(kind, id)` and custom plugin hosts must expose `menu`. Both factory functions include these methods.

## 0.48.0-alpha.0 · local preview

- Add `createGraphPluginHost` and `navigationHistoryPlugin` through `@dtjoy-graph/interaction/plugins` and `dtjoy-graph/plugins`. The optional entry has no runtime imports.
- Bind the same host to Vue and React `GraphCanvas` instances with the `plugins` prop. Commands follow locale and availability, block duplicate async actions across viewers and detach when removed.
- Navigate node and edge selections, filters, folds and modes with back and forward. Replacing graph data starts a fresh navigation history. Editing history and camera state stay independent.

## 0.47.0-alpha.0 · local preview

- Index large `WorkspaceOverview` scenes for viewport queries and pointer hits in Vue and React. Preserve crossing links, directed edges and hit-test ties.
- Add optional `lod.detailZoom`, `lod.maxEdges` and `lod.maxLabels`. Keep all edges by default and preserve selected links when sampling. Labels try four positions around their nodes.
- Report `level`, `drawnLabels`, `nodeCandidates` and `edgeCandidates` per frame. Consumers that construct `WorkspaceOverviewMetrics` fixtures must supply these new fields.
- Separate input validation from theme and projection code. Compare full views, pans and hit tests with `pnpm bench:viewport`.

## 0.46.0-alpha.0 · local preview

- Share per-node colors, layer palettes, edge styles and node activation handlers between the SVG and WebGL views in both framework adapters. Add `extensions.nodes` and `extensions.edges` spatial callbacks for 3D labels, badges, scales, rings and arcs.
- Make `GraphCanvasHandle.focusNode` frame the active projection and prepare the other camera. A new focus supersedes pending search camera moves without changing selection.
- Preserve dotted and dashed edges and three flow speeds in WebGL. Honor canvas and system motion settings, highlight both endpoints of selected edges and clear the selection on a 3D background click.

## 0.45.0-alpha.0 · local preview

- Add the optional `motion` prop to Vue and React `WorkspaceCanvas` and `GraphCanvas`. Animate changed positions and node or edge membership, control particle flow and set the default 2D/3D transition duration.
- Route connections against each displayed frame. Retarget from the current position on rapid changes while keeping the final coordinates available to `getPositions()`.
- Honor live reduced-motion changes, interrupt layout transitions on user input, pause hidden 2D effects in 3D and exclude outgoing geometry from interaction and image export.

## 0.44.0-alpha.0 · local preview

- Add canvas-local `extensions` to the Vue and React 2D views. Register SVG node renderers, edge style defaults, routed overlays and labels by type. Explicit per-edge settings take priority.
- Allow node and edge `onActivate` handlers to preserve the current selection on click or keyboard activation. Add a Vue `#edge-label` slot alongside React's `renderEdgeLabel`.
- Preserve supported SVG overlays and labels in image exports. Extension callbacks stay with the host and the saved workspace format is unchanged.

## 0.43.0-alpha.0 · local preview

- Introduce `@dtjoy-graph/interaction` for graph instances and views, with a separate `/gestures` entry for pan, pinch, wheel and tap handling.
- Introduce `@dtjoy-graph/editor` for graph transactions, patches and connection validation. `bindGraphEditor` publishes a batch and its selection in one revision and shares undo and redo with every subscribed canvas.
- Add `/vue/overview` and `/react/overview` entries to the full package and `/overview` to the two framework packages. The existing workspace entries still export the same components.
## 0.42.0-alpha.0 · local preview

- Extract `@dtjoy-graph/model`, `@dtjoy-graph/algorithm` and `@dtjoy-graph/layout` as standalone pnpm packages. Graph queries and impact reports now require only the data model.
- Use `@dtjoy-graph/layout/workspace` to compute 2D positions, alignment and overlap removal without loading the multilayer force solver. Keep existing full and core entries, worker URLs and saved workspace formats.

## 0.41.0-alpha.0 · local preview

- Add `createGraphInstance(data, initial?)` to the headless and main entries. Read stable snapshots, commit related data and navigation changes together, and subscribe to revisions.
- Vue and React `GraphCanvas` accept an `instance` in place of `data`. Linked viewers share selection, filter, folds and requested mode. Controlled props take precedence. Each viewer owns its camera and transitions.

## 0.40.0-alpha.0 · local preview

- Stream live node readings to Vue and React with `createWorkspaceMetricStore` and the `metrics` prop. Publish one immutable snapshot per accepted batch and ignore stale sequences, including after a reading is cleared.
- Show readings on 2D cards and 3D labels without moving the camera or rebuilding the layout. Warning and danger states pulse briefly and respect reduced motion. Custom renderers can read `metric`.

## 0.39.0-alpha.0 · local preview

- Place HTML actions beside the selected 2D card with Vue `#node-actions` or React `renderNodeActions`. Use Alt+Enter to focus a control and Escape to return to the node.
- Draw SVG badges in Vue via `#badge`. Both adapters expose the resolved color, dimensions, selection, lock, fold and read-only state through `WorkspaceNodeRenderProps`.
- Export static card content and badges without embedding interactive HTML. Renderers and action state stay in the host application.

## 0.38.0-alpha.0 · local preview

- Enable `edgeTools` in Vue and React GraphCanvas to reconnect named ports and edit the appearance of visible or internal edges in one update.
- Use `onEdgeEdit` on the 2D canvas to drag or keyboard-edit up to 16 waypoints. Images include the route and omit editing handles.
- Prepare changes with `editWorkspaceEdges` and inspect paths with `manualWorkspaceRoute`. Workspace files store optional `edgeStyles[].waypoints`. Older files continue to use automatic routing.

## 0.37.0-alpha.0 · local preview

- Enable `selectionTools` on an editable GraphCanvas to create and edit frames, transfer members explicitly and apply node styles or position locks together.
- Preview and apply visible selection edits through Vue and React canvas handles. Adopt the result in a single controlled update with `onSelectionEdit`.
- Use `editWorkspaceSelection` from the headless entry for custom controls and atomic workspace history commits. The workspace file format is unchanged.

## 0.36.0-alpha.0 · local preview

- Save and restore named GraphCanvas views across 2D and 3D in Vue and React. Bookmarks stay in memory unless a storage key is provided.
- Capture filters, selection, folded branches and both cameras through GraphCanvasHandle. Validate snapshots and reconcile deleted references with the headless helpers.
- Keep browser interactions under the shared graph binding and retain the existing package entry points.

## 0.35.0-alpha.0 · local preview

- Enable `filterable` on GraphCanvas for a shared Vue and React toolbar. Combine node and relation filters, isolate multiple selections, and inspect their upstream or downstream neighbors in 2D and 3D.
- Control the preview through `filter` or use `filterWorkspace` with a standalone WorkspaceCanvas via `projection`. The preview keeps the original coordinates and temporarily disables edits. Restore the original folds and camera by clearing the filter.

## 0.34.0-alpha.0 · local preview

- Enable `search` on GraphCanvas in Vue and React to find nodes across collapsed branches, reveal results and focus them in either dimension. Set `search.from` to highlight a directed shortest path.
- Use `searchNodes(data, { query, fuzzy: true })` for ranked abbreviations and `locateWorkspaceNode` for expansion and path information. Default headless matching and input order are unchanged.
- Both 2D workspace handles accept `focusNode(id, { duration })` for interruptible motion with reduced-motion support.
- React now measures the workspace before first paint and ignores duplicate size notifications so an initial resize cannot reset a new gesture or camera position.

## 0.33.0-alpha.0 · local preview

- Control nested branches with `collapsedIds` in Vue and React. WorkspaceCanvas restores edited positions and respects reduced motion. GraphCanvas keeps the same branches visible when switching dimensions.
- Use `foldWorkspace(data, collapsedIds)` to get the visible graph, descendant counts and hidden-to-visible mapping. Redirected links retain their identities and ports on unchanged endpoints.
- Position updates now include hidden nodes when folding is enabled. Store the list of collapsed IDs in the host application alongside the existing v1 file.

## 0.32.0-alpha.0 · local preview

- Add deterministic tree and force layouts, plus right-to-left and bottom-to-top directions for 2D workspaces, overviews and the layout worker.
- Pass a `previous` map to retain existing centers when adding nodes. Entries for removed nodes are ignored. Existing overlaps are preserved.
- Try both algorithms in the playground. For compatibility with 0.31 readers, save workspace files with `layered`, `radial` or `grid` and `LR` or `TB`.

## 0.31.0-alpha.0 · local preview

- Add `GraphCanvas` in `dtjoy-graph/vue/graph` and `dtjoy-graph/react/graph`, also available through the corresponding scoped packages. Use the framework's existing workspace stylesheet.
- Project SVG card centers into the Three.js scene and animate nodes, link endpoints and camera together. Switching direction reuses the current progress. Reduced motion skips the transition.
- Preserve workspace edits, selection, ordered path highlights and the last orbit view. Load the spatial renderer on demand and release it after returning to 2D. A failed spatial request leaves the workspace usable.

## 0.30.0-alpha.0 · local preview

- Smart routing adds rounded paths, a grid search for constrained ports and per-edge diagnostics in both React and Vue. Headless consumers can use `createSmartWorkspaceRouter`.
- The playground highlights blocked routes and can open the overlap resolver. Switch to curves or orthogonal lines before sending a saved workspace to a pre-0.30 client.

## 0.29.0-alpha.0 · local preview

- Resolve overlapping cards with `resolveWorkspaceOverlaps` or a Vue or React canvas handle. Keep locked and out-of-scope nodes in place, choose a clearance for moved cards and inspect any pairs that remain blocked.
- The playground previews the original and proposed layouts before applying a single undoable change. Press O on the canvas to open it. Select a blocked pair to inspect the two nodes. The React editor can also tidy the visible graph in one step.

## 0.28.0-alpha.0 · local preview

- Vue and React now support `lockedIds`. Locked nodes remain selectable and connectable, keep their positions during moves and automatic layout, and can serve as explicit alignment anchors.
- The editor and playground can lock or unlock a selection in one undo step. Workspaces, drafts, generated components and three-way merges preserve position locks. Duplicated cards start unlocked. Static images omit the lock marker.

## 0.27.0-alpha.0 · preview

- Align selected cards to a specific visible node in the headless API or either framework's canvas handle. Existing calls still align to the selection bounds. Equal spacing always keeps the two outer cards in place.
- The playground now exposes all six alignments and both spacing commands. Press A with multiple cards selected to choose the reference. A warning lets you cancel before introducing new card overlaps.

## 0.26.0-alpha.0 · preview

- `validate` now returns source paths for semantic errors and warnings as well as malformed input. Existing issue codes, levels and localized messages are preserved. The import demo uses these paths to identify the original columns in mapped data.
- The playground lists errors and warnings in the JSON editor. Select a diagnostic to highlight its value, fix the draft, then apply the change as one undoable operation. A new guided example covers dangling relations, invalid importance and self-loops.

## 0.25.0-alpha.0 · local preview

- Added the `business` node template for Vue and React. The shared `workspaceBusinessCard` reader resolves a node's status and metric from its own attributes.
- Added an editable service health example, field mapping and typed value editing. Workspace files, custom templates, generated components and image exports retain the card presentation.
- Moved VitePress into the private `@dtjoy-graph/docs` workspace. Each project now resolves its own optional peers, so DocSearch no longer picks up React 19 from the root.

## 0.24.0-alpha.0 · local preview

- Added up to three named ports per side, port-aware routing, and per-type node renderers in Vue and React. Unnamed connections keep the two-argument callback.
- Added `reconnectWorkspaceRelation` to validate a replacement without counting the original edge against capacity. The playground also updates linked edges when a port is renamed.
- Added opt-in browser storage and JSON import and export for custom templates. Named ports survive workspace saves and generated Vue and React examples.

## 0.23.0-alpha.0 · local preview

- Added a shared connection validator with localized results, directed cycle detection, per-node and graph limits, and ordered host checks.
- Added Vue output ports and rejection feedback to both framework bindings. Existing applications can opt in with connection rules.
- Added custom business templates, a choice of three connection policies, and working connection handlers to the playground exports. The workspace file format stays at v1.

## 0.22.0-alpha.0 · local preview

- Split the engine, Vue, React and browser image exporter into four pnpm workspace packages under @dtjoy-graph. The standalone dtjoy-graph archive keeps its existing imports and module augmentations.
- Framework bindings share a single core, including the overview camera and engine state. Headless and SVG consumers can omit Three.js. The image package has no runtime dependencies.
- The playground supports eight draggable node templates, keyboard insertion and source export for either package layout. VitePress now serves the four tarballs and a migration guide.

## 0.21.0-alpha.0 · local preview

- The new dtjoy-graph/workspace-image entry exports a static PNG or SVG from a Vue or React workspace. It supports the whole diagram or the current viewport, transparent backgrounds and 1× to 3× scale. Viewport SVGs may retain text outside the visible region.
- Vue WorkspaceCanvas adds an optional keyboard-accessible minimap, a hideControls prop and zoom and focusNode methods.
- The playground now previews downloads and provides fullscreen editing and a read-only presentation with playback and node navigation. View changes leave the workspace history intact.

## 0.20.0-alpha.0 · local preview

- Vue WorkspaceCanvas now accepts edgeStyles and frames. Frame titles select or move their visible members. Per-edge particles respect live reduced-motion preferences and render only after mounting.
- The VitePress playground edits line patterns, widths, colors and animation speeds. Named frames support membership changes, duplication and undo.
- Workspace downloads and Vue and React source exports preserve these settings. A new payment flow guide lets readers try and download a design.

## 0.19.0-alpha.0 · local preview

- The v1 workspace format now carries optional layout, direction, light mode, snapping, edge visibility and label visibility. Three-way merges resolve these settings independently. Editing permissions stay with the host.
- The VitePress playground previews and downloads .dtjoy.json files. Opening a workspace takes one undo step. A new guide includes a downloadable fixture.
- Opt-in drafts restore the last workspace on reload in the same tab. The playground keeps previous content available if a file or draft cannot be read.

## 0.18.0-alpha.0 · local preview

- Added per-node styling, context menu events, a readable position map and fit-to-view controls to the Vue workspace canvas.
- Added a node inspector, connection editing, selection duplication, undoable graph changes and keyboard commands to the VitePress playground.
- The Vue and React exports now include node appearance and hand-placed positions.

## 0.17.0-alpha.0 · local preview

- Added a framework-independent workspace sync controller with detached snapshots, concurrent edits during saves, conflict handling and explicit retries.
- Added an HTTP adapter with strong ETags and conditional PUT, plus three-way merging with per-field choices and validation of merged references.
- Added a payment workspace example with shared browser storage, session drafts, offline and read-only controls, and an optional file-backed loopback service.
- Added server, cross-tab and external package checks for collisions, failed writes, draft recovery, merge choices and dropped acknowledgements.

## 0.16.0-alpha.0 · local preview

- Added optional orthogonal routes, zoom-aware snapping, guides, alignment and equal spacing to the React and Vue SVG workspaces. Imported v1 files without a routing choice keep curved edges.
- Added eight bilingual node templates and a headless selection copy helper. Copies keep internal edges, complete frames and visual styles.
- Added keyboard editing, single-step duplicate and template insertion to the topology editor. See the shortcuts dialog with `?`.
- Added browser tests for both frameworks, keyboard controls, narrow screens and undoable editing, plus package and external consumer checks for the new APIs.

## 0.15.0-alpha.0 · local preview

- Added native Vue 3.5 SVG editing and Canvas overview components with isolated CSS and server rendering. The new order fulfillment example replays simulated updates and exports workspaces.
- Added four instance palettes with light, dark and per-token overrides for both frameworks.
- Added a 2D layout runner with compact worker messages, cancellation, fallback and separate wall-clock measurements.
- Added revision-checked graph batches, a fast path for label and attribute changes, and a repeatable benchmark for subsequent structural edits.

## 0.14.0-alpha.0 · local preview

- Added WorkspaceOverview for Canvas 2D navigation, node selection and per-frame diagnostics. The example switches between a full graph and an editable SVG neighborhood.
- Added deterministic grid, layered and radial layouts to the main and headless entries. SVG cards accept layout options, theme colors, badge overlays and an edge label renderer.
- Added local graph and workspace import, full graph and neighborhood exports, and a repeatable offline benchmark for 10,000 nodes and 30,000 relations.

## 0.13.0-alpha.0 · local preview

- Added the standalone React SVG WorkspaceCanvas, scoped styles, read-only defaults and a custom SVG node renderer. The existing graph editor uses the same renderer.
- Added the native Vue 3 StrataCanvas, typed callbacks, plugin APIs, instance cleanup, server rendering and a WebGL fallback slot.
- Added createWorkspaceHistory to the core and headless entries. The host can reject changes, undo and redo, and guard against stale save acknowledgements.
- Added payment topology and Vue order lineage examples, isolated framework installation tests and an offline component guide.

## 0.12.0-alpha.0 · local preview

- Added three card templates, a choice of icons, canvas themes and labeled group frames to the editor.
- Added per-edge colors, widths, patterns and SVG particles that follow the displayed directed path. Changes to the system motion preference apply while the view is open.
- Extended workspace v1 with optional visual settings. Undo restores styles, frame membership and connections together. Older v1 files remain readable.
- The offline editor includes a styled payment example. The same example is available with the studio=1 query on the editor route.

## 0.11.0-alpha.0 · local preview

- Added `createGraphWorkspace` and `readGraphWorkspace` to the main and headless entries. The versioned snapshot keeps document data, positions and card styles together.
- Added box selection, group dragging, batch deletion, context menus, a navigable minimap and per-node color and shape controls. Data and visual edits share a 50-step undo history.
- Added workspace downloads and opt-in local drafts. An open editor pauses autosave when it detects a draft changed in another tab. Plain v2 JSON remains available for graph interchange.

## 0.10.0-alpha.0 · local preview

- Added `createGraphEditor` in the main and headless entries. Apply a batch as one transaction, validate before committing, and undo or redo with bounded history.
- Added a bilingual editing workspace with draggable cards, directed connections, keyboard controls, editable attributes and deletion previews. Edits feed the existing neighborhood, path, impact and cycle views.
- Added complete v2 JSON downloads that preserve imported attributes, groups and translations. The separate evidence export continues to omit private fields. The offline build now produces both analysis and editing entry points.

## 0.9.0-alpha.0 · local preview

- Added `createAnalysisIndex`, `shortestPath` and `findCycles` to both main and headless entries. Indexed queries reuse adjacency lists and return original relation IDs. The existing typed `traceImpact` API is unchanged.
- Added full-graph path, impact and cycle analysis to the bilingual local explorer. Keyboard search, directional filters, animated evidence, double-click expansion, history and text fallback work with imported data.
- Added PNG snapshots, printable HTML and JSON reports, reimportable v2 evidence subgraphs, and `pnpm build:analysis` for a single offline HTML app with local Worker parsing.

## 0.8.0-alpha.0 · local preview

- Added `Strata.replayEntrance()`, `transitioning`, `setMotion()`, the `motion` option and an effective motion event. System preference changes take effect while the graph is open.
- Added the optional `ripplePlugin()` for directional waves over visible graph edges. The overview and local explorer include playback controls.
- Aligned animated graph updates by ID. Newly inserted nodes and expanded children emerge from related nodes. Large full replacements skip node interpolation.
- Added field mapping with a three-row preview for node and edge lists, diagnostics with original field names and cancellable Worker parsing for local files or pasted text starting at 128 KiB.

## 0.7.0-alpha.0 · local preview

- Added optional cooperative scheduling and revision-bound views to `Strata.setData`. The default synchronous behavior for reuse and insertion is unchanged. `cancelLayout()` stops pending work and discards its queued view while preserving the visible graph.
- Added `layoutInfo.timings` for normalization, projection, layout, model creation and renderer submission. The live demo can toggle scheduling, cancel a pending update and display the insertion breakdown.
- Reduced repeated validation, model allocations and renderer label allocations. Audit indexes are built on first read. Deep containment chains use iterative traversal.
- Fixed stale worker failures interfering with a newer request. Added regression tests for cancellation, view restoration, reentrant updates, disposal and the synchronous fallback. Use `pnpm bench:stream --sync` to compare the default update path with the cooperative benchmark.

## 0.6.0-alpha.0 · local preview

- Added `Strata.updateNodeLabels` for atomic name changes that preserve the camera, selection and layout. Updated path rendering and React subscriptions to reflect new names during playback.
- Extended local force-layout insertion to chains and branches connected to existing nodes on the same layer. If any component cannot be placed, the entire update uses full layout.
- Added `createNeighborhoodIndex` to the main and headless entries. The local explorer reuses an index across queries on the same immutable graph.
- Added a live updates panel and `pnpm bench:stream` for per-frame name changes, repeated queries, a 16-table insertion and report verification. The benchmark records long tasks and heap samples where available.
- Fixed selection of empty-string IDs and search state after folding an ancestor.

## 0.5.0-alpha.0 · local preview

- Added `extractNeighborhood` to the core and headless entries. It selects a bounded neighborhood in either or both directions and returns an induced v2 graph with shortest distances and a truncation flag.
- Added a local explorer with a JSON importer, full-graph search, direction and type filters, a graph and an edge table, and a structural JSON export. The demo accepts v2 and a simple node and edge list. The adapter stays in the demo.
- Fixed a WebGL vertex uniform limit with large group catalogs. The plate stores color and emphasis per dot and updates emphasis only when it changes.
- Added regression tests for large group catalogs, import diagnostics, ambiguous names, privacy of exports, dense graphs and the text fallback. The compatibility check now installs the packed library using the project's package manager.

## 0.4.0-alpha.0 · local preview

- Added a 10,000-node demo with measured updates and a repeatable `pnpm bench:10k` browser benchmark.
- Reduced work in point separation, input normalization and projection. Local updates reuse unchanged layers' static geometry and colour data while keeping GPU resources independent.
- Added a standalone React service viewer and a Node command for comparing complete evidence paths, including CI exit codes and an optional review file.
- Disabled group controls until the engine is available, addressing a missed tap during startup on mobile WebKit.

## 0.3.0-alpha.0 · local preview

- Added `compareImpact` for full evidence paths, `groupImpact` for nested groups and `impactBadgesPlugin` for hits on folded nodes.
- The payment review preserves the viewer’s folds and hidden layers. Selecting a result reveals its path and closing the review restores the original view. Filtering to changed dependents keeps all evidence in the exported report.
- Reused unchanged plate textures, reduced work in dot and gradient generation and shared colour calculations within each group. Existing coordinates remain stable on eligible updates.
- Adjusted phone camera framing and added regression coverage for path endpoints, nested folds and report exports.

## 0.2.0-alpha.0 · local preview

- Added `searchNodes`, the React `NodeSearch` panel and `Strata.fitNodes`. Search by label or id, filter by layer and type, and navigate hidden or folded results.
- Added `createImpactReport` and `readImpactReport` with revision and evidence checks. The payments demo shows each edge, exports JSON and restores the selected dependency path.
- Reuse coordinates on equivalent updates and insert eligible nodes locally in force layouts. `layoutInfo.strategy` and `reason` explain each decision. These updates may finish synchronously with a worker configured.
- Added a searchable text view for the demo when WebGL initialization fails. Browser tests use a separate local port so they leave the running demo alone.

## 0.1.0-alpha.0 · local preview

- Introduced an independently versioned package, preserving the StrataData v2 schema, Strata API and existing package subpaths under the new name.
- Support nested group folding, directed hierarchy layouts, layer and group frames, pins and side-by-side views.
- Added traceImpact and impactPath for typed dependency tracing. The service demo compares potential dependents of the payments table across two revisions.
- Fixed React data updates without onIssues, initial event delivery, pending layout changes, restoring empty view state, grouped Worker input and path replay after folding.
- Added invalid-shape diagnostics, stricter layout cache checks, deterministic shortest join ranking and a fast path for fixed coordinates.
- Added tarball consumer tests, source staging and browser regressions. Registry publication is disabled.

Based on [kgstrata](https://github.com/iiwish/kgstrata). See LICENSE and THIRD_PARTY_NOTICES.md.
