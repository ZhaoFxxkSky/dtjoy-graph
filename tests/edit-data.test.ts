import { describe, expect, it } from 'vitest'
import { createGraphEditor, createNeighborhoodIndex, pickText, relationId, validate, type StrataData } from '../packages/core/src/headless'
import { changeLabel, checkEdit, editView, fullJSON, readAttrs } from '../demo/src/edit-data'
import { MAX_GRAPH_BYTES, parseGraph } from '../demo/src/import-graph'

function sample(): StrataData {
  return {
    version: 2, title: '订单',
    layers: [{ id: 'L', name: { 'zh-CN': '服务', en: 'Services' } }, { id: 'T', name: 'Storage' }],
    groupings: [{ id: 'domain', groups: [{ id: 'sales', name: 'Sales', color: '#123456' }] }],
    nodes: [
      { id: 'hub', layer: 'L', label: { 'zh-CN': '订单', en: 'Orders' }, groups: { domain: 'sales' }, attrs: { owner: 'team' } },
      { id: 'table', layer: 'T', label: 'orders' },
      { id: 'zz-field', layer: 'T', label: 'id', parent: 'table', attrs: { primary: true } },
    ],
    relations: [{
      source: 'hub', target: 'zz-field', type: 'maps-to', primary: true, weight: 2,
      label: { 'zh-CN': '落地', en: 'Stores' }, attrs: { mapping: ['one', 'many'] },
    }],
  }
}

function dense(count: number) {
  const g = sample()
  g.layers.push({ id: 'empty', name: 'Unused' })
  for (let i = 0; i < count; i++) {
    const id = 'leaf-' + i
    g.nodes.push({ id, layer: 'L', label: id })
    for (let parallel = 0; parallel < 6; parallel++) {
      g.relations.unshift({ id: id + '/' + parallel, source: 'hub', target: id })
    }
  }
  return g
}

describe('编辑画布的局部图', () => {
  it('小图完整保留；节点数不超限且边很多时，选中的并行边或自环不会被前 50 条挤掉', () => {
    const small = sample()
    expect(editView(small, createNeighborhoodIndex(small), 'hub')).toBe(small)
    const data = dense(10)
    data.relations.push({ id: 'loop', source: 'hub', target: 'hub' })
    const index = createNeighborhoodIndex(data)
    for (const selected of [data.relations[55], data.relations.at(-1)!]) {
      const view = editView(data, index, 'hub', selected)
      expect(view.nodes).toEqual(data.nodes)
      expect(view.relations).toHaveLength(50)
      expect(view.relations.filter(e => relationId(e) === selected.id)).toEqual([selected])
    }
  })

  it('选中的隐式边和跨层端点同时超限时优先保留，画布不留悬空父节点，完整图仍可保存和读回', () => {
    const data = createGraphEditor(dense(40)).data
    const before = structuredClone(data)
    const index = createNeighborhoodIndex(data)
    const edge = data.relations.at(-1)!
    const local = editView(data, index, 'hub')
    expect(local.nodes).toHaveLength(18)
    expect(local.nodes.some(n => n.id === edge.target)).toBe(false)
    expect(local.relations).toHaveLength(50)
    expect(local.relations).not.toContainEqual(edge)
    const view = editView(data, index, 'hub', edge)
    expect(view.nodes).toHaveLength(18)
    expect(view.relations).toHaveLength(50)
    expect(view.relations.filter(e => relationId(e) === 'hub|maps-to|zz-field')).toEqual([edge])
    const ids = new Set(view.nodes.map(n => n.id))
    expect(ids.has(edge.source) && ids.has(edge.target)).toBe(true)
    expect(view.relations.every(r => ids.has(r.source) && ids.has(r.target))).toBe(true)
    expect(ids.has('table')).toBe(false)
    const child = view.nodes.find(n => n.id === edge.target)!
    expect(child.parent).toBeUndefined()
    expect(child.attrs).toEqual({ primary: true })
    expect(view.layers.map(l => l.id)).toEqual(['L', 'T'])
    expect(validate(view)).toEqual([])
    expect(data).toEqual(before)
    const imported = parseGraph(fullJSON(data, true))
    expect(imported.data).toEqual(before)
    expect(imported.data.nodes).toHaveLength(43)
    expect(imported.data.relations).toHaveLength(241)
    expect(imported.data.nodes.find(n => n.id === edge.target)?.parent).toBe('table')
  })

  it('选中边在前 50 条内时不重复，孤立节点也可单独展示', () => {
    const data = dense(25)
    const index = createNeighborhoodIndex(data)
    const local = editView(data, index, 'hub')
    const selected = local.relations[12]
    const view = editView(data, index, 'hub', selected)
    expect(view.relations).toHaveLength(50)
    expect(view.relations).toEqual(local.relations)
    expect(new Set(view.relations.map(relationId)).size).toBe(50)
    expect(view.relations).toContainEqual(selected)
    const alone = editView(data, index, 'table')
    expect(alone.nodes.map(n => n.id)).toEqual(['table'])
    expect(alone.relations).toEqual([])
    expect(alone.layers.map(l => l.id)).toEqual(['T'])
  })

  it('父节点 id 为空字符串且未入选时，同样去掉局部画布中的悬空引用', () => {
    const data = dense(25)
    data.nodes[1].id = ''
    data.nodes[2].parent = ''
    const view = editView(data, createNeighborhoodIndex(data), 'zz-field')
    expect(view.nodes.find(n => n.id === 'zz-field')!.parent).toBeUndefined()
    expect(validate(view)).toEqual([])
    expect(data.nodes[2].parent).toBe('')
  })
})

describe('编辑表单', () => {
  it('接受带嵌套数组的 JSON 对象，留空清除，拒绝非对象和深层数值溢出', () => {
    const attrs = { enabled: true, list: [null, 0, '中文', { scores: [0.25, -8] }] }
    expect(readAttrs(JSON.stringify(attrs), true)).toEqual(attrs)
    expect(readAttrs(' {} ', false)).toEqual({})
    expect(readAttrs('  \n ', true)).toBeUndefined()
    for (const text of ['null', '[]', '"name"', '1', 'false', '{broken}', '{"nested":[{"overflow":1e999}]}']) {
      expect(() => readAttrs(text, true)).toThrow(/JSON 对象/)
      expect(() => readAttrs(text, false)).toThrow(/finite numbers/)
    }
  })

  it('仅编辑当前语言，保留其他译名；未改动回退文本时不新增翻译', () => {
    const label = Object.freeze({ 'zh-CN': '原名', en: 'Original', fr: 'Ancien' })
    expect(changeLabel(label, '原名', true)).toBe(label)
    const zh = changeLabel(label, '新名', true)
    expect(zh).toEqual({ ...label, 'zh-CN': '新名' })
    const en = changeLabel(zh, 'New', false)
    expect(en).toEqual({ ...label, 'zh-CN': '新名', en: 'New' })
    expect(changeLabel(en, '', false)).toEqual({ 'zh-CN': '新名', en: '', fr: 'Ancien' })
    const cleared = changeLabel({ zh: '原名', en: 'Original' }, '', true)
    expect(cleared).toEqual({ zh: '原名', 'zh-CN': '', en: 'Original' })
    expect(pickText(cleared, 'zh-CN')).toBe('')
    const fallback = { en: 'English only' }
    expect(changeLabel(fallback, 'English only', true)).toBe(fallback)
    expect(changeLabel(fallback, '中文', true)).toEqual({ ...fallback, 'zh-CN': '中文' })
    expect(changeLabel('Plain', '', true)).toBeUndefined()
    expect(changeLabel(undefined, 'New', false)).toBe('New')
  })
})

describe('完整保存和提交前校验', () => {
  it('保留图层、分组、多语言名称、两类属性和改端点前的关系 id', () => {
    const editor = createGraphEditor(sample(), { beforeCommit: next => checkEdit(next, true) })
    const original = editor.data
    const next = editor.apply([
      { type: 'updateNode', id: 'hub', changes: {
        label: changeLabel(original.nodes[0].label, '新订单', true), attrs: readAttrs('{"flags":[0,null,true]}', true),
      } },
      { type: 'updateRelation', id: 'hub|maps-to|zz-field', changes: {
        target: 'table', label: changeLabel(original.relations[0].label, 'Writes', false), attrs: readAttrs('{"count":2}', false),
      } },
    ])
    const restored = parseGraph(fullJSON(next, false), 'en')
    expect(restored.format).toBe('v2')
    expect(restored.data).toEqual(next)
    expect(restored.data.groupings).toEqual(original.groupings)
    expect(pickText(restored.data.nodes[0].label, 'en')).toBe('Orders')
    expect(restored.data.nodes[0].attrs).toEqual({ flags: [0, null, true] })
    expect(restored.data.relations[0]).toMatchObject({
      id: 'hub|maps-to|zz-field', target: 'table', attrs: { count: 2 }, label: { 'zh-CN': '落地', en: 'Writes' },
    })
  })

  it('按 UTF-8 字节精确接受 2 MiB，超出一个字节则拒绝，不消耗撤销与重做记录', () => {
    const editor = createGraphEditor(sample(), { beforeCommit: next => checkEdit(next, true) })
    const initial = editor.data
    const previous = editor.apply({ type: 'updateNode', id: 'hub', changes: { attrs: { text: '' } } })
    const remaining = MAX_GRAPH_BYTES - new TextEncoder().encode(fullJSON(previous, true)).length
    const text = '图'.repeat(Math.floor(remaining / 3)) + 'x'.repeat(remaining % 3)
    const resize = (text: string) => editor.apply({ type: 'updateNode', id: 'hub', changes: { attrs: { text } } })
    const exact = resize(text)
    expect(new TextEncoder().encode(fullJSON(exact, true))).toHaveLength(MAX_GRAPH_BYTES)
    expect(editor.undo()).toBe(previous)
    expect(() => resize(text + 'x')).toThrow('2 MiB')
    expect(editor.data).toBe(previous)
    expect(editor.canUndo && editor.canRedo).toBe(true)
    expect(editor.redo()).toBe(exact)
    expect(editor.undo()).toBe(previous)
    expect(editor.undo()).toBe(initial)
  })

  it('体积合格但导入器拒绝的候选也不能覆盖历史，包括删空和无效权重', () => {
    const editor = createGraphEditor(sample(), { beforeCommit: next => checkEdit(next, false) })
    const first = editor.apply({ type: 'removeNode', id: 'zz-field' })
    const second = editor.apply({ type: 'removeNode', id: 'table' })
    expect(editor.undo()).toBe(first)
    expect(() => editor.apply({ type: 'addRelation', relation: { source: 'hub', target: 'table', weight: 0 } })).toThrow('weight')
    expect(() => editor.apply(first.nodes.map(n => ({ type: 'removeNode', id: n.id })))).toThrow('at least one node')
    expect(editor.data).toBe(first)
    expect(editor.canUndo && editor.canRedo).toBe(true)
    expect(editor.redo()).toBe(second)
  })
})
