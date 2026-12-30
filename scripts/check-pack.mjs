#!/usr/bin/env node
// 构建后检查库的产物（先跑 pnpm build）：
// - 每个入口的 js 和 d.ts 齐全，React 和 Vue 的样式入口均可按包名解析
// - 仅 diff 入口引用 kgdiff，headless 和 SVG 工作区均不引用 three
// - React 和 Vue 的入口各自从外部引入框架，互相隔离，核心不依赖任何框架
// - 核心入口的 js 不转出底层入口的运行时（buildModel、Styler……）
// - three 没被打进来；没有 .wasm
// - 布局的 Web Worker（dist/layout/worker.js）自成一体，引用它的地方写成打包器都认的 new Worker(new URL(…, import.meta.url))
// - 类型声明按包名能解析（bundler 和 NodeNext 两种模式），path 插件的模块增强仍然成立
// - .d.ts 里没有只有新版本才认的写法：带泛型参数的类型化数组（Float32Array<ArrayBuffer> 要 TS ≥ 5.7）、
//   three 的 Object3DEventMap（Scene<…>、Group<…> 在 @types/three < 0.184 下不是泛型）
// - 公开入口的类型声明里没有汉字：使用者在编辑器里悬停看到的是英文（dtjoy-graph/internals 不算）
// - pnpm pack 要打进包里的只有 dist（js、d.ts、React 面板的 css）、README（英文和中文）、LICENSE、CHANGELOG、package.json
import { runTool } from './run-tool.mjs'
import { deepStrictEqual, rejects } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DIST = join(ROOT, 'dist')
const CORE_ENTRIES = ['index', 'headless', 'internals', 'path/index', 'diff/index', 'audit/index']
const WORKSPACE = 'react/workspace'
const VUE = 'vue/index'
const VUE_WORKSPACE = 'vue/workspace'
const VUE_MINIMAP = 'vue/workspace-minimap'
const WORKER = 'workspace-layout.worker'
const IMAGE = 'workspace-image'
const SESSION = 'session/index'
const INDEXEDDB = 'indexeddb/index'
const PLUGINS = 'interaction/plugins/index'
const EXPANSION = 'interaction/expansion/index'
const CONTAINERS = 'editor/containers/index'
const OVERVIEWS = ['react/overview', 'vue/overview']
const GRAPH_ENTRIES = ['react/graph', 'vue/graph']
const VUE_ENTRIES = [VUE, VUE_WORKSPACE, 'vue/graph', 'vue/overview']
const REACT_ENTRIES = ['react/index', 'react/path', 'react/diff', 'react/audit', WORKSPACE, 'react/graph', 'react/overview']
const ENTRIES = [...CORE_ENTRIES, ...REACT_ENTRIES, ...VUE_ENTRIES, WORKER, IMAGE, PLUGINS, EXPANSION, CONTAINERS, SESSION, INDEXEDDB]
const STYLES = ['react/styles.css', 'react/workspace.css', 'vue/workspace.css']
// 0.55 separates generated ESM linking statements from source budgets.
// Rebuilding 0.54 with the same accounting gives 410259 bytes for the base,
// 24415 for GraphCanvas and 67323/40244 for the React/Vue workspaces.
const BASE_BYTES = 410_304
// Both adapters apply persisted display settings with explicit prop precedence.
const GRAPH_ADAPTER_BYTES = 24_448 + 320
const PLACEMENT_BYTES = 4_096
const SMART_BYTES = 2_048
const OVERLAP_BYTES = 3_072
const BUSINESS_BYTES = 2_304
// 按构建后的源码分段单独核算，新增功能不能挤占旧入口的预算。
const CANVAS_TOOLS = ['workspace-routing', 'layout/workspace-align', 'workspace-copy', 'workspace-templates']
// Fixed socket seeds share the existing orthogonal search grid.
const CANVAS_TOOLS_BYTES = 17_000 + 640
const CONSTRAINTS = ['workspace-catalog', 'editor/workspace-connections', 'model/workspace-ports', 'workspace-port-route']
// Includes the two-sided port router and reconnect validation.
const CONSTRAINT_BYTES = 10_500
const WORKSPACE_SYNC = ['workspace-http', 'workspace-sync', 'workspace-merge', 'workspace-replica']
const WORKSPACE_SYNC_BYTES = 12_500
// Shared canvas code is counted for each framework that ships it.
// React honors the same edge and secondary label switches as Vue.
const WORKSPACE_BYTES = 67_392 + 192
const VUE_WORKSPACE_BYTES = 40_320
const VUE_BYTES = 12_000
// 仅计算 Vue 的分组框、连线绘制和动画模块，保留原入口的限制。
const VUE_DECORATION_BYTES = 6_500
const VUE_MINIMAP_BYTES = 5_884
const VUE_PORTS = 'vue/workspace-connections'
const VUE_PORTS_BYTES = 5_000 + 2_600
const IMAGE_BYTES = 10_500

const failures = []
const fail = (msg) => failures.push(msg)
const read = (p) => readFileSync(p, 'utf8')

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]))
}

if (!existsSync(DIST)) {
  console.error('dist/ 不存在：先跑 pnpm build')
  process.exit(1)
}

// 1. 入口都在
const manifest = JSON.parse(read(join(ROOT, 'package.json')))
for (const e of ENTRIES) {
  for (const ext of ['.js', '.d.ts']) if (!existsSync(join(DIST, e + ext))) fail(`缺 dist/${e}${ext}`)
}
for (const [name, target] of [['workspace-worker', WORKER], [IMAGE, IMAGE], [VUE_WORKSPACE, VUE_WORKSPACE],
  ['session', SESSION], ['indexeddb', INDEXEDDB], ['plugins', PLUGINS], ['expansion', EXPANSION], ['containers', CONTAINERS]]) {
  if (import.meta.resolve('dtjoy-graph/' + name) !== new URL('../dist/' + target + '.js', import.meta.url).href ||
      manifest.exports['./' + name]?.types !== './dist/' + target + '.d.ts') fail(`dtjoy-graph/${name} 入口或类型指向错误`)
}
for (const css of STYLES) {
  const file = join(DIST, css)
  if (!existsSync(file) || !read(file).trim()) fail(`样式表缺失或为空 dist/${css}`)
  else if (css.endsWith('/workspace.css')) {
    const source = read(file)
    const selectors = ['.ec-surface', '.ec-node', '.ec-guide', '.eco-surface', '.eco-canvas', '.ec-business-status', '.ec-business-value']
    if (css.startsWith('vue/')) selectors.push('.ec-surface.ec-vue', '.ec-minimap', '.ec-map-window')
    for (const selector of selectors) {
      if (!source.includes(selector)) fail(`dist/${css} 缺少 ${selector} 样式`)
    }
  }
  const declaration = css.replace(/\.css$/, css.endsWith('/workspace.css') ? '-css.d.ts' : '.d.ts')
  if (manifest.exports['./' + css]?.types !== './dist/' + declaration) fail(`样式类型 dtjoy-graph/${css} 指向错误`)
  if (import.meta.resolve('dtjoy-graph/' + css) !== new URL('../dist/' + css, import.meta.url).href)
    fail(`样式入口 dtjoy-graph/${css} 指向错误`)
}

// 按使用者的包名解析运行时入口，防止公开函数只出现在声明文件中。
for (const entry of ['dtjoy-graph', 'dtjoy-graph/headless']) {
  try {
    const api = await import(entry)
    if ('createGraphPluginHost' in api) fail(entry + ' must not include the optional graph plugin runtime')
    if ('exportWorkspaceImage' in api) fail(`${entry} 不应包含可选的图片导出入口`)
    for (const name of [
      'createAnalysisIndex', 'shortestPath', 'findCycles', 'createGraphEditor',
      'createGraphWorkspace', 'readGraphWorkspace', 'createWorkspaceHistory', 'layoutWorkspace',
      'workspaceTokens', 'createWorkspacePatchStore', 'createWorkspaceLayoutRunner',
      'createWorkspaceRouter', 'snapWorkspace', 'alignWorkspace', 'copyWorkspaceSelection', 'workspaceNodeTemplates', 'createWorkspaceNodeCatalog', 'validateWorkspaceConnection', 'reconnectWorkspaceRelation', 'workspacePortRoute',
      'createHttpWorkspaceStorage', 'createWorkspaceSync', 'mergeGraphWorkspaces',
    ]) {
      if (typeof api[name] !== 'function') fail(`${entry} 缺少运行时函数 ${name}`)
    }
    // 旧版同样导出这两个函数。通过 JSON 往返确认产物保留 v1 的扩展字段。
    const data = {
      version: 2, layers: [{ id: 'service', name: 'Services' }],
      nodes: ['billing', 'payments'].map(id => ({ id, layer: 'service', label: id })),
      relations: [{ id: 'pay', source: 'billing', target: 'payments' }],
    }
    const view = {
      positions: api.layoutWorkspace(data, { mode: 'layered', direction: 'LR' }), theme: 'ocean',
      nodeStyles: new Map([['payments', { template: 'detail', icon: 'service' }]]),
      edgeStyles: new Map([['pay', { pattern: 'dashed', flow: 'slow' }]]),
      frames: new Map([['checkout', { title: 'Checkout', color: '#0369ad', members: ['billing', 'payments'] }]]),
    }
    deepStrictEqual(new Set(view.positions.keys()), new Set(['billing', 'payments']))
    const runner = api.createWorkspaceLayoutRunner()
    try {
      deepStrictEqual(await runner.run(data), { engine: 'main', positions: view.positions })
    } finally {
      runner.dispose()
    }
    const file = JSON.parse(JSON.stringify(api.createGraphWorkspace(data, view)))
    deepStrictEqual(api.readGraphWorkspace(file), { data, view })
    deepStrictEqual(Object.hasOwn(file, 'routing'), false)
    for (const routing of ['curve', 'orthogonal', 'smart']) {
      const routed = JSON.parse(JSON.stringify(api.createGraphWorkspace(data, { ...view, routing })))
      deepStrictEqual(routed, { ...file, routing })
      deepStrictEqual(api.readGraphWorkspace(routed), { data, view: { ...view, routing } })
    }
    const boxes = new Map([...view.positions].map(([id, p]) => [id, { ...p, w: 146, h: 60 }]))
    const line = api.createWorkspaceRouter(boxes)('billing', 'payments')
    const bypass = api.createSmartWorkspaceRouter(data, new Map([
      ['billing', { x:-240, y:0, w:146, h:60 }], ['middle', { x:0, y:0, w:146, h:60 }],
      ['payments', { x:240, y:0, w:146, h:60 }],
    ]))(data.relations[0])
    deepStrictEqual(bypass.obstacleIds, ['middle'])
    deepStrictEqual(bypass.blocked, false)
    deepStrictEqual(bypass.d.includes('Q'), true)
    deepStrictEqual(line.blocked, false)
    deepStrictEqual(line.end, line.points.at(-1))
    deepStrictEqual(api.snapWorkspace(boxes, ['billing'], { x: 0, y: 5 }).delta, { x: 0, y: 0 })
    deepStrictEqual(api.alignWorkspace(boxes, ['billing', 'payments'], 'top'), view.positions)
    const locked = api.createGraphWorkspace(data, { ...view, lockedIds:['payments'] })
    deepStrictEqual(api.readGraphWorkspace(locked).view.lockedIds, ['payments'])
    const stack = new Map([['billing', boxes.get('payments')], ['payments', boxes.get('payments')]])
    const separated = api.resolveWorkspaceOverlaps(stack, { lockedIds:locked.lockedIds })
    deepStrictEqual(separated.movedIds, ['billing'])
    deepStrictEqual(separated.positions.get('payments'), view.positions.get('payments'))
    const copy = api.copyWorkspaceSelection(data, view, ['billing', 'payments'])
    deepStrictEqual(api.createGraphEditor(data).apply(copy.edits).relations.length, 2)
    deepStrictEqual(api.workspaceNodeTemplates().some(t => t.type === 'service'), true)
    deepStrictEqual(api.createWorkspaceNodeCatalog(), api.workspaceNodeTemplates())
    const storage = api.createHttpWorkspaceStorage('/board', {
      async fetch(url, init) {
        deepStrictEqual(url, '/board')
        if (init.method === 'GET') return Response.json(file, { headers: { ETag: '"1"' } })
        deepStrictEqual(init.method, 'PUT')
        deepStrictEqual(new Headers(init.headers).get('If-Match'), '"1"')
        deepStrictEqual(JSON.parse(init.body), { ...file, theme: 'orchid', routing: 'orthogonal' })
        return new Response(null, { status: 204, headers: { ETag: '"2"' } })
      },
    })
    const sync = api.createWorkspaceSync(await storage.load(), storage)
    const merge = api.mergeGraphWorkspaces(file, { ...file, theme: 'orchid' }, { ...file, routing: 'orthogonal' })
    deepStrictEqual(merge.conflicts, [])
    sync.edit(merge.workspace)
    await sync.save()
    deepStrictEqual(sync.snapshot().base.version, '"2"')
    deepStrictEqual(sync.snapshot().dirty, false)
  } catch (e) {
    fail(`${entry} 运行时检查失败，${e.message}`)
  }
}

// The browser exporter must be safe to import in an SSR process without a DOM.
try {
  const image = await import('dtjoy-graph/workspace-image')
  deepStrictEqual(typeof image.exportWorkspaceImage, 'function')
  deepStrictEqual(typeof image.WorkspaceImageError, 'function')
  await rejects(image.exportWorkspaceImage(null), error =>
    error instanceof image.WorkspaceImageError && error.code === 'invalid-target')
} catch (e) {
  fail(`dtjoy-graph/workspace-image 在 Node 中检查失败，${e.message}`)
}

for (const name of [WORKSPACE, VUE_WORKSPACE]) {
  const entry = 'dtjoy-graph/' + name
  try {
    const workspace = await import(entry)
    if ('exportWorkspaceImage' in workspace) fail(`${entry} 不应包含可选的图片导出入口`)
    for (const component of ['WorkspaceCanvas', 'WorkspaceOverview']) {
      if (!workspace[component]) fail(`${entry} 缺少运行时组件 ${component}`)
    }
    if (typeof workspace.workspaceTokens !== 'function') fail(`${entry} 缺少 workspaceTokens`)
  } catch (e) {
    fail(`无法加载 ${entry}，${e.message}`)
  }
}

/** 去掉注释：注释里的用法示例不算 */
const stripComments = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1')

/** 一个文件里静态和动态引入的来源 */
function specifiersOf(code, eagerOnly = false) {
  const src = eagerOnly ? stripComments(code).replace(/\bimport\s*\(/g, 'lazy(') : stripComments(code)
  const out = []
  for (const m of src.matchAll(/(?:^|[\s;}])(?:import|export)\s[^'";]*?\sfrom\s*['"]([^'"]+)['"]/g)) out.push(m[1])
  for (const m of src.matchAll(/\bimport\s*\(?\s*['"]([^'"]+)['"]/g)) out.push(m[1])
  for (const m of src.matchAll(/\bdeclare\s+module\s+['"](\.[^'"]*)['"]/g)) out.push(m[1])
  return out
}

/** 从一个产物文件出发，顺着相对引入走到的所有文件 */
function closure(file, ext, eagerOnly = false) {
  const seen = new Set()
  const visit = (f) => {
    if (seen.has(f)) return
    seen.add(f)
    for (const spec of specifiersOf(read(f), eagerOnly)) {
      if (!spec.startsWith('.')) continue
      const base = resolve(dirname(f), spec)
      const cand = [base.replace(/\.js$/, ext), `${base}${ext}`, join(base, `index${ext}`)].find((c) => existsSync(c) && statSync(c).isFile())
      if (!cand) fail(`${relative(ROOT, f)} 引入的 ${spec} 在 dist 里找不到`)
      else visit(cand)
    }
  }
  visit(file)
  return [...seen]
}

// 2. 声明和 JS 分别追踪，防止可选框架依赖从类型声明泄漏到其他入口。
const isReact = (s) => /^(?:@types\/)?(react|react-dom)(\/|$)/.test(s)
const isVue = (s) => /^(vue|@vue)(\/|$)/.test(s)
const isThree = (s) => /^(three|@types\/three)(\/|$)/.test(s)
for (const name of GRAPH_ENTRIES) {
  const entry = 'dtjoy-graph/' + name
  const api = await import(entry)
  if (!api.GraphCanvas) fail(entry + ' missing GraphCanvas')
  for (const file of closure(join(DIST, name + '.js'), '.js', true)) {
    if (specifiersOf(read(file), true).some(isThree)) fail(entry + ' eagerly imports Three.js via ' + relative(DIST, file))
  }
}
for (const name of OVERVIEWS) {
  const { WorkspaceOverview } = await import('dtjoy-graph/' + name)
  if (!WorkspaceOverview) fail(name + ' missing WorkspaceOverview')
  for (const file of closure(join(DIST, name + '.js'), '.js')) {
    if (/^\/\/ packages\/(?:editor\/|interaction\/src\/(?!gestures\.ts))/m.test(read(file))) fail(name + ' loads editing or graph state code')
  }
}
const isDiff = (s) => s.startsWith('@kgdiff/')
const runtime = new Map()
for (const e of ENTRIES) {
  for (const ext of ['.js', '.d.ts']) {
    const f = join(DIST, e + ext)
    if (!existsSync(f)) continue
    const files = closure(f, ext)
    if (e !== IMAGE && files.includes(join(DIST, IMAGE + ext))) fail(`dist/${e}${ext} 依赖了可选的图片导出入口`)
    const external = new Set()
    for (const file of files) {
      for (const spec of specifiersOf(read(file))) {
        if (spec.startsWith('.')) continue
        external.add(spec)
        if ((!REACT_ENTRIES.includes(e) && isReact(spec)) ||
            (!VUE_ENTRIES.includes(e) && isVue(spec)) ||
            (['headless', SESSION, INDEXEDDB, WORKSPACE, VUE_WORKSPACE, ...OVERVIEWS].includes(e) && isThree(spec)) ||
            e === WORKER || e === IMAGE ||
            (e !== 'diff/index' && e !== 'react/diff' && isDiff(spec))) {
          fail(`dist/${e}${ext} 经 ${relative(DIST, file)} 引入了 ${spec}`)
        }
      }
    }
    if (ext !== '.js') continue
    // A session owns a plugin host. The shared chunk may only contain plugin sources.
    if (e === PLUGINS && (external.size || files.some(file =>
      /^\/\/ packages\/(?!interaction\/src\/plugins\/)/m.test(read(file))))) fail('Graph plugins must be standalone')
    if (e === INDEXEDDB && external.size) fail('IndexedDB storage must use native browser APIs only')
    if (e !== INDEXEDDB && files.some(file => read(file).includes('// packages/core/src/indexeddb/'))) {
      fail(e + ' includes the optional IndexedDB workspace storage')
    }
    if (e === SESSION && external.size) fail('Workspace sessions must work without external peers')
    if (e !== SESSION && files.some(file => read(file).includes('// packages/core/src/session/'))) {
      fail(e + ' includes the optional workspace session runtime')
    }
    if (e === EXPANSION && external.size) fail('Graph expansion must work without external peers')
    if (e === CONTAINERS && (external.size || files.length !== 1)) fail('Container commands must be standalone')
    if (e !== CONTAINERS && files.some(file => read(file).includes('// packages/editor/src/containers/'))) {
      fail(e + ' includes optional container commands')
    }
    if (e !== EXPANSION && files.some(file => read(file).includes('// packages/interaction/src/expansion/'))) {
      fail(e + ' includes the optional graph expansion runtime')
    }
    if (e !== SESSION && e !== PLUGINS && files.some(file => read(file).includes('// packages/interaction/src/plugins/'))) {
      fail(e + ' includes the optional graph plugin runtime')
    }
    runtime.set(e, files)
    const requirePeer = (name, check) => {
      if (![...external].some(check)) fail(`dist/${e}.js 没有从外部引入 ${name}`)
    }
    if (REACT_ENTRIES.includes(e)) requirePeer('react', isReact)
    if (VUE_ENTRIES.includes(e)) requirePeer('vue', s => s === 'vue')
    if (e === 'diff/index' || e === 'react/diff') requirePeer('@kgdiff/*', isDiff)
  }
}
// 核心入口不转出底层入口的运行时：只画图的人拿不到 buildModel、Styler 这些不受 semver 保护的东西
{
  const f = join(DIST, 'index.d.ts')
  if (existsSync(f)) {
    const code = stripComments(read(f))
    for (const name of ['buildModel', 'nodeColor', 'magnitudeOf', 'Styler', 'StyleState', 'StrataRenderer', 'RendererBase', 'composeFrame', 'fadePresence', 'Model'])
      if (new RegExp(`\\b${name}\\b`).test(code)) fail(`dist/index.d.ts 转出了底层的 ${name}（应当只在 dtjoy-graph/internals）`)
    if (/internals/.test(code)) fail('dist/index.d.ts 引了 internals')
  }
}
// 3. three、kgdiff 没被打进来，没有 wasm
const all = walk(DIST)
const js = all.filter((f) => f.endsWith('.js'))
const bytesOf = files => files.reduce((n, f) => n + statSync(f).size, 0)
const jsBytes = bytesOf(js)
const existing = new Set(ENTRIES.filter(e => e !== WORKSPACE && e !== IMAGE && !OVERVIEWS.includes(e) && !VUE_ENTRIES.includes(e) && !GRAPH_ENTRIES.includes(e)).flatMap(e => runtime.get(e) ?? []))
const extra = e => new Set((runtime.get(e) ?? []).filter(f => !existing.has(f)))
const workspaceFiles = extra(WORKSPACE)
const vueFiles = extra(VUE)
const vueWorkspaceFiles = extra(VUE_WORKSPACE)
const imageFiles = extra(IMAGE)
const graphFiles = new Set(GRAPH_ENTRIES.flatMap(e => [...extra(e)]).filter(f => !workspaceFiles.has(f) && !vueWorkspaceFiles.has(f) && !vueFiles.has(f)))
function optionalFiles(entry, folder) {
  const files = new Set((runtime.get(entry) ?? []).filter(file => read(file).includes('// packages/' + folder + '/')))
  if (!files.size) fail('Missing optional runtime for ' + entry)
  return files
}
const pluginFiles = new Set(runtime.get(PLUGINS))
const expansionFiles = optionalFiles(EXPANSION, 'interaction/src/expansion')
const sessionFiles = optionalFiles(SESSION, 'core/src/session')
const indexedDBFiles = optionalFiles(INDEXEDDB, 'core/src/indexeddb')
const baseFiles = js.filter(f => !graphFiles.has(f) && !workspaceFiles.has(f) && !vueFiles.has(f) && !vueWorkspaceFiles.has(f) &&
  !imageFiles.has(f) && !expansionFiles.has(f) && !pluginFiles.has(f) && !sessionFiles.has(f) && !indexedDBFiles.has(f) && f !== join(DIST, CONTAINERS + '.js'))
// Rollup can move a named export table to any module at a chunk boundary.
// Match complete, generated declarations only. Side effects remain in the
// original budget. Count the imports and exports of each chunk exactly once.
const bindings = /^(?:import|export) \{[^{}\r\n]*\}(?: from "[^"\r\n]+")?;\r?\n?/gm
const linkSizes = new Map()
const codeBytes = files => bytesOf([...files]) - [...files].reduce((sum, f) => sum + linkSizes.get(f), 0)
const sourceSizes = new Map()
for (const file of new Set([...baseFiles, ...workspaceFiles, ...vueWorkspaceFiles, ...graphFiles, ...indexedDBFiles])) {
  const raw = read(file)
  // The adapter's optional entry already includes its own import/export bytes.
  const code = indexedDBFiles.has(file) ? raw : raw.replace(bindings, '')
  linkSizes.set(file, Buffer.byteLength(raw) - Buffer.byteLength(code))
  const sources = [...code.matchAll(/^\/\/ (packages\/[^\r\n]+)$/gm)]
  for (const [i, source] of sources.entries()) {
    const bytes = Buffer.byteLength(code.slice(source.index, sources[i + 1]?.index))
    sourceSizes.set(source[1], (sourceSizes.get(source[1]) ?? 0) + bytes)
  }
}
const sourceBytes = names => names.reduce((sum, name) => {
  const source = /^(vue|react|layout|model|algorithm|interaction|editor)\//.test(name)
    ? name.replace('/', '/src/') : 'core/src/' + name
  return sum + (sourceSizes.get('packages/' + source + '.ts') ?? 0)
}, 0)
const decorationBytes = sourceBytes(['vue/workspace-decorations'])
const minimapBytes = sourceBytes([VUE_MINIMAP])
const portsBytes = sourceBytes([VUE_PORTS])
if (!portsBytes) fail('Missing Vue connection ports in build report')
if (!decorationBytes) fail('Missing Vue decorations in build report')
if (!minimapBytes) fail('无法在 Vue 工作区产物中定位小地图模块')
const toolsBytes = sourceBytes(CANVAS_TOOLS)
const smartBytes = sourceBytes(['workspace-smart'])
const placementBytes = sourceBytes(['layout/workspace-placement'])
// 0.34 tracks the headless search, both framework adapters' shared animation
// and the opt-in GraphCanvas combobox as independent modules.
const searchBytes = sourceBytes(['algorithm/search','algorithm/workspace-locate'])
const focusBytes = sourceBytes(['bindings/workspace-focus'])
const finderBytes = sourceBytes(['bindings/graph/search'])
const filterBytes = sourceBytes(['algorithm/workspace-filter'])
const panelBytes = sourceBytes(['bindings/graph/filter', 'bindings/graph/popover'])
const snapshotBytes = sourceBytes(['interaction/graph-view/camera', 'interaction/graph-view/snapshot'])
const selectionBytes = sourceBytes(['workspace-selection/index', 'workspace-selection/frames'])
const selectionToolsBytes = sourceBytes(['bindings/graph/selection'])
const selectionBindingBytes = sourceBytes(['bindings/workspace-selection'])
const edgeEditBytes = sourceBytes(['workspace-edge/edit', 'workspace-edge/route'])
const edgePanelBytes = sourceBytes(['bindings/graph/edge-tools', 'bindings/graph/fields'])
const handleBytes = sourceBytes(['bindings/edge-handles'])
const nodeActionBytes = sourceBytes(['bindings/workspace-node'])
const metricBytes = sourceBytes(['workspace-metrics/store', 'workspace-metrics/card'])
const reactMotionBytes = sourceBytes(['react/workspace-motion'])
const vueMotionBytes = sourceBytes(['vue/workspace-motion'])
const motionBytes = sourceBytes(['bindings/workspace-motion'])
const incrementalSources = ['bindings/workspace-incremental', 'bindings/workspace-entrance']
const incrementalBytes = sourceBytes(incrementalSources)
if (incrementalSources.some(name => !sourceBytes([name]))) fail('Missing incremental layout or entrance motion')
if (!motionBytes || !vueMotionBytes || !reactMotionBytes) fail('Missing workspace motion')
const extensionBytes = sourceBytes(['bindings/workspace-extensions'])
if (!extensionBytes) fail('Missing workspace extensions')
const gestureBytes = sourceBytes(['interaction/gestures'])
if (!gestureBytes) fail('Missing shared pointer gestures')
const boundEditorBytes = sourceBytes(['editor/bound-editor'])
if (!boundEditorBytes) fail('Missing bound graph editor')
const instanceBytes = sourceBytes(['interaction/graph-instance/index','interaction/graph-instance/state'])
const workspaceEditorBytes = sourceBytes(['workspace-editor/index', 'workspace-editor/state'])
const archiveBytes = sourceBytes(['indexeddb/archive'])
if (!archiveBytes) fail('Missing IndexedDB archive module in build report')
const editorEventBytes = sourceBytes(['bindings/graph/workspace-editor'])
if (!workspaceEditorBytes || !editorEventBytes) fail('Missing workspace editor or canvas bindings')
const bindingBytes = sourceBytes(['bindings/graph/state'])
if (!instanceBytes || !bindingBytes) fail('Missing graph instance or shared bindings')
const graphFocusBytes = sourceBytes(['bindings/graph/focus'])
const commandBytes = sourceBytes(['bindings/graph/commands'])
const commandInputBytes = sourceBytes(['bindings/graph/command-input','bindings/graph/command-panel'])
const spatialMenuBytes = sourceBytes(['bindings/graph/spatial-menu'])
if (!spatialMenuBytes) fail('Missing spatial menu picking')
const commandChunk = [...graphFiles].find(f => read(f).includes('// packages/core/src/bindings/graph/command-input.ts'))
if (!commandInputBytes || !commandChunk || ![...graphFiles].some(f => read(f).includes('import("./' + basename(commandChunk) + '")'))) {
  fail('Graph command palette must stay in a lazy chunk')
}
if (!commandBytes) fail('Missing plugin command bar')
if (!graphFocusBytes) fail('Missing graph focus coordinator')
const appearanceBytes = sourceBytes(['bindings/graph/appearance'])
if (!appearanceBytes) fail('Missing spatial appearance module')
const spatialMetricBytes = sourceBytes(['bindings/graph/metric'])
if (!metricBytes || !spatialMetricBytes) fail('Missing live metric modules')
if (!nodeActionBytes) fail('Missing shared workspace node actions')
if (!edgeEditBytes || !edgePanelBytes || !handleBytes) fail('Missing edge editing modules')
if (!selectionBytes || !selectionToolsBytes || !selectionBindingBytes) fail('Missing selection modules')
const bookmarkBytes = sourceBytes(['interaction/graph-view/library', 'bindings/graph/bookmarks', 'bindings/graph/toolbar', 'bindings/graph/views'])
if (!snapshotBytes || !bookmarkBytes) fail('Missing view snapshot or browser bookmark modules')
if (!filterBytes || !panelBytes) fail('Missing workspace filter modules')
if (!searchBytes || !focusBytes || !finderBytes) fail('Missing search or focus modules in build report')
const foldBytes = sourceBytes(['algorithm/workspace-fold'])
const foldMotionBytes = sourceBytes(['bindings/workspace-fold'])
const subtreeBytes = sourceBytes(['bindings/workspace-subtree'])
const containerDropBytes = sourceBytes(['bindings/workspace-container'])
const containerLayoutBytes = sourceBytes(['layout/workspace-container'])
if (!containerDropBytes || !containerLayoutBytes) fail('Missing container drop or layout implementation')
if (!subtreeBytes) fail('Missing shared subtree controls')
// Keep the pre-0.47 camera and scene allowance in the existing workspace limits.
// Count shared overview growth once, with a separate cap on the complete renderer.
const overviewModules = ['overview-camera', 'overview-scene', 'overview-index', 'overview-labels']
const overviewBytes = overviewModules.reduce((total, name) => {
  const size = sourceBytes(['bindings/' + name])
  if (!size) fail('Missing overview module ' + name)
  return total + size
}, 0)
const previousOverviewBytes = 11_634
const sharedCanvasBytes = foldMotionBytes + subtreeBytes + containerDropBytes + focusBytes + selectionBindingBytes + handleBytes +
  nodeActionBytes + gestureBytes + extensionBytes + motionBytes + incrementalBytes + Math.max(0, overviewBytes - previousOverviewBytes)
if (!foldBytes || !foldMotionBytes) fail('Missing containment projection or motion in build report')
if (!placementBytes) fail('Missing workspace placement in build report')
if (!smartBytes) fail('Missing smart routing in build report')
const overlapBytes = sourceBytes(['layout/workspace-overlap'])
if (!overlapBytes) fail('Missing workspace overlap resolver in build report')
const businessBytes = sourceBytes(['workspace-business'])
if (!businessBytes) fail('Missing workspace business reader in build report')
const constraintBytes = sourceBytes(CONSTRAINTS)
if (!constraintBytes) fail('Missing workspace catalog or connection checks')
const syncBytes = sourceBytes(WORKSPACE_SYNC)
if (!toolsBytes || !syncBytes) fail('Missing workspace tools or sync modules in build report')
for (const [name, size, limit] of [
  ['静态 ESM 导入和导出', [...linkSizes.values()].reduce((n, bytes) => n + bytes, 0), 22_016],
  ['原有入口及 Worker', codeBytes(baseFiles) - workspaceEditorBytes - containerLayoutBytes - toolsBytes - smartBytes - overlapBytes - syncBytes - constraintBytes - businessBytes - placementBytes - foldBytes - searchBytes - filterBytes - snapshotBytes - selectionBytes - edgeEditBytes - metricBytes - instanceBytes - boundEditorBytes, BASE_BYTES],
  ['Container layout', containerLayoutBytes, 2_816],
  ['Container drop', containerDropBytes, 3_072],
  ['Workspace motion', motionBytes, 4_096 + 128],
  ['Incremental layout and entrance', incrementalBytes, 1_792],
  ['React motion', reactMotionBytes, 1_024],
  ['Vue motion', vueMotionBytes, 1_024],
  ['Workspace extensions', extensionBytes, 1_536],
  ['Pointer gestures', gestureBytes, 2_048],
  ['Overview renderer', overviewBytes, 16_384],
  ...OVERVIEWS.map(name => [name, bytesOf(runtime.get(name)), 64 * 1024]),
  ['Shared graph editor', boundEditorBytes, 2_048],
  // The session bridge acknowledges an earlier save or replaces a workspace atomically.
  ['Workspace editor', workspaceEditorBytes, 5_632 + 512],
  ['Workspace editor events and display settings', editorEventBytes, 576 + 448],
  ['图实例与状态更新', instanceBytes, 3_584],
  ['画布状态与事件适配', bindingBytes, 2_304],
  ['实时指标与卡片', metricBytes, 3_072],
  ['Graph focus', graphFocusBytes, 1_536],
  ['Graph plugin host and navigation', bytesOf(runtime.get(PLUGINS)), 6_144 + 1_536 + 512],
  ['Graph expansion (optional)', bytesOf([...expansionFiles]), 7_168],
  // External change notifications are coalesced behind pending storage requests.
  // Include key-bound draft export, validation and recovery of uncertain writes.
  ['Workspace session (optional)', bytesOf([...sessionFiles]), 5_120 + 576 + 1_536],
  // Account for the common transaction controller and public history methods
  // separately from retention, pruning and metadata queries.
  ['IndexedDB storage (optional)', bytesOf([...indexedDBFiles]) - archiveBytes, 4_096 + 512],
  ['IndexedDB version archive', archiveBytes, 1_664],
  ['Graph containers (optional)', bytesOf(runtime.get(CONTAINERS)), 5_760],
  ['Container placement, outlines and movement', subtreeBytes, 3_200],
  ['Graph plugin commands', commandBytes, 1_792 + 512],
  ['Graph command palette and context menu (lazy)', commandInputBytes, 8_192],
  ['Graph spatial menu picking', spatialMenuBytes, 1_024],
  ['Spatial appearance', appearanceBytes, 3_072],
  ['3D 实时读数与告警', spatialMetricBytes, 896],
  ['连线编辑与手动路径', edgeEditBytes, 3_584],
  ['连线面板与共享表单', edgePanelBytes, 6_144],
  ['控制点交互', handleBytes, 5_120],
  ['节点操作工具栏', nodeActionBytes, 2_560],
  ['选区批量编辑', selectionBytes, 5_120],
  ['选区编辑面板', selectionToolsBytes, 5_376],
  ['选区编辑事件', selectionBindingBytes, 448],
  ['视图快照与镜头校验', snapshotBytes, 3_072],
  ['视图收藏与恢复', bookmarkBytes, 7_680],
  ['节点筛选与多起点邻域', filterBytes, 2_048],
  ['图内筛选与通用弹层', panelBytes, 6_400],
  ['节点搜索与路径定位', searchBytes, 3_584],
  ['镜头平滑定位', focusBytes, 1_280],
  ['图内搜索框', finderBytes, 4_608],
  ['节点折叠与连线投影', foldBytes, 2_048],
  ['节点展开动画与状态', foldMotionBytes, 1_792],
  ['树形、力导向和增量布局', placementBytes, PLACEMENT_BYTES],
  ['智能路由与障碍检测', smartBytes, SMART_BYTES],
  ['工作区节点重叠整理', overlapBytes, OVERLAP_BYTES],
  ['业务卡片读值与文本裁切', businessBytes, BUSINESS_BYTES],
  ['业务节点模板和连线校验', constraintBytes, CONSTRAINT_BYTES],
  ['工作区路由、吸附对齐、复制和模板', toolsBytes, CANVAS_TOOLS_BYTES],
  ['工作区 HTTP 存储、同步和合并', syncBytes, WORKSPACE_SYNC_BYTES],
  [WORKSPACE, codeBytes(workspaceFiles) - sharedCanvasBytes - reactMotionBytes,
    WORKSPACE_BYTES],
  ['GraphCanvas + shared projection', codeBytes(graphFiles) - finderBytes - panelBytes - bookmarkBytes - selectionToolsBytes - edgePanelBytes - spatialMetricBytes - appearanceBytes - graphFocusBytes - bindingBytes - editorEventBytes - commandBytes - commandInputBytes - spatialMenuBytes, GRAPH_ADAPTER_BYTES],
  [VUE, bytesOf([...vueFiles]), VUE_BYTES],
  [VUE_WORKSPACE, codeBytes(vueWorkspaceFiles) - decorationBytes - minimapBytes - portsBytes - sharedCanvasBytes - vueMotionBytes,
    VUE_WORKSPACE_BYTES],
  ['Vue 连接端口', portsBytes, VUE_PORTS_BYTES],
  ['Vue 分组框和连线绘制', decorationBytes, VUE_DECORATION_BYTES],
  ['Vue 小地图和镜头', minimapBytes, VUE_MINIMAP_BYTES],
  [IMAGE, bytesOf(runtime.get(IMAGE) ?? []), IMAGE_BYTES],
]) {
  console.log(`  ${name} 预算 ${size} / ${limit} 字节`)
  if (size > limit) fail(`${name} 占 ${size} 字节，超过预算 ${limit}`)
}
const THREE_IMPL = [/class\s+WebGLRenderer\b/, /function\s+WebGLRenderer\s*\(/, /\bREVISION\s*=\s*['"]\d+/, /class\s+OrbitControls\b/, /class\s+EffectComposer\b/]
const KGDIFF_IMPL = [/WebAssembly\.(instantiate|compile)/]
const REACT_IMPL = [/__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE/, /__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED/, /Symbol\.for\(['"]react\.element['"]\)/]
const VUE_IMPL = [/__VUE_HMR_RUNTIME__/, /__VUE_INSTANCE_SETTERS__/, /__VUE_OPTIONS_API__/]
for (const f of js) {
  const code = read(f)
  for (const re of [...THREE_IMPL, ...KGDIFF_IMPL, ...REACT_IMPL, ...VUE_IMPL]) if (re.test(code)) fail(`${relative(ROOT, f)} 里有外部包的实现代码（${re}）`)
}
const wasm = all.filter((f) => f.endsWith('.wasm'))
if (wasm.length) fail(`dist 里有 wasm：${wasm.map((f) => relative(ROOT, f)).join(', ')}`)

// 3b. 布局的 Web Worker：单独一个文件，不引别的文件（d3-force 打在里面），引用它的写法是打包器都认的那种
{
  const worker = join(DIST, 'layout/worker.js')
  if (!existsSync(worker)) fail('缺 dist/layout/worker.js（布局的 Web Worker）')
  else {
    if (!read(worker).includes('Copyright 2010-2026 Mike Bostock')) fail('布局 Worker 缺少 D3 许可声明')
    const spec = specifiersOf(read(worker))
    if (spec.length) fail(`dist/layout/worker.js 引了别的文件（${spec.join(', ')}）：它要自成一体，用的人的打包器只把它当一个文件拷走`)
    if (!/forceSimulation|function\s+simulation|alphaDecay/.test(read(worker))) fail('dist/layout/worker.js 里没有 d3-force：布局没打进去？')
  }
  const refs = js.filter((f) => read(f).includes('new Worker('))
  const plain = /new Worker\(new URL\("\.\.\/layout\/worker\.js", import\.meta\.url\), \{\s*type: "module"/
  if (refs.length !== 1 || !plain.test(read(refs[0])) || dirname(refs[0]) !== join(DIST, 'chunks'))
    fail(`引用布局 worker 的地方应当正好一处、在 dist/chunks/ 里、写成 new Worker(new URL("../layout/worker.js", import.meta.url), { type: "module" })：${refs.map((f) => relative(DIST, f)).join(', ') || '没有'}`)
}

// 4. 类型按包名解析，模块增强成立。两种解析方式都查：打包工具（bundler）和 Node 的 ESM（NodeNext，要求相对引入带扩展名）
for (const [mode, config] of [
  ['bundler', 'tsconfig.json'],
  ['NodeNext', 'tsconfig.nodenext.json'],
]) {
  try {
    execFileSync(process.execPath, [join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', join(ROOT, 'scripts/pack-types', config)], {
      cwd: ROOT,
      stdio: 'pipe',
    })
  } catch (e) {
    fail(`按包名检查类型失败（moduleResolution: ${mode}）：\n${(e.stdout?.toString() ?? '') + (e.stderr?.toString() ?? '')}`)
  }
}

// 4b. 声明里不带只有新版 TypeScript / @types/three 才认的写法（scripts/compat-types.mjs 在真实的版本组合上查）
const TYPED_ARRAY_GENERIC = /\b(?:Float32|Float64|Int8|Int16|Int32|Uint8|Uint8Clamped|Uint16|Uint32|BigInt64|BigUint64)Array</
const dts = all.filter((f) => f.endsWith('.d.ts'))
for (const f of dts) {
  const code = stripComments(read(f))
  if (TYPED_ARRAY_GENERIC.test(code)) fail(`${relative(ROOT, f)} 里有带泛型的类型化数组（${code.match(TYPED_ARRAY_GENERIC)[0]}…）：TS < 5.7 不认，在源码里显式标注成不带泛型的类型`)
  if (/Object3DEventMap/.test(code)) fail(`${relative(ROOT, f)} 里有 three 的 Object3DEventMap：@types/three < 0.184 下 Scene、Group 不是泛型，在源码里显式标注成 Scene / Group`)
}

// 4c. 公开入口的声明里没有汉字（注释也算：编辑器悬停显示的就是注释）。dtjoy-graph/internals 和只在内部用的文件不查
const PUBLIC_DTS = [
  ...GRAPH_ENTRIES, 'bindings/graph', 'bindings/graph/types', 'bindings/graph/appearance', 'bindings/graph/focus', 'interaction/graph-view/camera', 'interaction/graph-view/snapshot',
  'bindings/workspace-selection', 'workspace-selection/index', 'workspace-selection/types', 'workspace-selection/frames',
  'workspace-edge/edit', 'workspace-edge/route',
  'workspace-metrics/store', 'workspace-metrics/card',
  'interaction/graph-instance/index', 'interaction/graph-instance/state',
  SESSION, 'session/types', 'session/draft', INDEXEDDB, 'indexeddb/error', 'indexeddb/types',
  PLUGINS, 'interaction/plugins/types', 'interaction/plugins/host', 'interaction/plugins/navigation', 'interaction/plugins/command',
  EXPANSION, 'interaction/expansion/types', 'interaction/expansion/session', 'interaction/expansion/merge',
  CONTAINERS, 'editor/containers/plan', 'bindings/workspace-subtree', 'bindings/workspace-container',
  'bindings/graph/commands', 'bindings/graph/command-input', 'bindings/graph/command-panel', 'bindings/graph/spatial-menu',
  'bindings/workspace-node', 'bindings/workspace-extensions', 'bindings/workspace-motion',
  ...incrementalSources,
  'interaction/gestures', 'interaction/index', 'interaction/graph-view/library', 'editor/index', 'editor/editor', 'editor/history-error',
  'workspace-editor/index', 'workspace-editor/state', 'bindings/graph/workspace-editor',
  'editor/bound-editor', 'bindings/overview', 'vue/overview', 'ripple/index', 'workspace', 'workspace-history', 'layout/workspace-layout',
  'workspace-worker', WORKER, IMAGE, 'editor/workspace-patch', 'workspace-theme', 'overview-types',
  ...CANVAS_TOOLS, ...CONSTRAINTS, ...WORKSPACE_SYNC, 'workspace-business',
  'react/workspace-motion', 'vue/workspace-motion',
  WORKSPACE, 'react/overview', 'react/workspace-css', VUE, VUE_WORKSPACE, 'vue/workspace-css', 'vue/workspace-decorations', VUE_MINIMAP, VUE_PORTS,
  'index', 'headless', 'impact-badges', 'engine/index', 'engine/types', 'plugin', 'types',
  'model/index', 'model/types', 'model/locale', 'model/theme', 'model/resolve',
  'algorithm/index', 'algorithm/analysis', 'algorithm/impact', 'algorithm/impact-report', 'algorithm/impact-diff',
  'algorithm/impact-groups', 'algorithm/neighborhood', 'algorithm/search', 'algorithm/bridge',
  'algorithm/workspace-filter', 'algorithm/workspace-fold', 'algorithm/workspace-locate',
  'layout/index', 'layout/workspace', 'layout/types', 'layout/strata/strata', 'layout/strata/children',
  'layout/strata/union', 'layout/layout-io', 'layout/stage', 'layout/workspace-overlap', 'layout/workspace-container',
  'path/index', 'path/steps', 'diff/index', 'diff/adapter', 'audit/index', 'algorithm/audit/compute', 'react/index', 'react/canvas', 'react/search', 'react/context', 'react/panels', 'bindings/store', 'bindings/workspace', 'react/path', 'react/diff', 'react/audit', 'react/styles',
]
const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/
for (const e of PUBLIC_DTS) {
  const f = join(DIST, `${e}.d.ts`)
  if (!existsSync(f)) {
    fail(`缺 dist/${e}.d.ts（公开声明的清单要跟着源码改）`)
    continue
  }
  const lines = read(f).split('\n')
  const bad = lines.map((l, i) => [i + 1, l]).filter(([, l]) => HAN.test(l))
  if (bad.length) fail(`dist/${e}.d.ts 里有汉字（公开接口的 JSDoc 要用英文）：\n${bad.slice(0, 5).map(([n, l]) => `      ${n}: ${l.trim()}`).join('\n')}`)
}

// 5. 包里只有该有的东西
// README.zh-CN.md 是中文版的 README：pnpm pack 按 README* 自动带上它
const ALLOWED = [/^package\.json$/, /^README(\.zh-CN)?\.md$/, /^LICENSE$/, /^CHANGELOG\.md$/, /^THIRD_PARTY_NOTICES\.md$/, /^dist\/.+\.(js|d\.ts)$/, /^dist\/react\/(styles|workspace)\.css$/, /^dist\/vue\/workspace\.css$/]
const REQUIRED = [
  'package.json', 'README.md', 'README.zh-CN.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
  ...STYLES.map(css => 'dist/' + css), 'dist/react/styles.d.ts', 'dist/react/workspace-css.d.ts', 'dist/layout/worker.js',
  'dist/algorithm/analysis.d.ts', 'dist/editor/editor.d.ts', 'dist/workspace.d.ts', 'dist/workspace-history.d.ts',
  'dist/layout/workspace-layout.d.ts', 'dist/react/overview.d.ts',
  'dist/vue/workspace-css.d.ts', 'dist/vue/workspace-minimap.d.ts', 'dist/overview-types.d.ts', 'dist/workspace-worker.d.ts', 'dist/editor/workspace-patch.d.ts', 'dist/workspace-theme.d.ts',
  ...[...CANVAS_TOOLS, ...WORKSPACE_SYNC, 'session/types', 'session/draft', 'indexeddb/error', 'indexeddb/types'].map(name => 'dist/' + name + '.d.ts'),
  ...new Set([...runtime.values()].flat().map(f => relative(ROOT, f).split('\\').join(posix.sep))),
  ...ENTRIES.flatMap((e) => [`dist/${e}.js`, `dist/${e}.d.ts`]),
]
let packed = []
try {
  const out = runTool('pnpm', ['pack', '--dry-run', '--json'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  packed = JSON.parse(out.slice(out.indexOf('{'))).files.map((f) => f.path.split('\\').join(posix.sep))
} catch (e) {
  fail(`pnpm pack --dry-run 失败：${e.message}`)
}
const stray = packed.filter((p) => !ALLOWED.some((re) => re.test(p)))
if (stray.length) fail(`包里有不该有的文件：${stray.join(', ')}`)
for (const r of REQUIRED) if (packed.length && !packed.includes(r)) fail(`包里缺 ${r}`)

// 报告
console.log(`dist 里的 js 共 ${(jsBytes / 1024).toFixed(1)} KiB，包里 ${packed.length} 个文件`)
for (const e of ENTRIES) {
  const f = join(DIST, `${e}.js`)
  if (!existsSync(f)) continue
  const bytes = bytesOf(runtime.get(e))
  console.log(`  ${`${e}.js`.padEnd(18)} 连同共用块 ${(bytes / 1024).toFixed(1).padStart(6)} KiB`)
}
if (failures.length) {
  console.error(`\ncheck:pack 失败（${failures.length} 处）：`)
  for (const f of failures) console.error(`  - ${f}`)
  process.exit(1)
}
console.log('check:pack 通过')
