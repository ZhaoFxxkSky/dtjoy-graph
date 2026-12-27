import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGraphWorkspace, layoutWorkspace, readGraphWorkspace, workspaceNodeTemplates } from 'dtjoy-graph/headless'
import { editGraph } from '../docs/.vitepress/demos/playground-edit.ts'
import {
  decodeTemplates, encodeTemplates, formPorts, mergeTemplates, saveTemplate, templateDraft,
} from '../docs/.vitepress/demos/playground-palette.ts'
import { createTemplateLibrary } from '../docs/.vitepress/demos/playground-library.ts'
import { parseGraph } from '../docs/.vitepress/demos/playground-data.ts'

function initial() {
  const data = {
    version: 2,
    layers: [{ id: 'api', name: '接口' }, { id: 'store', name: '存储' }],
    nodes: [
      { id: 'node-1', label: '入口', layer: 'api' },
      { id: 'ledger', label: '账本', layer: 'store' },
    ],
    relations: [{ id: 'edge', source: 'node-1', target: 'ledger' }],
  }
  return {
    data, points: layoutWorkspace(data), ids: [], edge: 'edge', styles: new Map(),
    edgeStyles: new Map([['edge', { width: 2 }]]),
    frames: new Map([['team', { title: '服务', color: '#113355', members: ['node-1'] }]]),
  }
}

const add = (state, template, at) => editGraph(state, { type: 'addTemplate', layer: 'store', template, at })

const custom = (type = 'business.queue') => ({
  type, label: '交易消息', style: { icon: 'service', template: 'detail' },
  attrs: JSON.parse('{"owner":"交易组","__proto__":{"note":"literal"}}'),
  ports: { inputs: ['收单'], outputs: ['通知', '重试'] },
})

test('a business template preserves field bindings across library export and insertion', () => {
  const style = { template:'business', icon:'service', statusKey:'health', metricKey:'p95', metricLabel:'延迟' }
  const attrs = {health:'告警',p95:'382ms'}
  const catalog = saveTemplate([],{...custom(),style,attrs:JSON.stringify(attrs)})
  const [restored] = decodeTemplates(encodeTemplates(catalog))
  assert.deepEqual(restored.style,style)
  const result = editGraph(initial(),{type:'addTemplate',layer:'store',template:restored.type,customTemplates:[restored]})
  const created = result.data.nodes.find(n=>n.id===result.ids[0])
  assert.deepEqual(created.attrs,attrs)
  assert.deepEqual(result.styles.get(created.id),style)
  assert.deepEqual(templateDraft(created,result.styles.get(created.id)).style,style)
  assert.throws(()=>decodeTemplates(encodeTemplates(catalog).replace('metricLabel','metricFormat')),/不支持的字段/)
})

test('named ports are optional, trimmed, independently copied and carried through the workspace', () => {
  assert.equal(formPorts([''], ['']), undefined)
  assert.deepEqual(formPorts([''], [' 推送 ']), { outputs: ['推送'] })
  assert.deepEqual(formPorts(['A', 'a', 'B'], []), { inputs: ['A', 'a', 'B'] })
  const source = custom()
  const draft = templateDraft(source, source.style)
  assert.deepEqual(draft.ports, source.ports)
  assert.notEqual(draft.ports.inputs, source.ports.inputs)
  draft.ports.inputs.push('备用')
  const templates = saveTemplate([], draft)
  draft.ports.outputs[0] = 'changed'
  assert.deepEqual(templates[0].ports.outputs, ['通知', '重试'])
  const result = editGraph(initial(), {
    type: 'addTemplate', template: source.type, customTemplates: templates, layer: 'store',
  })
  templates[0].ports.inputs[0] = 'changed'
  const file = createGraphWorkspace(result.data, { positions: result.points, nodeStyles: result.styles })
  const restored = readGraphWorkspace(JSON.parse(JSON.stringify(file)))
  assert.deepEqual(restored.data.nodes.at(-1).ports, { inputs: ['收单', '备用'], outputs: ['通知', '重试'] })
  assert.deepEqual(source.ports.inputs, ['收单'])
  assert.ok(!Object.hasOwn(saveTemplate([], { ...draft, ports: formPorts([], []) })[0], 'ports'))
  for (const names of [['x', ' x '], [' '], ['A', ''], ['字'.repeat(25)], ['a', 'b', 'c', 'd']]) {
    assert.throws(() => saveTemplate([], { ...draft, ports: formPorts(names, []) }), /端口/)
  }
})

test('library import merges only complete, compatible files and leaves conflicts untouched', () => {
  const templates = [custom()]
  const file = encodeTemplates(templates)
  assert.deepEqual(JSON.parse(file), { schema: 'dtjoy-graph/templates-v1', templates })
  assert.deepEqual(decodeTemplates('\uFEFF' + file), templates)
  assert.deepEqual(decodeTemplates(encodeTemplates([])), [])
  const other = custom('audit')
  const merged = mergeTemplates(templates, [other])
  assert.deepEqual(merged, [custom(), other])
  merged[0].ports.inputs[0] = 'changed'
  merged[1].attrs.owner = 'changed'
  assert.deepEqual(templates, [custom()])
  assert.deepEqual(other, custom('audit'))
  assert.throws(() => mergeTemplates(templates, [other, custom()]), /已存在/)
  assert.deepEqual(templates, [custom()])
  const json = values => JSON.stringify({ schema: 'dtjoy-graph/templates-v1', templates: values })
  for (const text of [
    '[', 'null', '{}', '{"schema":"v2","templates":[]}', json(null), json([null]),
    json([custom('service')]), json([other, other]), json([{ ...other, extra: true }]),
    json([{ ...other, style: { color: 'abc' } }]), json([{ ...other, style: { hidden: true } }]),
    json([{ ...other, attrs: [] }]), json([{ ...other, ports: { outputs: [] } }]),
  ]) assert.throws(() => decodeTemplates(text))
  assert.throws(() => decodeTemplates(file + '大'.repeat(350_000)), /1 MiB/)
  const large = i => ({ ...custom('large.' + i), attrs: { note: '大'.repeat(80_000) } })
  const four = [1, 2, 3, 4].map(large)
  assert.equal(decodeTemplates(encodeTemplates(four)).length, 4)
  assert.throws(() => mergeTemplates(four, [large(5)]), /1 MiB/)
})

function storage(initial = null) {
  return {
    value: initial, writes: 0, denied: false,
    getItem() { return this.value },
    setItem(_, text) {
      if (this.denied) throw new Error('quota')
      this.writes++
      this.value = text
    },
    removeItem() {
      if (this.denied) throw new Error('blocked')
      this.value = null
    },
  }
}
function session(store) {
  const page = createTemplateLibrary(() => store, 'templates')
  page.restore()
  return page
}

test('browser storage requires opt-in, restores after reload and clears only its own copy', () => {
  const store = storage()
  const first = session(store)
  first.customTemplates.value = [custom()]
  assert.equal(store.value, null)
  assert.equal(first.library.enabled.value, false)
  first.library.save()
  assert.equal(first.library.enabled.value, true)
  first.customTemplates.value = [custom('billing')]
  assert.equal(store.writes, 2)
  const reload = session(store)
  assert.equal(store.writes, 2)
  assert.equal(reload.library.enabled.value, true)
  assert.deepEqual(reload.customTemplates.value, [custom('billing')])
  reload.library.clear()
  assert.equal(store.value, null)
  assert.equal(reload.library.enabled.value, false)
  assert.deepEqual(reload.customTemplates.value, [custom('billing')])
  reload.customTemplates.value = [custom()]
  assert.deepEqual(session(store).customTemplates.value, [])
})

test('damaged data, denied storage and concurrent edits never overwrite a previous copy', () => {
  const broken = storage('{bad')
  const page = session(broken)
  assert.equal(page.library.damaged.value, true)
  page.customTemplates.value = [custom()]
  page.library.save()
  assert.equal(page.library.backup(), '{bad')
  assert.equal(broken.value, '{bad')
  page.library.clear()
  assert.equal(broken.value, null)
  assert.deepEqual(page.customTemplates.value, [custom()])

  const denied = createTemplateLibrary(() => { throw new Error('denied') }, 'templates')
  denied.restore()
  denied.library.save()
  assert.match(denied.library.issue.value, /权限/)
  assert.equal(denied.library.enabled.value, false)
  const saved = encodeTemplates([custom()])
  const store = storage(saved)
  const tab = session(store)
  store.denied = true
  tab.customTemplates.value = [custom('new')]
  assert.match(tab.library.issue.value, /保存失败/)
  assert.equal(store.value, saved)
  tab.library.clear()
  assert.match(tab.library.issue.value, /无法清除/)
  assert.equal(store.value, saved)
  store.denied = false
  tab.library.save()
  assert.equal(tab.library.issue.value, '')
  const stale = session(store)
  tab.customTemplates.value = [custom('others')]
  const latest = store.value
  stale.customTemplates.value = [custom('local')]
  stale.library.clear()
  assert.equal(store.value, latest)
  assert.equal(stale.library.conflict.value, true)
  assert.deepEqual(stale.customTemplates.value, [custom('local')])
  const changed = session(store)
  store.value = null
  changed.onStorage({ key: 'templates' })
  assert.equal(changed.library.conflict.value, true)
  changed.library.save()
  assert.equal(store.value, null)
})

test('turns one selected card into an independent draft without copying identity or hierarchy', () => {
  const node = {
    id: 'private-id', label: { en: 'Charges', 'zh-CN': '扣款' }, parent: 'api', layer: 'service',
    type: 'payment.charge', attrs: { tags: ['账务'], retries: 3 },
  }
  const style = { color: '#aa5577', icon: 'chart', template: 'detail', shape: 'pill' }
  const draft = templateDraft(node, style)
  assert.deepEqual(draft, {
    type: 'payment.charge', label: '扣款', attrs: JSON.stringify(node.attrs, null, 2), style,
  })
  draft.style.color = '#118866'
  draft.attrs = '{"tags":["测试"]}'
  assert.equal(style.color, '#aa5577')
  assert.deepEqual(node.attrs.tags, ['账务'])
  assert.deepEqual(templateDraft(), { label: '', type: '', style: {}, attrs: '{}' })
})

test('custom templates can be edited and removed without changing their previous instances', () => {
  const state = initial()
  const draft = {
    type: '业务.扣款', label: '  扣款  ', attrs: '{"meta":{"tags":["A"]},"__proto__":{"literal":1}}',
    style: { color: '#8833ff', shape: 'pill', icon: 'database', template: 'compact' },
  }
  const templates = saveTemplate([], draft)
  assert.equal(templates.length, 1)
  assert.equal(templates[0].label, '扣款')
  assert.deepEqual(templates[0].attrs, JSON.parse(draft.attrs))
  assert.deepEqual(templates[0].style, draft.style)
  const cmd = { type: 'addTemplate', layer: 'store', template: draft.type, customTemplates: templates }
  const first = editGraph(state, { ...cmd, at: { x: -420, y: 91 } })
  const second = editGraph(first, cmd)
  assert.deepEqual(first.points.get('node-2'), { x: -420, y: 91 })
  assert.equal(second.data.nodes.at(-1).label, '扣款 2')
  assert.notEqual(first.data.nodes.at(-1).attrs.meta, templates[0].attrs.meta)
  assert.notEqual(second.data.nodes.at(-1).attrs.meta, first.data.nodes.at(-1).attrs.meta)
  const renamed = saveTemplate(templates, { ...draft, type: 'charge', attrs: '{"v":2}' }, draft.type)
  assert.equal(renamed.length, 1)
  assert.equal(renamed[0].type, 'charge')
  assert.equal(templates[0].type, draft.type)
  assert.throws(() => editGraph(first, { ...cmd, customTemplates: renamed }), /找不到/)
  assert.throws(() => editGraph(first, { ...cmd, customTemplates: [] }), /找不到/)
  templates[0].style.color = '#000000'
  templates[0].attrs.meta.tags.push('B')
  const document = createGraphWorkspace(first.data, { positions: first.points, nodeStyles: first.styles })
  assert.ok(!Object.hasOwn(document, 'customTemplates'))
  const { data, view } = readGraphWorkspace(JSON.parse(JSON.stringify(document)))
  assert.deepEqual(data.nodes.at(-1), {
    id: 'node-2', layer: 'store', type: draft.type, label: '扣款', attrs: JSON.parse(draft.attrs),
  })
  assert.deepEqual(view.nodeStyles.get('node-2'), draft.style)
})

test('invalid custom templates cannot overwrite built-ins or bypass the existing catalog', () => {
  const draft = { ...templateDraft(), label: '支付', type: 'payment' }
  const templates = saveTemplate([], draft)
  for (const type of ['payment', 'app', 'service']) {
    assert.throws(() => saveTemplate(templates, { ...draft, type }), /已存在/)
  }
  const other = saveTemplate(templates, { ...draft, type: 'Payment' })
  assert.equal(other.length, 2)
  assert.throws(() => saveTemplate(other, draft, 'Payment'), /已存在/)
  assert.throws(() => saveTemplate(templates, draft, 'unknown'), /找不到/)
  for (const change of [
    { label: '  ' }, { label: '字'.repeat(81) }, { type: 'bad value' }, { type: '' }, { type: 't'.repeat(65) },
    { attrs: 'null' }, { attrs: '[]' }, { attrs: '{' }, { attrs: '{"n":1e999}' }, { style: { shape: 'circle' } },
    { style: { color: 'red' } }, { style: { icon: 'unknown' } },
  ]) assert.throws(() => saveTemplate([], { ...draft, ...change }))
  const collision = [{ ...templates[0], type: 'service' }]
  assert.throws(() => editGraph(initial(), {
    type: 'addTemplate', layer: 'store', template: 'service', customTemplates: collision,
  }), /已存在/)
  assert.deepEqual(templates, [{ ...draft, attrs: {} }])
})

test('template attributes respect graph limits in both the form and the insertion command', () => {
  const draft = { ...templateDraft(), label: '扣款', type: 'payment' }
  const nested = n => '{"list":' + '['.repeat(n) + '1' + ']'.repeat(n) + '}'
  const addCustom = templates => editGraph(initial(), {
    type: 'addTemplate', template: draft.type, layer: 'store', customTemplates: templates,
  })
  const exact = saveTemplate([], { ...draft, attrs: nested(60) })
  const result = addCustom(exact)
  assert.deepEqual(parseGraph(JSON.stringify(result.data)).data, result.data)
  for (const [attrs, message] of [[nested(61), /64/], [JSON.stringify({ text: '大'.repeat(90_000) }), /256/]]) {
    assert.throws(() => saveTemplate([], { ...draft, attrs }), message)
    assert.throws(() => addCustom([{ ...draft, attrs: JSON.parse(attrs) }]), message)
  }
})

test('palette additions preserve graph and design, and persist every template through workspace JSON', () => {
  const state = initial()
  const before = structuredClone(state)
  for (const t of workspaceNodeTemplates('zh-CN')) {
    const result = add(state, t.type)
    assert.deepEqual(result.ids, ['node-2'])
    assert.equal(result.edge, undefined)
    assert.deepEqual(result.frames, state.frames)
    assert.deepEqual(result.edgeStyles, state.edgeStyles)
    for (const [id, p] of state.points) assert.deepEqual(result.points.get(id), p)
    const saved = createGraphWorkspace(result.data, { positions: result.points, nodeStyles: result.styles })
    const { data, view } = readGraphWorkspace(JSON.parse(JSON.stringify(saved)))
    assert.deepEqual(data.nodes.at(-1), {
      id: 'node-2', label: t.label, type: t.type, attrs: t.attrs, layer: 'store',
    })
    assert.deepEqual(view.nodeStyles.get('node-2'), t.style)
    assert.deepEqual(view.positions, result.points)
    assert.deepEqual(state, before)
  }
})

test('drops honor free coordinates and avoid overlapping an existing card on repeated insertions', () => {
  const at = { x: -349.75, y: 12.5 }
  const first = add(initial(), 'database', at)
  assert.deepEqual(first.points.get('node-2'), at)
  const second = add(first, 'database', at)
  assert.deepEqual(second.ids, ['node-3'])
  assert.equal(second.data.nodes.at(-1).label, '数据库 2')
  assert.deepEqual(second.points.get('node-2'), at)
  const placed = second.points.get('node-3')
  for (const p of first.points.values()) {
    assert.ok(Math.abs(p.x - placed.x) >= 146 || Math.abs(p.y - placed.y) >= 60)
  }
  second.styles.get('node-3').icon = 'app'
  assert.notEqual(second.data.nodes.at(-1).attrs, first.data.nodes.at(-1).attrs)
  assert.ok(Object.isFrozen(second.data.nodes.at(-1).attrs))
  assert.equal(first.styles.get('node-2').icon, 'database')
  assert.equal(first.data.nodes.at(-1).attrs.engine, 'PostgreSQL')
})

test('invalid drops, stale layer ids and capacity failures leave the original frame untouched', () => {
  const state = initial()
  const before = structuredClone(state)
  assert.throws(() => add(state, '__proto__'), /素材/)
  assert.throws(() => editGraph(state, { type: 'addTemplate', template: 'app', layer: 'absent' }), /图层/)
  for (const x of [Infinity, NaN, -1e12, 1e12, '3']) {
    assert.throws(() => add(state, 'app', { x, y: 0 }), /坐标/)
  }
  assert.deepEqual(state, before)
  while (state.data.nodes.length < 59) {
    state.data.nodes.push({ id: 'n' + state.data.nodes.length, label: 'N', layer: 'api' })
  }
  const full = add(state, 'app')
  assert.equal(full.data.nodes.length, 60)
  assert.throws(() => add(full, 'app'), /60/)
  assert.equal(full.data.nodes.length, 60)
})
