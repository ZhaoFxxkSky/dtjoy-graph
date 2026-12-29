# Examples

[简体中文](#中文)

Eight self-contained projects. [Vue](vue), [React](react) and the [headless CLI](headless) use the individual `@dtjoy-graph/*` packages. The other five use the full `dtjoy-graph` package.

| Directory | Shows | Extra packages |
|---|---|---|
| [`workspace`](workspace) | Controlled SVG topology, custom service cards and edit policy | React, React DOM and Vite React plugin |
| [`vue`](vue) | 2D order flow at `/live.html`, incremental updates and 3D order lineage | Vue 3.5, Three.js |
| [`impact`](impact) | Search, choose a root, follow dependents, replay paths, read the text fallback | React, React DOM and the Vite React plugin |
| [`headless`](headless) | Verify changed evidence in CI and export a two-revision review | Node 24 |
| [`vanilla`](vanilla) | `new Strata()` + `setData`, no framework, no kgdiff | — |
| [`react`](react) | `<StrataCanvas>` with `<LayerList>` and `<NodeTip>` | React, React DOM, Three.js and the Vite React plugin |
| [`diff`](diff) | Version comparison with `dtjoy-graph/diff` and a hand-written panel | `@kgdiff/core`, `@kgdiff/scene`, `@kgdiff/compute` |
| [`plugin`](plugin) | Two custom plugins: an overlay (highlight one node type) and a take-over mode (one node and its neighbours), both in [docs/plugins.md](../docs/plugins.md#writing-a-plugin) | — |

## Run inside this repository

Use Node 24 and pnpm 11.25.0 at the repository root. Each `workspace:*` dependency links to a local package and reads its built output. For the three examples below, build the individual packages first, then choose one command.

```sh
pnpm install --frozen-lockfile
pnpm build:packages
pnpm -C examples/vue dev
pnpm -C examples/react dev
pnpm -C examples/headless demo
```

For the other examples, run `pnpm build` to generate both the individual packages and the full package. Then run a command such as `pnpm -C examples/impact dev`. CI uses `pnpm build:examples` to type-check and build the seven browser projects and run the CLI tests.

## Use one outside this repository

These packages are local previews. Copy an example without its generated `node_modules` and `dist` folders. Put each required tarball next to the copied `package.json`, then replace each `workspace:*` with the corresponding `file:./` path.

```diff
-    "@dtjoy-graph/core": "workspace:*",
+    "@dtjoy-graph/core": "file:./dtjoy-graph-core-0.46.0-alpha.0.tgz",
```

- Run `pnpm pack:packages` at the repository root to generate the archives in `artifacts/`. The CLI uses algorithm and model. Vue and React use core, model, algorithm, layout, interaction, editor and the matching framework archive.
- For the other five projects, run `pnpm build` and `pnpm pack` at the root and use the resulting `dtjoy-graph` archive.

For the scoped packages, create `pnpm-workspace.yaml` in the copy so indirect dependencies resolve locally. For the CLI keep only the model override. Match filenames to the version you built.

```yaml
packages: []
autoInstallPeers: false
overrides:
  '@dtjoy-graph/model': 'file:./dtjoy-graph-model-0.46.0-alpha.0.tgz'
  '@dtjoy-graph/algorithm': 'file:./dtjoy-graph-algorithm-0.46.0-alpha.0.tgz'
  '@dtjoy-graph/layout': 'file:./dtjoy-graph-layout-0.46.0-alpha.0.tgz'
  '@dtjoy-graph/interaction': 'file:./dtjoy-graph-interaction-0.46.0-alpha.0.tgz'
  '@dtjoy-graph/editor': 'file:./dtjoy-graph-editor-0.46.0-alpha.0.tgz'
  '@dtjoy-graph/core': 'file:./dtjoy-graph-core-0.46.0-alpha.0.tgz'
```

Run `pnpm install` in the copy, then `pnpm dev` for a browser app or `pnpm demo` for the CLI.

---

## 中文

共八个独立项目。[Vue](vue)、[React](react) 和[命令行示例](headless) 直接使用 `@dtjoy-graph/*` 分包，其余五个使用全量包 `dtjoy-graph`。

| 目录 | 演示什么 | 另装的包 |
|---|---|---|
| [`workspace`](workspace) | 可编辑的 SVG 拓扑、自定义节点和宿主校验 | React、React DOM 和 Vite React 插件 |
| [`vue`](vue) | `/live.html` 的二维订单履约、增量回放和三维订单血缘 | Vue 3.5、Three.js |
| [`impact`](impact) | 搜索变更起点、反查依赖、路径回放和无 WebGL 文本视图 | React、React DOM 和 Vite React 插件 |
| [`headless`](headless) | 在 CI 比较依赖证据，导出双版本报告 | Node 24 |
| [`vanilla`](vanilla) | `new Strata()` + `setData`，不用框架，不装 kgdiff | — |
| [`react`](react) | `<StrataCanvas>` 加 `<LayerList>`、`<NodeTip>` | React、React DOM、Three.js 和 Vite React 插件 |
| [`diff`](diff) | 用 `dtjoy-graph/diff` 对比两版，面板是手写的 | `@kgdiff/core`、`@kgdiff/scene`、`@kgdiff/compute` |
| [`plugin`](plugin) | 自己写的两个插件：一个叠加层（高亮某一类节点），一个接管模式（只看一个节点和它的邻居），都在 [docs/plugins.zh-CN.md](../docs/plugins.zh-CN.md) 里 | — |

### 在仓库中运行

使用 Node 24 和 pnpm 11.25.0。示例用 `workspace:*` 链接到对应的本地包，并读取包内 `dist/` 的构建结果。在仓库根目录安装依赖并构建分包，再从最后三条命令中任选一条。

```sh
pnpm install --frozen-lockfile
pnpm build:packages
pnpm -C examples/vue dev
pnpm -C examples/react dev
pnpm -C examples/headless demo
```

其余五个示例先运行 `pnpm build` 构建分包和全量包，再启动目标项目。例如，`pnpm -C examples/impact dev` 启动影响分析应用。CI 运行 `pnpm build:examples` 检查并构建七个浏览器项目，同时执行命令行测试。

### 在仓库外运行

复制示例目录，跳过生成的 `node_modules` 和 `dist`。当前版本尚未发布到 npm，请把所需的 `.tgz` 放在副本的 `package.json` 旁边，将每条 `workspace:*` 依赖改为相应的 `file:./` 路径。

- 在根目录运行 `pnpm pack:packages` 将分包输出到 `artifacts/`。命令行项目使用 algorithm 和 model，按上方 YAML 示例仅保留 model 的覆盖。Vue 和 React 示例使用各自的框架包及 core、model、algorithm、layout、interaction 和 editor，需保留六个覆盖项。
- 其余五个项目使用全量包。在根目录执行 `pnpm build` 和 `pnpm pack`，使用生成的 `dtjoy-graph` 压缩包。

在副本目录执行 `pnpm install`。浏览器项目运行 `pnpm dev`，命令行项目运行 `pnpm demo`。
