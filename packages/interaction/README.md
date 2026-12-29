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

## Plugin commands

```ts
import { createGraphInstance, type StrataData } from '@dtjoy-graph/interaction'
import { createGraphPluginHost, navigationHistoryPlugin } from '@dtjoy-graph/interaction/plugins'

export function session(data: StrataData) {
  const graph = createGraphInstance(data)
  const plugins = createGraphPluginHost(graph)
  const history = plugins.use(navigationHistoryPlugin({ limit: 50 }))
  return { graph, plugins, history }
}
```

Pass `graph` as `instance` and `plugins` as `plugins` to one or more `GraphCanvas` components. Use `history.back()` and `history.forward()` to navigate selections, folds, filters and modes. Data replacement resets the history. Call `plugins.dispose()` when the session ends. The main entry works without importing the optional plugin runtime.

Set `commandPalette` on the viewer to enable search with Ctrl+K or ⌘K. A command can opt into context menus with `menu: ['node', 'edge', 'canvas']`, register a shortcut such as `Alt+J` and hide its footer button with `toolbar: false`. Use `plugins.menu(target)` and `plugins.run(id, target)` for a custom menu. The optional second argument of `enabled` and `run` identifies the clicked object without changing selection. The host checks `graph.has(kind, id)` again before dispatch.

For a custom browser surface import `attachGraphGestures` from `@dtjoy-graph/interaction/gestures`. Set `touch-action: none` on the element. The transform callback receives a scale, anchor and destination in local CSS pixels. Call `cancel()` on scene replacement and `dispose()` on unmount.

## Load neighbors on demand

Install `graphExpansionPlugin` from `@dtjoy-graph/interaction/expansion` on the same host. Supply `load(id, { signal, state })` and return a fragment with `nodes`, `relations` and optional `layers`. Pass `signal` to your transport. `expand(id)`, `cancel(id)`, `collapse(id)` and `collapseAll()` are also available through the returned API.

The default limits are 60 nodes and 200 relations. Replacing the source cancels outstanding requests. Call `collapseAll()` before disposal if you want the original data back. See the [Vue and React guide](https://zhaofxxksky.github.io/dtjoy-graph/guide/graph-expansion.html).
