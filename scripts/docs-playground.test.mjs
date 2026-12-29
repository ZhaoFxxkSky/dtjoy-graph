import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { transformWithOxc } from 'vite'
import { createSSRApp } from 'vue'
import { babelParse, compileScript, parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import { layoutWorkspace, relationId, workspaceTokens } from 'dtjoy-graph/headless'
import { generateSource } from '../docs/.vitepress/demos/playground-code.ts'
import { parseGraph, presets, businessExample, routingExample } from '../docs/.vitepress/demos/playground-data.ts'
import { inspectGraph } from '../docs/.vitepress/demos/playground-validation.ts'
import { locateJson } from '../docs/.vitepress/demos/json-location.ts'

const options = {
  mode: 'layered', direction: 'LR', routing: 'orthogonal', editable: true, snap: true,
  showLabels: true, showEdges: true, light: true, theme: 'ocean',
}
const graph = (n = 2, m = 1) => ({
  version: 2, layers: [{ id: 'service', name: '服务' }],
  nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i, label: '服务' + i, layer: 'service' })),
  relations: Array.from({ length: m }, (_, i) => ({
    id: 'r' + i, source: 'n' + (i % n), target: 'n' + ((i + 1) % n), label: '调用',
  })),
})

test('each named preset can be imported without warnings or loss of graph data', () => {
  assert.deepEqual(presets.map(p => p.id).sort(), ['deploy', 'lineage', 'payment'])
  for (const { data, name } of presets) {
    assert.ok(name.trim() && data.nodes.length && data.relations.length)
    const result = parseGraph(JSON.stringify(data))
    assert.deepEqual(result.data, data)
    assert.deepEqual(result.warnings, [])
  }
})

test('collects independent field errors before advisory messages without returning a partial graph', () => {
  const data = graph()
  data.nodes[1].importance = 1.4
  data.nodes[1].attrs = []
  data.relations[0].target = 'missing'
  data.relations[0].primary = 'yes'
  data.relations.push({ source: 'n0', target: 'n0' })
  const text = JSON.stringify(data, null, 2)
  const check = inspectGraph(text)
  assert.equal(check.ok, false)
  assert.equal('data' in check, false)
  assert.deepEqual(check.issues.map(i => i.path), [
    'relations[0].target', 'nodes[1].attrs', 'nodes[1].importance', 'relations[0].primary', 'relations[1].target',
  ])
  assert.deepEqual(check.issues.map(i => i.level), ['error', 'error', 'error', 'error', 'warning'])
  assert.deepEqual(check.issues.map(i => {
    const { start, end } = locateJson(text, i.path)
    return text.slice(start, end)
  }), ['"missing"', '[]', '1.4', '"yes"', '"n0"'])
  assert.throws(() => parseGraph(text), /relations\[0\]\.target/)
  data.nodes[1].importance = 0.6
  data.nodes[1].attrs = {}
  data.relations[0].target = 'n1'
  data.relations[0].primary = true
  const fixed = inspectGraph(JSON.stringify(data))
  assert.equal(fixed.ok, true)
  assert.deepEqual(fixed.data, data)
  assert.equal(fixed.issues.length, 1)
  assert.match(fixed.issues[0].message, /自环/)
})

test('stops on malformed structures and locates syntax errors without echoing the file', () => {
  const text = '\uFEFF{\r\n  "title": "internal",\r\n  "nodes": ]}'
  const [syntax] = inspectGraph(text).issues
  assert.equal(syntax.offset, text.indexOf(']'))
  assert.match(syntax.message, /第 3 行/)
  assert.doesNotMatch(syntax.message, /internal/)
  const data = graph()
  delete data.relations[0].target
  const invalid = inspectGraph(JSON.stringify(data))
  assert.equal(invalid.ok, false)
  assert.equal(invalid.issues[0].path, 'relations[0].target')
  data.nodes[0].attrs = { 'a.b': 123 }
  const overflow = JSON.stringify(data).replace('123', '1e999')
  assert.equal(inspectGraph(overflow).issues[0].path, 'nodes[0].attrs["a.b"]')
})

test('group errors point to the offending parent even when traversed from a descendant', () => {
  const data = graph()
  data.groupings = [{ id: 'g', groups: [
    { id: 'leaf', parent: 'root' }, { id: 'root', parent: 'absent' },
    { id: 'a', parent: 'b' }, { id: 'b', parent: 'a' },
  ] }]
  const result = inspectGraph(JSON.stringify(data))
  assert.equal(result.ok, false)
  assert.deepEqual(result.issues.map(i => i.path), [
    'groupings[0].groups[1].parent', 'groupings[0].groups[3].parent',
  ])
})

test('UTF-8 BOM, fallback labels, localized text and valid metadata survive import', () => {
  const data = graph()
  delete data.layers[0].name
  delete data.nodes[0].label
  data.nodes[1].label = { en: 'Payments', 'zh-CN': '支付' }
  data.nodes[0].attrs = { latency: 17, tags: ['本地', '试用'] }
  data.relations.push({ id: 'self', source: 'n0', target: 'n0' })
  const result = parseGraph('\uFEFF' + JSON.stringify(data))
  assert.equal(result.data.layers[0].name, 'service')
  assert.equal(result.data.nodes[0].label, 'n0')
  assert.deepEqual(result.data.nodes[0].attrs, data.nodes[0].attrs)
  assert.deepEqual(result.data.nodes[1].label, data.nodes[1].label)
  assert.ok(result.warnings.length && result.warnings.every(w => typeof w === 'string' && w.trim()))
})

test('accepts the inclusive card, relation and UTF-8 byte limits', () => {
  const minimum = graph(1, 0)
  assert.deepEqual(parseGraph(JSON.stringify(minimum)).data, minimum)
  const maximum = graph(60, 200)
  assert.deepEqual(parseGraph(JSON.stringify(maximum)).data, maximum)
  for (const value of [graph(61, 0), graph(60, 201), graph(0, 0)]) {
    assert.throws(() => parseGraph(JSON.stringify(value)), Error)
  }
  const limit = 256 * 1024
  const text = JSON.stringify({ ...graph(), title: '图'.repeat(80_000) })
  const exact = text + ' '.repeat(limit - Buffer.byteLength(text))
  assert.equal(Buffer.byteLength(exact), limit)
  assert.ok(exact.length < limit)
  assert.equal(parseGraph(exact).data.nodes.length, 2)
  assert.throws(() => parseGraph(exact + ' '), /256/)
})

test('rejects malformed input, invalid references, ambiguous edges and bad field values', () => {
  const { nodes } = graph()
  const edge = { source: 'n0', target: 'n1' }
  for (const value of [
    null, [], {}, { ...graph(), version: 1 }, { ...graph(), nodes: [nodes[0], nodes[0]] },
    { ...graph(), relations: [edge, edge] },
    { ...graph(), relations: [{ ...edge, target: 'missing' }] },
    { ...graph(1, 0), nodes: [{ ...nodes[0], id: ' ' }] },
    { ...graph(), relations: [{ ...edge, weight: 0 }] },
    { ...graph(), relations: [{ ...edge, primary: 'yes' }] },
    ...[{ layer: 'missing' }, { label: { en: 2 } }, { attrs: [] }, { weight: '1' }]
      .map(fields => ({ ...graph(), nodes: [{ ...nodes[0], ...fields }, nodes[1]] })),
  ]) {
    assert.throws(() => parseGraph(JSON.stringify(value)), Error)
  }
  for (const input of ['', '   ', '{"nodes":']) assert.throws(() => parseGraph(input), Error)
  const huge = JSON.stringify({ ...graph(), nodes: [{ ...nodes[0], attrs: { amount: 123 } }, nodes[1]] })
  assert.throws(() => parseGraph(huge.replace('123', '1e999')), Error)
  const nested = huge.replace('123', '['.repeat(80) + '1' + ']'.repeat(80))
  assert.throws(() => parseGraph(nested), Error)
})

// Compile the exact generated app in memory. Node cannot load CSS, so check the
// package export and omit just that import before rendering without a browser.
async function render(framework, data, opts, positions, styles, edgeStyles, frames, packageMode, lockedIds) {
  const source = generateSource(framework, data, opts, positions, styles, edgeStyles, frames, packageMode, lockedIds)
  const vue = framework === 'vue'
  assert.equal(source.match(/<\/script[\s/>]/gi)?.length ?? 0, vue ? 1 : 0)
  let code = source
  if (vue) {
    const { descriptor, errors } = parse(source, { filename: 'App.vue' })
    assert.deepEqual(errors, [])
    assert.equal(descriptor.scriptSetup?.lang, 'ts')
    assert.ok(descriptor.template)
    code = compileScript(descriptor, { id: 'example', inlineTemplate: true, templateOptions: { ssr: true } }).content
  }
  const result = await transformWithOxc(code, vue ? 'App.ts' : 'App.tsx', { jsx: { runtime: 'automatic' }, sourcemap: false })
  assert.deepEqual(result.errors, [])
  code = result.code
  const split = packageMode === 'split'
  const workspace = (split ? '@dtjoy-graph/' : 'dtjoy-graph/') + framework + '/workspace'
  const headless = split ? '@dtjoy-graph/core/headless' : 'dtjoy-graph/headless'
  const imports = babelParse(code, { sourceType: 'module' }).program.body.filter(n => n.type === 'ImportDeclaration')
  const names = imports.map(n => n.source.value)
  assert.ok(names.includes(workspace) && names.includes(workspace + '.css'))
  const allowed = new Set([framework, vue ? 'vue/server-renderer' : 'react/jsx-runtime', headless, workspace, workspace + '.css'])
  if (!vue && !opts.showEdges) assert.ok(names.includes(headless))
  for (const node of imports.reverse()) {
    const name = node.source.value
    assert.ok(allowed.has(name), 'Unexpected generated import ' + name)
    // The scoped packages are workspace siblings. Resolve each through its own
    // public exports instead of requiring a second install at the repo root.
    const resolved = name.startsWith('@dtjoy-graph/')
      ? pathToFileURL(createRequire(new URL('../packages/' + name.split('/')[1] + '/package.json', import.meta.url)).resolve(name)).href
      : import.meta.resolve(name)
    code = name.endsWith('.css') ? code.slice(0, node.start) + code.slice(node.end)
      : code.slice(0, node.source.start) + JSON.stringify(resolved) + code.slice(node.source.end)
  }
  const { default: App } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
  return vue ? renderToString(createSSRApp(App)) : renderToStaticMarkup(createElement(App))
}

for (const framework of ['vue', 'react']) {
  test(framework + ' exports position locks on exactly the requested cards in both package modes', async () => {
    for (const mode of ['full','split']) {
      const html = await render(framework, graph(), options, undefined, undefined, undefined, undefined, mode, ['n1'])
      assert.equal(html.match(/data-locked="true"/g)?.length,1)
      assert.match(html,/服务1 · n1 · 位置锁定/)
      assert.match(html,/class="ec-lock"/)
    }
  })
  test(framework + ' exports business styles and live values in both package modes', async () => {
    const { data, styles, edgeStyles } = businessExample()
    for (const mode of ['full','split']) {
      const html = await render(framework, data, options, undefined, styles, edgeStyles, undefined, mode)
      for (const token of ['data-template="business"','data-tone="warning"','382ms','延迟','告警']) {
        assert.ok(html.includes(token),token)
      }
    }
  })
  test(framework + ' exports active connection rules and hides ports for read-only and hidden edges', async () => {
    for (const connectionMode of ['free','simple','dag']) {
      const opts = { ...options, connectionMode }
      const src = generateSource(framework, graph(), opts)
      assert.ok(src.includes('"acyclic":' + (connectionMode === 'dag')))
      assert.ok(src.includes('"allowParallel":' + (connectionMode === 'free')))
      assert.ok(src.includes('map(relationId)'))
      assert.equal((await render(framework, graph(), opts)).match(/data-port-id=/g)?.length, 2)
    }
    for (const patch of [{ editable:false }, { showEdges:false }]) {
      const opts = { ...options, ...patch }
      assert.doesNotMatch(await render(framework, graph(), opts), /data-port-id=/)
      assert.doesNotMatch(generateSource(framework, graph(), opts), /function linked/)
    }
  })

  test(framework + ' split packages change only imports, including the hidden-edge layout path', async () => {
    const data = graph()
    const id = 'dtjoy-graph/headless'
    const path = 'dtjoy-graph/' + framework + '/workspace'
    data.nodes[0] = { ...data.nodes[0], id, label: path, attrs: { css: path + '.css', note: '@dtjoy-graph/core/headless' } }
    data.relations[0].source = id
    const positions = new Map([[id, { x: 145, y: -65 }]])
    const styles = new Map([[id, { icon: 'service', color: '#1e747b' }]])
    const edges = new Map([['r0', { pattern: 'dotted', width: 3 }]])
    const frames = new Map([['a', { title: path + '.css', color: '#7755aa', members: [id] }]])
    const original = structuredClone([data, positions, styles, edges, frames])
    for (const showEdges of [true, false]) {
      const args = [framework, data, { ...options, showEdges }, positions, styles, edges, frames]
      const full = generateSource(...args)
      assert.equal(generateSource(...args, 'full'), full)
      const split = generateSource(...args, 'split')
      const imports = split.split('\n').filter(line => line.startsWith('import '))
      assert.ok(imports.some(line => line.endsWith("from '@dtjoy-graph/core/headless'") &&
        ['StrataData', 'WorkspacePosition', 'WorkspaceNodeStyle', 'WorkspaceEdgeStyle', 'WorkspaceFrame']
          .every(type => line.includes(type))))
      assert.ok(imports.some(line => line.endsWith("from '@" + path + "'")))
      assert.ok(imports.includes("import '@" + path + ".css'"))
      assert.equal(split, full.split('\n').map(line => line.startsWith('import ')
        ? line.replace("dtjoy-graph/headless", "@dtjoy-graph/core/headless").replace(path, '@' + path) : line).join('\n'))
      const html = await render(...args, 'split')
      assert.ok(html.includes('data-node-id="dtjoy-graph/headless"'))
      assert.ok(html.includes('translate(145 -65)') && html.includes('--ec-tone:#1e747b'))
      assert.equal(html.includes('class="ec-edge"'), showEdges)
      assert.equal(html, await render(...args))
    }
    assert.deepEqual([data, positions, styles, edges, frames], original)
  })

  test(framework + ' source keeps smart routing in both package modes', async () => {
    const {data,points,styles,edgeStyles,lockedIds} = routingExample()
    for (const pkg of ['full','split']) {
      const html = await render(framework,data,{...options,routing:'smart'},points,styles,edgeStyles,undefined,pkg,lockedIds)
      assert.match(html,/data-routing="smart"/)
      assert.match(html,/data-edge-id="audit"/)
      assert.match(html,/class="ec-link"[^>]*d="[^"]*Q/)
      assert.doesNotMatch(html,/data-blocked="true"/)
    }
  })

  test(framework + ' app renders each preset with the selected options and public entry', async () => {
    for (const [i, { data }] of presets.entries()) {
      const opts = { ...options, mode: ['layered', 'radial', 'grid'][i], direction: i ? 'TB' : 'LR',
        editable: !i, routing: i ? 'curve' : 'orthogonal', light: !i, theme: ['ocean', 'sunset', 'orchid'][i] }
      const original = structuredClone(data)
      const html = await render(framework, data, opts)
      assert.deepEqual(data, original)
      assert.ok(html.includes('data-readonly="' + !opts.editable + '"'))
      assert.ok(html.includes('data-routing="' + opts.routing + '"'))
      assert.ok(html.includes('--ec-base:' + workspaceTokens(opts.theme, opts.light).background))
      assert.equal(html.match(/class="ec-node"/g)?.length, data.nodes.length)
      assert.equal(html.match(/class="ec-edge"/g)?.length, data.relations.length)
    }
  })

  test(framework + ' exports the tree and force layouts in reverse directions', async () => {
    const data = presets[0].data
    for (const [mode,direction] of [['tree','RL'],['force','BT']]) {
      const html = await render(framework,data,{...options,mode,direction})
      // React puts the translation on the parent group, Vue on the node itself.
      const nodes = html.match(/(?:<g transform="translate\([^"]+\)"[^>]*>)?<g [^>]*data-node-id="[^"]+"[^>]*>/g) ?? []
      for (const [id, p] of layoutWorkspace(data,{mode,direction})) {
        const node = nodes.find(tag => tag.includes('data-node-id="' + id + '"'))
        assert.ok(node?.includes('translate(' + p.x + ' ' + p.y + ')'), node)
      }
    }
  })

  test(framework + ' can hide edge labels independently of the edges', async () => {
    const data = graph()
    assert.match(await render(framework, data, options), /<text[^>]*>调用<\/text>/)
    const html = await render(framework, data, { ...options, showLabels: false })
    assert.ok(html.includes('class="ec-edge"'))
    assert.doesNotMatch(html, /<text[^>]*>调用<\/text>/)
  })

  test(framework + ' exports individual node styles with and without manual placement', async () => {
    const data = graph(3, 2)
    const positions = new Map([['n1', { x: 286, y: 74 }]])
    const styles = new Map([
      ['n0', { color: '#157c81', shape: 'rect', icon: 'app', template: 'card' }],
      ['n1', { color: '#7850ab', shape: 'pill', icon: 'service', template: 'compact' }],
      ['n2', { color: '#d24a27', shape: 'round', icon: 'database', template: 'detail' }],
    ])
    const original = structuredClone(styles)
    assert.equal(generateSource(framework, data, options, positions, new Map()),
      generateSource(framework, data, options, positions))
    for (const manual of [undefined, positions]) {
      const opts = { ...options, theme: 'sunset', light: false, showLabels: !manual }
      const html = await render(framework, data, opts, manual, styles)
      assert.ok(html.includes('--ec-base:' + workspaceTokens(opts.theme, opts.light).background))
      if (manual) assert.ok(html.includes('translate(286 74)'))
      if (opts.showLabels) assert.match(html, /<text[^>]*>调用<\/text>/)
      else assert.doesNotMatch(html, /<text[^>]*>调用<\/text>/)
      if (framework === 'vue') {
        assert.equal(/<text[^>]*class="ec-detail-id"[^>]*>n2<\/text>/.test(html), opts.showLabels)
      }
      const nodes = html.match(/<g [^>]*data-node-id="[^"]+"[^>]*>/g) ?? []
      for (const [id, style] of styles) {
        const node = nodes.find(tag => tag.includes('data-node-id="' + id + '"'))
        assert.ok(node, 'Missing styled node ' + id)
        for (const [field, value] of Object.entries(style)) {
          assert.ok(node.includes('data-' + field + '="' + value + '"'), 'Missing ' + field + ' on ' + node)
        }
        assert.ok(html.includes('--ec-tone:' + style.color))
      }
    }
    assert.deepEqual(styles, original)
  })

  test(framework + ' exports styled relations and frames without treating user text as code', async () => {
    const data = graph(3, 2)
    const edge = 'r</script>'
    data.relations[0].id = edge
    delete data.relations[1].id
    const implicit = relationId(data.relations[1])
    const positions = new Map([['n1', { x: 282, y: 99 }]])
    const styles = new Map([['n0', { color: '#714cd6', icon: 'app' }]])
    const edgeStyles = new Map([
      [edge, { color: '#186a75', pattern: 'dotted', width: 2.5, flow: 'slow', ignored: 'omit-extra-field' }],
      [implicit, { pattern: 'dashed', flow: 'off' }],
    ])
    const title = '对账</script><script>bad()</script> "\' \u0060\u0024{missing} \u2028'
    const frames = new Map([['f</script>', {
      title, color: '#af632b', members: ['n1', 'n0'], ignored: 'omit-extra-field',
    }]])
    const before = structuredClone([edgeStyles, frames])
    assert.equal(generateSource(framework, data, options, positions, styles, new Map(), new Map()),
      generateSource(framework, data, options, positions, styles))
    for (const showEdges of [true, false]) {
      const opts = { ...options, showLabels: false, showEdges }
      const source = generateSource(framework, data, opts, positions, styles, edgeStyles, frames)
      assert.ok(source.includes('new Map<string, WorkspaceEdgeStyle>') && source.includes('new Map<string, WorkspaceFrame>'))
      assert.ok(source.includes('#186a75') && !source.includes('omit-extra-field'))
      const html = await render(framework, data, opts, positions, styles, edgeStyles, frames)
      assert.ok(html.includes('translate(282 99)') && html.includes('--ec-tone:#714cd6'))
      assert.ok(html.includes('data-frame-id="f&lt;/script&gt;"') && html.includes('data-count="2"'))
      assert.ok(html.includes('#af632b') && html.includes('对账&lt;/script&gt;'))
      assert.ok(!html.includes('<script>') && !html.includes('>调用</text>'))
      const edges = html.match(/<g [^>]*class="ec-edge"[^>]*>/g) ?? []
      assert.equal(edges.length, showEdges ? 2 : 0)
      if (!showEdges) continue
      const explicit = edges.find(tag => tag.includes('data-edge-id="r&lt;/script&gt;"'))
      for (const token of ['data-color="#186a75"', 'data-pattern="dotted"', 'data-width="2.5"', 'data-flow="slow"']) {
        assert.ok(explicit?.includes(token), 'Missing edge style ' + token)
      }
      assert.ok(edges.some(tag => tag.includes('data-edge-id="' + implicit + '"') && tag.includes('data-pattern="dashed"')))
    }
    assert.deepEqual([edgeStyles, frames], before)
  })

  test(framework + ' can use edge styles or frames independently with no node overrides', async () => {
    const data = graph()
    const edges = new Map([['r0', { width: 4, flow: 'fast' }]])
    const frames = new Map([['service', { title: '服务组', color: '#1166aa', members: ['n0'] }]])
    const edgeOnly = await render(framework, data, options, undefined, undefined, edges)
    assert.ok(edgeOnly.includes('data-width="4"') && edgeOnly.includes('data-flow="fast"'))
    assert.ok(!edgeOnly.includes('data-frame-id='))
    const frameOnly = await render(framework, data, options, undefined, undefined, undefined, frames)
    assert.ok(frameOnly.includes('data-frame-id="service"') && frameOnly.includes('服务组'))
  })

  test(framework + ' app preserves user text, literal ids and saved positions without breaking the script', async () => {
    const data = graph()
    const id = 'n</script>'
    const text = '支付</ScRiPt ></script><script>example</script> "\' \u0060 \u0024{missing} \u2028 \u2029'
    data.nodes[0] = { ...data.nodes[0], id, label: text, attrs: { note: text } }
    data.relations[0].source = id
    const positions = new Map([[id, { x: 123, y: -87 }], ['n1', { x: 360, y: 45 }]])
    const styles = new Map([[id, { color: '#8654ba', shape: 'pill' }]])
    const html = await render(framework, data, { ...options, showEdges: false, showLabels: false, snap: false }, positions, styles)
    assert.ok(html.includes('translate(123 -87)'))
    assert.ok(html.includes('data-node-id="n&lt;/script&gt;"'))
    assert.ok(html.includes('--ec-tone:#8654ba'))
    assert.ok(!html.includes('<script>') && !html.includes('class="ec-edge"'))
    assert.ok(html.includes('&lt;script&gt;example&lt;/script&gt;'))
    assert.ok(html.includes('\u0024{missing}'))
  })
}
