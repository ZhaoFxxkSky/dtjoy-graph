# @dtjoy-graph/algorithm

Paths, cycles, neighborhoods, search, mapping audits and impact reports for Node.js, Workers and browsers. The only runtime dependency is `@dtjoy-graph/model`. Build this local preview with `pnpm --filter @dtjoy-graph/algorithm... build` from the workspace root.

```ts
import { createAnalysisIndex, type StrataData } from '@dtjoy-graph/algorithm'

export function pathsFrom(data: StrataData, source: string, targets: string[]) {
  const index = createAnalysisIndex(data)
  return targets.map(target => index.shortestPath({ source, target }))
}
```

Reuse the index for queries against the same graph. Build a new one after a change. Each reachable target returns the ordered node and relation IDs. An unreachable target returns `null`.
