# @dtjoy-graph/layout

Compute 2D and multilayer positions in Node.js, Workers or the browser. Build this local preview with `pnpm --filter @dtjoy-graph/layout... build` from the workspace root.

```ts
import { layoutWorkspace, type StrataData, type WorkspacePosition } from '@dtjoy-graph/layout/workspace'

export function arrange(data: StrataData, previous?: ReadonlyMap<string, WorkspacePosition>) {
  return layoutWorkspace(data, { mode: 'tree', direction: 'LR', previous })
}
```

The 2D entry also exports `alignWorkspace`, `snapWorkspace` and `resolveWorkspaceOverlaps`. Installing the package includes `d3-force` for multilayer placement. The 2D entry leaves it unloaded.

```ts
import { layoutStrata, layoutToJSON, resolve, type StrataData } from '@dtjoy-graph/layout'

export function precompute(data: StrataData) {
  return layoutToJSON(layoutStrata(resolve(data).resolved, { mode: 'force' }))
}
```

The `/internals` entry is reserved for the matching core engine and worker version.
