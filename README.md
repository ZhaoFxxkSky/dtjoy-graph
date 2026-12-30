# dtjoy-graph

[简体中文](README.zh-CN.md) · [组件文档](https://zhaofxxksky.github.io/dtjoy-graph/) · [在线画布](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=business) · [Examples](https://zhaofxxksky.github.io/dtjoy-graph/examples/) · [Installation](https://zhaofxxksky.github.io/dtjoy-graph/guide/installation.html)

**dtjoy-graph is an open-source graph component library for Vue 3, React and TypeScript, independently maintained by [ZhaoFxxkSky](https://github.com/ZhaoFxxkSky).** Map service dependencies, trace data lineage and compare graph revisions using one data model.

[![Services, tables and a dashboard connected across three layers](docs/images/payments-layers.png)](https://zhaofxxksky.github.io/dtjoy-graph/previews/index.html?data=dependency&layers=3&layout=force&lang=en)

## Try it in the browser

| Task | Live example | What to try |
| --- | --- | --- |
| Diagnose an import | [JSON editor](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=diagnostics) | Select a problem to highlight the original JSON value and repair it before applying changes. |
| Arrange several cards | [Alignment example](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=align) | Align the top row to the payment service, then space the cards evenly. |
| Assess the impact of a schema change | [3D dependency graph](https://zhaofxxksky.github.io/dtjoy-graph/previews/index.html?data=dependency&layers=3&layout=force&lang=en) | Trace the sales dashboard back through billing to the payments table. |
| Monitor a service | [Business cards](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=business) | Change the latency from 382ms to 68ms and update the service status. |
| Build an editor | [Node palette](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=palette) | Drag in nodes, define input and output ports, then export Vue or React code. |
| Share a diagram | [Canvas playground](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=edge&map=1) | Animate edges, group nodes and export a workspace, PNG or SVG. |

## Use it in your app

The packages are not on npm yet. Try the [playground](https://zhaofxxksky.github.io/dtjoy-graph/playground.html) now. After the npm release, run this command in your project.

```sh
pnpm add dtjoy-graph three@0.187.0
```

Save the shared graph as `data.ts`. Choose the Vue or React component below and place it in the same directory.

```ts
import type { StrataData } from 'dtjoy-graph/headless'

export const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: 'Services' }, { id: 'db', name: 'Tables' }],
  nodes: [
    { id: 'pay', layer: 'service', label: 'Payments' },
    { id: 'ledger', layer: 'db', label: 'Ledger' },
  ],
  relations: [{ id: 'write', source: 'pay', target: 'ledger', label: 'Writes' }],
}
```

### Vue

```vue
<script setup lang="ts">
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { data } from './data'
</script>

<template>
  <WorkspaceCanvas :data="data" light style="height: 360px" />
</template>
```

### React

```tsx
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import { data } from './data'

export default function App() {
  return <WorkspaceCanvas data={data} light style={{ height: 360 }} />
}
```

For editing, see [GraphCanvas](docs/components/graph.md) and the [workspace editor](docs/guide/graph-containers.md). [Workspace sessions](docs/guide/workspace-session.md) support HTTP or IndexedDB storage, autosave, conflict resolution and draft recovery. [Version history](docs/guide/workspace-versions.md) lets you retain older saves and restore one with undo support.

## Choose a package

| Package | Use it for |
| --- | --- |
| [`@dtjoy-graph/model`](packages/model) | Graph data types, validation and normalization without runtime dependencies |
| [`@dtjoy-graph/algorithm`](packages/algorithm) | Paths, cycles, neighborhoods and impact analysis. Depends only on the model. |
| [`@dtjoy-graph/layout`](packages/layout) | 2D and multilayer layouts. Use `/workspace` for 2D placement and alignment. |
| [`@dtjoy-graph/interaction`](packages/interaction) | Shared instances, saved views, `/gestures` and [plugin commands and navigation history](docs/guide/graph-plugins.md) via `/plugins` |
| [`@dtjoy-graph/editor`](packages/editor) | Transactions, undo and redo, patch streams and connection rules |
| [`@dtjoy-graph/core`](packages/core) | 3D rendering, workspace data and plugins. Use `/headless` for the combined API. |
| [`@dtjoy-graph/vue`](packages/vue) | Vue 3 workspaces, full-graph overviews and 3D views |
| [`@dtjoy-graph/react`](packages/react) | React workspaces, 3D views, path playback and comparison panels |
| [`@dtjoy-graph/workspace-image`](packages/workspace-image) | Browser-side PNG and SVG export |

The [package guide](https://zhaofxxksky.github.io/dtjoy-graph/guide/packages.html) covers individual packages and their dependencies. Choose either scoped packages or the full bundle per application. The 2D canvas works without WebGL.

[Data format](https://zhaofxxksky.github.io/dtjoy-graph/data.html) · [Connection rules](https://zhaofxxksky.github.io/dtjoy-graph/guide/connections.html) · [Named ports](https://zhaofxxksky.github.io/dtjoy-graph/guide/ports.html) · [Versioned saves](https://zhaofxxksky.github.io/dtjoy-graph/workspace-sync.zh-CN.html) · [API reference](https://zhaofxxksky.github.io/dtjoy-graph/reference/)

## Develop locally

Use Node.js 24 and pnpm 11.25.0.

```sh
git clone https://github.com/ZhaoFxxkSky/dtjoy-graph.git
cd dtjoy-graph
pnpm install --frozen-lockfile
pnpm docs:dev
```

Run `pnpm dev` for the standalone demo or `pnpm check` for type checking, unit tests, package checks and example builds. Pushes to `main` rebuild the VitePress site on GitHub Pages.

Before a release, [`pnpm verify:release`](CONTRIBUTING.md#release-check) installs a clean Git snapshot, tests real package archives, examples and docs, and writes `artifacts/release-check.json`.

[Security reports](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/ZhaoFxxkSky/dtjoy-graph/issues)

## License

[MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
