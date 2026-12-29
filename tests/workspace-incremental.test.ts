import { describe, expect, it } from 'vitest'
import type { StrataData } from '@dtjoy-graph/model'
import { layoutWorkspace } from '@dtjoy-graph/layout/workspace'
import { incrementalWorkspaceLayout as plan } from '../packages/core/src/bindings/workspace-incremental'
import { containerOutlines, movingNodes, restoreHidden } from '../packages/core/src/bindings/workspace-subtree'
import { foldWorkspace } from '@dtjoy-graph/algorithm'

function graph(...ids: string[]): StrataData {
  return {
    version: 2, layers: [{ id: 'app', name: 'App' }],
    nodes: ids.map(id => ({ id, label: id, layer: 'app' })),
    relations: ids.includes('a') ? ids.filter(id => id !== 'a').map(target => ({ source: 'a', target })) : [],
  }
}

describe('incremental workspace placement', () => {
  it('places nested parents near their children, avoiding occupied space and honoring seeds', () => {
    const data = graph('outer', 'inner', 'a', 'b', 'block')
    for (const node of data.nodes) {
      if (node.id === 'outer' || node.id === 'inner') node.type = 'container'
      if (node.id === 'inner') node.parent = 'outer'
      if (['a','b'].includes(node.id)) node.parent = 'inner'
    }
    const saved = new Map([['a', { x: 200, y: 0 }], ['b', { x: 200, y: 120 }], ['block', { x: 200, y: -120 }]])
    const { positions } = plan(data, undefined, saved, undefined, 0, true)
    expect(positions.get('inner')).toEqual({ x: 200, y: 240 })
    expect(positions.get('outer')).toEqual({ x: 200, y: 360 })
    for (const [id, p] of saved) expect(positions.get(id)).toEqual(p)
    const boxes = new Map([...positions].map(([id, point]) => [id, { ...point, w: 140, h: 60 }]))
    const [outer, inner] = containerOutlines(data, boxes)
    expect(outer.id).toBe('outer')
    expect(outer.attrs.x).toBeLessThan(inner.attrs.x)
    expect(outer.attrs.y).toBeLessThan(inner.attrs.y)
    expect(outer.attrs.y).toBeGreaterThan(-90)
    saved.set('inner', { x: -320, y: 80 })
    expect(plan(data, undefined, saved, undefined, 0, true).positions.get('inner')).toEqual(saved.get('inner'))
  })

  it('never moves a locked branch implicitly, even when hidden behind another parent', () => {
    const data = graph('a', 'b', 'c', 'd')
    data.nodes[1].parent = 'a'
    data.nodes[2].parent = 'b'
    data.nodes[3].parent = 'a'
    const before = layoutWorkspace(data)
    const locked = new Set(['b'])
    expect(movingNodes(data, ['a'], locked)).toEqual(['a'])
    expect(movingNodes(data, ['a'], locked, true)).toEqual(['a', 'd'])
    const fold = foldWorkspace(data, ['a','b'])
    const point = before.get('a')!
    const next = restoreHidden(new Map([['a', { x: point.x + 36, y: point.y }]]), before, fold, { data, locks: ['b'] })
    expect(next.get('c')).toEqual(before.get('c'))
    expect(next.get('d')!.x).toBe(before.get('d')!.x + 36)
  })

  it('keeps committed centers across expansions, reordering and collapse without freezing removed ids', () => {
    const base = plan(graph('a', 'b'), undefined, undefined, undefined, 0)
    const more = plan(graph('c', 'a', 'b', 'd'), {}, undefined, base, 0)
    expect(base.retained).toBe(false)
    expect(more.retained).toBe(true)
    for (const [id, point] of base.positions) expect(more.positions.get(id)).toEqual(point)
    const points = [...more.positions.values()]
    for (const [i, p] of points.entries()) for (const q of points.slice(i + 1)) {
      expect(Math.abs(p.x - q.x) >= 166 || Math.abs(p.y - q.y) >= 86).toBe(true)
    }
    const less = plan(graph('d', 'a'), undefined, undefined, more, 0)
    expect([...less.positions.keys()]).toEqual(['d', 'a'])
    expect(less.positions.get('d')).toEqual(more.positions.get('d'))
    expect(base.positions.size).toBe(2)
    expect(plan(graph('x'), undefined, undefined, less, 0).retained).toBe(false)
  })

  it('prioritizes edits and explicit seeds, releasing each when cleared', () => {
    const data = graph('a', 'b')
    const seed = { x: 456, y: 789 }, edit = { x: -560, y: 840 }
    const layout = { previous: new Map([['b', seed]]) }
    const original = plan(data, undefined, undefined, undefined, 0)
    const saved = new Map([['a', { x: NaN, y: 0 }], ['b', edit]])
    const moved = plan(data, layout, saved, original, 0)
    expect(moved.positions.get('b')).toEqual(edit)
    expect(moved.positions.get('a')).toEqual(original.positions.get('a'))
    const seeded = plan(data, layout, undefined, moved, 0)
    expect(seeded.positions.get('b')).toEqual(seed)
    expect(plan(data, undefined, undefined, seeded, 0).positions).toEqual(original.positions)
    expect(saved.get('b')).toEqual(edit)
    expect(layout.previous.get('b')).toEqual(seed)
  })

  it('discards history after a layout change or explicit relayout', () => {
    const data = graph('a', 'b', 'c')
    const base = plan(graph('a', 'b'), undefined, undefined, undefined, 0)
    const next = plan(data, { direction: 'TB' }, undefined, base, 0)
    expect(next.retained).toBe(false)
    expect(next.positions).toEqual(layoutWorkspace(data, { direction: 'TB' }))
    const reset = plan(data, {}, undefined, base, 1)
    expect(reset.retained).toBe(false)
    expect(reset.positions).toEqual(layoutWorkspace(data))
  })
})
