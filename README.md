# dtjoy-graph

[简体中文](README.zh-CN.md) · [组件文档](https://zhaofxxksky.github.io/dtjoy-graph/) · [在线画布](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=business) · [Examples](https://zhaofxxksky.github.io/dtjoy-graph/examples/) · [Download](https://zhaofxxksky.github.io/dtjoy-graph/guide/installation.html)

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

Get the public preview from the [download page](https://zhaofxxksky.github.io/dtjoy-graph/guide/installation.html), or run `pnpm docs:prepare` in an installed checkout to build this version in `docs/public/downloads/`. Packages are not on npm yet. Copy the full `.tgz` archive to your Vue or React project root and use its actual filename.

```sh
pnpm add ./dtjoy-graph-0.28.0-alpha.0.tgz three@0.187.0
```

This React component shows a service writing to a table. See the [quick start](https://zhaofxxksky.github.io/dtjoy-graph/guide/quick-start.html) for Vue and React examples with selection handlers.

```tsx
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: 'Services' }, { id: 'db', name: 'Tables' }],
  nodes: [
    { id: 'pay', layer: 'service', label: 'Payments' },
    { id: 'ledger', layer: 'db', label: 'Ledger' },
  ],
  relations: [{ id: 'write', source: 'pay', target: 'ledger', label: 'Writes' }],
}

export default function App() {
  return <WorkspaceCanvas data={data} light style={{ height: 360 }} />
}
```

## Choose a package

| Package | Use it for |
| --- | --- |
| [`@dtjoy-graph/core`](packages/core) | 3D rendering, layouts, paths and impact analysis. Use `/headless` in Node.js. |
| [`@dtjoy-graph/vue`](packages/vue) | Vue 3 workspaces, full-graph overviews and 3D views |
| [`@dtjoy-graph/react`](packages/react) | React workspaces, 3D views, path playback and comparison panels |
| [`@dtjoy-graph/workspace-image`](packages/workspace-image) | Browser-side PNG and SVG export |

The [package guide](https://zhaofxxksky.github.io/dtjoy-graph/guide/packages.html) covers individual archives and their dependencies. Choose either scoped packages or the full bundle per application. The 2D canvas works without WebGL.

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

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/ZhaoFxxkSky/dtjoy-graph/issues)

## License

[MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
