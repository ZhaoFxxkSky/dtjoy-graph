import { describe, expect, it } from 'vitest'
import { layoutStrata } from '../packages/core/src/layout'
import { layoutFromJSON, layoutToJSON } from '../packages/core/src/layout-io'
import type { HierarchyOrientation, Resolved, ResolvedEdge } from '../packages/core/src/types'

const E = (source: string, target: string): ResolvedEdge => ({ id: `${source}→${target}`, source, target })
const spec = (orientation: HierarchyOrientation) => ({ scope: 'global', algorithm: 'hierarchy', arrangement: 'flat', alignment: 'none', hierarchy: { orientation } }) as const

function dag(): Resolved {
  return {
    groups: [],
    layers: [{ id: 'g', name: '依赖', nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id, label: id })), edges: [E('a', 'b'), E('a', 'c'), E('b', 'd'), E('c', 'd')] }],
    links: [],
  }
}

describe('有向层次布局', () => {
  it('LR 让上游在左、下游在右；TB 让上游在上、下游在下', () => {
    const lr = layoutStrata(dag(), { spec: spec('left-right') })
    expect(lr.nodes.get('a')!.x).toBeLessThan(lr.nodes.get('b')!.x)
    expect(lr.nodes.get('a')!.x).toBeLessThan(lr.nodes.get('c')!.x)
    expect(lr.nodes.get('b')!.x).toBeLessThan(lr.nodes.get('d')!.x)
    expect(lr.nodes.get('c')!.x).toBeLessThan(lr.nodes.get('d')!.x)
    const tb = layoutStrata(dag(), { spec: spec('top-bottom') })
    expect(tb.nodes.get('a')!.z).toBeLessThan(tb.nodes.get('b')!.z)
    expect(tb.nodes.get('a')!.z).toBeLessThan(tb.nodes.get('c')!.z)
    expect(tb.nodes.get('b')!.z).toBeLessThan(tb.nodes.get('d')!.z)
    expect(tb.nodes.get('c')!.z).toBeLessThan(tb.nodes.get('d')!.z)
    expect(lr.flat).toBe(true)
    expect(lr.frames?.every((f) => f.shape === 'rect')).toBe(true)
  })

  it('循环依赖确定性打破并记录真实关系 id，JSON 保留', () => {
    const cyclic: Resolved = {
      groups: [],
      layers: [{ id: 'g', name: '循环', nodes: ['a', 'b'].map((id) => ({ id, label: id })), edges: [E('a', 'b'), E('b', 'a')] }],
      links: [],
    }
    const a = layoutStrata(cyclic, { spec: spec('left-right') })
    const b = layoutStrata(cyclic, { spec: spec('left-right') })
    expect(a).toEqual(b)
    expect(a.hierarchy?.reversed).toHaveLength(1)
    expect(a.hierarchy?.reversed[0]).toBe('b→a')
    expect(a.nodes.get('a')!.x).not.toBe(a.nodes.get('b')!.x)
    const back = layoutFromJSON(JSON.parse(JSON.stringify(layoutToJSON(a))))
    expect(back.hierarchy).toEqual(a.hierarchy)
  })

  it('并排编排沿用真实层偏移', () => {
    const lay = layoutStrata(dag(), {
      spec: { scope: 'layers', algorithm: 'hierarchy', arrangement: 'side-by-side', alignment: 'none', hierarchy: { orientation: 'left-right' } },
    })
    expect(lay.flat).toBeUndefined()
    expect(lay.frames?.every((f) => f.offset && Number.isFinite(f.offset.x))).toBe(true)
  })

  it('同层兄弟不重叠，结果确定', () => {
    const nodes = [{ id: 'root', label: 'root' }]
    const edges: ResolvedEdge[] = []
    for (let i = 0; i < 20; i++) {
      nodes.push({ id: `n${i}`, label: `n${i}` })
      edges.push(E('root', `n${i}`))
    }
    const lay = layoutStrata({ groups: [], layers: [{ id: 'g', name: '图', nodes, edges }], links: [] }, { spec: spec('left-right') })
    const points = [...lay.nodes.values()]
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        expect(Math.hypot(points[i].x - points[j].x, points[i].z - points[j].z)).toBeGreaterThanOrEqual(points[i].r + points[j].r)
      }
    }
  })
})
