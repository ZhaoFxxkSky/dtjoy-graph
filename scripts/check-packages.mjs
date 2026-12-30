#!/usr/bin/env node
// Run after pnpm build:packages. Each consumer is outside the workspace and installs
// real archives. Pass --offline to use only the local pnpm store for third-party peers.
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runTool } from './run-tool.mjs'
import { packageNames } from './pack-packages.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(path, 'utf8')
const json = path => JSON.parse(read(path))
const offline = process.argv.includes('--offline')
const version = json(join(root, 'packages/core/package.json')).version
const packages = {
  model: [''],
  algorithm: [''],
  layout: ['', 'workspace', 'internals'],
  interaction: ['', 'gestures', 'plugins', 'expansion'],
  editor: ['', 'connections', 'containers'],
  core: ['', 'overview', 'headless', 'session', 'indexeddb', 'workspace-worker', 'path', 'audit', 'diff', 'internals', 'workspace', 'bindings', 'workspace.css', 'graph'],
  react: ['', 'overview', 'workspace', 'workspace.css', 'styles.css', 'path', 'audit', 'diff', 'graph'],
  vue: ['', 'overview', 'workspace', 'workspace.css', 'graph'],
  'workspace-image': [''],
}
const scoped = id => '@dtjoy-graph/' + id
const temp = mkdtempSync(join(tmpdir(), 'dtjoy-packages-'))
const archives = new Map()
const workspaceDeps = new Map()
assert.deepEqual(Object.keys(packages).sort(),[...packageNames].sort())

function pack(id) {
  const cwd = join(root, 'packages', id)
  const manifest = json(join(cwd, 'package.json'))
  assert.equal(manifest.name, scoped(id))
  assert.equal(manifest.version, version)
  const local = []
  for (const [key, spec] of Object.entries(manifest.dependencies ?? {})) {
    if (!key.startsWith('@dtjoy-graph/')) continue
    assert.equal(spec,'workspace:*')
    const dependency = key.split('/')[1]
    assert.ok(packageNames.includes(dependency), 'Unknown dependency ' + key)
    local.push(dependency)
  }
  workspaceDeps.set(id,local)
  assert.ok(existsSync(join(cwd, 'dist/index.js')), 'Missing ' + id + ' build. Run pnpm build:packages first.')
  const dest = join(temp, id)
  mkdirSync(dest)
  runTool('pnpm', ['pack', '--pack-destination', dest], { cwd, stdio: ['ignore', 'pipe', 'inherit'] })
  const files = readdirSync(dest).filter(name => name.endsWith('.tgz'))
  assert.equal(files.length, 1, 'Expected one packed archive for ' + id)
  archives.set(id, files[0])
  console.log('Packed', files[0])
}

function checkInstalled(cwd, id) {
  const location = join(cwd, 'node_modules', scoped(id))
  const manifest = json(join(location, 'package.json'))
  assert.equal(manifest.name, scoped(id))
  assert.equal(manifest.version, version)
  for (const notice of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
    assert.ok(read(join(location, 'dist', notice)).trim(), scoped(id) + ' missing ' + notice)
  }
  if (id === 'core') {
    const entry = read(join(location, 'dist/index.js'))
    // The graph adapter and the main entry share the engine in a common chunk.
    const sources = ['index.js', ...Array.from(entry.matchAll(/from ["'](\.\/chunks\/[^"']+\.js)["']/g), m => m[1])]
    const workers = new Set()
    for (const path of new Set(sources)) {
      const file = join(location, 'dist', path)
      for (const m of read(file).matchAll(/new Worker\(new URL\(["']([^"']+)["'],\s*import\.meta\.url\)/g)) {
        workers.add(resolve(dirname(file), m[1]))
      }
    }
    const worker = join(location, 'dist/layout/worker.js')
    assert.deepEqual([...workers], [worker])
    assert.ok(read(worker).trim(), 'Missing packed engine worker')
  }
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
      assert.doesNotMatch(spec, /^(workspace|link|file):/, scoped(id) + ' contains a local reference to ' + name)
      assert.notEqual(name, 'dtjoy-graph')
      assert.notEqual(id, 'workspace-image', 'Image export must remain dependency-free')
    }
  }
  // Read the installed manifest, not the lockfile (which deliberately uses an override).
  for (const dependency of workspaceDeps.get(id)) assert.equal(manifest.dependencies[scoped(dependency)],version)
  if (id === 'model') assert.deepEqual(manifest.dependencies ?? {},{})
  if (id === 'algorithm') assert.deepEqual(manifest.dependencies,{[scoped('model')]:version})
  if (id === 'interaction') assert.deepEqual(manifest.dependencies,{[scoped('model')]:version,[scoped('algorithm')]:version})
  if (id === 'editor') assert.deepEqual(manifest.dependencies,{[scoped('model')]:version,[scoped('interaction')]:version})
  if (id === 'layout') assert.deepEqual(manifest.dependencies,{[scoped('model')]:version,'d3-force':'3.0.1'})
  for (const subpath of packages[id]) {
    const key = subpath ? './' + subpath : '.'
    const entry = manifest.exports[key]
    for (const field of ['default', 'types']) {
      const file = entry?.[field]
      const label = manifest.name + ' ' + key + ' ' + field
      assert.ok(file?.startsWith('./dist/') && !file.includes('..'), label)
      const extension = field === 'types' ? '.d.ts' : subpath.endsWith('.css') ? '.css' : '.js'
      assert.ok(file.endsWith(extension), label)
      assert.ok(read(join(location, file)).trim(), label)
    }
  }
}

function checkTypes(cwd, files, dom) {
  for (const moduleResolution of ['bundler', 'NodeNext']) {
    const compilerOptions = {
      moduleResolution, module: moduleResolution === 'bundler' ? 'ESNext' : 'NodeNext',
      target: 'ES2023', lib: dom ? ['ES2023', 'DOM', 'DOM.Iterable'] : ['ES2023'],
      strict: true, noEmit: true, skipLibCheck: false, noUncheckedSideEffectImports: true, types: [],
    }
    writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify({ compilerOptions, files }))
    // The repository supplies only the compiler, never the dependencies or path aliases.
    runTool('node', [join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd, stdio: 'inherit' })
  }
}

// Exercise the same type contracts as the compatibility package. Rewrite import
// specifiers only, leaving schema strings such as 'dtjoy-graph/workspace-v1' alone.
function fixture(file) {
  return read(join(root, 'scripts/pack-types', file)).replace(
    /\b(from\s+|import\s*\(?\s*)(['"])dtjoy-graph(\/[^'"]*)?\2/g,
    (_, prefix, quote, path = '') => {
      if (path === '/plugins' || path === '/expansion') return prefix + quote + scoped('interaction') + path + quote
      if (path === '/containers') return prefix + quote + scoped('editor') + path + quote
      const spec = /^\/(vue|react|workspace-image)(\/|$)/.test(path)
        ? '@dtjoy-graph' + path : scoped('core') + path
      return prefix + quote + spec + quote
    },
  )
}

function verify(name, ids, peers, source, types, dom = true) {
  const cwd = join(temp, 'consumer-' + name)
  mkdirSync(cwd)
  // Pin to the versions actually installed for this checkout, including type packages.
  const dependencies = Object.fromEntries(peers.map(peer =>
    [peer, json(join(root, 'node_modules', peer, 'package.json')).version]))
  const local = new Set(ids)
  const transitive = new Set()
  for (const id of local) for (const dep of workspaceDeps.get(id)) {
    local.add(dep)
    transitive.add(dep)
  }
  for (const id of local) {
    const tar = archives.get(id)
    copyFileSync(join(temp, id, tar), join(cwd, tar))
    if (ids.includes(id)) dependencies[scoped(id)] = 'file:./' + tar
  }
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({
    name: 'consumer-' + name, type: 'module', private: true, dependencies,
  }))
  // Resolve every internal dependency from its archive, including the shared model.
  const config = ['packages: []', 'autoInstallPeers: false']
  if (transitive.size) config.push('overrides:')
  for (const dep of transitive) config.push("  '" + scoped(dep) + "': 'file:./" + archives.get(dep) + "'")
  if (peers.includes('@kgdiff/core')) {
    config.push('minimumReleaseAgeExclude:')
    for (const pkg of ['compute', 'core', 'layout', 'scene']) {
      config.push("  - '@kgdiff/" + pkg + "@" + dependencies['@kgdiff/core'] + "'")
    }
  }
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), config.join('\n') + '\n')
  console.log('Checking', name)
  runTool('pnpm', ['install', '--ignore-scripts', '--no-frozen-lockfile', ...(offline ? ['--offline'] : [])],
    { cwd, stdio: 'inherit' })
  for (const id of ids) checkInstalled(cwd, id)
  writeFileSync(join(cwd, 'verify.mjs'), `
    import assert from 'node:assert/strict'
    import { readFileSync } from 'node:fs'
    const css = id => readFileSync(new URL(import.meta.resolve(id)), 'utf8')
    const absent = (...ids) => {
      for (const id of ids) assert.throws(() => import.meta.resolve(id), { code: 'ERR_MODULE_NOT_FOUND' })
    }
    absent('dtjoy-graph')
    assert.equal(typeof document, 'undefined')
    ${source}
  `)
  runTool('node', ['verify.mjs'], { cwd, stdio: 'inherit' })
  for (const [file, content] of Object.entries(types)) writeFileSync(join(cwd, file), content)
  checkTypes(cwd, Object.keys(types), dom)
  console.log(name, 'ESM and types passed (bundler, NodeNext)')
}

const graph = `
  const data = {
    version: 2, layers: [{ id: 'shop', name: 'Shop' }],
    nodes: [{ id: 'order', label: 'Orders', layer: 'shop', ports:{outputs:['checkout','refund']} }, { id: 'pay', label: 'Payments', layer: 'shop', ports:{inputs:['request']} }],
    relations: [{ id: 'call', source: 'order', target: 'pay', sourcePort: 'checkout', targetPort: 'request' }],
  }
  data.nodes[1].attrs = { health:'warning', p95:'382ms' }
  const nodeStyles = new Map([['pay',{template:'business', statusKey:'health', metricKey:'p95', metricLabel:'Latency'}]])
`
const frameworkCheck = `
  absent('three', '@kgdiff/core')
  for (const text of ['data-tone="warning"', '382ms', 'Latency']) assert.ok(html.includes(text), text)
  assert.ok(styles.includes('.ec-business-value'))
  for (const text of ['<svg', 'Orders', 'Payments', 'data-port-id="order"', 'data-input-id="pay"', 'data-port-name="refund"', 'data-edge-id="call"', 'data-routing="orthogonal"']) {
    assert.ok(html.includes(text), 'Missing workspace SSR content ' + text)
  }
  for (const selector of ['.ec-surface', '.ec-node', '.eco-canvas']) assert.ok(styles.includes(selector), selector)
`
const react = ['react', 'react-dom', '@types/react', '@types/react-dom']
function overviewCheck(framework) {
  return `
    import { registerHooks } from 'node:module'
    const seen = new Set()
    const hooks = registerHooks({
      resolve(specifier, context, next) {
        seen.add(specifier)
        return next(specifier, context)
      }
    })
    const { WorkspaceOverview } = await import('@dtjoy-graph/${framework}/overview')
    hooks.deregister()
    assert.ok(seen.has('@dtjoy-graph/interaction/gestures'))
    for (const id of ['@dtjoy-graph/core/workspace','@dtjoy-graph/editor','@dtjoy-graph/editor/connections',
      '@dtjoy-graph/interaction','@dtjoy-graph/algorithm','@dtjoy-graph/layout','d3-force','three']) {
      assert.ok(!seen.has(id), 'Overview imported ' + id)
    }
    const { WorkspaceCanvas, WorkspaceOverview: existing } = await import('@dtjoy-graph/${framework}/workspace')
    assert.equal(WorkspaceOverview, existing)
  `
}
try {
  for (const id of Object.keys(packages)) pack(id)

  verify('model', ['model'], [], graph + `
    import { validate, resolve } from '@dtjoy-graph/model'
    absent('three','react','vue','d3-force','@dtjoy-graph/core')
    assert.deepEqual(validate(data),[])
    assert.equal(resolve(data).resolved.layers.length,1)
  `, { 'model.ts': `
    import { validate, type StrataData, type DataIssue } from '@dtjoy-graph/model'
    export const check = (data: StrataData): DataIssue[] => validate(data)
  ` }, false)

  verify('algorithm', ['algorithm'], [], graph + `
    import { createAnalysisIndex, searchNodes, findCycles } from '@dtjoy-graph/algorithm'
    absent('three','react','vue','d3-force','@dtjoy-graph/core','@dtjoy-graph/layout')
    assert.deepEqual(createAnalysisIndex(data).shortestPath({source:'order',target:'pay'}).relations,['call'])
    assert.equal(searchNodes(data,{query:'Orders'}).hits[0].id,'order')
    assert.deepEqual(findCycles(data),[])
  `, { 'algorithm.ts': `
    import { shortestPath, type StrataData, type GraphPath } from '@dtjoy-graph/algorithm'
    export const path = (data:StrataData): GraphPath | null => shortestPath(data,{source:'order',target:'pay'})
  ` }, false)

  verify('layout', ['layout'], [], graph + `
    import { registerHooks } from 'node:module'
    absent('three','react','vue','@dtjoy-graph/core','@dtjoy-graph/algorithm')
    // Inspect the packed entry and its shared chunks before importing the full layout.
    const imports = new Set()
    const hooks = registerHooks({
      resolve(specifier, context, next) {
        imports.add(specifier)
        return next(specifier, context)
      }
    })
    const { layoutWorkspace: flat } = await import('@dtjoy-graph/layout/workspace')
    for (const mode of ['tree','layered','radial','grid','force']) assert.equal(flat(data,{mode}).size,2)
    assert.ok(!imports.has('d3-force'), '2D layout loaded the multilayer force solver')
    const { layoutStrata, layoutToJSON, layoutFromJSON, resolve, layoutWorkspace } = await import('@dtjoy-graph/layout')
    assert.equal(layoutWorkspace,flat)
    const layout = layoutStrata(resolve(data).resolved,{mode:'force'})
    hooks.deregister()
    assert.ok(imports.has('d3-force'), 'Expected the full layout to resolve d3-force')
    assert.equal(layoutFromJSON(layoutToJSON(layout)).nodes.size,2)
  `, { 'layout.ts': `
    import { layoutStrata, resolve, type StrataData, type StrataLayout } from '@dtjoy-graph/layout'
    import { layoutWorkspace, type WorkspacePosition } from '@dtjoy-graph/layout/workspace'
    export const flat = (data: StrataData): Map<string,WorkspacePosition> => layoutWorkspace(data)
    export const spatial = (data: StrataData): StrataLayout => layoutStrata(resolve(data).resolved)
  ` }, false)

  verify('interaction', ['interaction'], [], graph + `
    import { createGraphInstance, bookmarkLibrary } from '@dtjoy-graph/interaction'
    import { createGraphPluginHost, navigationHistoryPlugin } from '@dtjoy-graph/interaction/plugins'
    import { graphExpansionPlugin } from '@dtjoy-graph/interaction/expansion'
    absent('three','react','vue','d3-force','@dtjoy-graph/layout','@dtjoy-graph/core','@dtjoy-graph/editor')
    const instance = createGraphInstance(data)
    const plugins = createGraphPluginHost(instance)
    const navigation = plugins.use(navigationHistoryPlugin())
    assert.deepEqual(instance.update({selectedIds:['pay']}).selectedIds,['pay'])
    assert.ok(plugins.run('navigation.back'))
    assert.deepEqual(instance.getSnapshot().selectedIds,[])
    assert.ok(navigation.forward())
    const expansion = plugins.use(graphExpansionPlugin({
      load: id => ({ nodes: [{ id: 'new', layer: 'shop', label: 'New' }], relations: [{ source: id, target: 'new' }] }),
    }))
    assert.equal(await expansion.expand('pay'), true)
    assert.ok(instance.has('node', 'new'))
    assert.ok(expansion.collapse('pay'))
    assert.equal(instance.getSnapshot().data, data)
    plugins.dispose()
    assert.deepEqual(bookmarkLibrary().items,[])
  `, { 'interaction.ts': `
    import { createGraphInstance, type StrataData, type GraphInstance } from '@dtjoy-graph/interaction'
    import { createGraphPluginHost, navigationHistoryPlugin, type NavigationHistory } from '@dtjoy-graph/interaction/plugins'
    import { graphExpansionPlugin, type GraphExpansion } from '@dtjoy-graph/interaction/expansion'
    export const open = (data: StrataData): GraphInstance => createGraphInstance(data)
    export const session = (graph: GraphInstance) => {
      const plugins = createGraphPluginHost(graph)
      const history: NavigationHistory = plugins.use(navigationHistoryPlugin())
      plugins.use({ name: 'watch', install(ctx) { ctx.signal.addEventListener('abort', () => {}) } })
      const expansion: GraphExpansion = plugins.use(graphExpansionPlugin({
        load: (_, { signal }) => {
          if (signal.aborted) throw new Error('cancelled')
          return { nodes: [], relations: [] }
        },
      }))
      return { history, plugins, expansion }
    }
  ` }, false)

  verify('editor', ['editor'], [], graph + `
    import { createGraphEditor, createWorkspacePatchStore, validateWorkspaceConnection } from '@dtjoy-graph/editor'
    import { validateWorkspaceConnection as check } from '@dtjoy-graph/editor/connections'
    import { planGraphContainer } from '@dtjoy-graph/editor/containers'
    absent('three','react','vue','d3-force','@dtjoy-graph/layout','@dtjoy-graph/core')
    assert.equal(check,validateWorkspaceConnection)
    const editor = createGraphEditor(data)
    assert.equal(editor.apply({type:'removeNode',id:'pay'}).relations.length,0)
    assert.equal(editor.undo().relations.length,1)
    const group = planGraphContainer(data, {action:'group', ids:['order','pay']})
    assert.equal(editor.apply(group.edits).nodes[0].parent, group.selectedIds[0])
    assert.equal(createWorkspacePatchStore(data).revision,0)
  `, { 'editor.ts': `
    import { createGraphEditor, type StrataData, type GraphEditor } from '@dtjoy-graph/editor'
    import { planGraphContainer, type GraphContainerPlan } from '@dtjoy-graph/editor/containers'
    export const plan = (data: StrataData): GraphContainerPlan => planGraphContainer(data, {action:'group',ids:['pay']})
    export const open = (data: StrataData): GraphEditor => createGraphEditor(data)
  ` }, false)

  verify('shared', ['core','algorithm','layout','model','interaction','editor'], [], graph + `
    import * as core from '@dtjoy-graph/core/headless'
    import * as model from '@dtjoy-graph/model'
    import * as layout from '@dtjoy-graph/layout'
    import * as algorithm from '@dtjoy-graph/algorithm'
    import { createGraphInstance } from '@dtjoy-graph/interaction'
    import { bindGraphEditor } from '@dtjoy-graph/editor'
    assert.equal(core.createGraphInstance,createGraphInstance)
    assert.equal(core.bindGraphEditor,bindGraphEditor)
    const instance = createGraphInstance(data,{edgeId:'call'})
    const edits = bindGraphEditor(instance)
    assert.equal(edits.apply({type:'removeNode',id:'pay'}).edgeId,null)
    assert.equal(edits.undo().edgeId,'call')
    assert.equal(core.validate,model.validate)
    assert.equal(core.registerLocale,model.registerLocale)
    assert.equal(core.layoutStrata,layout.layoutStrata)
    assert.equal(core.shortestPath,algorithm.shortestPath)
    assert.equal(core.layoutWorkspace,layout.layoutWorkspace)
    const before = structuredClone(data)
    const positions = layout.layoutWorkspace(data)
    const { data: subset } = algorithm.extractNeighborhood(data, { root:'pay', direction:'outgoing', maxHops:1 })
    assert.deepEqual(model.validate(subset),[])
    const placed = layout.layoutWorkspace(subset,{ previous:positions })
    assert.deepEqual([...placed], [['pay',positions.get('pay')]])
    assert.deepEqual([...layout.layoutStrata(model.resolve(subset).resolved).nodes.keys()], ['pay'])
    assert.deepEqual(data,before)
  `, { 'shared.ts': `
    import { type StrataData } from '@dtjoy-graph/model'
    import { createGraphInstance } from '@dtjoy-graph/interaction'
    import { bindGraphEditor, type BoundGraphEditor } from '@dtjoy-graph/editor'
    export const edit = (data:StrataData): BoundGraphEditor => bindGraphEditor(createGraphInstance(data))
    import { filterWorkspace } from '@dtjoy-graph/algorithm'
    import { layoutWorkspace } from '@dtjoy-graph/layout'
    export const positions = (data:StrataData) => layoutWorkspace(filterWorkspace(data).data)
  ` }, false)

  verify('headless', ['core'], [], graph + `
    import { layoutWorkspace, shortestPath, validate, validateWorkspaceConnection, createWorkspaceNodeCatalog, reconnectWorkspaceRelation, workspaceBusinessCard } from '@dtjoy-graph/core/headless'
    import { createGraphInstance, createGraphWorkspace, readGraphWorkspace } from '@dtjoy-graph/core/headless'
    import { layoutWorkspace as shared, alignWorkspace, resolveWorkspaceOverlaps, createSmartWorkspaceRouter } from '@dtjoy-graph/core/workspace'
    const instance = createGraphInstance(data)
    assert.deepEqual(instance.update({selectedIds:['pay']}).selectedIds,['pay'])
    import { createWorkspaceSession, restoreWorkspaceSession } from '@dtjoy-graph/core/session'
    import { openIndexedDBWorkspaceStorage, IndexedDBWorkspaceError } from '@dtjoy-graph/core/indexeddb'
    await assert.rejects(openIndexedDBWorkspaceStorage('tenant/document'), error =>
      error instanceof IndexedDBWorkspaceError && error.code === 'unavailable')
    const locked = createGraphWorkspace(data, { lockedIds:['pay'] })
    const session = createWorkspaceSession({version:'v1', workspace:locked}, {
      load: async () => ({version:'v2', workspace:createGraphWorkspace(data)}),
      save: async () => ({status:'denied'}),
    })
    assert.equal((await session.refresh()).version, 'v2')
    assert.deepEqual(session.editor.snapshot(), createGraphWorkspace(data))
    session.restore(session.getSnapshot(), locked)
    assert.deepEqual(session.editor.snapshot(), locked)
    assert.equal(session.getSnapshot().version, 'v2')
    session.editor.undo()
    assert.equal(session.getSnapshot().dirty, false)
    session.editor.commit({lockedIds:['pay']})
    assert.equal((await session.save()).status, 'denied')
    assert.equal(session.getSnapshot().dirty, true)
    const record = session.exportDraft('tenant/payment')
    assert.equal(record.schema, 'dtjoy-graph/session-draft-v1')
    const restored = restoreWorkspaceSession('tenant/payment', record, {
      load: async () => record.base, save: async () => ({status:'denied'}),
    })
    assert.deepEqual(restored.editor.snapshot(), locked)
    restored.dispose()
    session.dispose()
    assert.deepEqual(readGraphWorkspace(locked).view.lockedIds, ['pay'])
    const boxes = new Map([['a',{x:5,y:2,w:20,h:8}],['b',{x:35,y:1,w:30,h:6}]])
    assert.deepEqual(alignWorkspace(boxes,['a','b'],'right','a').get('b'),{x:0,y:1})
    assert.equal(resolveWorkspaceOverlaps(boxes).overlaps, 0)
    const smart = createSmartWorkspaceRouter(data,new Map([
      ['order',{x:0,y:0,w:140,h:60}], ['middle',{x:240,y:0,w:140,h:60}], ['pay',{x:480,y:0,w:140,h:60}],
    ]))
    assert.deepEqual(smart({source:'order',target:'pay'}).obstacleIds,['middle'])
    assert.deepEqual(resolveWorkspaceOverlaps(new Map([['a', boxes.get('a')], ['b', boxes.get('a')]]), {ids:['a']}).movedIds, ['a'])
    absent('vue', 'react', 'three', '@kgdiff/core')
    assert.deepEqual(validate(data), [])
    const broken = { ...data, relations: [{ source: 'order', target: 'absent' }] }
    assert.equal(validate(broken, { locale: 'zh-CN' })[0].path, 'relations[0].target')
    assert.equal(workspaceBusinessCard(data.nodes[1],nodeStyles.get('pay')).tone, 'warning')
    assert.equal(createWorkspaceNodeCatalog().length, 8)
    assert.equal(reconnectWorkspaceRelation(data, 'call', 'pay', 'order', {acyclic:true}).ok, true)
    assert.equal(validateWorkspaceConnection(data, 'pay', 'order', { acyclic:true }).code, 'cycle')
    assert.deepEqual(shortestPath(data, {source:'order',target:'pay'}), {nodes:['order','pay'],relations:['call']})
    assert.deepEqual(layoutWorkspace(data), shared(data))
    assert.ok(shared(data).get('order').x < shared(data).get('pay').x)
    assert.ok(css('@dtjoy-graph/core/workspace.css').includes('.ec-node'))
    await import('@dtjoy-graph/core/workspace-worker')
  `, { 'headless.ts': `
    import { shortestPath, validate, type GraphPath, type StrataData } from '@dtjoy-graph/core/headless'
    import { createWorkspaceSession, type WorkspaceSession, type WorkspaceStorage, type WorkspaceVersion } from '@dtjoy-graph/core/session'
    import { openIndexedDBWorkspaceStorage } from '@dtjoy-graph/core/indexeddb'
    export async function local(key: string, session: WorkspaceSession): Promise<WorkspaceStorage> {
      const store = await openIndexedDBWorkspaceStorage(key, { retainVersions: 10 })
      const expected = session.getSnapshot()
      const [entry] = await store.listArchivedVersions()
      if (entry) session.restore(expected, (await store.loadArchivedVersion(entry.version)).workspace)
      return store
    }
    export const open = (base: WorkspaceVersion, storage: WorkspaceStorage): WorkspaceSession => createWorkspaceSession(base, storage)
    export const firstProblem = (data: unknown): string | undefined => validate(data)[0]?.path
    export const path = (data: StrataData): GraphPath | null => shortestPath(data, {source:'order',target:'pay'})
  ` }, false)

  verify('image', ['workspace-image'], [], `
    import { exportWorkspaceImage, WorkspaceImageError } from '@dtjoy-graph/workspace-image'
    absent('vue', 'react', 'three', '@dtjoy-graph/core')
    await assert.rejects(exportWorkspaceImage(null), error =>
      error instanceof WorkspaceImageError && error.code === 'invalid-target')
  `, { 'image.ts': fixture('check-image.ts') })

  verify('vue', ['vue'], ['vue'], graph + overviewCheck('vue') + `
    import { h, createSSRApp } from 'vue'
    import { renderToString } from 'vue/server-renderer'
    assert.match(await renderToString(createSSRApp({render: () => h(WorkspaceOverview,{data})})), /eco-canvas/)
    absent('react', 'react-dom')
    const styles = css('@dtjoy-graph/vue/workspace.css')
    assert.ok(styles.includes('.ec-minimap'))
    const html = await renderToString(createSSRApp({
      render: () => h(WorkspaceCanvas, { data, nodeStyles, minimap:true, routing:'orthogonal', readOnly:false, onConnect() {}, connectionRules:{ acyclic:true } }),
    }))
    assert.ok(html.includes('class="ec-minimap"'))
  ` + frameworkCheck, { 'vue.ts': `
    import { h } from 'vue'
    export { WorkspaceOverview } from '@dtjoy-graph/vue/overview'
    import { WorkspaceCanvas, type WorkspaceCanvasProps } from '@dtjoy-graph/vue/workspace'
    import '@dtjoy-graph/vue/workspace.css'
    export const draw = (data: WorkspaceCanvasProps['data']) => h(WorkspaceCanvas, {data,minimap:true,readOnly:false,connectionRules:{acyclic:true},onConnect:(_a,_b,ports)=>void ports?.sourcePort,onConnectRejected:issue=>void issue.code})
  ` })

  verify('react', ['react'], react, graph + overviewCheck('react') + `
    import { createElement } from 'react'
    import { renderToStaticMarkup } from 'react-dom/server'
    assert.match(renderToStaticMarkup(createElement(WorkspaceOverview,{data})), /eco-canvas/)
    absent('vue')
    const styles = css('@dtjoy-graph/react/workspace.css')
    const html = renderToStaticMarkup(createElement(WorkspaceCanvas, {data,view:{positions:new Map(),nodeStyles},routing:'orthogonal',readOnly:false,onConnect() {},connectionRules:{ acyclic:true }}))
  ` + frameworkCheck, { 'react.ts': `
    export { WorkspaceOverview } from '@dtjoy-graph/react/overview'
    import { createElement } from 'react'
    import { WorkspaceCanvas, type WorkspaceCanvasProps } from '@dtjoy-graph/react/workspace'
    import '@dtjoy-graph/react/workspace.css'
    export const draw = (data: WorkspaceCanvasProps['data']) => createElement(WorkspaceCanvas, {data,readOnly:false,connectionRules:{allowParallel:false},onConnect:(_a,_b,ports)=>void ports?.sourcePort,onConnectRejected:issue=>void issue.code})
  ` })

  verify('plugins', ['core', 'vue', 'react', 'interaction', 'editor'], [
    ...react, 'vue', 'three', '@types/three', '@kgdiff/core', '@kgdiff/scene', '@kgdiff/compute',
  ], graph + `
    import { createElement } from 'react'
    import { renderToStaticMarkup } from 'react-dom/server'
    import { h, createSSRApp } from 'vue'
    import { renderToString } from 'vue/server-renderer'
    import { createGraphInstance, workspaceEditorPlugin } from '@dtjoy-graph/core/headless'
    import { createGraphPluginHost, navigationHistoryPlugin } from '@dtjoy-graph/interaction/plugins'
    import { graphContainerPlugin } from '@dtjoy-graph/editor/containers'
    import { Strata } from '@dtjoy-graph/core'
    import { pathPlugin } from '@dtjoy-graph/core/path'
    import { auditPlugin } from '@dtjoy-graph/core/audit'
    import { diffPlugin } from '@dtjoy-graph/core/diff'
    import { buildModel } from '@dtjoy-graph/core/internals'
    import { createStateStore } from '@dtjoy-graph/core/bindings'
    import { StrataCanvas as ReactCanvas } from '@dtjoy-graph/react'
    import { StrataCanvas as VueCanvas } from '@dtjoy-graph/vue'
    import { GraphCanvas as ReactGraph } from '@dtjoy-graph/react/graph'
    import { GraphCanvas as VueGraph } from '@dtjoy-graph/vue/graph'
    import { PathList } from '@dtjoy-graph/react/path'
    import { DiffPanel } from '@dtjoy-graph/react/diff'
    import { AuditPanel } from '@dtjoy-graph/react/audit'
    for (const fn of [Strata, buildModel, createStateStore, PathList, DiffPanel, AuditPanel]) {
      assert.equal(typeof fn, 'function')
    }
    assert.ok(ReactCanvas && VueCanvas && ReactGraph && VueGraph)
    const instance = createGraphInstance(data,{filter:{query:'Payments'},selectedIds:['pay']})
    const plugins = createGraphPluginHost(instance)
    plugins.use(navigationHistoryPlugin())
    for (const html of [
      renderToStaticMarkup(createElement(ReactGraph,{instance,plugins})),
      await renderToString(createSSRApp({render:() => h(VueGraph,{instance,plugins})})),
    ]) {
      assert.match(html, /dg-commands/)
      assert.ok(!html.includes('data-node-id="order"'))
      assert.match(html, /<g (?=[^>]*data-node-id="pay")[^>]*aria-pressed="true"/)
    }
    assert.equal(instance.getSnapshot().revision,0)
    instance.update({ filter: null })
    const workspaceEditor = plugins.use(workspaceEditorPlugin(instance))
    const containers = plugins.use(graphContainerPlugin(workspaceEditor))
    containers.apply({ action: 'group', id: 'shop', ids: ['order', 'pay'] })
    workspaceEditor.onPositions(new Map([['shop', { x: 25, y: 15 }]]))
    workspaceEditor.undo()
    assert.deepEqual(workspaceEditor.snapshot().positions, [])
    workspaceEditor.redo()
    assert.equal(workspaceEditor.snapshot().positions[0].x, 25)
    const props = { instance, plugins, workspaceEditor, incremental: true, moveSubtrees: true, showContainers: true }
    for (const html of [
      renderToStaticMarkup(createElement(ReactGraph, props)),
      await renderToString(createSSRApp({render: () => h(VueGraph, props)})),
    ]) assert.match(html, /data-container-id="shop"/)
    plugins.dispose()
    assert.deepEqual([pathPlugin().name,auditPlugin().name,diffPlugin().name], ['path','audit','diff'])
    assert.ok(css('@dtjoy-graph/react/styles.css').includes('.kgs-panel'))
  `, { 'check.ts': fixture('check.ts'), 'check-vue.ts': fixture('check-vue.ts'), 'shared.ts': `
    import '@dtjoy-graph/core/workspace.css'
    import { attachGraphGestures } from '@dtjoy-graph/interaction/gestures'
    export function attach(element: SVGSVGElement | HTMLCanvasElement) {
      return attachGraphGestures(element,{onTransform: (factor,anchor,target) => void (target.x - anchor.x * factor)})
    }
    export { workspaceTokens } from '@dtjoy-graph/core/workspace'
    export { createStateStore } from '@dtjoy-graph/core/bindings'
    export { GraphCanvas as ReactGraph } from '@dtjoy-graph/react/graph'
    export { GraphCanvas as VueGraph } from '@dtjoy-graph/vue/graph'
  ` })
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
}
