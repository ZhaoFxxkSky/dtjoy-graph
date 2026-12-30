import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordEvidence } from './release-check/evidence.mjs'
import { verifyReadmes } from './release-check/readme.mjs'
import { runTool } from './run-tool.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'dtjoy-consumer-'))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const consumers = []

// Sibling projects keep optional peers isolated. Use only the packed artifact, never a workspace link.
async function verify(tar, name, peers, source, types, versions = {}) {
  const cwd = join(dir, name)
  mkdirSync(cwd)
  const dependencies = { [pkg.name]: 'file:../' + tar, three: pkg.devDependencies.three }
  for (const peer of peers) dependencies[peer] = versions[peer] ?? pkg.devDependencies[peer]
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name, private: true, type: 'module', dependencies }))
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), 'packages: []\n')
  runTool('pnpm', ['install', '--ignore-scripts', '--no-frozen-lockfile', ...(process.argv.includes('--offline') ? ['--offline'] : [])], { cwd, stdio: 'inherit' })
  writeFileSync(join(cwd, 'verify.mjs'), source)
  execFileSync(process.execPath, ['verify.mjs'], { cwd, stdio: 'inherit' })
  if (!types) return
  writeFileSync(join(cwd, 'check.ts'), types)
  const framework = peers.find(peer => peer === 'vue' || peer === 'react')
  const { files: examples, readmeExamples, sessionExamples, versionExamples } = framework
    ? await verifyReadmes(cwd, framework) : { files: [], readmeExamples: 0, sessionExamples: 0, versionExamples: 0 }
  checkTypes(cwd, name, 'check.ts', peers.length > 0, examples)
  if (framework) console.log(name + ' README examples (en, zh-CN) and workspace session and version guides built and rendered')
  const packages = Object.fromEntries(Object.keys(dependencies).map(id => {
    const installed = JSON.parse(readFileSync(join(cwd, 'node_modules', id, 'package.json'), 'utf8'))
    return [id, installed.version]
  }))
  consumers.push({ name, packages, readmeExamples, sessionExamples, versionExamples })
  if (name === 'external-consumer') {
    // Keep headless declarations free of DOM types while testing the optional
    // browser entry in the very same project without either framework installed.
    copyFileSync(join(root, 'scripts/pack-types/check-image.ts'), join(cwd, 'check-image.ts'))
    checkTypes(cwd, 'workspace-image', 'check-image.ts', true)
  }
}

function checkTypes(cwd, name, file, dom, examples = []) {
  // Only the compiler executable comes from this repository. Each consumer
  // resolves its imports and declarations from the isolated tarball install.
  for (const mode of ['bundler', 'NodeNext']) {
    const compilerOptions = {
      target: 'ES2023', lib: dom ? ['ES2023', 'DOM', 'DOM.Iterable'] : ['ES2023'],
      strict: true, noEmit: true, skipLibCheck: false, types: [],
      jsx: 'react-jsx',
      module: mode === 'bundler' ? 'ESNext' : 'NodeNext', moduleResolution: mode,
    }
    // The quick starts target Vite and use extensionless relative imports.
    const files = mode === 'bundler' ? [file, ...examples] : [file]
    writeFileSync(join(cwd, 'tsconfig.json'), JSON.stringify({ compilerOptions, files }))
    execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json'], { cwd, stdio: 'inherit' })
    console.log(name + ' declarations passed (' + mode + ')')
  }
}

// Compare both framework entry points against the same route and saved view.
const workspaceFixture = `
    import { createWorkspaceRouter } from 'dtjoy-graph/headless'
    const routeData = {
      version:2, layers:[{id:'layer',name:'Layer'}],
      nodes:['source','obstacle','target'].map(id => ({id,layer:'layer',label:id})),
      relations:[{id:'path',source:'source',target:'target'}],
    }
    const routePositions = new Map([['source',{x:0,y:0}],['obstacle',{x:240,y:0}],['target',{x:500,y:0}]])
    const routeBoxes = new Map([...routePositions].map(([id,p]) => [id,{...p,w:146,h:60}]))
    const path = createWorkspaceRouter(routeBoxes)('source','target')
    assert.equal(path.blocked,false)
    assert.ok(path.points.length >= 4)
    function checkOrthogonal(html) {
      assert.ok(html.includes('data-routing="orthogonal"'))
      assert.ok(html.includes('class="ec-link" d="' + path.d + '"'))
      assert.ok(!html.includes('data-blocked="true"'))
      assert.equal(html.match(/aria-pressed="true"/g)?.length,2)
    }
    const decorations = {
      edgeStyles:new Map([['call',{pattern:'dashed',width:2.5,color:'#186a75',flow:'slow'}]]),
      frames:new Map([['shop',{title:'Shop & Pay',color:'#0369ad',members:['bill','pay']}]]),
    }
    function checkDecorations(html) {
      for (const token of ['data-edge-id="call"','data-pattern="dashed"','data-color="#186a75"',
        'data-width="2.5"','data-flow="slow"','stroke-dasharray=','class="ec-frame"',
        'data-frame-id="shop"','data-count="2"','Shop &amp; Pay','#0369ad']) {
        assert.ok(html.includes(token), 'Missing saved view in SSR: ' + token)
      }
    }
`

try {
  runTool('pnpm', ['pack', '--pack-destination', dir], { cwd: root, stdio: 'inherit' })
  const tar = readdirSync(dir).find(f => f.endsWith('.tgz'))
  if (!tar) throw new Error('Missing tarball')
  await verify(tar, 'external-consumer', [], `
    import assert from 'node:assert/strict'
    import { Worker } from 'node:worker_threads'
    import * as core from 'dtjoy-graph'
    import * as headless from 'dtjoy-graph/headless'
    import { createWorkspaceSession, restoreWorkspaceSession } from 'dtjoy-graph/session'
    import { openIndexedDBWorkspaceStorage, IndexedDBWorkspaceError } from 'dtjoy-graph/indexeddb'
    import { exportWorkspaceImage, WorkspaceImageError } from 'dtjoy-graph/workspace-image'
    import { auditPlugin } from 'dtjoy-graph/audit'
    import { pathPlugin } from 'dtjoy-graph/path'
    import metadata from 'dtjoy-graph/package.json' with { type: 'json' }
    const { Strata, impactBadgesPlugin, ripplePlugin } = core
    const { createNeighborhoodIndex, extractNeighborhood, compareImpact, groupImpact, createImpactReport, readImpactReport, searchNodes, traceImpact, impactPath, resolve, layoutStrata, layoutFromJSON, layoutToJSON } = headless
    assert.equal(metadata.version, ${JSON.stringify(pkg.version)})
    for (const framework of ['react', 'react-dom', 'vue']) {
      assert.equal(metadata.peerDependenciesMeta[framework].optional, true)
      assert.throws(() => import.meta.resolve(framework), {code:'ERR_MODULE_NOT_FOUND'})
    }
    assert.equal(typeof document,'undefined')
    assert.ok(import.meta.resolve('dtjoy-graph/workspace-image').endsWith('/dist/workspace-image.js'))
    assert.equal(metadata.exports['./workspace-image'].types,'./dist/workspace-image.d.ts')
    assert.equal(typeof exportWorkspaceImage,'function')
    assert.equal(typeof WorkspaceImageError,'function')
    assert.ok(!('exportWorkspaceImage' in core) && !('exportWorkspaceImage' in headless))
    await assert.rejects(exportWorkspaceImage(null), error =>
      error instanceof WorkspaceImageError && error instanceof Error && error.code==='invalid-target')
    console.log('Workspace image entry imported without a DOM, React or Vue')
    assert.equal(typeof Strata, 'function')
    assert.equal(typeof Strata.prototype.setMotion, 'function')
    assert.equal(typeof Strata.prototype.replayEntrance, 'function')
    for (const key of ['reducedMotion', 'transitioning']) {
      const property = Object.getOwnPropertyDescriptor(Strata.prototype, key)
      assert.equal(typeof property?.get, 'function')
      assert.equal(property.set, undefined)
    }
    assert.equal(ripplePlugin().name, 'ripple')
    assert.equal(impactBadgesPlugin().name, 'impact-badges')
    assert.equal(auditPlugin().name, 'audit')
    assert.equal(pathPlugin().name, 'path')
    const data = {
      version: 2, layers: [{id:'layer',name:'Layer'}],
      nodes: [{id:'a',label:'A',layer:'layer'},{id:'b',label:'B',layer:'layer'}],
      relations: [{source:'a',target:'b',type:'reads'}],
    }
    assert.ok(!('createWorkspaceSession' in core) && !('createWorkspaceSession' in headless))
    assert.ok(!('openIndexedDBWorkspaceStorage' in core) && !('openIndexedDBWorkspaceStorage' in headless))
    await assert.rejects(openIndexedDBWorkspaceStorage('orders'), error =>
      error instanceof IndexedDBWorkspaceError && error.code === 'unavailable')
    const original = headless.createGraphWorkspace(data)
    const session = createWorkspaceSession({version:'v1', workspace:original}, {
      load: async () => ({version:'v1', workspace:original}),
      async save(workspace, version) {
        assert.equal(version, 'v1')
        assert.deepEqual(workspace.lockedIds, ['a'])
        return { status:'saved', version:'v2' }
      },
    })
    session.editor.commit({lockedIds:['a']})
    assert.equal((await session.flush()).version, 'v2')
    assert.equal(session.editor.dirty, false)
    session.editor.undo()
    assert.equal(session.getSnapshot().dirty, true)
    assert.deepEqual(session.snapshot().local, original)
    const record = JSON.parse(JSON.stringify(session.exportDraft('tenant/payment')))
    const recovered = restoreWorkspaceSession('tenant/payment', record, {
      load: async () => record.base, save: async () => ({status:'denied'}),
    })
    assert.equal(recovered.getSnapshot().dirty, true)
    assert.deepEqual(recovered.editor.snapshot(), original)
    assert.equal(recovered.editor.canUndo, false)
    recovered.dispose()
    session.dispose()
    const local = extractNeighborhood(data, {root:'b', direction:'both', maxHops:1})
    assert.deepEqual(local.nodes, [{id:'b',distance:0}, {id:'a',distance:1}])
    assert.deepEqual(local.data.relations, data.relations)
    assert.equal(local.truncated, false)
    assert.equal(typeof Strata.prototype.updateNodeLabels, 'function')
    assert.equal(typeof Strata.prototype.cancelLayout, 'function')
    const index = createNeighborhoodIndex(data)
    assert.deepEqual(index.query({root:'b', direction:'both', maxHops:1}), local)
    assert.deepEqual(index.query({root:'a', direction:'incoming', maxHops:2}).nodes, [{id:'a',distance:0}])
    const report = traceImpact(data, {root:'b', direction:'incoming', types:['reads']})
    assert.deepEqual(impactPath(report, 'a'), ['b','a'])

    // Use a real separate thread with a small adapter for the DedicatedWorkerGlobalScope API.
    const entry = import.meta.resolve('dtjoy-graph/workspace-worker')
    assert.ok(entry.endsWith('/dist/workspace-layout.worker.js'))
    assert.equal(metadata.exports['./workspace-worker'].types, './dist/workspace-layout.worker.d.ts')
    const bridge = [
      "import { parentPort, workerData } from 'node:worker_threads'",
      "globalThis.self = globalThis",
      "globalThis.postMessage = (msg, transfer) => parentPort.postMessage(msg, transfer)",
      "await import(workerData)",
      "parentPort.on('message', data => self.onmessage({data}))",
    ].join('\\n')
    let created = 0
    const threaded = headless.createWorkspaceLayoutRunner({ timeoutMs: 5000, createWorker() {
      created++
      const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(bridge)), { workerData: entry })
      worker.on('message', data => worker.onmessage?.({data}))
      worker.on('error', error => worker.onerror?.(error))
      return worker
    } })
    try {
      for (const mode of ['grid','layered','radial','tree','force']) {
        for (const [direction, previous] of [['TB',undefined],['RL',new Map([['b',{x:4.5,y:-2}]])]]) {
          const options = { mode, root:'b', direction, previous }
          assert.deepEqual(await threaded.run(data, options), { engine:'worker', positions:headless.layoutWorkspace(data, options) })
        }
      }
      assert.equal(created, 1)
    } finally {
      threaded.dispose()
    }
    await assert.rejects(threaded.run(data), { name:'AbortError' })
    console.log('Packed workspace worker passed')
    const dependencies = {
      version: 2, layers: data.layers,
      nodes: ['dashboard','billing','payments','alerts'].map(id => ({id, label:id, layer:'layer'})),
      relations: [
        {id:'read-z', source:'dashboard', target:'billing', type:'reads'},
        {id:'read-a', source:'dashboard', target:'billing', type:'reads'},
        {source:'billing', target:'payments'},
        {id:'retry', source:'payments', target:'billing', type:'retry'},
        {id:'loop', source:'alerts', target:'alerts', type:'checks'},
      ],
    }
    for (const api of [core, headless]) {
      const broken = { ...dependencies, relations: [{ source: 'dashboard', target: 'missing' }] }
      assert.equal(api.validate(broken)[0].path, 'relations[0].target')
      const analysis = api.createAnalysisIndex(dependencies)
      const route = {source:'dashboard', target:'payments'}
      const expected = {nodes:['dashboard','billing','payments'], relations:['read-a','billing||payments']}
      assert.deepEqual(api.shortestPath(dependencies, route), expected)
      assert.deepEqual(analysis.shortestPath(route), expected)
      assert.deepEqual(analysis.shortestPath({source:'payments', target:'dashboard', direction:'incoming'}), {
        nodes:['payments','billing','dashboard'], relations:['billing||payments','read-a'],
      })
      assert.deepEqual(analysis.shortestPath({...route, direction:'both', types:['reads','retry']}), {
        nodes:['dashboard','billing','payments'], relations:['read-a','retry'],
      })
      assert.equal(analysis.shortestPath({...route, types:['reads']}), null)
      assert.deepEqual(analysis.shortestPath({source:'alerts', target:'alerts'}), {nodes:['alerts'], relations:[]})
      assert.deepEqual(analysis.cycles(), [
        {members:['alerts'], witness:{nodes:['alerts','alerts'], relations:['loop']}},
        {members:['billing','payments'], witness:{nodes:['billing','payments','billing'], relations:['billing||payments','retry']}},
      ])
      assert.deepEqual(api.findCycles(dependencies), analysis.cycles())
      assert.deepEqual(api.findCycles(dependencies, {types:['reads','retry']}), [])
      const impact = analysis.impact({root:'payments', direction:'incoming'})
      assert.deepEqual(impactPath(impact, 'dashboard'), ['payments','billing','dashboard'])
      assert.equal(analysis.impact({root:'payments', direction:'incoming', maxResults:1}).truncated, true)
      assert.deepEqual(api.createAnalysisIndex(data).impact({root:'b', direction:'incoming', types:['reads']}), report)
      assert.throws(() => analysis.shortestPath({...route, target:'missing'}), RangeError)
      assert.throws(() => analysis.cycles({types:[]}), TypeError)

      const rejected = new Error('Duplicate label')
      let checked = 0
      const editor = api.createGraphEditor(data, {
        historyLimit:2,
        beforeCommit(next) {
          checked++
          if (new Set(next.nodes.map(node => node.label)).size !== next.nodes.length) throw rejected
        },
      })
      const original = editor.data
      assert.equal(editor.canUndo, false)
      assert.equal(editor.undo(), original)
      const staged = editor.apply([
        {type:'addNode', node:{id:'c', label:'C', layer:'layer'}},
        {type:'addRelation', relation:{id:'bc', source:'b', target:'c'}},
        {type:'updateNode', id:'a', changes:{label:'Dashboard'}},
      ])
      assert.equal(staged, editor.data)
      assert.equal(staged.nodes[0].label, 'Dashboard')
      assert.equal(data.nodes[0].label, 'A')
      assert.equal(original.nodes.length, 2)
      assert.deepEqual(api.shortestPath(staged, {source:'a', target:'c'}), {
        nodes:['a','b','c'], relations:['a|reads|b','bc'],
      })
      const defaults = api.layoutWorkspace(staged)
      const runner = api.createWorkspaceLayoutRunner()
      try {
        const superseded = runner.run(data)
        const latest = runner.run(staged)
        await assert.rejects(superseded, {name:'AbortError'})
        assert.deepEqual(await latest, {engine:'main', positions:defaults})
      } finally {
        runner.dispose()
      }
      const store = api.createWorkspacePatchStore(staged)
      assert.equal(store.revision, 0)
      const firstSnapshot = store.snapshot()
      const renamed = store.apply([
        {type:'updateNode',id:'a',changes:{label:'Overview'}},
        {type:'updateRelation',id:'a|reads|b',changes:{label:'Reads'}},
      ], 0)
      assert.deepEqual(renamed.stats, {
        nodesAdded:0, nodesUpdated:1, nodesRemoved:0, relationsAdded:0, relationsUpdated:1, relationsRemoved:0,
      })
      assert.equal(store.getNode('a').label,'Overview')
      assert.equal(store.getRelation('a|reads|b').label,'Reads')
      assert.equal(firstSnapshot.nodes[0].label,'Dashboard')
      assert.equal(store.apply([],1).data,renamed.data)
      assert.throws(() => store.apply({type:'removeNode',id:'b'},0), api.WorkspaceHistoryError)
      const removed = store.apply({type:'removeNode',id:'b'},1)
      assert.equal(removed.revision,2)
      assert.equal(removed.stats.relationsRemoved,2)
      assert.equal(store.getRelation('bc'),undefined)
      assert.equal(store.getNode('a').label,'Overview')
      const palette = api.workspaceTokens('ocean',true,{accent:'#123456',layerColors:['#0369ad']})
      assert.equal(palette.accent,'#123456')
      assert.deepEqual(palette.layerColors,['#0369ad'])
      assert.notEqual(api.workspaceTokens('ocean',true).background,api.workspaceTokens('ocean',false).background)
      assert.deepEqual(defaults, api.layoutWorkspace(staged, {mode:'layered', direction:'LR'}))
      assert.ok(defaults.get('a').x < defaults.get('b').x && defaults.get('b').x < defaults.get('c').x)
      const down = api.layoutWorkspace(staged, {mode:'layered', direction:'TB'})
      assert.ok(down.get('a').y < down.get('b').y && down.get('b').y < down.get('c').y)
      const grid = api.layoutWorkspace(staged, {mode:'grid', gapX:260, gapY:160})
      assert.equal(grid.get('b').x - grid.get('a').x, 260)
      assert.equal(grid.get('c').y - grid.get('a').y, 160)
      const radial = api.layoutWorkspace(staged, {mode:'radial', root:'b'})
      assert.ok(radial instanceof Map)
      assert.deepEqual([...radial.keys()], ['a','b','c'])
      assert.equal(new Set([...radial.values()].map(({x,y}) => [x,y].join(','))).size, 3)
      assert.deepEqual(radial, api.layoutWorkspace(staged, {mode:'radial', root:'b'}))
      assert.deepEqual(api.readGraphWorkspace(api.createGraphWorkspace(staged, {positions:radial})).view.positions, radial)
      assert.throws(() => api.layoutWorkspace(staged, {mode:'unknown'}), TypeError)
      assert.throws(() => api.layoutWorkspace(staged, {root:'missing'}), RangeError)
      assert.throws(() => api.layoutWorkspace(staged, {gapX:0}), RangeError)
      assert.equal(editor.canUndo, true)
      const restored = editor.undo()
      assert.deepEqual(restored, original)
      assert.equal(editor.canUndo, false)
      assert.equal(editor.canRedo, true)
      assert.equal(editor.apply({type:'updateNode', id:'a', changes:{label:'A'}}), restored)
      assert.throws(() => editor.apply([
        {type:'removeNode', id:'a'},
        {type:'removeNode', id:'missing'},
      ]), RangeError)
      assert.throws(() => editor.apply({type:'addRelation', relation:data.relations[0]}), TypeError)
      assert.equal(checked, 1)
      assert.throws(() => editor.apply({type:'addNode', node:{id:'c', label:'A', layer:'layer'}}), error => error === rejected)
      assert.equal(editor.data, restored)
      assert.equal(editor.canRedo, true)
      assert.deepEqual(editor.redo(), staged)
      assert.equal(checked, 2)
      const updated = editor.apply({type:'updateRelation', id:'a|reads|b', changes:{type:'uses'}})
      assert.equal(updated.relations[0].id, 'a|reads|b')
      assert.equal(updated.relations[0].type, 'uses')
      const reduced = editor.apply([
        {type:'removeRelation', id:'bc'},
        {type:'removeNode', id:'b'},
      ])
      assert.deepEqual(reduced.nodes.map(node => node.id), ['a','c'])
      assert.deepEqual(reduced.relations, [])
      assert.deepEqual(editor.undo(), updated)
      assert.deepEqual(editor.undo(), staged)
      assert.equal(editor.canUndo, false)
      editor.apply({type:'removeNode', id:'b'})
      assert.equal(editor.canRedo, false)

      const positions = new Map([['b',{x:12.5,y:-8,id:'a'}], ['a',{x:0,y:0}]])
      const nodeStyles = new Map([['c',{color:'#0369ad',shape:'pill'}]])
      const workspace = api.createGraphWorkspace(staged, {positions,nodeStyles})
      positions.get('b').x = 50
      nodeStyles.get('c').shape = 'rect'
      assert.deepEqual(workspace, {
        schema:'dtjoy-graph/workspace-v1', data:staged,
        positions:[{id:'b',x:12.5,y:-8}, {id:'a',x:0,y:0}],
        nodeStyles:[{id:'c',color:'#0369ad',shape:'pill'}],
      })
      const saved = JSON.parse(JSON.stringify(workspace))
      // Simulate two editors saving the same field and independent visual changes.
      let server = saved, etag = '"one"'
      const requests = []
      const storage = api.createHttpWorkspaceStorage('/workspaces/one', {
        headers:{ Authorization:'Bearer fixture' },
        async fetch(url, init) {
          assert.equal(url,'/workspaces/one')
          const headers = new Headers(init.headers)
          assert.equal(headers.get('authorization'),'Bearer fixture')
          requests.push([init.method,headers.get('if-match')])
          if (init.method === 'GET') return Response.json(server,{headers:{etag}})
          assert.equal(init.method,'PUT')
          if (headers.get('if-match') !== etag) return new Response(null,{status:412})
          server = JSON.parse(init.body)
          etag = '"three"'
          return new Response(null,{status:204,headers:{etag}})
        },
      })
      const sync = api.createWorkspaceSync(await storage.load(),storage)
      const draft = structuredClone(saved)
      draft.data.nodes[0].label = 'Local'
      draft.theme = 'ocean'
      draft.canvas = {mode:'grid',snap:true}
      sync.edit(draft)
      server = structuredClone(saved)
      server.data.nodes[0].label = 'Remote'
      server.routing = 'orthogonal'
      server.canvas = {showLabels:false}
      etag = '"two"'
      await sync.save()
      const state = sync.snapshot()
      assert.equal(state.status,'conflict')
      assert.equal(state.dirty,true)
      assert.deepEqual(state.local,draft)
      assert.deepEqual(state.remote,{workspace:server,version:etag})
      const merge = choices => api.mergeGraphWorkspaces(state.base.workspace,state.local,state.remote.workspace,choices)
      const pending = merge()
      assert.equal(pending.workspace,undefined)
      assert.equal(pending.conflicts.length,1)
      const field = pending.conflicts[0]
      assert.deepEqual([field.section,field.id,field.field,field.local,field.remote],['nodes','a','label','Local','Remote'])
      const resolvedCopy = merge(new Map([[field.key,'local']]))
      assert.deepEqual(resolvedCopy.workspace,{
        ...draft,routing:'orthogonal',canvas:{mode:'grid',snap:true,showLabels:false},
      })
      sync.resolve(resolvedCopy.workspace)
      assert.deepEqual(requests,[['GET',null],['PUT','"one"'],['GET',null]])
      await sync.save()
      assert.deepEqual(requests.at(-1),['PUT','"two"'])
      assert.deepEqual(server,resolvedCopy.workspace)
      assert.equal(sync.snapshot().base.version,'"three"')
      assert.equal(sync.snapshot().dirty,false)
      await assert.rejects(storage.save(server,'*'),TypeError)
      assert.equal(requests.length,4)
      const denied = api.createHttpWorkspaceStorage('/denied',{fetch:async () => new Response(null,{status:403})})
      assert.deepEqual(await denied.save(server,etag),{status:'denied'})
      const missingTag = api.createHttpWorkspaceStorage('/bad',{fetch:async () => new Response(null,{status:204})})
      await assert.rejects(missingTag.save(server,etag),TypeError)
      const invalidMerge = api.mergeGraphWorkspaces(
        api.createGraphWorkspace(data),
        api.createGraphWorkspace({...data,nodes:[data.nodes[0]],relations:[]}),
        api.createGraphWorkspace({...data,relations:[...data.relations,{source:'b',target:'a'}]}))
      assert.equal(invalidMerge.workspace,undefined)
      assert.equal(typeof invalidMerge.invalid,'string')
      const history = api.createWorkspaceHistory(saved)
      assert.equal(history.revision, 0)
      assert.equal(history.dirty, false)
      assert.equal(history.commit({...saved,theme:'ocean'}, 0), 1)
      assert.throws(() => history.markSaved(0), error => error instanceof api.WorkspaceHistoryError && error.code === 'stale')
      assert.equal(history.dirty, true)
      history.markSaved(1)
      assert.equal(history.dirty, false)
      const reopened = api.readGraphWorkspace(saved)
      assert.equal(Object.hasOwn(reopened.view, 'routing'), false)
      assert.equal(Object.hasOwn(reopened.view, 'canvas'), false)
      assert.deepEqual([...reopened.view.positions], [['b',{x:12.5,y:-8}], ['a',{x:0,y:0}]])
      assert.deepEqual([...reopened.view.nodeStyles], [['c',{color:'#0369ad',shape:'pill'}]])
      assert.deepEqual(api.createGraphWorkspace(reopened.data, reopened.view), workspace)
      reopened.view.positions.get('b').x = 0
      reopened.data.nodes[0].label = 'Changed'
      assert.deepEqual(saved, workspace)
      assert.deepEqual(api.readGraphWorkspace(api.createGraphWorkspace(data)).view, {
        positions:new Map(), nodeStyles:new Map(),
      })
      assert.throws(() => api.createGraphWorkspace(data, {positions:new Map([['a',{x:Infinity,y:0}]])}), TypeError)
      assert.throws(() => api.createGraphWorkspace({...data, relations:[...data.relations,...data.relations]}), TypeError)
      assert.throws(() => api.readGraphWorkspace({...saved, schema:'dtjoy-graph/workspace-v2'}), TypeError)
      assert.throws(() => api.readGraphWorkspace({...saved, positions:undefined}), TypeError)
      assert.throws(() => api.readGraphWorkspace({...saved, positions:[...saved.positions,saved.positions[0]]}), TypeError)
      assert.throws(() => api.readGraphWorkspace({...saved, nodeStyles:[{id:'missing',shape:'round'}]}), TypeError)
      assert.throws(() => api.readGraphWorkspace({...saved, nodeStyles:[{id:'a',color:'red'}]}), TypeError)

      // Canvas preferences are optional on v1 files. The host supplies permissions.
      assert.deepEqual(api.createGraphWorkspace(staged,{canvas:undefined}),api.createGraphWorkspace(staged))
      assert.deepEqual(api.createGraphWorkspace(staged,{canvas:{mode:undefined,editable:true}}).canvas,{})
      assert.deepEqual(api.readGraphWorkspace({...saved,canvas:{}}).view.canvas,{})
      const untrusted = {showEdges:false,readOnly:false,editable:true,theme:'ocean',routing:'curve'}
      assert.deepEqual(api.readGraphWorkspace({...saved,canvas:untrusted}).view.canvas,{showEdges:false})
      for (const canvas of [null,[],{mode:'circle'},{direction:'diagonal'},{snap:1},{light:null},{showEdges:'false'},{showLabels:0}]) {
        assert.throws(() => api.createGraphWorkspace(staged,{canvas}),TypeError)
        assert.throws(() => api.readGraphWorkspace({...saved,canvas}),TypeError)
      }
      // Removing all preferences conflicts only with edits to previously saved fields.
      const priorLayout = {...saved,canvas:{mode:'layered'}}
      const other = {...saved,canvas:{mode:'radial',snap:false}}
      const chooseLayout = choices => api.mergeGraphWorkspaces(priorLayout,saved,other,choices)
      const dispute = chooseLayout()
      assert.equal(dispute.workspace,undefined)
      assert.equal(dispute.conflicts.length,1)
      const setting = dispute.conflicts[0]
      assert.deepEqual([setting.section,setting.id,setting.field,setting.base,setting.local,setting.remote],
        ['canvas',undefined,'mode','layered',undefined,'radial'])
      assert.deepEqual(chooseLayout(new Map([[setting.key,'local']])).workspace.canvas,{snap:false})
      assert.deepEqual(chooseLayout(new Map([[setting.key,'remote']])).workspace,other)

      // Existing v1 files can add visual settings without changing graph or relation ids.
      const visual = api.readGraphWorkspace(saved)
      const members = ['c','b']
      const routeId = api.relationId(visual.data.relations[0])
      visual.view.theme = 'orchid'
      visual.view.routing = 'orthogonal'
      const canvas = {mode:'layered',direction:'TB',light:false,snap:true,showEdges:true,showLabels:false}
      visual.view.canvas = {...canvas}
      visual.view.nodeStyles.set('c', {template:'compact',icon:'database'})
      visual.view.frames = new Map([['checkout',{title:'Checkout',color:'#0369ad',members}]])
      visual.view.edgeStyles = new Map([
        [routeId,{color:'#123abc',pattern:'dotted',width:2.5,flow:'fast'}],
        ['bc',{pattern:'solid',flow:'off'}],
      ])
      const styled = api.createGraphWorkspace(visual.data, visual.view)
      members.pop()
      visual.view.canvas.light = true
      assert.deepEqual(styled, {
        ...saved, theme:'orchid', routing:'orthogonal', canvas,
        nodeStyles:[{id:'c',template:'compact',icon:'database'}],
        frames:[{id:'checkout',title:'Checkout',color:'#0369ad',members:['c','b']}],
        edgeStyles:[
          {id:'a|reads|b',color:'#123abc',pattern:'dotted',width:2.5,flow:'fast'},
          {id:'bc',pattern:'solid',flow:'off'},
        ],
      })
      const loaded = api.readGraphWorkspace(JSON.parse(JSON.stringify(styled)))
      assert.deepEqual(api.createGraphWorkspace(loaded.data, loaded.view), styled)
      assert.deepEqual(loaded.view.canvas,canvas)
      assert.equal(loaded.view.edgeStyles.get(routeId).width, 2.5)
      assert.equal(loaded.view.nodeStyles.get('c').icon, 'database')
      assert.equal(loaded.view.routing, 'orthogonal')
      assert.equal(api.readGraphWorkspace({...styled,routing:'curve'}).view.routing,'curve')
      assert.deepEqual(loaded.view.frames.get('checkout').members, ['c','b'])
      const invalidView = fields => assert.throws(() => api.readGraphWorkspace({...styled,...fields}), TypeError)
      invalidView({theme:'unknown'})
      invalidView({routing:'straight'})
      assert.throws(() => api.createGraphWorkspace(staged, {routing:'straight'}), TypeError)
      invalidView({nodeStyles:[{id:'a',template:'unknown'}]})
      invalidView({nodeStyles:[{id:'a',icon:'unknown'}]})
      invalidView({edgeStyles:[{id:'missing',width:1}]})
      invalidView({edgeStyles:[{id:'bc',width:7}]})
      invalidView({edgeStyles:[{id:'bc',flow:'unknown'}]})
      invalidView({frames:[...styled.frames,{id:'other',title:'Other',color:'#0369ad',members:['b']}]})
      assert.throws(() => api.createGraphWorkspace(reduced, {edgeStyles:loaded.view.edgeStyles}), TypeError)

      // Copy only selected endpoints. One transaction should restore the frame, styles and relative placement.
      const placed = {...loaded.view,positions:defaults}
      const selection = api.copyWorkspaceSelection(loaded.data, placed, ['c','b','c'], ' II')
      const [c2,b2] = selection.ids
      assert.equal(selection.ids.length,2)
      const dup = api.createGraphEditor(loaded.data)
      const copied = dup.apply(selection.edits)
      assert.equal(copied.nodes.length,5)
      assert.equal(copied.nodes.find(n => n.id === c2).label,'C II')
      assert.equal(copied.relations.length,3)
      const internal = copied.relations.at(-1)
      assert.deepEqual([internal.source,internal.target],[b2,c2])
      assert.deepEqual(selection.view.edgeStyles.get(api.relationId(internal)),placed.edgeStyles.get('bc'))
      assert.deepEqual(selection.view.nodeStyles.get(c2),placed.nodeStyles.get('c'))
      assert.equal(selection.view.frames.size,2)
      assert.deepEqual(selection.view.canvas,canvas)
      assert.deepEqual([...selection.view.frames.values()].at(-1).members,[c2,b2])
      assert.equal(placed.frames.size,1)
      for (const axis of ['x','y']) assert.equal(
        selection.view.positions.get(c2)[axis] - selection.view.positions.get(b2)[axis],
        defaults.get('c')[axis] - defaults.get('b')[axis])
      const copiedFile = api.createGraphWorkspace(copied,selection.view)
      assert.deepEqual(api.readGraphWorkspace(JSON.parse(JSON.stringify(copiedFile))), {data:copied,view:selection.view})
      assert.deepEqual(dup.undo(),loaded.data)
      assert.throws(() => api.copyWorkspaceSelection(loaded.data, placed, ['missing']),RangeError)

      const templates = api.workspaceNodeTemplates()
      const chinese = api.workspaceNodeTemplates('zh-CN')
      assert.deepEqual(chinese.map(t => t.type),templates.map(t => t.type))
      const service = templates.find(t => t.type === 'service')
      assert.equal(chinese.find(t => t.type === 'service').label,'业务服务')
      service.style.color = '#123456'
      service.attrs.owner = 'custom'
      const fresh = api.workspaceNodeTemplates().find(t => t.type === 'service')
      assert.notEqual(fresh.style.color,service.style.color)
      assert.notEqual(fresh.attrs.owner,service.attrs.owner)
      const boxes = new Map([['a',{x:0,y:0,w:146,h:60}],['b',{x:240,y:0,w:146,h:74}],['c',{x:500,y:0,w:146,h:60}]])
      const router = api.createWorkspaceRouter(boxes)
      const link = router('a','c')
      assert.equal(link.blocked,false)
      assert.ok(link.points.length >= 4)
      assert.deepEqual(link.end,link.points.at(-1))
      assert.ok([link.angle,link.x,link.y].every(Number.isFinite))
      for (const [i,p] of link.points.slice(1).entries()) {
        const q = link.points[i]
        assert.ok(p.x === q.x || p.y === q.y)
        if (Math.min(p.x,q.x) < 313 && Math.max(p.x,q.x) > 167) {
          assert.ok(Math.min(p.y,q.y) >= 37 || Math.max(p.y,q.y) <= -37)
        }
      }
      assert.throws(() => router('a','unknown'),RangeError)
      assert.deepEqual(api.snapWorkspace(boxes,['b'],{x:2,y:5},6),{
        delta:{x:2,y:7},guides:[{axis:'y',value:-30,from:-73,to:573}],
      })
      assert.deepEqual(api.alignWorkspace(boxes,['a','b','c'],'distributeX').get('b'),{x:250,y:0})
      assert.deepEqual(api.alignWorkspace(boxes,['a','b','c'],'top').get('a'),{x:0,y:-7})
      assert.deepEqual(api.alignWorkspace(boxes,['a','b','c'],'top','a').get('b'),{x:240,y:7})
      assert.equal(api.resolveWorkspaceOverlaps(boxes).overlaps, 0)
      assert.deepEqual(boxes.get('b'),{x:240,y:0,w:146,h:74})
    }
    const grouped = { ...data, groupings: [{ id:'zone', name:'Zone', groups:[{id:'one',name:'One'}] }],
      nodes: data.nodes.map(node => ({ ...node, groups: {zone:'one'} })) }
    assert.deepEqual(groupImpact(grouped, report, 'zone')[0].hits, ['a'])
    assert.deepEqual(compareImpact({root:'b', hits:[], truncated:false}, report).added, ['a'])
    assert.equal(searchNodes(data, {query:'A'}).hits[0].id, 'a')
    const nested = {...data, nodes:[data.nodes[0],{...data.nodes[1],parent:'a',label:'Refund'}]}
    const hit = searchNodes(nested,{query:'rfnd',fuzzy:true}).hits[0]
    const location = headless.locateWorkspaceNode(nested,hit.id,{from:'a',collapsedIds:['a']})
    assert.deepEqual(location.expandedIds,['a'])
    assert.deepEqual(location.path.nodes,['a','b'])
    const isolated = headless.filterWorkspace(nested,{roots:['b'],direction:'incoming',relationTypes:['reads']})
    assert.equal(isolated.distances.get('a'),1)
    assert.deepEqual(isolated.hiddenIds,[])
    assert.deepEqual(core.filterWorkspace(data,{roots:['a'],maxHops:0}).hiddenIds,['b'])
    const batch = headless.editWorkspaceSelection(data, {}, ['a','b'], {
      frame:{action:'create', title:'Services', color:'#118866'}, locked:true, style:{shape:'round'},
    })
    assert.deepEqual(batch.changes.frames.get(batch.frameId).members, ['a','b'])
    assert.deepEqual(batch.changes.lockedIds, ['a','b'])
    assert.equal(core.readGraphWorkspace(core.createGraphWorkspace(data,batch.changes)).view.nodeStyles.get('a').shape, 'round')
    const edgeKey = headless.relationId(data.relations[0])
    const metrics = headless.createWorkspaceMetricStore(data)
    const instance = headless.createGraphInstance(data,{selectedIds:['a']})
    assert.deepEqual(instance.update({edgeId:edgeKey}).selectedIds,[])
    assert.equal(instance.getSnapshot().edgeId,edgeKey)
    metrics.apply([{id:'a',seq:1,value:86,tone:'warning'}])
    assert.equal(core.workspaceMetricCard(metrics.getSnapshot().get('a'),'zh-CN').status, '预警')
    const route = headless.editWorkspaceEdges(data, undefined, [edgeKey], { waypoints:[{x:80,y:120}], style:{width:3} })
    const saved = core.createGraphWorkspace(route.data, {edgeStyles:route.edgeStyles})
    assert.deepEqual(core.readGraphWorkspace(saved).view.edgeStyles.get(edgeKey), {width:3,waypoints:[{x:80,y:120}]})
    assert.deepEqual(core.editWorkspaceEdges(data, route.edgeStyles, [edgeKey], {waypoints:null}).edgeStyles.get(edgeKey), {width:3})
    const view = headless.readGraphView({kind:'dtjoy-graph/view',version:1,mode:'2d',selectedIds:['a','missing'],
      collapsedIds:null,edgeId:null,filter:null,camera2d:null,camera3d:null})
    assert.deepEqual(core.resolveGraphView(data,view).selectedIds,['a'])
    const portable = createImpactReport(data, {root:'b',direction:'incoming',types:['reads']}, 'fixture', 'a')
    assert.deepEqual(readImpactReport(JSON.parse(JSON.stringify(portable)), data, 'fixture').result, report)
    const { resolved, issues } = resolve(data)
    assert.deepEqual(issues, [])
    const layout = layoutStrata(resolved, {mode:'hierarchy'})
    assert.equal(layoutFromJSON(JSON.parse(JSON.stringify(layoutToJSON(layout)))).nodes.size, 2)
    console.log('External consumer passed:', metadata.name, metadata.version)
  `, `
    import {
      createGraphInstance, type GraphState, createWorkspaceLayoutRunner, createWorkspacePatchStore, workspaceTokens,
      createWorkspaceRouter, copyWorkspaceSelection, alignWorkspace, snapWorkspace, workspaceNodeTemplates,
      createHttpWorkspaceStorage, createWorkspaceSync, mergeGraphWorkspaces, type GraphWorkspace, type WorkspaceStorage,
      createGraphWorkspace, readGraphWorkspace, type WorkspaceCanvasSettings,
      type StrataData, type WorkspaceLayoutResult, type WorkspaceBox, type WorkspaceView,
    } from 'dtjoy-graph/headless'
    import { createWorkspaceSession, type WorkspaceSession, type WorkspaceSessionState } from 'dtjoy-graph/session'
    import { openIndexedDBWorkspaceStorage, type IndexedDBWorkspaceStorage } from 'dtjoy-graph/indexeddb'
    export const openLocal = (key: string): Promise<IndexedDBWorkspaceStorage> => openIndexedDBWorkspaceStorage(key)
    export const openSession = (storage: WorkspaceStorage, workspace: GraphWorkspace): WorkspaceSession =>
      createWorkspaceSession({version:'v1', workspace}, storage, {autosave:{delayMs:200}})
    export const flush = (session: WorkspaceSession): Promise<WorkspaceSessionState> => session.flush()
    declare const graph: StrataData
    export const snapshot: GraphState = createGraphInstance(graph).update({mode:'3d'})
    const runner = createWorkspaceLayoutRunner()
    const store = createWorkspacePatchStore(graph)
    export const result: Promise<WorkspaceLayoutResult> = runner.run(store.snapshot())
    export const palette = workspaceTokens('ocean')
    declare const boxes: ReadonlyMap<string, WorkspaceBox>
    const ids = ['a','b'] as const
    const canvas: WorkspaceCanvasSettings = {
      mode:'grid', direction:'TB', light:false, snap:true, showEdges:true, showLabels:false,
    }
    const view: WorkspaceView = {canvas,routing:'orthogonal',positions:alignWorkspace(boxes,ids,'top'),nodeStyles:new Map()}
    const saved: GraphWorkspace = createGraphWorkspace(graph,view)
    export const recorded: WorkspaceCanvasSettings | undefined = saved.canvas
    export const restored: WorkspaceCanvasSettings | undefined = readGraphWorkspace(saved).view.canvas
    // @ts-expect-error Permissions belong to the host.
    createGraphWorkspace(graph,{canvas:{snap:true,editable:true}})
    // @ts-expect-error Canvas switches must be booleans.
    createGraphWorkspace(graph,{canvas:{showEdges:'false'}})
    export const copy = copyWorkspaceSelection(graph, view, ids)
    export const snap = snapWorkspace(boxes, ids, {x:3,y:4})
    export const route = createWorkspaceRouter(boxes)('a','b')
    export const templates = workspaceNodeTemplates('zh-CN')
    declare const file: GraphWorkspace
    export const storage: WorkspaceStorage = createHttpWorkspaceStorage('/board', {
      async fetch(url, init) {
        return { status:200, headers:{get: () => '"v1"'}, json:async () => file }
      },
    })
    export const sync = createWorkspaceSync({workspace:file,version:'"v1"'},storage)
    export const merge = mergeGraphWorkspaces(file,sync.snapshot().local,file)
  `)

  const verifyReact = (name, major, versions) => verify(tar, name, ['react', 'react-dom', '@types/react'], `
    import assert from 'node:assert/strict'
    import { readFileSync } from 'node:fs'
    import { createElement as h, createRef, version } from 'react'
    import { renderToStaticMarkup } from 'react-dom/server'
    import { GraphCanvas } from 'dtjoy-graph/react/graph'
    import { createGraphInstance, workspaceEditorPlugin } from 'dtjoy-graph/headless'
    import { createGraphPluginHost } from 'dtjoy-graph/plugins'
    import { WorkspaceCanvas, WorkspaceOverview } from 'dtjoy-graph/react/workspace'
    import { createGraphWorkspace, readGraphWorkspace, layoutWorkspace } from 'dtjoy-graph/headless'
    ${workspaceFixture}
    assert.throws(() => import.meta.resolve('vue'), {code:'ERR_MODULE_NOT_FOUND'})
    const css = readFileSync(new URL(import.meta.resolve('dtjoy-graph/react/workspace.css')), 'utf8')
    assert.ok(css.includes('.ec-surface') && css.includes('.ec-node'))
    assert.ok(css.includes('.eco-surface') && css.includes('.eco-canvas'))
    assert.ok(css.includes('.ec-guide'))
    const saved = createGraphWorkspace({
      version:2, layers:[{id:'service',name:'Service'}],
      nodes:[
        {id:'bill',layer:'service',label:'Billing'},
        {id:'pay',layer:'service',label:{en:'Payments','zh-CN':'支付'}},
      ],
      relations:[{id:'call',source:'bill',target:'pay',label:'Calls'}],
    }, {
      theme:'ocean', nodeStyles:new Map([['pay',{template:'detail',color:'#186f21'}]]),
      ...decorations,
    })
    const {data,view} = readGraphWorkspace(JSON.parse(JSON.stringify(saved)))
    assert.equal(Number(version.split('.')[0]), ${major})
    const instance = createGraphInstance(data)
    const plugins = createGraphPluginHost(instance)
    const workspaceEditor = plugins.use(workspaceEditorPlugin(instance, { view }))
    const graphMarkup = renderToStaticMarkup(h(GraphCanvas, { instance, plugins, workspaceEditor }))
    assert.ok(graphMarkup.includes('data-node-id="pay"'))
    assert.equal(workspaceEditor.dirty, false)
    plugins.dispose()
    const nested = {...data,nodes:data.nodes.map(n => n.id==='pay' ? {...n,parent:'bill'} : n)}
    const closed = renderToStaticMarkup(h(WorkspaceCanvas,{data:nested,collapsedIds:['bill'],onCollapsedChange:assert.fail}))
    assert.ok(closed.includes('data-fold-id="bill"') && closed.includes('aria-expanded="false"'))
    assert.ok(!closed.includes('data-node-id="pay"') && !closed.includes('data-edge-id="call"'))
    assert.ok(css.includes('.ec-fold'))
    const layout = {mode:'layered',direction:'TB',gapY:178}
    const html = renderToStaticMarkup(h(WorkspaceCanvas, {
      data,view,locale:'zh-CN',selectedIds:['pay'],
      layout,
      tokens:{background:'#fdfdfd', layerColors:['#123456']},
      renderNode({node,name,width,height,selected,small}) {
        assert.ok(width > 0 && height > 0)
        assert.equal(typeof small,'boolean')
        assert.equal(selected, node.id === 'pay')
        return h('text', {'data-custom':node.id}, name)
      },
      renderBadge({node,selected}) {
        return selected ? h('text', {'data-badge':node.id}, 'Live') : null
      },
      renderEdgeLabel({id,relation,label,width,height,selected,near,small,style}) {
        assert.equal(id,'call')
        assert.deepEqual([relation.source,relation.target],['bill','pay'])
        assert.equal(label,'Calls')
        assert.equal(style.pattern,'dashed')
        assert.ok(width > 0 && height > 0)
        for (const flag of [selected,near,small]) assert.equal(typeof flag,'boolean')
        return h('text', {'data-link':id}, label)
      },
    }))
    for (const token of ['<svg','data-theme="ocean"','data-readonly="true"','data-frame-id="shop"','<title>Shop','data-edge-id="call"',
      'data-custom="bill"','data-custom="pay"','支付','Billing','data-badge="pay"','data-link="call"',
      '--ec-base:#fdfdfd','--ec-tone:#123456','--ec-tone:#186f21']) {
      assert.ok(html.includes(token), 'Missing SSR content: ' + token)
    }
    checkDecorations(html)
    const pay = layoutWorkspace(data, layout).get('pay')
    assert.ok(html.includes('translate(' + pay.x + ' ' + pay.y + ')'))
    assert.ok(!html.includes('ec-port'))
    assert.ok(html.includes('data-routing="curve"') && html.includes('data-template="detail"'))
    const handleRef = createRef()
    const routed = {
      data:routeData, view:{routing:'orthogonal',positions:routePositions,nodeStyles:new Map()},
      selectedIds:['source','target'], readOnly:false, snap:true, snapThreshold:4, handleRef,
      onPositions:() => assert.fail('Unexpected position change during SSR'),
    }
    checkOrthogonal(renderToStaticMarkup(h(WorkspaceCanvas,routed)))
    assert.equal(handleRef.current,null)
    const override = renderToStaticMarkup(h(WorkspaceCanvas,{...routed,routing:'curve'}))
    assert.ok(override.includes('data-routing="curve"') && !override.includes('data-routing="orthogonal"'))
    const editable = renderToStaticMarkup(h(WorkspaceCanvas,{data,readOnly:false,onConnect() {}}))
    assert.ok(editable.includes('Payments') && editable.includes('ec-port'))
    const empty = renderToStaticMarkup(h(WorkspaceCanvas,{data:{...data,nodes:[],relations:[]}}))
    assert.ok(empty.includes('role="status"'))
    const overview = renderToStaticMarkup(h(WorkspaceOverview, {
      data, layout:{mode:'radial',root:'pay'}, locale:'en', selectedId:'pay', light:true,
      onSelect: () => assert.fail('Unexpected selection during SSR'),
      onMetrics: () => assert.fail('Unexpected draw during SSR'),
    }))
    for (const token of ['<canvas', 'role="img"', 'Graph overview', 'eco-controls']) {
      assert.ok(overview.includes(token), 'Missing overview SSR content: ' + token)
    }
    const nodes = Array.from({length:1000}, (_, i) => ({id:'n'+i, layer:'service', label:'Service '+i}))
    const large = {...data, nodes, relations:nodes.slice(1).map(({id},i) => ({source:nodes[i].id,target:id}))}
    const page = renderToStaticMarkup(h(WorkspaceOverview, {
      data:large, positions:layoutWorkspace(large,{mode:'grid'}), className:'service-network',
      locale:'zh-CN', showLabels:false, showEdges:true, focusId:'n500', focusKey:1,
    }))
    assert.ok(page.includes('<canvas') && page.includes('service-network') && !page.includes('data-node-id='))
    const blank = renderToStaticMarkup(h(WorkspaceOverview,{data:{...data,nodes:[],relations:[]}}))
    assert.ok(blank.includes('role="status"'))
    console.log('React ' + version + ' workspace, graph editor, overview SSR and CSS passed')
  `, `
    import { createElement, createRef } from 'react'
    import { WorkspaceCanvas, type WorkspaceCanvasHandle, type WorkspaceCanvasProps } from 'dtjoy-graph/react/workspace'
    import 'dtjoy-graph/react/workspace.css'
    import type { StrataData, WorkspaceEdgeStyle, WorkspaceFrame } from 'dtjoy-graph/headless'
    declare const data: StrataData
    const handleRef = createRef<WorkspaceCanvasHandle>()
    const props: WorkspaceCanvasProps = {
      data, handleRef, routing:'orthogonal', snap:true, snapThreshold:4, lockedIds:['pay'],
      view:{
        positions:new Map(),nodeStyles:new Map(),
        edgeStyles:new Map<string,WorkspaceEdgeStyle>([['call',{pattern:'dashed',width:2.5,flow:'slow'}]]),
        frames:new Map<string,WorkspaceFrame>([['shop',{title:'Shop',color:'#0369ad',members:['bill','pay']}]]),
      },
    }
    export const canvas = createElement(WorkspaceCanvas, props)
    export const changed: boolean | undefined = handleRef.current?.align('distributeY')
    export const anchored: boolean | undefined = handleRef.current?.align('left','pay')
    export const remaining = handleRef.current?.resolveOverlaps({ preview:true, gap:24 }).remaining
    export const report = handleRef.current?.getRoutingReport()
    export const moved: boolean | undefined = handleRef.current?.nudge(1,0)
    export const positions = handleRef.current?.getPositions()
    handleRef.current?.fit()
  `, versions)
  await verifyReact('react18-consumer', 18, { react:'18.3.1', 'react-dom':'18.3.1', '@types/react':'18.3.27' })
  await verifyReact('react-consumer', 19)

  await verify(tar, 'vue-consumer', ['vue'], `
    import assert from 'node:assert/strict'
    import { readFileSync } from 'node:fs'
    import { createSSRApp, h } from 'vue'
    import { renderToString } from 'vue/server-renderer'
    import { StrataCanvas } from 'dtjoy-graph/vue'
    import { GraphCanvas } from 'dtjoy-graph/vue/graph'
    import { createGraphPluginHost } from 'dtjoy-graph/plugins'
    import { createGraphInstance, workspaceEditorPlugin } from 'dtjoy-graph/headless'
    import { WorkspaceCanvas, WorkspaceOverview, workspaceTokens } from 'dtjoy-graph/vue/workspace'
    import { createGraphWorkspace, readGraphWorkspace, layoutWorkspace } from 'dtjoy-graph/headless'
    ${workspaceFixture}
    for (const missing of ['react','react-dom','@types/react/package.json','@types/react-dom/package.json','@types/three/package.json']) {
      assert.throws(() => import.meta.resolve(missing), {code:'ERR_MODULE_NOT_FOUND'})
    }
    const data = {version:2,layers:[{id:'services',name:'Services'}],
      nodes:[{id:'bill',layer:'services',label:'Billing'}],relations:[]}
    let created = false
    const app = createSSRApp({
      render: () => h(StrataCanvas, {data, create() { created = true; throw new Error('WebGL during SSR') }}, {
        default: ({strata}) => h('span', strata === null ? 'Loading graph' : 'Ready')
      })
    })
    const html = await renderToString(app)
    assert.equal(created, false)
    assert.ok(html.includes('kgs-canvas-host') && html.includes('Loading graph'))
    assert.ok(!html.includes('<canvas'))
    console.log('Vue SSR without WebGL passed')
    const css = readFileSync(new URL(import.meta.resolve('dtjoy-graph/vue/workspace.css')), 'utf8')
    for (const selector of ['.ec-surface.ec-vue','.ec-node','.ec-guide','.eco-surface','.eco-canvas','.ec-minimap','.ec-map-window']) assert.ok(css.includes(selector))
    const graph = {
      ...data,
      nodes:[...data.nodes, {id:'pay',layer:'services',label:{en:'Payments','zh-CN':'支付'}}],
      relations:[{id:'call',source:'bill',target:'pay',label:'Calls'}],
    }
    const tokens = workspaceTokens('ocean',true,{background:'#fdfdfd',layerColors:['#0369ad']})
    const ssr = (component, props, slots) => renderToString(createSSRApp({render:()=>h(component, props, slots)}))
    const unexpected = () => assert.fail('Unexpected canvas event during SSR')
    const instance = createGraphInstance(graph)
    const plugins = createGraphPluginHost(instance)
    const workspaceEditor = plugins.use(workspaceEditorPlugin(instance))
    const graphMarkup = await ssr(GraphCanvas, { instance, plugins, workspaceEditor })
    assert.ok(graphMarkup.includes('data-node-id="pay"'))
    assert.equal(workspaceEditor.dirty, false)
    plugins.dispose()
    const nested = {...graph,nodes:graph.nodes.map(n => n.id==='pay' ? {...n,parent:'bill'} : n)}
    const closed = await ssr(WorkspaceCanvas,{data:nested,collapsedIds:['bill'],'onUpdate:collapsedIds':unexpected})
    assert.ok(closed.includes('data-fold-id="bill"') && closed.includes('aria-expanded="false"'))
    assert.ok(!closed.includes('data-node-id="pay"') && !closed.includes('data-edge-id="call"'))
    assert.ok(css.includes('.ec-fold'))
    const local = await ssr(WorkspaceCanvas, {
      data:graph, locale:'zh-CN', tokens, selectedId:'pay', readOnly:false,
      positions:new Map([['pay',{x:77,y:93}]]),
      onSelect:unexpected, onEdge:unexpected, onPositions:unexpected,
    }, {
      node({node, name, width, height, selected, color}) {
        assert.ok(width > 0 && height > 0)
        assert.equal(selected, node.id === 'pay')
        assert.equal(color,'#0369ad')
        return h('text',{'data-custom':node.id},name)
      },
    })
    for (const token of ['<svg','ec-vue','data-readonly="false"','data-custom="pay"','支付','Billing',
      'data-edge-id="call"','translate(77 93)','--ec-base:#fdfdfd','data-routing="curve"']) {
      assert.ok(local.includes(token), 'Missing Vue workspace SSR content: ' + token)
    }
    assert.ok(local.includes('class="ec-controls"') && !local.includes('class="ec-minimap"'))
    const mapped = await ssr(WorkspaceCanvas, {
      data:graph, selectedIds:['pay'], minimap:true, hideControls:true,
      onSelect:unexpected, onPositions:unexpected, onSelectionChange:unexpected,
    })
    assert.ok(mapped.includes('class="ec-minimap"') && mapped.includes('class="ec-map-window"'))
    assert.ok(!mapped.includes('class="ec-controls"'))
    const miniNodes = mapped.match(/<[^>]*data-map-id="[^"]+"[^>]*>/g) ?? []
    assert.equal(miniNodes.length,2)
    assert.ok(miniNodes.some(tag => tag.includes('data-map-id="pay"') && tag.includes('data-active="true"')))
    const designed = await ssr(WorkspaceCanvas, {
      data:graph, nodeStyles:new Map([['pay',{icon:'cloud',template:'detail',shape:'pill',color:'#2368be'}]]),
      onMenu:unexpected,
    })
    for (const token of ['data-glyph="cloud"', 'data-shape="pill"', 'data-color="#2368be"', 'data-template="detail"']) {
      assert.ok(designed.includes(token), 'Missing Vue node style: ' + token)
    }
    const file = createGraphWorkspace(graph,{
      theme:'ocean',routing:'orthogonal',...decorations,
      canvas:{mode:'grid',direction:'TB',light:false,snap:true,showEdges:false,showLabels:false},
    })
    const {view} = readGraphWorkspace(JSON.parse(JSON.stringify(file)))
    const {mode,direction,light,snap,showEdges,showLabels} = view.canvas
    const restoredProps = {
      data:graph, positions:view.positions, nodeStyles:view.nodeStyles,
      edgeStyles:view.edgeStyles, frames:view.frames,
      layout:{mode,direction}, routing:view.routing, light, tokens:workspaceTokens(view.theme,light),
      snap,showEdges,showLabels,readOnly:true,
    }
    const restored = await ssr(WorkspaceCanvas, restoredProps)
    const pay = layoutWorkspace(graph,{mode:'grid',direction:'TB'}).get('pay')
    for (const token of ['data-light="false"','data-readonly="true"','data-routing="orthogonal"',
      '--ec-base:' + workspaceTokens('ocean',false).background,'translate(' + pay.x + ' ' + pay.y + ')']) {
      assert.ok(restored.includes(token), 'Missing restored Vue setting: ' + token)
    }
    assert.ok(!restored.includes('data-edge-id="call"') && !restored.includes('class="ec-layer"'))
    assert.ok(restored.includes('data-frame-id="shop"'))
    checkDecorations(await ssr(WorkspaceCanvas,{...restoredProps,showEdges:true}))
    checkOrthogonal(await ssr(WorkspaceCanvas, {
      data:routeData, positions:routePositions, routing:'orthogonal',
      selectedIds:['source','target'], readOnly:false, snap:true, snapThreshold:4,
      onSelectionChange:unexpected, onPositions:unexpected,
    }))
    const overview = await ssr(WorkspaceOverview, {
      data:graph, tokens, locale:'en', layout:{mode:'radial',root:'bill'},
      selectedId:'pay', onSelect:unexpected, onMetrics:unexpected,
    })
    for (const token of ['<canvas','role="img"','Graph overview','eco-controls','--eco-base:#fdfdfd']) {
      assert.ok(overview.includes(token), 'Missing Vue overview SSR content: ' + token)
    }
    for (const component of [WorkspaceCanvas,WorkspaceOverview]) {
      const blank = await ssr(component,{data:{...data,nodes:[],relations:[]}})
      assert.ok(blank.includes('role="status"'))
    }
    console.log('Vue workspace, overview SSR and CSS passed')
  `, `
    import { h } from 'vue'
    import { WorkspaceCanvas, WorkspaceOverview, workspaceTokens, type WorkspaceCanvasProps, type WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
    import 'dtjoy-graph/vue/workspace.css'
    import { createWorkspaceLayoutRunner, type StrataData, type WorkspaceEdgeStyle, type WorkspaceFrame } from 'dtjoy-graph/headless'
    declare const data: StrataData
    declare const edgeStyles: ReadonlyMap<string, WorkspaceEdgeStyle>
    declare const frames: ReadonlyMap<string, WorkspaceFrame>
    const props: WorkspaceCanvasProps = {
      data, edgeStyles, frames, minimap:true, hideControls:true,
      tokens: workspaceTokens('sunset'), routing:'orthogonal', snap:true, snapThreshold:5,
      nodeStyles:new Map([['a',{color:'#248abc',shape:'pill',template:'compact',icon:'database'}]]),
      onMenu:(x,y,hit) => void [x, y, hit.node, hit.edge],
      selectedIds:['a','b'] as const, onSelectionChange:ids => void ids.join(','),
    }
    export function fitCanvas(handle: WorkspaceCanvasHandle) {
      handle.fit()
      handle.zoom(1.25)
      const focused: boolean = handle.focusNode('pay')
      if (!focused) return undefined
      return handle.getPositions().get('a')?.x
    }
    const align = (handle: WorkspaceCanvasHandle) => handle.align('middle','pay')
    export const moved = (handle: WorkspaceCanvasHandle) => handle.resolveOverlaps({ ids:['pay'] }).movedIds
    export const report = (handle: WorkspaceCanvasHandle) => handle.getRoutingReport()
    export const alignInstance = (instance: InstanceType<typeof WorkspaceCanvas>): boolean => align(instance)
    export const local = h(WorkspaceCanvas, { ...props, lockedIds:['pay'] })
    export const overview = h(WorkspaceOverview, { data })
    export const runner = createWorkspaceLayoutRunner({ createWorker: () => new Worker('layout.js', { type: 'module' }) })
  `)
  recordEvidence('consumers', consumers)
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
