import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGraphWorkspace, readGraphWorkspace, relationId } from 'dtjoy-graph/headless'
import { presets, routingExample } from '../docs/.vitepress/demos/playground-data.ts'
import { editGraph } from '../docs/.vitepress/demos/playground-edit.ts'
import { decodeDocument, encodeDocument, retainExtras } from '../docs/.vitepress/demos/playground-file.ts'

const defaults = Object.freeze({
  mode: 'layered', direction: 'LR', light: true, snap: true, editable: false,
  showEdges: true, showLabels: true, theme: 'sunset', routing: 'orthogonal',
})
const canvas = {
  mode: 'radial', direction: 'TB', light: false, snap: false, showEdges: false, showLabels: false,
}
const load = file => decodeDocument(JSON.stringify(file), defaults)

test('tree and force with reverse directions round trip with edited positions', () => {
  for (const [mode,direction] of [['tree','RL'],['force','BT']]) {
    const doc = sample()
    const text = encodeDocument({...doc, options:{...doc.options,mode,direction}})
    const {document} = decodeDocument(text,defaults)
    assert.equal(document.options.mode,mode)
    assert.equal(document.options.direction,direction)
    assert.deepEqual(document.points,doc.points)
  }
})

test('smart routing stores the mode and port names while recomputing paths from the current positions', () => {
  const example = routingExample()
  const text = encodeDocument({...example,options:{...defaults,routing:'smart'}})
  const {document} = decodeDocument(text,defaults)
  assert.equal(document.options.routing,'smart')
  assert.deepEqual(document.data.relations,example.data.relations)
  assert.deepEqual(document.points,example.points)
  assert.ok(!text.includes('obstacleIds'))
})

test('position locks survive workspace files and edits but disappear with deleted nodes', () => {
  const original = { ...sample(), lockedIds:['pay'] }
  const text = encodeDocument(original)
  const { document } = decodeDocument(text,defaults)
  assert.deepEqual(document.lockedIds, ['pay'])
  const input = {...document, ids:['pay']}
  const copy = editGraph(input,{type:'duplicate'})
  assert.deepEqual(copy.lockedIds,['pay'])
  assert.equal(editGraph(input,{type:'remove'}).lockedIds,undefined)
  assert.deepEqual(retainExtras(input, input.data).lockedIds,['pay'])
  assert.throws(() => load({...JSON.parse(text), lockedIds:['pay','pay']}),/锁定/)
  assert.throws(() => load({...JSON.parse(text), lockedIds:['missing']}),/不存在/)
})

function sample() {
  const data = structuredClone(presets[0].data)
  const pay = data.nodes.find(n => n.id === 'pay')
  pay.label = { en: 'Payment', 'zh-CN': '支付服务' }
  pay.attrs = JSON.parse('{"__proto__":{"extra":true},"tags":["支付",null,12]}')
  data.extra = { revision: 3 }
  data.relations.push({ source: 'pay', type: 'notify', target: 'stock', attrs: { note: '</script>' } })
  const implicit = relationId(data.relations.at(-1))
  return {
    data, options: { ...defaults, ...canvas, editable: true, theme: 'ocean' },
    points: new Map([['pay', { x: -130.75, y: 225 }], ['stock', { x: 101, y: -9 }]]),
    styles: new Map([['pay', { shape: 'pill', template: 'detail', icon: 'service', color: '#007766' }]]),
    edgeStyles: new Map([['charge', { color: '#55aa99' }], [implicit, { width: 3, pattern: 'dotted', flow: 'slow' }]]),
    frames: new Map([
      ['order-flow', { title: '下单', members: ['cashier', 'order'], color: '#567abc' }],
      ['settlement', { title: '结算', members: ['pay', 'stock'], color: '#009988' }],
    ]),
  }
}

test('the public v1 reader and the playground preserve the same document without storing edit permission', () => {
  const doc = sample()
  const before = structuredClone(doc)
  const text = encodeDocument(doc)
  const file = JSON.parse(text)
  assert.equal(file.schema, 'dtjoy-graph/workspace-v1')
  assert.deepEqual(file.canvas, canvas)
  assert.equal(Object.hasOwn(file, 'editable'), false)
  assert.deepEqual(readGraphWorkspace(file), {
    data: doc.data,
    view: {
      positions: doc.points, nodeStyles: doc.styles, edgeStyles: doc.edgeStyles, frames: doc.frames,
      theme: 'ocean', routing: 'orthogonal', canvas,
    },
  })
  const { document: restored, warnings } = decodeDocument('\uFEFF' + text, defaults)
  assert.deepEqual(restored, { ...doc, options: { ...doc.options, editable: false } })
  assert.deepEqual(warnings, [])
  assert.deepEqual(JSON.parse(encodeDocument(restored)), file)
  restored.frames.get('settlement').members.pop()
  restored.edgeStyles.get('charge').color = '#123456'
  restored.points.get('pay').y = 9
  restored.styles.get('pay').shape = 'round'
  assert.deepEqual(doc, before)
  assert.equal(Object.hasOwn(Object.prototype, 'extra'), false)
})

test('legacy files stay automatic and incomplete canvas options use local defaults', () => {
  const file = createGraphWorkspace(presets[1].data)
  const { document: doc, warnings } = load(file)
  assert.deepEqual(warnings, [])
  assert.deepEqual(doc.options, { ...defaults, theme: 'default', routing: 'curve' })
  assert.equal(doc.points, undefined)
  assert.equal(doc.styles.size, 0)
  assert.deepEqual(JSON.parse(encodeDocument(doc)).positions, [])
  for (const editable of [true, false]) {
    const input = {
      ...file, editable: !editable, options: { editable: !editable },
      canvas: { snap: false, showEdges: false, editable: !editable, theme: 'orchid' },
    }
    const { document } = decodeDocument(JSON.stringify(input), { ...defaults, editable })
    assert.deepEqual(document.options, { ...doc.options, editable, snap: false, showEdges: false })
  }
  const styled = createGraphWorkspace(file.data, { frames: new Map(), edgeStyles: new Map() })
  const empty = load(styled)
  assert.deepEqual(empty.warnings, [])
  assert.deepEqual(empty.document.frames, new Map())
  assert.deepEqual(empty.document.edgeStyles, new Map())
})

test('edited and duplicated frames and edge styles reopen without unsupported-feature warnings', () => {
  const doc = sample()
  const styled = editGraph({ ...doc, ids: [], edge: 'pay|notify|stock' }, {
    type: 'edgeStyle', patch: { pattern: 'dashed', flow: 'fast', width: 6 },
  })
  const renamed = editGraph(styled, {
    type: 'frame', id: 'settlement', title: '核心业务', color: '#882266', members: ['pay', 'stock'],
  })
  const copied = editGraph(renamed, { type: 'duplicate' })
  const { document, warnings } = decodeDocument(encodeDocument({ ...doc, ...copied }), defaults)
  assert.deepEqual(warnings, [])
  assert.deepEqual(document.frames, copied.frames)
  assert.deepEqual(document.edgeStyles, copied.edgeStyles)
  assert.deepEqual(document.frames.get('settlement-copy').members, ['pay-copy', 'stock-copy'])
  assert.equal(document.edgeStyles.get('pay|notify|stock-copy').flow, 'fast')
})

test('stale references are removed only on explicit pruning, including implicit relation ids and empty frames', () => {
  const doc = sample()
  const before = structuredClone(doc)
  const data = {
    ...doc.data,
    nodes: doc.data.nodes.filter(n => ['pay', 'stock'].includes(n.id)),
    relations: doc.data.relations.slice(-1),
  }
  const extras = retainExtras(doc, data)
  assert.deepEqual([...extras.edgeStyles.keys()], ['pay|notify|stock'])
  assert.deepEqual([...extras.frames.keys()], ['settlement'])
  const partial = retainExtras(doc, { ...data, nodes: data.nodes.slice(0, 1), relations: [] })
  assert.deepEqual(partial.frames.get('settlement').members, ['pay'])
  assert.equal(partial.edgeStyles.size, 0)
  assert.deepEqual(retainExtras({}, data), {})
  extras.frames.get('settlement').members.pop()
  extras.edgeStyles.get('pay|notify|stock').flow = 'off'
  assert.deepEqual(doc, before)
  assert.throws(() => encodeDocument({ ...doc, data }), /不存在/)
})

test('reject malformed files and references instead of silently dropping unsupported data', () => {
  const base = createGraphWorkspace(presets[0].data)
  for (const text of ['', '[]', 'null', '1', '{', '<script>', JSON.stringify(base.data)]) {
    assert.throws(() => decodeDocument(text, defaults), /JSON|workspace-v1/)
  }
  const position = { id: 'stock', x: 5, y: -12 }
  const frame = { id: 'one', title: '订单', color: '#127856', members: ['pay'] }
  for (const [change, reason] of [
    [{ schema: 'other' }, /workspace-v1/], [{ data: undefined }, /图数据/],
    [{ positions: {} }, /数组/], [{ nodeStyles: null }, /数组/],
    [{ positions: [position, position] }, /重复/],
    [{ positions: [{ ...position, x: '5' }] }, /坐标/],
    [{ positions: [{ ...position, id: 'missing' }] }, /不存在/],
    [{ nodeStyles: [{ id: 'pay', color: 'red' }] }, /颜色/],
    [{ edgeStyles: [{ id: 'unknown' }] }, /关系/],
    [{ edgeStyles: [{ id: 'charge', width: 12 }] }, /宽度/],
    [{ frames: [{ ...frame, members: ['missing'] }] }, /不存在/],
    [{ frames: [frame, { ...frame, id: 'two' }] }, /成员重复/],
    [{ theme: 'winter' }, /主题/], [{ routing: 'straight' }, /路由/],
    [{ canvas: [] }, /画布/], [{ canvas: { direction: 'diagonal' } }, /方向/],
    [{ canvas: { mode: 'auto' } }, /布局/],
    ...['snap', 'showEdges', 'showLabels', 'light'].map(key => [{ canvas: { [key]: 0 } }, /布尔/]),
  ]) assert.throws(() => load({ ...base, ...change }), reason)
  const bad = JSON.stringify(base).replace('"version":2', '"version":2,"extra":1e999')
  assert.throws(() => decodeDocument(bad, defaults), /有限/)
})

test('manual positions must fit both renderers and importing ordinary graph warnings remains possible', () => {
  const doc = sample()
  doc.points.set('pay', { x: 100_000, y: -100_000 })
  doc.data.relations.push({ id: 'loop', source: 'pay', target: 'pay' })
  const valid = JSON.parse(encodeDocument(doc))
  assert.match(load(valid).warnings.join(' '), /自环/)
  for (const x of [-100_001, 100_001, Number.MAX_VALUE]) {
    valid.positions[0].x = x
    doc.points.get('pay').x = x
    assert.throws(() => load(valid), /坐标/)
    assert.throws(() => encodeDocument(doc), /坐标/)
  }
})

test('enforce UTF-8 byte limits for the outer file and compact graph separately', () => {
  const file = createGraphWorkspace(presets[2].data)
  const data = { ...file.data, title: '图'.repeat(80_000) }
  const bytes = text => Buffer.byteLength(text, 'utf8')
  data.title += ' '.repeat(256 * 1024 - bytes(JSON.stringify(data)))
  const pretty = JSON.stringify({ ...file, data }, null, 2)
  const padded = pretty + ' '.repeat(1024 * 1024 - bytes(pretty))
  const { document } = decodeDocument(padded, defaults)
  assert.deepEqual(document.data, data)
  assert.throws(() => decodeDocument(padded + ' ', defaults), /1 MiB/)
  data.title += 'x'
  assert.throws(() => load({ ...file, data }), /256 KiB/)
  assert.throws(() => encodeDocument({ ...document, data }), /256 KiB/)
  const doc = sample()
  doc.frames.get('order-flow').title = '大'.repeat(350_000)
  assert.throws(() => encodeDocument(doc), /1 MiB/)
})

test('file import and export share graph cardinality limits', () => {
  for (const [n, m, error] of [[0, 0, /至少/], [61, 0, /60/], [2, 201, /200/], [60, 200, null]]) {
    const data = {
      version: 2, layers: [{ id: 'layer', name: '业务' }],
      nodes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i, layer: 'layer', label: '服务' + i })),
      relations: Array.from({ length: m }, (_, i) => ({ id: 'r' + i, source: 'n0', target: 'n1' })),
    }
    const save = () => encodeDocument({ data, styles: new Map(), options: defaults })
    const read = () => load(createGraphWorkspace(data))
    if (error) {
      assert.throws(read, error)
      assert.throws(save, error)
    } else assert.deepEqual(decodeDocument(save(), defaults).document.data, data)
  }
})

test('opening never returns a document that would exceed either limit on the next save', () => {
  const file = createGraphWorkspace(presets[0].data)
  delete file.data.nodes[0].label
  file.data.title = ''
  file.data.title = 'a'.repeat(256 * 1024 - Buffer.byteLength(JSON.stringify(file.data)))
  assert.throws(() => load(file), /256 KiB/)
  const large = createGraphWorkspace(presets[0].data)
  large.frames = [{ id: 'group', title: '', color: '#abcdef', members: ['pay'] }]
  large.frames[0].title = 'a'.repeat(1024 * 1024 - Buffer.byteLength(JSON.stringify(large)))
  assert.throws(() => load(large), /1 MiB/)
  large.frames[0].title = large.frames[0].title.slice(0, -512)
  const { document } = load(large)
  assert.deepEqual(decodeDocument(encodeDocument(document), defaults).document, document)
})

test('programmatic export never calls a getter or a toJSON supplied on graph data', () => {
  let called = false
  for (const descriptor of [{ get() { called = true } }, { value() { called = true } }]) {
    const doc = sample()
    Object.defineProperty(doc.data, 'toJSON', { ...descriptor, enumerable: true })
    assert.throws(() => encodeDocument(doc), /工作区/)
  }
  assert.equal(called, false)
})
