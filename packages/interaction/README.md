# @dtjoy-graph/interaction

Share a graph, selection, filter, folded nodes and 2D or 3D mode between viewers. The main entry runs without browser globals or a renderer. Build locally with `pnpm --filter @dtjoy-graph/interaction... build`.

```ts
import { createGraphInstance, type StrataData } from '@dtjoy-graph/interaction'

export function open(data: StrataData) {
  const graph = createGraphInstance(data)
  const stop = graph.subscribe(({ current }) => console.log(current.revision))
  return { graph, stop }
}
```

Pass the same instance to Vue and React `GraphCanvas`. Call `stop()` when the host no longer needs notifications. Treat data as immutable and publish replacements with `graph.update({ data })`.

For a custom browser surface import `attachGraphGestures` from `@dtjoy-graph/interaction/gestures`. Set `touch-action: none` on the element. The transform callback receives a scale, anchor and destination in local CSS pixels. Call `cancel()` on scene replacement and `dispose()` on unmount.
