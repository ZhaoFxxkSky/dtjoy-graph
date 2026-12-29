import { describe, expect, it } from 'vitest'
import { layoutStrata } from '../packages/layout/src/strata/strata'
import { buildModel } from '../packages/core/src/model'
import type { Resolved } from '../packages/core/src/types'

function parallel(): Resolved {
  return {
    groups: [],
    layers: [{
      id: 'main',
      name: 'Main',
      nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id, label: id })),
      edges: ['ab', 'ab', 'ba', 'ba', 'ca', 'ca', 'aa'].map(([source, target], i) => ({ id: String(i), source, target })),
    }],
    links: [],
  }
}

describe('buildModel 索引', () => {
  it('平行边保序、自环略过；同向取最后一条，只有反向时取第一条', () => {
    const data = parallel()
    const m = buildModel(data, layoutStrata(data, { mode: 'grid' }))
    expect(m.edgeId).toEqual(['0', '1', '2', '3', '4', '5'])
    expect(m.adj).toEqual([[1, 1, 1, 1, 2, 2], [0, 0, 0, 0], [0, 0], []])
    expect(m.incident).toEqual([[0, 1, 2, 3, 4, 5], [0, 1, 2, 3], [4, 5], []])
    expect([...m.edgeAt]).toEqual([['0,1', 1], ['1,0', 3], ['2,0', 5], ['0,2', 4]])
    expect(m.edgeAt).toBe(m.edgeAt)
    expect(m.incident).toBe(m.incident)
  })

  it('索引来自本次构建的端点快照，重建、渲染边改写、插件赋值互不影响', () => {
    const data = parallel()
    const layout = layoutStrata(data, { mode: 'grid' })
    const first = buildModel(data, layout)
    first.base.edges[0].s = 3
    first.base.edges.length = 1
    first.base.nodes.pop()
    data.layers[0].edges = [{ id: 'new', source: 'd', target: 'a' }]
    const second = buildModel(data, layout)
    expect(first.incident).toHaveLength(4)
    expect(first.incident[0]).toEqual([0, 1, 2, 3, 4, 5])
    expect(first.edgeAt.has('3,1')).toBe(false)
    expect(first.edgeAt.get('2,0')).toBe(5)
    expect([...second.edgeAt]).toEqual([['3,0', 0], ['0,3', 0]])
    expect(second.incident).toEqual([[0], [], [], [0]])
    first.incident = []
    first.edgeAt = new Map()
    expect(first.incident).toEqual([])
    expect(first.edgeAt.size).toBe(0)
    expect(second.edgeAt.size).toBe(2)
  })
})

describe('buildModel 盘面', () => {
  it.each([true, false])('共享盘面 %s，跨层映射子节点着色、缺位节点和空层', (flat) => {
    const data: Resolved = {
      groups: [
        { id: 'dom/a', grouping: 'dom', name: 'A', color: '#ffffff' },
        { id: 'db/b', grouping: 'db', name: 'B', color: '#00ffff' },
      ],
      layers: [
        { id: 'top', name: 'Top', grouping: 'dom', nodes: [
          { id: 'a', label: 'A', group: 'dom/a', groups: { db: 'db/b' } },
          { id: 'skip', label: 'Skip' },
        ] },
        { id: 'empty', name: 'Empty', nodes: [] },
        { id: 'bottom', name: 'Bottom', nodes: [
          { id: 'table', label: 'Table' },
          { id: 'field', label: 'Field', parent: 'table' },
        ] },
      ],
      links: [{ id: 'mapped', source: 'a', target: 'field' }, { id: 'absent', source: 'skip', target: 'field' }],
    }
    const layout = layoutStrata(data, { mode: 'grid', anchor: 'top' })
    layout.flat = flat
    layout.nodes.delete('skip')
    layout.nodes.get('a')!.blocks = [1, 2]
    layout.linkClass.set('mapped', 'inner')
    const before = structuredClone({ data, layout })
    const m = buildModel(data, layout, undefined, { top: 'db' })
    const { plates, territories, greyNames } = m.renderer.plates
    expect(territories).toEqual([0])
    expect(greyNames).toBe(true)
    expect(plates.map((p) => p.count)).toEqual(flat ? [3] : [2, 0, 1])
    expect(plates.map((p) => p.nodes.length)).toEqual(flat ? [3] : [1, 0, 2])
    expect(plates.flatMap((p) => p.nodes.map((n) => n.group))).toEqual([1, -1, 1])
    expect(m.blocksOf).toEqual([[1, 2], [], []])
    expect(m.base.nodes.map((n) => n.id)).toEqual(['a', 'table', 'field'])
    expect(m.edgeId).toEqual(['', 'mapped'])
    expect(m.edgeClass).toEqual([null, 'inner'])
    expect(m.incident).toEqual([[1], [0], [0, 1]])
    expect(m.edgeAt.get('2,0')).toBe(1)
    expect({ data, layout }).toEqual(before)
  })
})
