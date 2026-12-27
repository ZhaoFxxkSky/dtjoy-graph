import { describe, expect, it } from 'vitest'
import {
  createAnalysisIndex, findCycles, relationId, shortestPath, traceImpact,
  type AnalysisImpactQuery, type CycleOptions, type GraphAnalysisIndex, type GraphCycle, type GraphPath,
  type ImpactQuery, type RelationSpec, type ShortestPathQuery, type StrataData,
} from '../packages/core/src/headless'

function graph(ids: string[], relations: RelationSpec[]): StrataData {
  return { version: 2, layers: [{ id: 'L', name: 'Layer' }], nodes: ids.map(id => ({ id, label: id, layer: 'L' })), relations }
}

const data = graph(['s', 'b', 'a', 'end', 'alone'], [
  { source: 's', target: 'b', type: 'r', id: 'first' },
  { source: 's', target: 'a', type: 'r', id: 'p2', weight: 100 },
  { source: 's', target: 'a', type: 'r', id: 'p1' },
  { source: 'a', target: 'end', type: 'r' },
  { source: 'b', target: 'end', type: 'r' },
  { source: 's', target: 'end' },
  { source: 'end', target: 's', type: 'back' },
])
const reversed = (g: StrataData) => ({ ...g, nodes: [...g.nodes].reverse(), relations: [...g.relations].reverse() })
const query: ShortestPathQuery = { source: 's', target: 'end', types: ['r'] }

describe('shortestPath', () => {
  it('先比跳数，再按节点和关系 id 打破平局，忽略权重和输入顺序', () => {
    const path: GraphPath = { nodes: ['s', 'a', 'end'], relations: ['p1', 'a|r|end'] }
    expect(shortestPath(data, query)).toEqual(path)
    expect(shortestPath(reversed(data), query)).toEqual(path)
    expect(shortestPath(data, { source: 's', target: 'end' })).toEqual({ nodes: ['s', 'end'], relations: ['s||end'] })
    expect(shortestPath(data, { ...query, types: ['absent'] })).toBeNull()
    expect(shortestPath(data, { ...query, source: 'end', target: 's' })).toBeNull()
  })

  it('反向保留每一步的原关系 id，双向可以中途换向，入边和出边一起排序', () => {
    const index: GraphAnalysisIndex = createAnalysisIndex(data)
    expect(index.shortestPath({ source: 'end', target: 's', types: ['r'], direction: 'incoming' })).toEqual({
      nodes: ['end', 'a', 's'], relations: ['a|r|end', 'p1'],
    })
    expect(index.shortestPath({ source: 'b', target: 'a', direction: 'both', types: ['r'] })).toEqual({
      nodes: ['b', 'end', 'a'], relations: ['b|r|end', 'a|r|end'],
    })
    const parallel = graph(['a', 'b'], [{ source: 'a', target: 'b', id: 'z' }, { source: 'b', target: 'a', id: 'a' }])
    expect(shortestPath(parallel, { source: 'a', target: 'b', direction: 'both' })?.relations).toEqual(['a'])
  })

  it('同点返回零步，孤点不可达；空 id、空类型与无类型分别保留', () => {
    const g = graph(['', 'constructor', '__proto__', 'alone'], [
      { source: '', target: '__proto__', id: '', type: '' },
      { source: '__proto__', target: 'constructor' },
    ])
    const index = createAnalysisIndex(g)
    expect(index.shortestPath({ source: '', target: 'constructor' })).toEqual({
      nodes: ['', '__proto__', 'constructor'], relations: ['', '__proto__||constructor'],
    })
    expect(index.shortestPath({ source: '', target: 'constructor', types: [''] })).toBeNull()
    expect(index.shortestPath({ source: '', target: '', types: ['none'] })).toEqual({ nodes: [''], relations: [] })
    expect(index.shortestPath({ source: 'alone', target: '', direction: 'both' })).toBeNull()
    expect(index.impact({ root: '', direction: 'outgoing', types: [''] }).hits).toEqual([{ id: '__proto__', via: '', distance: 1, relation: '' }])
  })

  it('直接查询未折叠子节点及跨层关系，不把包含关系当作边', () => {
    const g = graph(['top', 'table', 'field'], [{ source: 'top', target: 'field', type: 'maps-to' }])
    g.layers.push({ id: 'tables', name: 'Tables' })
    g.nodes[1].layer = g.nodes[2].layer = 'tables'
    g.nodes[2].parent = 'table'
    const index = createAnalysisIndex(g)
    expect(index.shortestPath({ source: 'top', target: 'field' })?.nodes).toEqual(['top', 'field'])
    expect(index.shortestPath({ source: 'table', target: 'field', direction: 'both' })).toBeNull()
    expect(index.impact({ root: 'field', direction: 'incoming' }).hits.map(h => h.id)).toEqual(['top'])
  })
})

describe('有向循环组', () => {
  const g = graph(['f', 'a', 'e', 'x', 'b', 'c', 'd', 's', 'z'], [
    { source: 'x', target: 'a', type: 'r' },
    { source: 'a', target: 'a', type: 'r' },
    { source: 'a', target: 'c', type: 'r' },
    { source: 'c', target: 'a', type: 'r' },
    { source: 'a', target: 'b', type: 'r', id: 'p2' },
    { source: 'a', target: 'b', type: 'r', id: 'p1' },
    { source: 'b', target: 'a', type: 'r' },
    { source: 'b', target: 'd', type: 'r' },
    { source: 'd', target: 'e', type: 'r' },
    { source: 'e', target: 'f', type: 'r' },
    { source: 'f', target: 'd' },
    { source: 'f', target: 'z' },
    { source: 's', target: 's', id: 'loop2' },
    { source: 's', target: 's', id: 'loop1' },
  ])
  const groups: GraphCycle[] = [
    { members: ['a', 'b', 'c'], witness: { nodes: ['a', 'b', 'a'], relations: ['p1', 'b|r|a'] } },
    { members: ['d', 'e', 'f'], witness: { nodes: ['d', 'e', 'f', 'd'], relations: ['d|r|e', 'e|r|f', 'f||d'] } },
    { members: ['s'], witness: { nodes: ['s', 's'], relations: ['loop1'] } },
  ]

  it('同一强连通分量只列一次，排除单向上下游，保留自环和独立环', () => {
    expect(findCycles(g)).toEqual(groups)
    expect(findCycles(reversed(g))).toEqual(groups)
    expect(findCycles(graph([], []))).toEqual([])
    expect(findCycles(graph(['a', 'b'], [{ source: 'a', target: 'b' }]))).toEqual([])
  })

  it('类型过滤同时约束成员和闭合路径，重复查询互不污染', () => {
    const index = createAnalysisIndex(g)
    const options: CycleOptions = { types: ['r', 'r'] }
    const result = index.cycles(options)
    expect(result).toEqual(groups.slice(0, 1))
    result[0].members.length = 0
    result[0].witness.relations.reverse()
    expect(index.cycles({ types: ['other'] })).toEqual([])
    expect(index.cycles()).toEqual(groups)
  })
})

describe('索引复用与校验', () => {
  it('显式给类型时与 traceImpact 一致，限额恰好等于命中数时不误报截断', () => {
    const index = createAnalysisIndex(data)
    for (const direction of ['incoming', 'outgoing'] as const) {
      for (const types of [['r'], ['r', 'back'], ['none']]) {
        for (const limits of [{}, { maxHops: 0 }, { maxResults: 0 }, { maxHops: 1 }, { maxResults: 3 }, { maxHops: 2, maxResults: 1 }]) {
          const q: ImpactQuery = { root: 's', direction, types, ...limits }
          expect(index.impact(q)).toEqual(traceImpact(data, q))
        }
      }
    }
    const all: AnalysisImpactQuery = { root: 's', direction: 'outgoing', maxHops: 1, maxResults: 3 }
    const result = index.impact(all)
    expect(result.hits.map(h => h.id)).toEqual(['a', 'b', 'end'])
    expect(result.truncated).toBe(false)
    expect(index.impact({ ...all, maxResults: 2 }).truncated).toBe(true)
    expect(index.impact({ ...all, root: 'alone', maxResults: 0 }).truncated).toBe(false)
  })

  it('保留首个隐式重号的解释，只读取建索引时的关系与节点', () => {
    const g = graph(['a', 'b', 's'], [{ source: 's', target: 'b', id: 'a||b', type: 'r' }, { source: 'a', target: 'b' }])
    const snapshot = structuredClone(g)
    const index = createAnalysisIndex(g)
    expect(g).toEqual(snapshot)
    g.nodes.length = 0
    g.relations[0].source = 'a'
    const p = index.shortestPath({ source: 's', target: 'b' })!
    p.nodes.reverse()
    p.relations.length = 0
    expect(index.shortestPath({ source: 'a', target: 'b' })).toBeNull()
    expect(index.shortestPath({ source: 's', target: 'b' })).toEqual({ nodes: ['s', 'b'], relations: ['a||b'] })
    const typed: ImpactQuery = { root: 's', direction: 'outgoing', types: ['r'] }
    expect(index.impact(typed)).toEqual(traceImpact(snapshot, typed))
  })

  it('拒绝坏图、非法查询、未知节点和越界限额，失败后仍可查询', () => {
    for (const g of [null, {}, { ...data, version: 1 }, { ...data, nodes: [] }, { ...data, nodes: [...data.nodes, data.nodes[0]] },
      { ...data, relations: [data.relations[0], data.relations[0]] }, { ...data, relations: [{ source: 1, target: 'a' }] }]) {
      expect(() => createAnalysisIndex(g as StrataData)).toThrow(TypeError)
    }
    const index = createAnalysisIndex(data)
    for (const bad of [null, [], {}, { source: 's', target: 1 }, { ...query, direction: 'side' }, { ...query, direction: null }]) {
      expect(() => index.shortestPath(bad as ShortestPathQuery)).toThrow(TypeError)
    }
    for (const types of [[], null, new Array(1), ['r', 1], 'r']) {
      expect(() => index.shortestPath({ ...query, types: types as string[] })).toThrow(TypeError)
      expect(() => index.cycles({ types: types as string[] })).toThrow(TypeError)
      expect(() => index.impact({ root: 's', direction: 'incoming', types: types as string[] })).toThrow(TypeError)
    }
    for (const options of [null, 4, 'r', []]) expect(() => index.cycles(options as CycleOptions)).toThrow(TypeError)
    for (const limit of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => index.impact({ root: 's', direction: 'outgoing', maxHops: limit })).toThrow(RangeError)
      expect(() => index.impact({ root: 's', direction: 'outgoing', maxResults: limit })).toThrow(RangeError)
    }
    expect(() => index.impact({ root: 's', direction: 'both' } as never)).toThrow(TypeError)
    expect(() => index.impact({ root: 'unknown', direction: 'incoming' })).toThrow(RangeError)
    expect(() => index.shortestPath({ ...query, target: 'unknown' })).toThrow(RangeError)
    expect(() => index.shortestPath({ ...query, source: 'unknown' })).toThrow(RangeError)
    expect(index.shortestPath(query)).toEqual(shortestPath(data, query))
  })
})

describe('分析规模与独立核对', () => {
  it('两万点深链和闭环都无需递归', () => {
    const n = 20000
    const ids = Array.from({ length: n }, (_, i) => String(i))
    const g = graph(ids, ids.slice(1).map((target, i) => ({ source: ids[i], target })))
    const index = createAnalysisIndex(g)
    expect(index.cycles()).toEqual([])
    expect(index.shortestPath({ source: '0', target: ids[n-1] })!.relations).toHaveLength(n - 1)
    expect(index.impact({ root: ids[n-1], direction: 'incoming' }).hits.at(-1)?.distance).toBe(n - 1)
    g.relations.push({ source: ids[n-1], target: '0' })
    const [loop] = findCycles(g)
    expect(loop.members).toHaveLength(n)
    expect(loop.witness.nodes).toEqual([...ids, '0'])
    expect(loop.witness.relations).toHaveLength(n)
  })

  it('两千个单向串接的环各给一条局部证据', () => {
    const ids = Array.from({ length: 4000 }, (_, i) => String(i))
    const edges = ids.slice(1).map((target, i) => ({ source: ids[i], target }))
    for (let i = 1; i < ids.length; i += 2) edges.push({ source: ids[i], target: ids[i-1] })
    const result = findCycles(graph(ids, edges))
    expect(result).toHaveLength(2000)
    expect(result.every(c => c.members.length === 2 && c.witness.relations.length === 2)).toBe(true)
  })

  it('随机小图的跳数和分量与独立的全点对距离矩阵一致，每一步都能查到原始有向边', () => {
    let seed = 45
    const random = (n: number) => (seed = seed * 16807 % 2147483647) % n
    const ids = ['0', '1', '2', '3', '4', '5', '6', '7']
    const n = ids.length
    for (let round = 0; round < 16; round++) {
      const relations = Array.from({ length: 26 }, (_, i) => ({
        source: ids[random(n)], target: ids[random(n)], id: 'e' + i, type: [undefined, 'a', 'b'][random(3)],
      }))
      const g = graph(ids, relations)
      const types = round % 2 ? ['a'] : undefined
      const active = relations.filter(e => !types || e.type === 'a')
      const edges = new Map(active.map(e => [relationId(e), e]))
      const d = ids.map((_, i) => ids.map((_, j) => i === j ? 0 : Infinity))
      for (const { source, target } of active) if (source !== target) d[+source][+target] = 1
      for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j])
      }
      const verify = ({ nodes, relations }: GraphPath) => {
        expect(relations.length).toBe(nodes.length - 1)
        expect(relations.every((id, i) => edges.get(id)?.source === nodes[i] && edges.get(id)?.target === nodes[i+1])).toBe(true)
      }
      const index = createAnalysisIndex(g)
      for (const source of ids) for (const target of ids) {
        const path = index.shortestPath({ source, target, types })
        expect(path?.relations.length ?? Infinity).toBe(d[+source][+target])
        if (path) verify(path)
      }
      const components = ids.map(i => ids.filter(j => d[+i][+j] < Infinity && d[+j][+i] < Infinity))
        .filter((group, i) => group[0] === ids[i] && (group.length > 1 || active.some(e => e.source === ids[i] && e.target === ids[i])))
      const cycles = index.cycles({ types })
      expect(cycles.map(c => c.members)).toEqual(components)
      expect(cycles).toEqual(findCycles(reversed(g), { types }))
      for (const { members, witness } of cycles) {
        expect(witness.nodes[0]).toBe(members[0])
        expect(witness.nodes.at(-1)).toBe(members[0])
        expect(witness.relations.length).toBeGreaterThan(0)
        verify(witness)
      }
    }
  })
})
