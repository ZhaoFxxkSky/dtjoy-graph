import { describe, expect, it } from 'vitest'
import { createNeighborhoodIndex, extractNeighborhood, type NeighborhoodIndex, type NeighborhoodQuery, type NeighborhoodResult } from '../packages/core/src/neighborhood'
import { relationId, resolve, validate } from '../packages/core/src/resolve'
import type { StrataData } from '../packages/core/src/types'

const graph: StrataData = {
  version: 2,
  title: 'Dependencies',
  layers: [{ id: 'db', name: 'Tables' }, { id: 'api', name: 'Services' }, { id: 'empty', name: 'Unused' }],
  nodes: ['z', 'b', 'root', 'a', 'c', 'in', 'untyped', 'other'].map(id => ({ id, layer: id === 'root' ? 'api' : 'db', label: id })),
  relations: [
    { source: 'root', target: 'b', type: 'r' },
    { source: 'root', target: 'a', type: 'r', id: 'parallel2' },
    { source: 'root', target: 'a', type: 'r', id: 'parallel1' },
    { source: 'a', target: 'z', type: 'r' },
    { source: 'b', target: 'c', type: 'r' },
    { source: 'b', target: 'a', type: 'r' },
    { source: 'a', target: 'root', type: 'r' },
    { source: 'in', target: 'root', type: 'r' },
    { source: 'root', target: 'root', type: 'r' },
    { source: 'a', target: 'b', type: 'ignore' },
    { source: 'root', target: 'untyped' },
    { source: 'a', target: 'b' },
  ],
}
const out: NeighborhoodQuery = { root: 'root', direction: 'outgoing', maxHops: 1, types: ['r'] }
const ids = (result: NeighborhoodResult) => result.nodes.map(n => n.id)

describe('extractNeighborhood', () => {
  it('按方向遍历原始端点，保留平行边、回边、自环和非树边，层及关系保持原始顺序', () => {
    const result = extractNeighborhood(graph, out)
    expect(result.nodes).toEqual([{ id: 'root', distance: 0 }, { id: 'a', distance: 1 }, { id: 'b', distance: 1 }])
    expect(result.data.nodes.map(n => n.id)).toEqual(ids(result))
    expect(result.data.layers.map(l => l.id)).toEqual(['db', 'api'])
    expect(result.data.relations.map(relationId)).toEqual(['root|r|b', 'parallel2', 'parallel1', 'b|r|a', 'a|r|root', 'root|r|root'])
    expect(result.truncated).toBe(true)
    const incoming = extractNeighborhood(graph, { ...out, direction: 'incoming' })
    expect(ids(incoming)).toEqual(['root', 'a', 'in'])
    expect(incoming.data.relations.map(relationId)).toEqual(['parallel2', 'parallel1', 'a|r|root', 'in|r|root', 'root|r|root'])
    expect(ids(extractNeighborhood(graph, { ...out, direction: 'both' }))).toEqual(['root', 'a', 'b', 'in'])
  })

  it('不指定类型时包含无类型关系，指定后同时约束遍历和诱导边', () => {
    const all = extractNeighborhood(graph, { ...out, types: undefined })
    expect(ids(all)).toEqual(['root', 'a', 'b', 'untyped'])
    expect(all.data.relations.map(relationId)).toEqual(expect.arrayContaining(['root||untyped', 'a||b', 'a|ignore|b']))
    const some = extractNeighborhood(graph, { ...out, types: ['r', 'ignore', 'r'] })
    expect(ids(some)).toEqual(['root', 'a', 'b'])
    expect(some.data.relations.map(relationId)).toContain('a|ignore|b')
    expect(some.data.relations.every(r => r.type !== undefined)).toBe(true)
  })

  it('同一跳跨父节点按 id 全局排序后截取，倒转节点和关系输入也选出相同结果', () => {
    const query = { ...out, maxHops: 2, maxNodes: 4 }
    const reversed = { ...graph, nodes: [...graph.nodes].reverse(), relations: [...graph.relations].reverse() }
    const result = extractNeighborhood(graph, query)
    expect(result.nodes).toEqual([
      { id: 'root', distance: 0 }, { id: 'a', distance: 1 }, { id: 'b', distance: 1 }, { id: 'c', distance: 2 },
    ])
    expect(result.truncated).toBe(true)
    expect(extractNeighborhood(reversed, query).nodes).toEqual(result.nodes)
    expect(extractNeighborhood(reversed, query).data.nodes).toEqual(result.data.nodes)
    expect(result.data.relations.some(edge => edge.target === 'z')).toBe(false)
  })

  it('根计入限额，只有可达节点确实被省略时才报告截断', () => {
    for (const query of [{ ...out, maxHops: 0 }, { ...out, maxNodes: 1 }]) {
      const result = extractNeighborhood(graph, query)
      expect(result.nodes).toEqual([{ id: 'root', distance: 0 }])
      expect(result.data.relations.map(relationId)).toEqual(['root|r|root'])
      expect(result.truncated).toBe(true)
    }
    const exact = extractNeighborhood(graph, { ...out, maxHops: 2, maxNodes: 5 })
    expect(ids(exact)).toEqual(['root', 'a', 'b', 'c', 'z'])
    expect(exact.truncated).toBe(false)
    expect(extractNeighborhood(graph, { ...out, maxHops: 0, types: ['absent'] }).truncated).toBe(false)
    expect(extractNeighborhood(graph, { ...out, root: 'other', maxNodes: 1 }).truncated).toBe(false)
    expect(extractNeighborhood(graph, { ...out, root: 'in', maxHops: 0, direction: 'incoming' }).truncated).toBe(false)
  })

  it('包含关系不占跳数或名额，未选父节点的子节点提升到原层并按维度继承最近归属', () => {
    const data: StrataData = {
      version: 2,
      title: 'Multilingual',
      layers: [{ id: 'db', name: { en: 'Tables', 'zh-CN': '表' }, grouping: 'domain' }],
      groupings: [
        { id: 'domain', name: { en: 'Domain', 'zh-CN': '领域' }, groups: [
          { id: 'all', name: 'All' }, { id: 'sales/online', name: 'Sales', parent: 'all', color: '#aabbcc' },
        ] },
        { id: 'zone', groups: [{ id: 'west', name: 'West' }, { id: 'east', name: 'East' }] },
        { id: '__proto__', groups: [{ id: 'constructor', name: 'System' }] },
      ],
      nodes: [
        { id: 'schema', label: 'Schema', layer: 'db', groups: { domain: 'all', ['__proto__']: 'constructor' } },
        { id: 'table', label: 'Table', layer: 'db', parent: 'schema', groups: { domain: 'sales/online', zone: 'west' } },
        { id: 'field', label: { en: 'Field', 'zh-CN': '字段' }, layer: 'db', parent: 'table', groups: { zone: 'east' }, attrs: { tags: ['a', 'b'] } },
        { id: 'value', label: 'Value', layer: 'db', parent: 'field' },
      ],
      relations: [{ id: 'stable', source: 'field', target: 'value', label: { en: 'Reads', 'zh-CN': '读取' }, attrs: { detail: 1 }, primary: true, weight: 2 }],
    }
    const before = structuredClone(data)
    const query = { root: 'field', direction: 'both', maxHops: 1, maxNodes: 2 } as const
    const index = createNeighborhoodIndex(data)
    const result = index.query(query)
    const expected = extractNeighborhood(data, query)
    expect(result).toEqual(expected)
    expect(result.truncated).toBe(false)
    expect(ids(result)).toEqual(['field', 'value'])
    expect(result.data.nodes[0]).not.toHaveProperty('parent')
    expect(result.data.nodes[0].groups).toEqual({ zone: 'east', domain: 'sales/online', ['__proto__']: 'constructor' })
    expect(result.data.nodes[1]).toEqual(data.nodes[3])
    expect(result.data).toMatchObject({ title: data.title, layers: data.layers, groupings: data.groupings, relations: data.relations })
    expect(result.data.nodes[0]).toMatchObject({ label: data.nodes[2].label, attrs: data.nodes[2].attrs })
    expect(validate(result.data)).toEqual([])
    expect(resolve(result.data, { locale: 'zh-CN' }).resolved.layers[0].nodes[0].label).toBe('字段')
    result.data.nodes[0].groups!.zone = 'west'
    result.data.groupings![0].groups[0].name = 'Edited'
    result.data.layers[0].name = 'Edited'
    result.data.nodes[0].label = 'Edited'
    result.data.relations[0].target = 'field'
    result.nodes[0].distance = 999
    result.data.nodes.pop()
    result.data.groupings!.pop()
    expect(index.query(query)).toEqual(expected)
    expect(data).toEqual(before)
  })

  it('拒绝不完整查询、非法上限、未知根节点及图中错误', () => {
    for (const query of [null, {}, { ...out, root: null }, { ...out, direction: 'forward' }, { ...out, types: [] },
      { ...out, types: 'r' }, { ...out, types: [2] }, { ...out, types: [undefined] }]) {
      expect(() => extractNeighborhood(graph, query as unknown as NeighborhoodQuery)).toThrow(TypeError)
    }
    for (const n of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => extractNeighborhood(graph, { ...out, maxHops: n })).toThrow(RangeError)
      expect(() => extractNeighborhood(graph, { ...out, maxNodes: n })).toThrow(RangeError)
    }
    expect(() => extractNeighborhood(graph, { ...out, maxNodes: 0 })).toThrow(RangeError)
    expect(() => extractNeighborhood(graph, { ...out, maxHops: undefined as never })).toThrow(RangeError)
    expect(() => extractNeighborhood(graph, { ...out, root: 'missing' })).toThrow(/root: missing/)
    expect(() => extractNeighborhood(null as never, out)).toThrow(TypeError)
    expect(() => extractNeighborhood({ ...graph, version: 1 as never }, out)).toThrow(TypeError)
    expect(() => extractNeighborhood({ ...graph, relations: [{ source: 'other', target: 'missing' }] }, out)).toThrow(TypeError)
  })

  it('万点长链按邻接表迭代遍历，不按每一跳重复扫描所有关系', () => {
    const count = 10_000
    let reads = 0
    const data: StrataData = {
      version: 2,
      layers: [{ id: 'L', name: 'Chain' }],
      nodes: Array.from({ length: count }, (_, i) => ({ id: String(i), layer: 'L', label: String(i) })),
      relations: Array.from({ length: count - 1 }, (_, i) => ({
        get source() {
          if (++reads > 16 * count) throw new Error('Repeated edge scan')
          return String(i)
        },
        target: String(i + 1),
      })),
    }
    const result = extractNeighborhood(data, { root: '0', direction: 'both', maxHops: count - 1, maxNodes: count })
    expect(result.nodes.at(-1)).toEqual({ id: '9999', distance: count - 1 })
    expect(result.data.relations).toHaveLength(count - 1)
    expect(result.truncated).toBe(false)
    expect(reads).toBeLessThan(16 * count)
  })
})

// 独立对照：逐点扫描所有边得到完整距离，最后才排序、截断并从原数组筛出诱导边。
function reference(data: StrataData, query: NeighborhoodQuery) {
  const edges = data.relations.filter(edge => !query.types || (edge.type !== undefined && query.types.includes(edge.type)))
  const reached = new Map([[query.root, 0]])
  for (const [id, distance] of reached) {
    for (const { source, target } of edges) {
      if (query.direction !== 'incoming' && source === id && !reached.has(target)) reached.set(target, distance + 1)
      if (query.direction !== 'outgoing' && target === id && !reached.has(source)) reached.set(source, distance + 1)
    }
  }
  const nodes = [...reached].map(([id, distance]) => ({ id, distance }))
    .filter(n => n.distance <= query.maxHops)
    .sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, query.maxNodes)
  const selected = new Set(nodes.map(n => n.id))
  const relations = edges.filter(edge => selected.has(edge.source) && selected.has(edge.target))
  return { nodes, relations, truncated: nodes.length < reached.size }
}

describe('createNeighborhoodIndex', () => {
  it('切换根、方向和类型仍保留原始平行边、自环、非树边及截断含义', () => {
    const index: NeighborhoodIndex = createNeighborhoodIndex(graph)
    for (const direction of ['incoming', 'outgoing', 'both'] as const) {
      for (const query of [out, { ...out, maxHops: 0 }, { ...out, maxNodes: 2 }, { ...out, types: undefined },
        { ...out, root: 'other' }, { ...out, root: 'a', types: ['ignore', 'r'] }]) {
        const q = { ...query, direction }
        expect(index.query(q)).toEqual(extractNeighborhood(graph, q))
      }
    }
  })

  it('固定随机种子下和独立全图遍历、逐次提取对照', () => {
    let seed = 27182
    const random = (size: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return Math.floor(seed / 2 ** 32 * size)
    }
    const directions = ['both', 'incoming', 'outgoing'] as const
    const types = [undefined, 'reads', 'maps', ''] as const
    for (let trial = 0; trial < 6; trial++) {
      const names = ['__proto__', 'constructor', '表', ...Array.from({ length: 22 }, (_, i) => String(i))]
      const pick = () => names[random(names.length)]
      const data: StrataData = {
        version: 2,
        layers: graph.layers,
        nodes: names.map((id, i) => ({
          id, layer: i % 2 ? 'api' : 'db', label: { en: id, 'zh-CN': '节点 ' + id },
          ...(i > 1 && random(3) === 0 && { parent: names[i - 2] }),
        })),
        relations: Array.from({ length: 85 }, (_, i) => ({
          id: 'r' + i, source: pick(), target: pick(), type: types[random(types.length)],
        })),
      }
      const index = createNeighborhoodIndex(data)
      for (let i = 0; i < 25; i++) {
        const query: NeighborhoodQuery = {
          root: pick(), direction: directions[random(3)], maxHops: random(6),
          maxNodes: i % 3 ? random(names.length) + 1 : undefined,
          types: [undefined, ['reads'], ['maps', '', 'maps'], ['absent']][random(4)],
        }
        const result = index.query(query)
        const expected = reference(data, query)
        expect(result.nodes).toEqual(expected.nodes)
        expect(result.truncated).toBe(expected.truncated)
        expect(result.data.relations).toEqual(expected.relations)
        expect(result).toEqual(extractNeighborhood(data, query))
      }
    }
  })

  it('建索引时立即拒绝坏图，查询出错后索引仍可用', () => {
    for (const data of [null, { ...graph, version: 1 }, { ...graph, nodes: [] },
      { ...graph, relations: [{ source: 'root', target: 'missing' }] },
      { ...graph, nodes: [...graph.nodes, graph.nodes[0]] }]) {
      expect(() => createNeighborhoodIndex(data as StrataData)).toThrow(TypeError)
    }
    const index = createNeighborhoodIndex(graph)
    for (const query of [null, {}, { ...out, direction: 'invalid' }, { ...out, types: [] }, { ...out, types: [42] }]) {
      expect(() => index.query(query as NeighborhoodQuery)).toThrow(TypeError)
    }
    expect(() => index.query({ ...out, maxNodes: 0 })).toThrow(RangeError)
    expect(() => index.query({ ...out, maxHops: NaN })).toThrow(RangeError)
    expect(() => index.query({ ...out, root: 'missing' })).toThrow(/root: missing/)
    expect(index.query(out)).toEqual(extractNeighborhood(graph, out))
  })

  it('万点链上重复换根仅访问局部节点与边，无需重新校验或整图过滤', () => {
    const count = 10_000
    let nodeReads = 0
    let edgeReads = 0
    const index = createNeighborhoodIndex({
      version: 2,
      layers: [{ id: 'L', name: 'Chain' }],
      nodes: Array.from({ length: count }, (_, i) => ({
        get id() { nodeReads++; return String(i) },
        layer: 'L', label: String(i),
      })),
      relations: Array.from({ length: count - 1 }, (_, i) => ({
        get source() { edgeReads++; return String(i) },
        get target() { edgeReads++; return String(i + 1) },
      })),
    })
    expect(edgeReads).toBeLessThan(20 * count)
    nodeReads = edgeReads = 0
    const queries = 100
    for (let i = 0; i < queries; i++) {
      const root = String(10 + 99 * i)
      const result = index.query({ root, direction: 'both', maxHops: 2 })
      expect(result.nodes).toHaveLength(5)
      expect(result.data.relations).toHaveLength(4)
      expect(result.truncated).toBe(true)
    }
    expect(nodeReads).toBeLessThan(10 * queries)
    expect(edgeReads).toBeLessThan(40 * queries)
  })

  it('星形图从叶子查一跳，每次只提取叶子和中心之间的边', () => {
    let reads = 0
    const index = createNeighborhoodIndex({
      version: 2,
      layers: [{ id: 'L', name: 'Star' }],
      nodes: Array.from({ length: 10_000 }, (_, i) => ({ id: String(i), label: String(i), layer: 'L' })),
      relations: Array.from({ length: 9_999 }, (_, i) => ({
        get source() { reads++; return '0' },
        get target() { reads++; return String(i + 1) },
      })),
    })
    reads = 0
    for (let i = 1; i <= 100; i++) {
      const root = String(i)
      const result = index.query({ root, direction: 'both', maxHops: 1 })
      expect(result.data.relations).toEqual([{ source: '0', target: root }])
      expect(result.truncated).toBe(true)
    }
    expect(reads).toBeLessThan(1000)
  })
})
