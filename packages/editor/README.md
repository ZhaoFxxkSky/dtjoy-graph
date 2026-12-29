# @dtjoy-graph/editor

Validate connections and edit graphs without a renderer. Build locally with `pnpm --filter @dtjoy-graph/editor... build`.

Use `createGraphEditor(data)` for standalone transactions, `createWorkspacePatchStore(data)` for versioned patches, or `bindGraphEditor(graph)` for a shared instance. The following example uses both the editor and interaction packages.

```ts
import { bindGraphEditor } from '@dtjoy-graph/editor'
import { createGraphInstance, type StrataData } from '@dtjoy-graph/interaction'

export function open(data: StrataData) {
  const graph = createGraphInstance(data)
  const editor = bindGraphEditor(graph, { historyLimit: 50 })
  function rename(id: string, label: string) {
    return editor.apply({ type: 'updateNode', id, changes: { label } }, { selectedIds: [id] })
  }
  return { graph, editor, rename }
}
```

Keep one writer per graph. Each changed batch publishes data and selection together. Undo and redo restore both, preserving the current view mode. External data replacement invalidates history. Failed validation preserves it. Subscriber failures are reported after publication.

For just the connection checks import `validateWorkspaceConnection` and `reconnectWorkspaceRelation` from `@dtjoy-graph/editor/connections`.

## Nested containers

Import `graphContainerPlugin` and `planGraphContainer` from `@dtjoy-graph/editor/containers`. Install the plugin on the same graph as the editor. Grouping adds a node of type `container` and updates the `parent` of same-layer siblings. Direct container edges block dissolution to protect business relationships.

```ts
import { bindGraphEditor } from '@dtjoy-graph/editor'
import { graphContainerPlugin } from '@dtjoy-graph/editor/containers'
import { createGraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import type { GraphInstance } from '@dtjoy-graph/interaction'

export function enableContainers(graph: GraphInstance) {
  const plugins = createGraphPluginHost(graph)
  const editor = bindGraphEditor(graph)
  const containers = plugins.use(graphContainerPlugin(editor, { history: true }))
  return { plugins, editor, containers }
}
```

Pass the graph and plugin host to `GraphCanvas`. Enable `showContainers` for outlines and `moveSubtrees` for dragging. Dispose the plugin host on unmount.
