# Contributing

Thanks for looking. dtjoy-graph is still at 0.x, so the API can still change; issues that question the design are as welcome as pull requests.

## Setup

You need Node 24 and pnpm (the version is in `packageManager` in `package.json`; `corepack enable` picks it up).

```sh
pnpm install
pnpm dev             # demo page, http://localhost:5207
pnpm docs:dev        # VitePress, http://127.0.0.1:5174
pnpm docs:build      # build the component, demo and docs, then check links
pnpm docs:check      # verify generated Vue/React apps and exercise built docs in Chromium
pnpm typecheck       # tsc -b
pnpm typecheck:packages  # check all workspace packages directly from source, before building
pnpm test            # vitest
pnpm test:e2e        # Playwright, port 5217 by default
pnpm bench:10k       # 5 runs, writes artifacts/benchmark-10000.json
pnpm bench:viewport  # Chromium, fixed 10k and 50k grids, full view, pan and hit tests
pnpm bench:stream         # 5 cooperative runs, writes artifacts/benchmark-stream-10000.json
pnpm bench:stream --sync  # 5 synchronous runs, writes artifacts/benchmark-stream-sync-10000.json
pnpm check:source    # check the public source file list
pnpm check:git       # compare tracked and unignored files with the public list
pnpm test:source     # exercise the checks in disposable repositories
pnpm check:consumer  # install and exercise the built package in a temporary project
pnpm build           # workspace packages and standalone compatibility bundle
pnpm build:packages  # use pnpm's dependency order
pnpm test:packages   # focused tests for individual packages
pnpm pack:packages   # one archive per workspace package in artifacts/
pnpm check:packages  # isolated installs and declaration checks for the archives
pnpm check:pack      # checks the build output and the package contents (run build first)
pnpm build:demo      # demo page: demo/dist/
pnpm build:examples  # type-checks and builds examples/* (run build first)
pnpm check:types-compat  # optional, needs network: type-checks the packed package on several TypeScript × @types/three versions (run build first)
pnpm check:bundlers      # optional, needs network: builds the packed package with Vite, webpack, Rollup, esbuild, Parcel and Next.js (run build first)
```

Run `pnpm check`, `pnpm check:consumer` and `pnpm check:packages` before sending a change. Add intended public source paths to `scripts/source-files.txt`. CI runs on Node 24 on Linux and Windows. For browser tests, install Chromium with `pnpm exec playwright install chromium` or set `PLAYWRIGHT_CHANNEL=msedge` for an installed Edge. Set `DTJOY_TEST_PORT` to override the dedicated test port. To test Firefox, leave `PLAYWRIGHT_CHANNEL` unset, then run `pnpm exec playwright install firefox` and `pnpm exec playwright test --browser=firefox`. For WebKit use `pnpm exec playwright install webkit` and `pnpm exec playwright test --browser=webkit`.

Open [the local explorer](http://localhost:5207/?view=explore&lang=en) to try your own [JSON data](docs/data.md#local-json-import). Its adapter and file limits live in the demo. The reusable query is documented under [Neighborhoods](docs/headless.md#neighborhoods).

Other demo page query parameters include `?lang=zh|en` (the Chinese page shows the Three Kingdoms, the English one the Trojan War), `?data=dependency|threekingdoms|troy|shop` (choose `dependency` for payments or `shop` for the online store), `?layers=2|3` (`2|3|4` with `?data=shop`), `?stress=3000` (synthetic data), `?hero=person` (`?hero=table` with `?data=shop`), `?follow=1`, `?hidden=side` (`?hidden=onto` with `?data=shop`).

## Before committing

Review new source paths and add them to `scripts/source-files.txt`, one path per line in alphabetical order. Remove deleted paths. Keep local credentials, datasets and generated assets outside this list. `pnpm check:git` uses Git's ignore rules and works even in an extracted source archive. It leaves the working directory and index untouched.

After staging the intended changes, run these checks from the repository root.

```sh
git diff --cached --check
pnpm check:git --staged
git diff --cached --stat
```

`--staged` checks the full set of paths in the index, including previously tracked files. It also checks that the list itself has no unstaged edits. Review the actual changes with `git diff --cached` before committing.

## Layout of the repository

- `packages/model/src/` owns graph data types, normalization, validation, relation IDs, ports, locales and themes. Keep it free of runtime dependencies.
- `packages/algorithm/src/` owns graph queries, impact reports, search, filtering and mapping audits. It can depend only on the model.
- `packages/layout/src/` owns 2D layout, alignment, overlap removal, multilayer placement and layout serialization. Keep the `workspace` entry independent of the multilayer solver. Reserve `internals` for engine and worker integration.
- `packages/interaction/src/` owns graph membership, navigation state, revision notifications, view snapshots and bookmarks. Inject storage so the main entry runs in Node. Keep pointer and wheel handling in the separate `gestures` entry.
  - `plugins/` owns plugin lifetimes, menu targets, shortcuts and navigation history. Keep the runtime independent of the DOM, frameworks and renderer. The application owns the host across viewer mounts.
  - `expansion/` owns cancellable neighbor loading and fragment ownership. Keep it out of the main and plugin entries. Test concurrent requests and shared branches in `tests/graph-expansion.test.ts` and `e2e/graph-expansion.spec.ts`.
  - Keep command UI in `packages/core/src/bindings/graph/`. `commands.ts` owns the footer and lazily loads `command-input.ts` and `command-panel.ts`. `spatial-menu.ts` handles 3D picking. Run `e2e/graph-plugins.spec.ts` against both adapters after changing this path.
- `packages/editor/src/` owns transactions, patch streams, history for shared graphs and connection checks. Keep the `connections` entry independent of the transaction engine. A changed batch publishes data and selection together.
- `packages/core/src/` contains the engine, worker coordination, plugins and framework-independent bindings. Headless and SVG entries must remain independent of Three.js.
  - `bindings/graph/state.ts` resolves controlled props and routes requests from both adapters. Commit a multi-field gesture once. Keep cameras and transition phases local to each viewer.
  - `bindings/overview.ts` exposes the Canvas 2D viewer. Use the independent gesture entry here. Both framework overview entries must work without loading the full workspace or editor.
    Keep spatial lookup in `overview-index.ts`, exact clipping and level-of-detail decisions in `overview-scene.ts`, and screen-space collision checks in `overview-labels.ts`. Compare counts against a linear scan before comparing timings. See the [viewport benchmark](docs/research/overview-viewport.md).
  - `workspace-selection/` computes changes to frame membership, node styles and position locks. Keep file and editor validation consistent in `workspace-fields.ts`. Both adapters publish changes through `bindings/workspace-selection.ts`.
  - `workspace-edge/` prepares controlled endpoint, waypoint and appearance edits. Both frameworks use `bindings/edge-handles.ts` for SVG interaction and `bindings/graph/edge-tools.ts` for the toolbar panel.
  - `workspace-metrics/` validates and publishes transient node readings. The 2D components subscribe to immutable snapshots. The 3D renderer reads them during paint in `bindings/graph/metric.ts`. Keep transport and history in the host.
  - `bindings/workspace-node.ts` defines the shared node rendering context and positions HTML actions. Keep SVG content and badges separate from HTML controls for keyboard access and image export.
  - `bindings/workspace-extensions.ts` resolves per-type SVG styles and activation handlers for both frameworks. Keep extensions local to a canvas. Cover fallback order in `tests/workspace-extensions.test.tsx` and verify pointer, keyboard and SVG export behavior in `e2e/workspace-extensions.spec.ts`.
  - `bindings/workspace-motion.ts` owns the shared layout timeline and inert exit geometry. The two `workspace-motion.ts` framework adapters own subscriptions and cleanup. Keep transient frames out of positions, history and data callbacks.
  - `bindings/graph/appearance.ts` resolves 3D styles and callbacks on projection updates. Keep the WebGL frame loop free of host callbacks. `bindings/graph/focus.ts` coordinates local camera requests and search with the lazy 3D view. Verify both adapters in `e2e/graph-spatial.spec.ts`.
  - `bindings/graph.ts` is the stable adapter entry. Keep browser interactions in `bindings/graph/`, with only `space.ts` and its dependencies behind the dynamic 3D import. Vue and React map props, events and camera coordinates to this shared controller.
- `packages/react/src/` and `packages/vue/src/` implement each framework. Both depend on core via `workspace:*` and share its camera, state adapters and base CSS. Import across package boundaries only by exported package names.
- `packages/workspace-image/src/` contains the standalone browser image exporter. It has no runtime dependencies.
- Each package builds its own JS and declarations in its own `dist/`. Run `pnpm --filter @dtjoy-graph/vue... build` for Vue and its dependencies. The root builds a separate compatibility archive from the same sources. Its declarations use relative paths so a single tarball still works.
- The demo and tests use `tsconfig.paths.json` to load sources. The example apps use built packages through pnpm workspace links.
- `docs/`: documentation. English pages with a `*.zh-CN.md` counterpart. Read `docs/design.md` before changing how things look.
- `tests/`: tests. Library tests use the fixed data in `tests/fixtures/`, not the demo data; `tests/saga.test.ts` and `tests/data.test.ts` cover the demo data (the Three Kingdoms and the Trojan War; the online store).
- `scripts/check-pack.mjs`: checks on the built package. `scripts/compat-types.mjs` (`pnpm check:types-compat`): packs the library, installs it in a temporary directory with TypeScript 5.2 / 5.6 / latest × `@types/three` 0.160 / 0.170 / 0.187 and type-checks every entry with `skipLibCheck: false` under `moduleResolution` `bundler` and `nodenext`. It needs network and takes a few minutes, so it is not part of CI; run it before a release and when you touch exported types. A combination that fails only because `@types/three` itself does not compile with that TypeScript is reported separately (a control file importing only `three` fails too). `scripts/check-bundlers.mjs` (`pnpm check:bundlers`): installs the packed library (strict pnpm) into one small project per bundler (Vite 8 and 6, webpack 5, Rollup with `importMetaAssets()`, esbuild with the `wasm` option, Parcel 2 with `packageExports`, Next.js 16 with Turbopack and with `--webpack`, statically exported), builds each and checks that kgdiff's three `.wasm` files are in the output. With `--serve` it then serves all builds and a summary page that runs each one in an iframe (core, path, headless, version comparison) and lists `ok` / `err` per bundler; open it in a browser. `--only vite8,webpack5` picks bundlers; `--dir <path> --serve --skip-build` serves an earlier build again. It needs network and several minutes; run it before a release and when you touch how the diff entry loads kgdiff.
- `.github/workflows/ci.yml` runs the test suite on Linux and Windows.
- `.github/workflows/pages.yml` builds the VitePress site on pushes to `main` and deploys only `docs/.vitepress/dist/` to [GitHub Pages](https://zhaofxxksky.github.io/dtjoy-graph/). To check the same subpath locally, set `DOCS_BASE=/dtjoy-graph/` for both `pnpm docs:build` and `pnpm docs:preview`.

## Module boundaries

Someone who only wants the 3D view should not have to ship kgdiff and its WebAssembly. Someone who only needs the layout should not have to ship three.js. The import graph enforces this:

```
dtjoy-graph/headless          validate, normalize, layout, audit, stage, bridges, locale, theme, types
  ▲                        no three, no kgdiff, no react
  │
dtjoy-graph                   Strata, renderer, plugin contract   (+ three)
  ▲
  ├── dtjoy-graph/internals   buildModel, Styler, renderer types  no kgdiff, no react; not re-exported by dtjoy-graph
  ├── dtjoy-graph/path        pathPlugin                          no kgdiff
  ├── dtjoy-graph/diff        diffPlugin, kgdiff adapter          the only user of @kgdiff/*
  ├── dtjoy-graph/audit       auditPlugin                         no kgdiff
  └── dtjoy-graph/react       StrataCanvas, hooks, panels         (+ react), no kgdiff
        ├── dtjoy-graph/react/path   PathList                     (+ dtjoy-graph/path), no kgdiff
        ├── dtjoy-graph/react/diff   DiffPanel                    (+ dtjoy-graph/diff)
        └── dtjoy-graph/react/audit  AuditPanel                   (+ dtjoy-graph/audit), no kgdiff
```

| Entry (source file) | three | react | kgdiff | path code | diff code |
|---|---|---|---|---|---|
| `dtjoy-graph/headless` (`headless.ts`) | no | no | no | no | no |
| `dtjoy-graph` (`index.ts`) | yes | no | no | no | no |
| `dtjoy-graph/internals` (`internals.ts`) | yes | no | no | no | no |
| `dtjoy-graph/path` (`path/index.ts`) | yes | no | no | yes | no |
| `dtjoy-graph/diff` (`diff/index.ts`) | yes | no | yes | no | yes |
| `dtjoy-graph/audit` (`audit/index.ts`) | yes | no | no | no | no |
| `dtjoy-graph/react` (`react/index.ts`) | yes | yes | no | no | no |
| `dtjoy-graph/react/path` (`react/path.tsx`) | yes | yes | no | yes | no |
| `dtjoy-graph/react/diff` (`react/diff.tsx`) | yes | yes | via `../diff` | no | yes |
| `dtjoy-graph/react/audit` (`react/audit.tsx`) | yes | yes | no | no | no |

Each entry may import the ones above it in the tree. Rules:

- **Only `packages/core/src/diff/` may import `@kgdiff/*`.** Not the core, not path replay, not headless, not even with `import type` (type imports pull declarations into the `.d.ts` closure too).
- **The import closure of `headless.ts` must not contain `three`** and must not touch `renderer/`.
- The core entry does not import `path/` or `diff/`. Plugins talk to the core only through `StrataPlugin` / `StrataContext`.
- **The six core entries must not import `react`.** `react/index.ts`, `react/path.tsx` and `react/audit.tsx` must not reach kgdiff; `react/diff.tsx` gets it only through `../diff`.

`tests/modules.test.ts` walks the source imports and enforces these rules; `pnpm check:pack` checks them again on the build output (including shared chunks). When adding an entry, update the package exports, `tsconfig.paths.json`, the import tests and the consumer checks. The build reads its entry list from each package manifest.

## Dependencies

- `d3-force` is a runtime dependency.
- `three` is a peer dependency; `@kgdiff/*` (`core`, `layout`, `scene`, `compute`), `react`, `react-dom` and `@types/three` are optional peers. `@kgdiff/compute` is also a dependency of `@kgdiff/core`, but `packages/core/src/diff/` imports it directly (the `wasm` option), so it is listed: with pnpm's strict layout a transitive dependency does not resolve. They are also dev dependencies for development.
- The library build (`vite.config.ts`) treats all of them as external.

## Adding a language

Users can add a language at runtime with `registerLocale` (see `docs/theming-and-i18n.md`); nothing in the library has to change. To ship one as **built in**:

1. In `packages/model/src/locale.ts`, add the code to `BuiltinLocale`.
2. Add a table typed `Record<MessageKey, string>` next to `ZH_CN`, translating every key of the English table. The compiler rejects a table with a missing key. Keep every `{placeholder}`.
3. Add it to `MESSAGES`.
4. Extend `tests/locale.test.ts` (all keys present, placeholders preserved, codes unchanged).
5. Version comparison descriptions are written by kgdiff, whose `Locale` is `'en' | 'zh-CN'` today; `builtinLocaleOf` maps other languages to one of those. A new language in kgdiff needs a change in [kgdiff](https://github.com/iiwish/kgdiff) first.
6. Mention the language in `docs/theming-and-i18n.md` (and its Chinese counterpart) and in `CHANGELOG.md`.

## Running the examples

The examples use the built library, so build first:

```sh
pnpm install
pnpm build
pnpm build:examples          # all of them: tsc --noEmit + vite build
cd examples/react && pnpm dev   # one of them, with a dev server
```

When you change a public API, update the examples and the docs in the same change. The plugin example (`examples/plugin/src/highlight-type.ts`) is also quoted in full in `docs/plugins.md` and `docs/plugins.zh-CN.md`; keep the three in sync.

## Documentation

- Every page in `docs/` exists in English (`name.md`) and Simplified Chinese (`name.zh-CN.md`). Change both.
- Code samples import from package names (`dtjoy-graph`, `dtjoy-graph/react`, …), never from `src/`.
- Option names, events, error codes and issue codes in the docs must exist in the source. Check them when you rename something.
- Be concrete and plain. State limits plainly.

## Code style

Relative imports inside each package’s `src/` carry the `.js` extension (`import { resolve } from './resolve.js'`, `from '../diff/index.js'`). The `.d.ts` files keep these paths as written, and TypeScript projects using `"module": "NodeNext"` reject extensionless ones. `tests/modules.test.ts` and `pnpm check:pack` both check this.

Never index a plain object with a string that comes from the data (ids, types, layer or grouping ids): `constructor` or `__proto__` would read the prototype. Use a `Map`, an `Object.create(null)` record, or `Object.hasOwn`.

Comments explain why, not what the code does.

- **Public API: JSDoc in English.** Everything users see in their editor must match the English docs: JSDoc (`/** … */`) on what `dtjoy-graph`, `dtjoy-graph/headless`, `dtjoy-graph/path`, `dtjoy-graph/diff` and `dtjoy-graph/react*` export, on public members of exported classes and on option fields. `pnpm check:pack` fails when a public `.d.ts` (the list `PUBLIC_DTS` in `scripts/check-pack.mjs`) contains a Han character, comments included; a new public file goes into that list.
- **Implementation: comments in Simplified Chinese.** Comments inside function bodies, on non-exported code, and on private members. On a private member of a public class use `//`, not `/** */`: TypeScript copies JSDoc of private members into the `.d.ts`. `dtjoy-graph/internals` (not covered by semver) may keep Chinese JSDoc.
- **Declarations must work with older toolchains.** Annotate members whose inferred type would carry type arguments that older versions do not know: `readonly scene: Scene = new Scene()`, not an inferred `Scene<Object3DEventMap>` (not generic in `@types/three` < 0.184); `world: Float32Array`, not an inferred `Float32Array<ArrayBuffer>` (TypeScript ≥ 5.7). `check:pack` rejects both patterns.

## Local releases

Run `pnpm check`, `pnpm check:consumer`, and `pnpm test:e2e` (install Chromium with `pnpm exec playwright install chromium` first). Set PLAYWRIGHT_CHANNEL=msedge to use a local Edge installation. The consumer check installs a tarball in a fresh temporary directory without workspace aliases.

Review new source paths and add them to `scripts/source-files.txt`. Run `node scripts/check-source.mjs --stage` to assemble a fresh source tree under artifacts. Review its contents, including screenshots and example data, before sharing. Do not add local exports, company schemas, secrets or build outputs. Use synthetic examples for issue reports.

The package is private while the registry name and release owner are undecided. Only local packaging is configured. Preserve LICENSE and THIRD_PARTY_NOTICES.md in any redistribution. The upstream change record is archived in docs/upstream-changelog.md.
