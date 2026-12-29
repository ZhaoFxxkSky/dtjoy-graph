import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutWorkspace, relationId, validate } from 'dtjoy-graph/headless'
import { editGraph } from '../docs/.vitepress/demos/playground-edit.ts'
import { paymentDesign, portExample, presets, alignmentExample } from '../docs/.vitepress/demos/playground-data.ts'
import { checkArrangement } from '../docs/.vitepress/demos/playground-arrange.ts'
import { portFields } from '../docs/.vitepress/demos/playground-ports.ts'
import { businessFields } from '../docs/.vitepress/demos/playground-business.ts'

test('arrangement previews anchored moves and counts each new overlap once', () => {
  const { points, ids } = alignmentExample()
  const initial = structuredClone(points)
  assert.equal(checkArrangement(points, ids, 'middle', 'pay').count, 0)
  assert.equal(checkArrangement(points, ids, 'distributeX', 'pay').count, 0)
  assert.deepEqual(checkArrangement(points, ids, 'left', 'pay'), { count:2, first:['cashier','payments'] })
  assert.deepEqual(points, initial)
})

test('arrangement checks unselected cards, ignores touching edges and pre-existing overlaps', () => {
  const points = new Map([
    ['a',{x:0,y:100}], ['b',{x:260,y:0}], ['outside',{x:405,y:100}],
    ['touch',{x:260,y:160}], ['existing',{x:0,y:101}],
  ])
  assert.deepEqual(checkArrangement(points, ['a','b'], 'middle', 'a'), { count:1, first:['b','outside'] })
  assert.equal(checkArrangement(points, ['a','b'], 'middle', 'b').count, 0)
  assert.equal(checkArrangement(points, ['a','b'], 'middle', 'outside').count, 0)
})

test('business card updates bindings and typed values atomically without changing unrelated properties', () => {
  const input = state()
  input.data.nodes[0].attrs = { ok:true, p95:73, owner:'业务组', metadata:{ env:'dev' } }
  const fields = { ...businessFields(), statusKey:'ok', metricKey:'p95', metricLabel:'延迟' }
  const update = patch => ({ type:'business', fields:{ ...fields,...patch } })
  const bound = edit(input,update({}))
  assert.deepEqual(bound.data,input.data)
  const next = edit(bound,update({statusValue:'false', metricValue:'0'}))
  assert.deepEqual(next.data.nodes[0].attrs,{ok:false,p95:0,owner:'业务组',metadata:{env:'dev'}})
  assert.deepEqual(next.styles.get('pay'),{...input.styles.get('pay'),template:'business',...fields})
  assert.deepEqual(next.points,input.points)
  const remapped = edit(next,update({metricKey:'owner',metricLabel:'负责',metricValue:'平台组'}))
  assert.deepEqual(remapped.data.nodes[0].attrs,{...next.data.nodes[0].attrs,owner:'平台组'})
  reject(bound,update({metricKey:'metadata',metricValue:'1'}),/对象或数组/)
  reject(bound,update({statusValue:'yes'}),/布尔/)
  reject(bound,update({statusValue:'false',metricValue:'Infinity'}),/数字/)
  reject(bound,update({metricKey:'ok',metricValue:'false'}),/不同的字段/)
  reject(bound,update({statusKey:'  '}),/字段名/)
  reject(bound,update({metricLabel:'X'.repeat(13)}),/指标名称/)
  reject({...bound,ids:['pay','fee']},update({}),/一个节点/)
})

test('new literal fields cannot overwrite nested metadata or inherited properties', () => {
  const input = state()
  const fields = {...businessFields(),statusKey:'__proto__',metricKey:'api.latency',statusValue:'正常',metricValue:'68ms'}
  const result = edit(input,{type:'business',fields})
  const attrs = result.data.nodes[0].attrs
  assert.ok(Object.hasOwn(attrs, '__proto__'))
  assert.equal(attrs.__proto__,'正常')
  assert.equal(attrs['api.latency'],'68ms')
  assert.deepEqual(attrs.tags,['内部'])
})

function state() {
  const data = {
    version: 2,
    custom: { revision: 4 },
    layers: [{ id: 'api', name: '业务' }, { id: 'store', name: '存储' }],
    nodes: [
      { id: 'pay', layer: 'api', label: { en: 'Pay', 'zh-CN': '支付' }, attrs: { tags: ['内部'] }, extra: 9 },
      { id: 'fee', layer: 'api', label: '手续费', parent: 'pay' },
      { id: 'node-1', layer: 'store', label: '流水表' },
      { id: 'pay-copy', layer: 'store', label: '账本' },
    ],
    relations: [
      { source: 'pay', target: 'fee', type: 'calls', label: { en: 'Call', 'zh-CN': '调用' }, attrs: { cost: 1 } },
      { id: 'reverse', source: 'fee', target: 'pay', label: '返回', extension: { active: true } },
      { id: 'edge-1', source: 'pay', target: 'node-1', label: '记账' },
      { id: 'external', source: 'node-1', target: 'pay-copy', label: '同步' },
    ],
  }
  const points = layoutWorkspace(data)
  points.set('pay', { x: -280, y: 121 })
  points.set('fee', { x: -81, y: 190 })
  const styles = new Map([
    ['pay', { shape: 'pill', color: '#00836c' }],
    ['fee', { shape: 'rect', icon: 'chart' }],
  ])
  return { data, points, styles, ids: ['pay'] }
}

test('rejects changes which would make the graph too large to reopen', () => {
  const input = state()
  assert.throws(() => editGraph(input, {type:'node',name:'图'.repeat(90_000)}), /256 KiB/)
  assert.equal(input.data.nodes[0].label['zh-CN'], '支付')
})

function edit(input, command) {
  const before = structuredClone(input)
  const result = editGraph(input, command)
  assert.deepEqual(input, before)
  assert.deepEqual(validate(result.data).filter(issue => issue.level === 'error'), [])
  if (result.edge !== undefined) assert.deepEqual(result.ids, [])
  return result
}

function reject(input, command, message) {
  const before = structuredClone(input)
  assert.throws(() => editGraph(input, command), message)
  assert.deepEqual(input, before)
}

function portState() {
  const data = portExample()
  return { data, points: layoutWorkspace(data), ...paymentDesign(), ids: ['pay'] }
}

test('port examples and field drafts are independent of the payment preset and one another', () => {
  const preset = structuredClone(presets[0].data)
  const data = portExample(), fresh = portExample()
  assert.deepEqual(validate(data).filter(issue => issue.level === 'error'), [])
  assert.deepEqual(data.relations.map(r => [r.id, r.sourcePort, r.targetPort]), [
    ['charge', '支付', '收款'], ['status', '查单', '查询'], ['reserve', '预占', '锁定'],
    ['record', '入账', '新增'], ['deduct', '扣减', '更新'],
  ])
  assert.deepEqual(portFields(preset.nodes[0]), { inputs: [], outputs: [] })
  const pay = data.nodes.find(node => node.id === 'pay')
  const fields = portFields(pay)
  assert.deepEqual(fields.inputs, [{ name: '查询', original: '查询' }, { name: '收款', original: '收款' }])
  assert.deepEqual(fields.outputs, [{ name: '入账', original: '入账' }, { name: '退回', original: '退回' }])
  fields.inputs[0].name = '草稿'
  fields.outputs.pop()
  assert.deepEqual(portFields(pay), portFields(fresh.nodes.find(node => node.id === 'pay')))
  pay.ports.inputs.splice(0, 1)
  data.relations[0].targetPort = '草稿'
  assert.deepEqual(portExample(), fresh)
  assert.deepEqual(presets[0].data, preset)
})

test('port edits rename both ends of self edges and follow original names across a swap', () => {
  const input = portState()
  // An edge without an explicit name uses the original first input, even after a swap.
  delete input.data.relations.find(r => r.id === 'status').targetPort
  input.data.relations.push({
    id: 'loop', source: 'pay', target: 'pay', sourcePort: '退回', targetPort: '收款', attrs: { retry: 3 },
  })
  const fields = portFields(input.data.nodes.find(n => n.id === 'pay'))
  fields.inputs[0].name = '收款'
  fields.inputs[1].name = '查询'
  fields.outputs[0].name = '  记账  '
  fields.outputs[1].name = '退款'
  const before = structuredClone(fields)
  const result = edit(input, { type: 'ports', fields })
  assert.deepEqual(fields, before)
  assert.deepEqual(result.ids, ['pay'])
  assert.deepEqual(result.data.nodes.find(n => n.id === 'pay').ports, {
    inputs: ['收款', '查询'], outputs: ['记账', '退款'],
  })
  const changes = {
    charge: { targetPort: '查询' }, status: { targetPort: '收款' }, record: { sourcePort: '记账' },
    loop: { sourcePort: '退款', targetPort: '查询' },
  }
  assert.deepEqual(result.data.relations, input.data.relations.map(r => ({ ...r, ...changes[r.id] })))
  for (const key of ['points', 'styles', 'frames', 'edgeStyles']) assert.deepEqual(result[key], input[key])
  result.edgeStyles.get('charge').width = 1
  assert.equal(input.edgeStyles.get('charge').width, 3)
})

test('port removal rejects connected inputs and outputs atomically but permits unused ports', () => {
  const input = portState()
  const pay = input.data.nodes.find(n => n.id === 'pay')
  const fields = portFields(pay)
  fields.outputs.pop()
  const result = edit(input, { type: 'ports', fields })
  assert.deepEqual(result.data.nodes.find(n => n.id === 'pay').ports.outputs, ['入账'])
  assert.deepEqual(result.data.relations, input.data.relations)
  fields.inputs[1].name = '到账'
  fields.outputs = []
  reject(input, { type: 'ports', fields }, /入账.*仍有连线/)
  delete input.data.relations.find(r => r.id === 'status').targetPort
  const hidden = portFields(pay)
  hidden.inputs.shift()
  reject(input, { type: 'ports', fields: hidden }, /查询.*仍有连线/)
  const duplicate = portFields(pay)
  duplicate.inputs[1].name = ' 查询 '
  reject(input, { type: 'ports', fields: duplicate }, /同侧不能重名/)
  reject({ ...input, ids: ['pay', 'stock'] }, { type: 'ports', fields }, /一个节点/)
})

test('reconnecting at capacity replaces the existing relation without losing its implicit id or style', () => {
  const input = { ...grouped(), edge: 'pay|calls|fee', ids: [] }
  const { nodes, relations } = input.data
  nodes.find(n => n.id === 'pay').ports = { outputs: ['结算', '退回'] }
  nodes.find(n => n.id === 'fee').ports = { inputs: ['费用'] }
  nodes.find(n => n.id === 'pay-copy').ports = { inputs: ['入账', '复核'] }
  Object.assign(relations[0], { sourcePort: '退回', targetPort: '费用' })
  while (relations.length < 200) relations.push({ id: 'fill-' + relations.length, source: 'node-1', target: 'fee' })
  const rules = { maxRelations: 200, maxOutgoing: 2, maxIncoming: 2, allowParallel: false }
  const command = { type: 'reconnect', source: 'pay', target: 'pay-copy', ports: { targetPort: '复核' }, rules }
  reject(input, { ...command, type: 'connect', label: '调用' }, /200/)
  reject(input, { ...command, ports: { targetPort: '费用' } }, /输入端口/)
  reject(input, { ...command, rules: { ...rules, maxIncoming: 1 } }, /入边/)
  const result = edit(input, command)
  assert.equal(result.edge, input.edge)
  assert.equal(result.data.relations.length, 200)
  assert.deepEqual(result.data.relations[0], {
    ...relations[0], id: input.edge, sourcePort: '退回', target: 'pay-copy', targetPort: '复核',
  })
  assert.deepEqual(result.data.relations.slice(1), relations.slice(1))
  assert.deepEqual(result.data.nodes, input.data.nodes)
  for (const key of ['points', 'styles', 'frames', 'edgeStyles']) assert.deepEqual(result[key], input[key])
  result.edgeStyles.get(input.edge).width = 6
  result.frames.get('frame-1').members.pop()
  assert.equal(input.edgeStyles.get(input.edge).width, 2)
  assert.deepEqual(input.frames.get('frame-1').members, ['fee', 'pay'])
})

test('new connection rules apply to each command and leave pre-existing links untouched', () => {
  const input = state()
  const command = { type:'connect', source:'pay', target:'fee', label:'调用' }
  reject(input, { ...command, rules:{ allowParallel:false } }, /同向/)
  reject(input, { ...command, rules:{ acyclic:true } }, /有向环/)
  reject(input, { ...command, target:'pay', rules:{ allowSelf:false } }, /另一个节点/)
  reject(input, { ...command, rules:{ checks:[()=>'不能从账务节点发起'] } }, /账务节点/)
  assert.equal(edit(input, command).data.relations.length, input.data.relations.length + 1)
})

test('single rename preserves translations, attributes, extensions and original ids', () => {
  const input = state()
  const result = edit(input, { type: 'node', name: '  支付中心  ', style: { template: 'detail' } })
  assert.deepEqual(result.data.nodes[0], { ...input.data.nodes[0], label: { en: 'Pay', 'zh-CN': '支付中心' } })
  assert.deepEqual(result.data.custom, input.data.custom)
  assert.deepEqual(result.styles.get('pay'), { ...input.styles.get('pay'), template: 'detail' })
  assert.deepEqual(result.ids, ['pay'])
  assert.deepEqual(result.points, input.points)
  reject(input, { type: 'node', name: ' ' }, /名称/)
  reject(input, { type: 'node', layer: 'missing' }, /图层/)
  reject(input, { type: 'node', layer: 'store', style: {} }, /父节点/)
})

test('batch update applies per-node style patches and moves complete families atomically', () => {
  const input = { ...state(), ids: ['pay', 'fee', 'pay'] }
  reject(input, { type: 'node', name: '重复名称' }, /一个节点/)
  const moved = edit(input, { type: 'node', layer: 'store', style: { shape: undefined, template: 'compact' } })
  assert.deepEqual(moved.ids, ['pay', 'fee'])
  assert.ok(moved.data.nodes.every(n => n.layer === 'store'))
  assert.equal(moved.data.nodes[1].parent, 'pay')
  assert.deepEqual(moved.styles.get('pay'), { color: '#00836c', template: 'compact' })
  assert.deepEqual(moved.styles.get('fee'), { icon: 'chart', template: 'compact' })
  const reset = edit(moved, { type: 'node', style: {} })
  assert.equal(reset.styles.size, 0)
  assert.equal(reset.data, moved.data)
  reject(input, { type: 'node', style: { color: 'abc' } }, /颜色/)
})

test('duplicate preserves offsets and styles, remaps parents and copies only internal edges', () => {
  const input = { ...state(), ids: ['fee', 'pay'] }
  const result = edit(input, { type: 'duplicate' })
  const [child, parent] = result.ids
  assert.deepEqual(result.ids, ['fee-copy', 'pay-copy-2'])
  const [a, b] = result.data.nodes.slice(-2)
  assert.equal(a.parent, parent)
  assert.deepEqual(b.label, { en: 'Pay', 'zh-CN': '支付 副本' })
  assert.deepEqual(b.attrs, input.data.nodes[0].attrs)
  assert.notEqual(b.attrs, input.data.nodes[0].attrs)
  assert.equal(b.extra, 9)
  const copied = result.data.relations.slice(input.data.relations.length)
  assert.deepEqual(copied.map(r => [r.source, r.target]), [[parent, child], [child, parent]])
  assert.deepEqual(copied[1].extension, { active: true })
  assert.equal(new Set(result.data.relations.map(relationId)).size, result.data.relations.length)
  for (const [id, old] of [[child, 'fee'], [parent, 'pay']]) {
    assert.deepEqual(result.styles.get(id), input.styles.get(old))
    for (const p of input.points.values()) {
      const q = result.points.get(id)
      assert.ok(Math.abs(p.x - q.x) >= 166 || Math.abs(p.y - q.y) >= 90)
    }
  }
  for (const axis of ['x', 'y']) {
    assert.equal(result.points.get(child)[axis] - result.points.get(parent)[axis],
      input.points.get('fee')[axis] - input.points.get('pay')[axis])
  }
  const partial = edit({ ...input, ids: ['fee'], points: new Map() }, { type: 'duplicate' })
  assert.equal(partial.data.nodes.at(-1).parent, undefined)
  assert.equal(partial.points.size, partial.data.nodes.length)
  assert.equal(partial.data.relations.length, input.data.relations.length)
})

test('remove clears incident edges, orphaned positions and styles, but retains detached children', () => {
  const input = state()
  const result = edit(input, { type: 'remove' })
  assert.deepEqual(result.ids, [])
  assert.equal(result.data.nodes[0].id, 'fee')
  assert.equal(result.data.nodes[0].parent, undefined)
  assert.deepEqual(result.data.relations.map(relationId), ['external'])
  assert.equal(result.points.has('pay'), false)
  assert.equal(result.styles.has('pay'), false)
  assert.deepEqual(result.styles.get('fee'), input.styles.get('fee'))
  const batch = edit({ ...input, ids: ['pay', 'fee'] }, { type: 'remove' })
  assert.equal(batch.styles.size, 0)
  assert.equal(batch.points.size, 2)
  reject({ ...input, ids: input.data.nodes.map(n => n.id) }, { type: 'remove' }, /至少保留/)
})

test('additions honor occupied places, choose free ids and support parallel edges', () => {
  let input = state()
  for (let i = 0; i < 6; i++) {
    const result = edit(input, { type: 'addNode', layer: 'api', name: '新服务' })
    const id = result.ids[0]
    assert.equal(id, 'node-' + (i + 2))
    const q = result.points.get(id)
    for (const [key, p] of input.points) {
      assert.deepEqual(result.points.get(key), p)
      assert.ok(Math.abs(p.x - q.x) >= 166 || Math.abs(p.y - q.y) >= 90)
    }
    input = result
  }
  const command = { type: 'connect', source: 'pay', target: 'node-1', label: '  清算 ' }
  const linked = edit(input, command)
  assert.equal(linked.edge, 'edge-2')
  assert.equal(linked.data.relations.at(-1).label, '清算')
  const next = edit(linked, command)
  assert.equal(next.edge, 'edge-3')
  assert.deepEqual(edit(next, { type: 'remove' }).data, linked.data)
  reject(input, { ...command, source: 'missing' }, /起点/)
  reject(input, { ...command, target: 'missing' }, /终点/)
})

test('edit and remove implicit edges by relationId, including localized edge captions', () => {
  const input = { ...state(), edge: 'pay|calls|fee' }
  const result = edit(input, { type: 'edge', label: '试算' })
  assert.equal(result.edge, input.edge)
  assert.deepEqual(result.data.relations[0], {
    ...input.data.relations[0], label: { en: 'Call', 'zh-CN': '试算' },
  })
  const removed = edit(input, { type: 'remove' })
  assert.equal(removed.edge, undefined)
  assert.deepEqual(removed.ids, [])
  assert.deepEqual(removed.data.relations, input.data.relations.slice(1))
  assert.deepEqual(removed.data.nodes, input.data.nodes)
  reject(state(), { type: 'edge', label: '试算' }, /选择一条关系/)
  reject({ ...input, edge: 'missing' }, { type: 'remove' }, /找不到关系/)
  reject({ ...state(), ids: [] }, { type: 'duplicate' }, /选择节点/)
  reject({ ...state(), ids: ['pay', 'missing'] }, { type: 'remove' }, /找不到节点/)
})

test('the node and relation limits are inclusive and count every internal copied relation', () => {
  const input = state()
  for (let i = 0; i < 55; i++) input.data.nodes.push({ id: 'n' + i, layer: 'api', label: '服务' })
  const add = { type: 'addNode', layer: 'store', name: '新表' }
  const full = edit(input, add)
  assert.equal(full.data.nodes.length, 60)
  reject(full, add, /60/)
  reject(full, { type: 'duplicate' }, /60/)
  const links = { ...state(), ids: ['pay', 'fee'] }
  for (let i = 0; i < 195; i++) links.data.relations.push({ id: 'e' + i, source: 'pay', target: 'node-1' })
  reject(links, { type: 'duplicate' }, /200/)
  const connect = { type: 'connect', source: 'pay', target: 'fee', label: '试算' }
  const max = edit(links, connect)
  assert.equal(max.data.relations.length, 200)
  reject(max, connect, /200/)
})

function grouped() {
  return {
    ...state(),
    frames: new Map([
      ['frame-1', { title: '支付', color: '#00836c', members: ['fee', 'pay'] }],
      ['frame-1-copy', { title: '记录', color: '#405cab', members: ['node-1'] }],
    ]),
    edgeStyles: new Map([
      ['pay|calls|fee', { color: '#1177ba', width: 2, pattern: 'dotted' }],
      ['reverse', { flow: 'fast' }],
      ['edge-1', { width: 4 }],
      ['external', { color: '#fcfdee' }],
    ]),
  }
}

test('edge paint edits and resets preserve independent, imported waypoint coordinates', () => {
  const edge = 'pay|calls|fee'
  const input = { ...grouped(), edge }
  const waypoints = [{ x:100,y:50 }]
  input.edgeStyles.set(edge, { width:3, waypoints })
  const reset = edit(input, { type:'edgeStyle', patch:null })
  assert.deepEqual(reset.edgeStyles.get(edge), { waypoints })
  reset.edgeStyles.get(edge).waypoints[0].x = 25
  assert.equal(waypoints[0].x,100)
  reject(input, { type:'edgeStyle', patch:{waypoints:[]} }, /控制点/)
})

test('edge patches distinguish omitted fields, undefined fields, explicit off and full reset', () => {
  const edge = 'pay|calls|fee'
  const input = { ...grouped(), edge }
  const changed = edit(input, { type: 'edgeStyle', patch: { pattern: undefined, flow: 'off', width: 2.5 } })
  assert.equal(changed.data, input.data)
  assert.equal(changed.edge, edge)
  assert.deepEqual(changed.edgeStyles.get(edge), { color: '#1177ba', width: 2.5, flow: 'off' })
  assert.deepEqual(edit(changed, { type: 'edgeStyle', patch: {} }).edgeStyles, changed.edgeStyles)
  const renamed = edit(changed, { type: 'edge', label: '新名称' })
  assert.deepEqual(renamed.edgeStyles, changed.edgeStyles)
  const reset = edit(renamed, { type: 'edgeStyle', patch: null })
  assert.equal(reset.edgeStyles.has(edge), false)
  assert.deepEqual(reset.edgeStyles.get('reverse'), { flow: 'fast' })
  const cleared = edit({ ...reset, edge: 'reverse' }, { type: 'edgeStyle', patch: { flow: undefined } })
  assert.equal(cleared.edgeStyles.has('reverse'), false)
  for (const patch of [{ color: 'blue' }, { pattern: 'zigzag' }, { flow: 'left' },
    { width: 0 }, { width: 7 }, { width: NaN }, { width: Infinity }, { width: '2' }]) {
    reject(input, { type: 'edgeStyle', patch }, /连线/)
  }
  reject(state(), { type: 'edgeStyle', patch: null }, /选择一条关系/)
  reject({ ...input, edge: 'gone' }, { type: 'edgeStyle', patch: {} }, /找不到关系/)
})

test('frame creation, explicit replacement and rename retain stable ids and select the final members', () => {
  const command = { type: 'frame', title: '  交易  ', color: '#00aBc5' }
  const single = edit(state(), command)
  assert.deepEqual(single.frames.get('frame-1'), { title: '交易', color: '#00aBc5', members: ['pay'] })
  const members = ['fee', 'pay', 'fee']
  const changed = edit({ ...single, ids: [] }, { ...command, id: 'frame-1', members })
  members.pop()
  assert.deepEqual(changed.ids, ['fee', 'pay'])
  assert.deepEqual(changed.frames.get('frame-1').members, changed.ids)
  const renamed = edit({ ...changed, ids: ['node-1'] }, { ...command, id: 'frame-1', title: '核心', color: '#222222' })
  assert.deepEqual(renamed.ids, changed.ids)
  assert.deepEqual(renamed.frames.get('frame-1'), { title: '核心', color: '#222222', members: ['fee', 'pay'] })
  const next = edit({ ...renamed, ids: [], edge: 'reverse' }, { ...command, members: ['node-1'] })
  assert.equal(next.edge, undefined)
  assert.deepEqual(next.ids, ['node-1'])
  assert.deepEqual(next.frames.get('frame-2').members, ['node-1'])
  const released = edit(next, { type: 'unframe', id: 'frame-1' })
  assert.deepEqual(released.ids, ['fee', 'pay'])
  assert.deepEqual([...released.frames.keys()], ['frame-2'])
  assert.equal(released.data, next.data)
  assert.deepEqual(released.points, next.points)
})

test('invalid frame edits and cross-frame updates fail as a whole', () => {
  const input = grouped()
  const frame = { type: 'frame', title: '新组', color: '#8877bb' }
  reject(input, { ...frame, title: '  ' }, /名称/)
  reject(input, { ...frame, color: '#cab' }, /颜色/)
  reject(input, { ...frame, id: 'missing' }, /找不到分组框/)
  reject(input, { type: 'unframe', id: 'missing' }, /找不到分组框/)
  reject(input, { ...frame, members: [] }, /至少/)
  reject(input, { ...frame, members: ['gone'] }, /找不到节点/)
  reject(input, { ...frame, members: ['pay-copy', 'pay'] }, /支付/)
  reject(input, { ...frame, id: 'frame-1', members: ['pay', 'node-1'] }, /记录/)
  const add = { type: 'frameMembers', id: 'frame-1', action: 'add' }
  reject({ ...input, ids: ['pay-copy', 'node-1'] }, add, /记录/)
  reject({ ...input, ids: [] }, add, /选择节点/)
  reject({ ...input, ids: ['missing'] }, add, /找不到节点/)
  reject({ ...input, ids: ['pay', 'node-1'] }, { ...add, action: 'remove' }, /当前分组框/)
  reject({ ...input, ids: ['pay', 'fee'] }, { ...add, action: 'remove' }, /解散/)
})

test('quick membership changes deduplicate selections and preserve old snapshots', () => {
  const input = { ...grouped(), ids: ['pay-copy', 'pay', 'pay-copy'] }
  const cmd = { type: 'frameMembers', id: 'frame-1', action: 'add' }
  const added = edit(input, cmd)
  assert.deepEqual(added.frames.get(cmd.id).members, ['fee', 'pay', 'pay-copy'])
  assert.deepEqual(added.ids, ['pay-copy', 'pay'])
  const removed = edit(added, { ...cmd, action: 'remove' })
  assert.deepEqual(removed.frames.get(cmd.id).members, ['fee'])
  assert.deepEqual(removed.ids, ['pay-copy', 'pay'])
  removed.frames.get('frame-1-copy').members.pop()
  removed.edgeStyles.get('reverse').flow = 'off'
  assert.deepEqual(input.frames.get('frame-1-copy').members, ['node-1'])
  assert.deepEqual(added.frames.get('frame-1-copy').members, ['node-1'])
  assert.equal(input.edgeStyles.get('reverse').flow, 'fast')
  assert.equal(added.edgeStyles.get('reverse').flow, 'fast')
})

test('copy duplicates complete frames and only internal edge styles, with independent ids and arrays', () => {
  const input = { ...grouped(), ids: ['pay', 'fee'] }
  const copy = edit(input, { type: 'duplicate' })
  const frame = copy.frames.get('frame-1-copy-2')
  assert.equal(copy.frames.size, 3)
  assert.deepEqual(frame, { title: '支付 副本', color: '#00836c', members: ['fee-copy', 'pay-copy-2'] })
  assert.equal(copy.edgeStyles.size, input.edgeStyles.size + 2)
  for (const id of ['pay|calls|fee', 'reverse']) {
    assert.deepEqual(copy.edgeStyles.get(id + '-copy'), input.edgeStyles.get(id))
    assert.notEqual(copy.edgeStyles.get(id + '-copy'), copy.edgeStyles.get(id))
  }
  assert.equal(copy.edgeStyles.has('edge-1-copy'), false)
  frame.members.pop()
  assert.deepEqual(input.frames.get('frame-1').members, ['fee', 'pay'])
  const partial = edit({ ...input, ids: ['pay'] }, { type: 'duplicate' })
  assert.deepEqual(partial.frames, input.frames)
  assert.deepEqual(partial.edgeStyles, input.edgeStyles)
})

test('deleting an edge prunes just its style, and deleting nodes prunes dangling styles and empty frames', () => {
  const base = grouped()
  const cut = edit({ ...base, edge: 'pay|calls|fee' }, { type: 'remove' })
  assert.equal(cut.edgeStyles.has('pay|calls|fee'), false)
  assert.equal(cut.edgeStyles.size, 3)
  assert.deepEqual(cut.frames, base.frames)
  const removed = edit(base, { type: 'remove' })
  assert.deepEqual([...removed.edgeStyles.keys()], ['external'])
  assert.deepEqual(removed.frames.get('frame-1').members, ['fee'])
  const batch = edit({ ...base, ids: ['fee', 'pay'] }, { type: 'remove' })
  assert.deepEqual([...batch.frames.keys()], ['frame-1-copy'])
  assert.deepEqual([...batch.edgeStyles.keys()], ['external'])
})
