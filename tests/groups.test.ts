import { describe, expect, it } from 'vitest'
import { layoutStrata } from '../packages/core/src/layout'
import { layoutFromJSON, layoutToJSON } from '../packages/core/src/layout-io'
import type { Resolved, ResolvedEdge, ResolvedLink } from '../packages/core/src/types'

const E = (source: string, target: string): ResolvedEdge => ({ id: `${source}|${target}`, source, target })
const K = (source: string, target: string): ResolvedLink => ({ id: `${source}|${target}`, source, target })
function data(): Resolved {
  return {
    groups: [{ id: 'a', name: 'A', color: '#58c6ff' }, { id: 'b', name: 'B', color: '#46d8a8' }],
    layers: [
      { id: 'one', name: '一', nodes: ['a1', 'a2', 'b1', 'b2'].map((id) => ({ id, label: id, group: id[0] })), edges: [E('a1', 'a2'), E('b1', 'b2')] },
      { id: 'two', name: '二', nodes: ['c1', 'c2', 'd1', 'd2'].map((id, i) => ({ id, label: id, group: i < 2 ? 'a' : 'b' })), edges: [E('c1', 'c2'), E('d1', 'd2')] },
    ],
    links: [K('a1', 'c1'), K('b1', 'd1')],
  }
}

describe('分组独立布局', () => {
  for (const arrangement of ['side-by-side', 'stack', 'flat'] as const) {
    it(`支持 ${arrangement} 分组组合，并保留局部边界和偏移`, () => {
      const lay = layoutStrata(data(), { spec: { scope: 'groups', algorithm: 'grid', arrangement, alignment: 'none' } })
      expect(lay.groupFrames).toHaveLength(4)
      for (const frame of lay.groupFrames!) {
        for (const node of lay.nodes.values()) {
          if (node.layer !== frame.layer) continue
          const prefix = frame.layer === 0 ? (frame.group === 'a' ? 'a' : 'b') : (frame.group === 'a' ? 'c' : 'd')
          const inGroup = node.id.startsWith(prefix)
          if (!inGroup) continue
          expect(node.x).toBeGreaterThanOrEqual(frame.bounds.minX + frame.offset.x)
          expect(node.x).toBeLessThanOrEqual(frame.bounds.maxX + frame.offset.x)
          expect(node.z).toBeGreaterThanOrEqual(frame.bounds.minZ + frame.offset.z)
          expect(node.z).toBeLessThanOrEqual(frame.bounds.maxZ + frame.offset.z)
        }
      }
      const back = layoutFromJSON(JSON.parse(JSON.stringify(layoutToJSON(lay))))
      expect(back.groupFrames).toEqual(lay.groupFrames)
      expect([...lay.linkClass.values()]).toEqual(['primary', 'primary'])
    })
  }

  it('parent 分组形成多级容器，父边界包含子组并保留层级关系', () => {
    const d = data()
    d.groups = [
      { id: 'root', name: 'Root', color: '#ffffff' },
      { id: 'a', name: 'A', color: '#58c6ff', parent: 'root' },
      { id: 'b', name: 'B', color: '#46d8a8', parent: 'root' },
    ]
    const lay = layoutStrata(d, { spec: { scope: 'groups', algorithm: 'grid', arrangement: 'side-by-side', alignment: 'none' } })
    expect(lay.groupFrames?.filter((f) => f.group === 'root')).toHaveLength(2)
    for (let layer = 0; layer < 2; layer++) {
      const root = lay.groupFrames!.find((f) => f.group === 'root' && f.layer === layer)!
      const children = lay.groupFrames!.filter((f) => f.parent === 'root' && f.layer === layer)
      expect(children).toHaveLength(2)
      for (const child of children) {
        expect(child.parent).toBe('root')
        expect(root.bounds.minX).toBeLessThanOrEqual(child.bounds.minX + child.offset.x)
        expect(root.bounds.maxX).toBeGreaterThanOrEqual(child.bounds.maxX + child.offset.x)
        expect(root.bounds.minZ).toBeLessThanOrEqual(child.bounds.minZ + child.offset.z)
        expect(root.bounds.maxZ).toBeGreaterThanOrEqual(child.bounds.maxZ + child.offset.z)
      }
    }
    const back = layoutFromJSON(JSON.parse(JSON.stringify(layoutToJSON(lay))))
    expect(back.groupFrames).toEqual(lay.groupFrames)
  })

  it('跨组关系参与排序：连接更紧密的分组优先进入布局顺序', () => {
    const d = data()
    d.groups.push({ id: 'c', name: 'C', color: '#a590ff' })
    d.layers[0]!.nodes.push({ id: 'c0', label: 'c0', group: 'c' })
    d.layers[0]!.edges!.push(E('b1', 'c0'), E('a1', 'b1'))
    const lay = layoutStrata(d, { spec: { scope: 'groups', algorithm: 'grid', arrangement: 'side-by-side', alignment: 'none' } })
    const ids = lay.groupFrames!.filter((f) => f.layer === 0).map((f) => f.group)
    expect(ids[0]!).toBe('b')
    expect(new Set(ids)).toEqual(new Set(['a', 'b', 'c']))
  })
})
