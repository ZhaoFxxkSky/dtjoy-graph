import { describe, expect, it } from 'vitest'
import {
  createGraphEditor, createGraphWorkspace, createWorkspacePatchStore, relationId, WorkspaceHistoryError,
  type GraphEdit, type NodeSpec, type StrataData, type WorkspacePatchStats, type WorkspacePatchStore,
} from '../packages/core/src/headless'

const node = (id: string): NodeSpec => ({ id, layer: 'svc', label: id })
const fixture = (): StrataData => ({
  version: 2, layers: [{ id: 'svc', name: 'Services' }, { id: 'db', name: 'Storage' }],
  nodes: [
    { ...node('bill'), attrs: { costs: [1, 2] } }, node('pay'),
    { ...node('child'), parent: 'pay' }, { ...node('leaf'), parent: 'child' },
    { ...node('orders'), layer: 'db' },
  ],
  relations: [
    { source: 'bill', target: 'pay', type: 'uses' },
    { id: 'parallel', source: 'bill', target: 'pay', type: 'uses' },
    { id: 'loop', source: 'pay', target: 'pay' },
    { id: 'reads', source: 'pay', target: 'orders' },
    { id: 'keep', source: 'bill', target: 'orders' },
  ],
})
const update = (id: string, label: string): GraphEdit => ({ type: 'updateNode', id, changes: { label } })
const counts = (changes: Partial<WorkspacePatchStats> = {}): WorkspacePatchStats => ({
  nodesAdded: 0, nodesUpdated: 0, nodesRemoved: 0,
  relationsAdded: 0, relationsUpdated: 0, relationsRemoved: 0,
  ...changes,
})

describe('workspace patch store', () => {
  it('保留只读快照，输入与补丁均隔离，名称更新只替换有变化的行', () => {
    const graph = fixture()
    const store: WorkspacePatchStore = createWorkspacePatchStore(graph)
    const before = store.snapshot()
    expect(store.data).toBe(before)
    expect(store.revision).toBe(0)
    expect(before).not.toBe(graph)
    graph.nodes[0].label = 'changed'
    graph.relations.length = 0
    const attrs = { flags: [{ live: true }] }
    const label = { en: 'Billing', 'zh-CN': '账单' }
    const { data, revision, stats } = store.apply([
      update('bill', 'Temporary'),
      { type: 'updateNode', id: 'bill', changes: { label, attrs } },
    ], 0)
    attrs.flags[0].live = false
    label.en = 'mutated'
    expect(data).toBe(store.snapshot())
    expect(revision).toBe(1)
    expect(stats).toEqual(counts({ nodesUpdated: 1 }))
    expect(store.getNode('bill')).toBe(data.nodes[0])
    expect(data.nodes[0]).toMatchObject({ label: { en: 'Billing', 'zh-CN': '账单' }, attrs: { flags: [{ live: true }] } })
    expect(before.nodes[0]).toMatchObject({ label: 'bill', attrs: { costs: [1, 2] } })
    expect(data.layers).toBe(before.layers)
    expect(data.nodes[1]).toBe(before.nodes[1])
    expect(data.relations).toBe(before.relations)
    expect(data.relations).toHaveLength(5)
    expect(Object.isFrozen(data.nodes[0].attrs!.flags)).toBe(true)
    expect(() => { data.nodes[0].label = 'bad' }).toThrow(TypeError)
    expect(() => data.nodes.pop()).toThrow(TypeError)
    expect(() => { data.title = 'changed' }).toThrow(TypeError)
    expect(createGraphWorkspace(data).data).toEqual(data)
  })

  it('关系标签和属性更新复用节点数组，按字段替换和清除，后续结构提交保留旧引用', () => {
    const store = createWorkspacePatchStore(fixture())
    const old = store.data
    const id = 'bill|uses|pay'
    const a = store.apply({ type: 'updateRelation', id, changes: { label: 'Call', attrs: { ignored: 1 } } }, 0)
    expect(a.data.nodes).toBe(old.nodes)
    expect(a.data.relations[1]).toBe(old.relations[1])
    expect(a.stats).toEqual(counts({ relationsUpdated: 1 }))
    const b = store.apply([
      { type: 'updateRelation', id, changes: { label: undefined, attrs: { p95: 10 } } },
      { type: 'updateNode', id: 'bill', changes: { attrs: undefined } },
    ], 1)
    expect(b.stats).toEqual(counts({ nodesUpdated: 1, relationsUpdated: 1 }))
    expect(store.getNode('bill')).not.toHaveProperty('attrs')
    expect(store.getRelation(id)).toEqual({ ...old.relations[0], attrs: { p95: 10 } })
    const c = store.apply({ type: 'addNode', node: node('new') }, 2)
    expect(c.data.nodes[0]).toBe(b.data.nodes[0])
    expect(c.data.relations).toBe(b.data.relations)
    expect(c.stats).toEqual(counts({ nodesAdded: 1 }))
    expect(store.getRelation(id)).toBe(b.data.relations[0])
  })

  it('空批、同值、抵消以及临时新增删除均不涨版本', () => {
    const store = createWorkspacePatchStore(fixture())
    const original = store.apply(update('bill', 'New'), 0).data
    for (const batch of [
      [], [update('bill', 'Tmp'), update('bill', 'New')],
      [{ type: 'updateNode', id: 'bill', changes: { attrs: { costs: [1, 2] } } }],
      [{ type: 'addNode', node: node('tmp') }, { type: 'removeNode', id: 'tmp' }],
      [{ type: 'updateNode', id: 'bill', changes: { type: undefined } }],
    ] satisfies GraphEdit[][]) {
      const result = store.apply(batch, 1)
      expect(result.stats).toEqual(counts())
      expect(result.revision).toBe(1)
      expect(result.data).toBe(original)
    }
    const next = store.apply({ type: 'addRelation', relation: { source: 'orders', target: 'bill' } }, 1)
    expect(next.data.nodes).toBe(original.nodes)
    expect(next.data.nodes[0].label).toBe('New')
  })

  it('单批内先引用后新增，改隐式关系端点仍保留 id，改名按一删一增计数', () => {
    const store = createWorkspacePatchStore(fixture())
    const id = 'bill|uses|pay'
    const result = store.apply([
      { type: 'addRelation', relation: { source: 'pay', target: 'risk' } },
      { type: 'addNode', node: node('risk') },
      update('risk', 'Risk'),
      { type: 'updateRelation', id, changes: { target: 'risk', type: 'checks' } },
      { type: 'updateRelation', id: 'reads', changes: { id: 'query' } },
      { type: 'removeRelation', id: 'loop' },
    ], 0)
    expect(result.stats).toEqual(counts({ nodesAdded: 1, relationsAdded: 2, relationsUpdated: 1, relationsRemoved: 2 }))
    expect(store.getRelation('reads')).toBeUndefined()
    expect(store.getRelation('query')?.target).toBe('orders')
    expect(store.getRelation('loop')).toBeUndefined()
    expect(store.getRelation('pay||risk')).toBe(result.data.relations.at(-1))
    expect(store.getRelation(id)).toEqual({ source: 'bill', target: 'risk', type: 'checks', id })
    expect(store.getNode('risk')?.label).toBe('Risk')
    expect(store.revision).toBe(1)
  })

  it('删除时级联处理入边、出边、平行边和自环，仅解除一层 parent 并刷新索引', () => {
    const store = createWorkspacePatchStore(fixture())
    const before = store.apply(update('child', 'Field'), 0).data
    const deletion = store.apply({ type: 'removeNode', id: 'pay' }, 1)
    expect(deletion.stats).toEqual(counts({ nodesRemoved: 1, nodesUpdated: 1, relationsRemoved: 4 }))
    expect(store.getNode('pay')).toBeUndefined()
    expect(store.getNode('child')).toEqual({ ...node('child'), label: 'Field' })
    expect(store.getNode('leaf')).toBe(before.nodes[3])
    expect(store.getNode('leaf')?.parent).toBe('child')
    expect(store.getRelation('bill|uses|pay')).toBeUndefined()
    expect(store.getRelation('keep')).toBe(before.relations[4])
    expect(store.data.relations).toEqual([before.relations[4]])
    store.apply(update('orders', 'Orders'), 2)
    expect(store.data.nodes.at(-1)).toEqual({ ...before.nodes[4], label: 'Orders' })
  })

  it('失败不破坏快照、索引或待提交到结构编辑器的最新名称', () => {
    const store = createWorkspacePatchStore(fixture())
    const before = store.apply(update('bill', 'Latest'), 0).data
    const cycle: Record<string, unknown> = {}
    cycle.self = cycle
    for (const bad of [
      { type: 'updateNode', id: 'bill', changes: { id: 'rename' } },
      { type: 'updateNode', id: 'pay', changes: { layer: 'db' } },
      { type: 'updateNode', id: 'pay', changes: { parent: 'leaf' } },
      { type: 'addNode', node: node('bill') },
      { type: 'addRelation', relation: before.relations[0] },
      { type: 'updateRelation', id: 'keep', changes: { target: 'missing' } },
      { type: 'updateRelation', id: 'keep', changes: { attrs: { x: Infinity } } },
      { type: 'updateRelation', id: 'keep', changes: { attrs: cycle } },
      { type: 'updateNode', id: 'bill', changes: { label: { en: 2 } } },
      { type: 'updateNode', id: 'bill', changes: { attrs: new Map() } },
      { type: 'updateNode', id: 'pay', changes: null }, null, {},
    ]) {
      expect(() => store.apply([update('bill', 'discard'), bad as GraphEdit], 1)).toThrow(TypeError)
      expect(store.snapshot()).toBe(before)
      expect(store.revision).toBe(1)
    }
    expect(() => store.apply([update('bill', 'ignored'), update('missing', 'X')], 1)).toThrow(RangeError)
    expect(() => store.apply([{ type: 'removeNode', id: 'pay' }, { type: 'removeRelation', id: 'loop' }], 1)).toThrow(RangeError)
    expect(store.getRelation('loop')).toBe(before.relations[2])
    expect(store.getNode('bill')).toBe(before.nodes[0])
    expect(store.apply({ type: 'addNode', node: node('ok') }, 1).data.nodes[0]).toBe(before.nodes[0])
  })

  it('拒绝过期或重入更新，过期时不会读取补丁', () => {
    const store = createWorkspacePatchStore(fixture())
    const before = store.apply(update('bill', 'One'), 0).data
    let read = 0
    const nested: GraphEdit = { type: 'updateNode', id: 'pay', get changes() {
      read++
      store.apply([], 1)
      return { label: 'ignored' }
    } }
    expect(() => store.apply([], 0)).toThrow(new WorkspaceHistoryError('stale'))
    expect(() => store.apply(nested, 0)).toThrow(new WorkspaceHistoryError('stale'))
    expect(read).toBe(0)
    expect(() => store.apply(nested, 1)).toThrow(new WorkspaceHistoryError('busy'))
    expect(read).toBe(1)
    expect(store.snapshot()).toBe(before)
    expect(store.apply(update('pay', 'After'), 1).revision).toBe(2)
  })

  it('空 id 和特别的键名按原值查找，行序变化不能复用旧索引', () => {
    const store = createWorkspacePatchStore({
      ...fixture(), nodes: ['', '__proto__', 'a|b'].map(node),
      relations: [{ id: '', source: '', target: '__proto__' }],
    })
    const start = store.data
    const next = store.apply([{ type: 'removeNode', id: '__proto__' }, { type: 'addNode', node: node('__proto__') },
      { type: 'addRelation', relation: start.relations[0] }], 0)
    expect(next.stats).toEqual(counts())
    expect(next.revision).toBe(1)
    expect(store.getNode('__proto__')).toBe(start.nodes[1])
    expect(store.getNode('__proto__')).toBe(next.data.nodes[2])
    store.apply([update('', 'Blank'), { type: 'updateRelation', id: '', changes: { label: 'Link' } }], 1)
    expect(store.getNode('')?.label).toBe('Blank')
    expect(store.getRelation('')?.label).toBe('Link')
  })

  it('拒绝坏图和隐式重边', () => {
    const graph = fixture()
    for (const invalid of [null, {}, { ...graph, version: 1 }, { ...graph, nodes: [] },
      { ...graph, relations: [graph.relations[0], graph.relations[0]] }]) {
      expect(() => createWorkspacePatchStore(invalid as StrataData)).toThrow(TypeError)
    }
  })

  it('交替提交属性和结构变化，结果与编辑器一致，旧快照及未变记录稳定', () => {
    const store = createWorkspacePatchStore(fixture()), editor = createGraphEditor(fixture(), { historyLimit: 0 })
    let seed = 7
    const index = (n: number) => {
      seed = (1664525 * seed + 1013904223) >>> 0
      return Math.floor(n * seed / 4294967296)
    }
    function changes<T>(before: T[], after: T[], key: (row: T) => string) {
      const previous = new Map(before.map(row => [key(row), row]))
      let added = 0, updated = 0
      for (const row of after) {
        const id = key(row), old = previous.get(id)
        if (!previous.delete(id)) added++
        else if (JSON.stringify(old) === JSON.stringify(row)) expect(row).toBe(old)
        else updated++
      }
      return [added, updated, previous.size]
    }
    for (let i = 0; i < 200; i++) {
      const old = store.data
      const a = old.nodes[index(old.nodes.length)].id, b = old.nodes[index(old.nodes.length)].id
      const id = old.relations.length ? relationId(old.relations[index(old.relations.length)]) : undefined
      const choices: GraphEdit[] = [
        update(a, String(index(7))), { type: 'updateNode', id: b, changes: { attrs: { i } } },
        { type: 'addNode', node: node('new-' + i) },
        { type: 'addRelation', relation: { id: 'r' + i, source: a, target: b } },
      ]
      if (id !== undefined) choices.push(
        { type: 'updateRelation', id, changes: { attrs: { value: i } } },
        { type: 'updateRelation', id, changes: { target: a } }, { type: 'removeRelation', id },
      )
      if (old.nodes.length > 2) choices.push({ type: 'removeNode', id: b })
      const edit = choices[index(choices.length)]
      const revision = store.revision
      const expectedBefore = editor.data
      const expected = editor.apply(edit)
      const result = store.apply(edit, revision)
      expect(result.data).toEqual(expected)
      expect(result.revision).toBe(revision + Number(expectedBefore !== expected))
      const [nodesAdded, nodesUpdated, nodesRemoved] = changes(old.nodes, result.data.nodes, row => row.id)
      const [relationsAdded, relationsUpdated, relationsRemoved] = changes(old.relations, result.data.relations, relationId)
      expect(result.stats).toEqual({ nodesAdded, nodesUpdated, nodesRemoved, relationsAdded, relationsUpdated, relationsRemoved })
      for (const n of result.data.nodes) expect(store.getNode(n.id)).toBe(n)
      for (const r of result.data.relations) expect(store.getRelation(relationId(r))).toBe(r)
    }
  })

  it('万点链连续名称更新不重建关系或无关节点，混合提交后仍能找回最新值', () => {
    const nodes = Array.from({ length: 10000 }, (_, i) => node(String(i)))
    const relations = nodes.slice(1).map((n, i) => ({ source: String(i), target: n.id }))
    const store = createWorkspacePatchStore({ ...fixture(), nodes, relations })
    const start = store.data
    for (let i = 0; i < 50; i++) {
      const result = store.apply(update('9999', 'v' + i), i)
      expect(result.data.relations).toBe(start.relations)
      expect(result.data.nodes[5000]).toBe(start.nodes[5000])
      expect(result.stats).toEqual(counts({ nodesUpdated: 1 }))
    }
    const final = store.apply({ type: 'removeNode', id: '0' }, 50)
    expect(final.data.nodes.at(-1)?.label).toBe('v49')
    expect(final.stats).toEqual(counts({ nodesRemoved: 1, relationsRemoved: 1 }))
  })
})
