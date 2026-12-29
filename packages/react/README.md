# @dtjoy-graph/react

Components for React 18 or 19. This local preview depends on the same version of @dtjoy-graph/core.
For a workspace build, run `pnpm --filter @dtjoy-graph/react... build` from the repository root.
See the [package guide](https://zhaofxxksky.github.io/dtjoy-graph/guide/packages.html) for imports and framework requirements.

## 2D workspace

With `GraphCanvas`, `handleRef.current?.focusNode(id, { duration: 360 })` frames a node in either view. Use `spatial` on a node or edge extension to customize WebGL labels, glyphs and arcs. Node activation handlers run in both views.

Set `incremental` to keep existing 2D centers and manual camera settings when replacing graph data. Combine it with `motion` to bring new nodes in from the nearest existing neighbor. Call `fit()` to show the entire graph again.

Set `motion={true}` to animate layout and membership changes on `WorkspaceCanvas` or `GraphCanvas`. Use `motion={{ layout: 320, enter: 180, exit: 160, flow: false }}` to tune durations in milliseconds and disable moving edges. `motion={false}` also disables 2D/3D transitions.

Both `GraphCanvas` in 2D and `WorkspaceCanvas` accept `extensions`. Import the `WorkspaceExtensions` type from `@dtjoy-graph/react/workspace`. Map node types to SVG renderers and relation types to styles, path overlays and labels. Return `false` from `onActivate` to handle a click or keyboard activation without changing the selection.

For a standalone read-only viewer, import `WorkspaceOverview` from `@dtjoy-graph/react/overview` with the same workspace stylesheet.

```ts
import { WorkspaceCanvas, WorkspaceOverview } from '@dtjoy-graph/react/workspace'
import '@dtjoy-graph/react/workspace.css'
import type { StrataData } from '@dtjoy-graph/core/headless'
```

Use a container with an explicit height. This entry works without Three.js. The 3D StrataCanvas is available from `@dtjoy-graph/react` and requires a compatible `three` peer.

MIT. See the license and third-party notices included in the package.
