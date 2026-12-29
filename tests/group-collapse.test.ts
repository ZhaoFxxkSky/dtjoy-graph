import { describe, expect, it } from 'vitest'
import { collapseGroups, groupNodeId } from '../packages/layout/src/strata/group-collapse'
import type { Resolved, ResolvedEdge, ResolvedLink } from '../packages/core/src/types'

const E = (source: string, target: string, weight = 1): ResolvedEdge => ({ id: `${source}|${target}`, source, target, type: 'depends', weight })
const K = (source: string, target: string, weight = 1): ResolvedLink => ({ id: `${source}|${target}`, source, target, type: 'maps-to', weight })

function data(): Resolved {
  return {
    groups: [
      { id: 'root', name: 'Root', color: '#fff' },
      { id: 'a', name: 'A', color: '#58c6ff', parent: 'root' },
      { id: 'b', name: 'B', color: '#46d8a8', parent: 'root' },
      { id: 'other', name: 'Other', color: '#a590ff' },
    ],
    layers: [
      {
        id: 'one',
        name: '一',
        nodes: [{ id: 'a1', label: 'a1', group: 'a' }, { id: 'b1', label: 'b1', group: 'b' }, { id: 'other', label: 'other', group: 'other' }],
        edges: [E('a1', 'b1'), E('b1', 'other', 2)],
      },
      {
        id: 'two',
        name: '二',
        nodes: [{ id: 'c1', label: 'c1', group: 'a' }, { id: 'd1', label: 'd1', group: 'other' }],
        edges: [],
      },
    ],
    links: [K('a1', 'c1'), K('b1', 'd1', 3)],
  }
}

describe('分组收起', () => {
  it('父组在每层各聚合成一个节点，层内和跨层关系分别合并', () => {
    const source = data()
    const before = structuredClone(source)
    const out = collapseGroups(source, new Set(['root']))
    const nodes = out.layers.flatMap((l) => l.nodes)
    const one = groupNodeId('one', 'root')
    const two = groupNodeId('two', 'root')

    expect(nodes.map((n) => n.id)).toEqual(expect.arrayContaining([one, two, 'other', 'd1']))
    expect(nodes.some((n) => ['a1', 'b1', 'c1'].includes(n.id))).toBe(false)
    expect(new Set(nodes.map((n) => n.id)).size).toBe(nodes.length)
    expect(out.layers[0].edges).toHaveLength(1)
    expect(out.layers[0].edges![0]).toMatchObject({ source: one, target: 'other', weight: 2 })
    expect(out.links).toHaveLength(2)
    expect(out.links.some((l) => l.source === one && l.target === two)).toBe(true)
    expect(out.links.some((l) => l.source === one && l.target === 'd1' && l.weight === 3)).toBe(true)
    expect(out.links.every((l) => !['a1', 'b1', 'c1'].includes(l.source) && !['a1', 'b1', 'c1'].includes(l.target))).toBe(true)
    expect(out.folded).toMatchObject({ a1: one, b1: one, c1: two })
    expect(source).toEqual(before)
  })

  it('同时收起父子组只显示最外层；单独收起子组不影响兄弟组', () => {
    const both = collapseGroups(data(), new Set(['a', 'root']))
    const nodes = both.layers.flatMap((l) => l.nodes)
    expect(nodes.some((n) => n.id === groupNodeId('one', 'root'))).toBe(true)
    expect(nodes.some((n) => n.id === groupNodeId('one', 'a'))).toBe(false)

    const child = collapseGroups(data(), new Set(['a']))
    const one = groupNodeId('one', 'a')
    const two = groupNodeId('two', 'a')
    expect(child.layers[0].nodes.map((n) => n.id)).toEqual(expect.arrayContaining([one, 'b1', 'other']))
    expect(child.layers[1].nodes.map((n) => n.id)).toEqual(expect.arrayContaining([two, 'd1']))
    expect(child.layers[0].nodes.some((n) => n.id === 'a1')).toBe(false)
    expect(child.layers[0].nodes.some((n) => n.id === 'b1')).toBe(true)
    expect(child.links.some((l) => l.source === one && l.target === two)).toBe(true)
  })

  it('原始短 id 可用，重复聚合幂等且不重复累计权重', () => {
    const out = collapseGroups(data(), new Set(['root']))
    const again = collapseGroups(out, new Set(['root']))
    expect(again).toBe(out)
    expect(again.links).toEqual(out.links)
    expect(again.layers[0].edges).toEqual(out.layers[0].edges)
    expect(out.links.reduce((sum, l) => sum + (l.weight ?? 1), 0)).toBe(4)
  })

  it('节点包含树也随分组收起，原有 folded 指向聚合节点', () => {
    const source = data()
    source.layers[0].nodes.push({ id: 'a1.child', label: 'child', parent: 'a1' })
    source.folded = { hidden: 'a1' }
    const out = collapseGroups(source, new Set(['root']))
    const one = groupNodeId('one', 'root')
    expect(out.layers[0].nodes.some((n) => n.id === 'a1.child')).toBe(false)
    expect(out.folded).toMatchObject({ 'a1.child': one, hidden: one })
    const aggregate = out.layers[0].nodes.find((n) => n.id === one)
    expect(aggregate?.folds).toEqual(expect.arrayContaining(['a1', 'a1.child']))
  })

  it('按非布局分组维度收起时，也按 nodes.groups 的成员关系聚合', () => {
    const source = data()
    source.groups = [
      { id: 'domain/a', grouping: 'domain', name: 'A', color: '#fff' },
      { id: 'domain/b', grouping: 'domain', name: 'B', color: '#fff' },
      { id: 'database/x', grouping: 'database', name: 'X', color: '#fff' },
    ]
    source.layers[0].grouping = 'domain'
    source.layers[0].nodes = [
      { id: 'a1', label: 'a1', group: 'domain/a', groups: { domain: 'domain/a', database: 'database/x' } },
      { id: 'b1', label: 'b1', group: 'domain/b', groups: { domain: 'domain/b' } },
    ]
    source.layers[0].edges = []
    source.layers = [source.layers[0]]
    source.links = []
    const out = collapseGroups(source, new Set(['database/x']))
    expect(out.layers[0].nodes.map((n) => n.id)).toEqual(expect.arrayContaining([groupNodeId('one', 'database/x'), 'b1']))
    expect(out.layers[0].nodes.some((n) => n.id === 'a1')).toBe(false)
    expect(out.layers[0].nodes.find((n) => n.id === groupNodeId('one', 'database/x'))?.groups).toEqual({ database: 'database/x' })
  })
})
