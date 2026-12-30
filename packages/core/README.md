# @dtjoy-graph/core

Graph instances, the Three.js engine, plugins and the combined headless API for dtjoy-graph. Build this local preview with `pnpm --filter @dtjoy-graph/core... build` from the workspace root.

For a single task, use `@dtjoy-graph/model`, `@dtjoy-graph/algorithm` or `@dtjoy-graph/layout`. Shared graph state lives in `@dtjoy-graph/interaction` and transaction history in `@dtjoy-graph/editor`. The combined headless entry exposes `createGraphInstance` and `bindGraphEditor`.

Use `createWorkspaceSession` from `@dtjoy-graph/core/session` to bind the graph and editor to versioned storage. This optional entry supports explicit saves, bounded autosave, undo during writes and conflict previews without framework or DOM dependencies.

For local persistence, `@dtjoy-graph/core/indexeddb` exports `openIndexedDBWorkspaceStorage`. Pass `watch: store.subscribe` to the session to refresh across tabs. Serialize `session.exportDraft(key)` when recovery is needed and use `restoreWorkspaceSession` from the session entry to reopen it. Close the session and storage when done.

Use the headless entry in a Node script or a 2D application.

```ts
import { layoutWorkspace, type StrataData } from '@dtjoy-graph/core/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: 'Services' }],
  nodes: [{ id: 'billing', label: 'Billing', layer: 'service' }],
  relations: [],
}
const positions = layoutWorkspace(data)
```

The main entry exports the 3D engine and requires a compatible `three` peer. The `/path`, `/audit` and `/diff` plugins use that engine. Install the `@kgdiff/core`, `@kgdiff/compute` and `@kgdiff/scene` peers for `/diff`. The `/workspace` and `/bindings` entries provide shared adapters for Vue and React.

The separate `/workspace-worker` entry is intended for a bundler's Worker loader. The 3D engine ships its own layout worker in `dist/layout/worker.js`.

MIT. See the license and third-party notices included in the package.
