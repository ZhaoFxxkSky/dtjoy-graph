import { describe, expect, it } from 'vitest'
import { bindGraphEditor } from '@dtjoy-graph/editor'
import { graphContainerPlugin } from '@dtjoy-graph/editor/containers'
import { createGraphInstance } from '@dtjoy-graph/interaction'
import { createGraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import { layoutWorkspaceContainer as arrange, type StrataData, type WorkspaceBox } from '@dtjoy-graph/layout/workspace'
import { beginContainerDrag } from '../packages/core/src/bindings/workspace-container'
import { bindGraphState } from '../packages/core/src/bindings/graph/state'

function sample() {
  const data: StrataData = {
    version: 2, layers: [{ id: 'app', name: 'App' }, { id: 'db', name: 'DB' }],
    nodes: [
      { id: 'a', layer: 'app', label: 'A', parent: 'child' },
      { id: 'child', layer: 'app', label: 'Inner', type: 'container', parent: 'outer' },
      { id: 'b', layer: 'app', label: 'B', parent: 'outer' },
      { id: 'outer', layer: 'app', label: 'Outer', type: 'container' },
      { id: 'other', layer: 'app', label: 'Other' },
      { id: 'db', layer: 'db', label: 'DB' },
    ], relations: [{ source: 'a', target: 'db' }],
  }
  const boxes = new Map<string, WorkspaceBox>([
    ['outer', { x: 0, y: 0, w: 60, h: 40 }],
    ['child', { x: 100, y: 160, w: 60, h: 40 }],
    ['a', { x: 120, y: 230, w: 80, h: 50 }],
    ['b', { x: 300, y: 300, w: 60, h: 40 }],
    ['other', { x: 0, y: 70, w: 60, h: 40 }],
    ['db', { x: -240, y: 0, w: 60, h: 40 }],
  ])
  return { data, boxes }
}

describe('container layout', () => {
  it('arranges rigid subtrees in source order and clears unrelated cards without changing inputs', () => {
    const { data, boxes } = sample()
    const plan = arrange(data, boxes, 'outer', { columns: 2, gap: 10 })
    const { positions: p } = plan
    expect(plan.movedIds).toEqual(['a', 'child', 'b'])
    expect(p.get('child')).toEqual({ x: -50, y: 120 })
    expect(p.get('a')).toEqual({ x: -30, y: 190 })
    expect(p.get('b')).toEqual({ x: 50, y: 120 })
    expect(p.get('outer')).toEqual({ x: 0, y: 0 })
    expect(p.get('other')).toEqual({ x: 0, y: 70 })
    expect(p.size).toBe(data.nodes.length)
    expect({ data, boxes }).toEqual(sample())
    for (const [id, box] of boxes) Object.assign(box, p.get(id))
    expect(arrange(data, boxes, 'outer', { gap: 10 }).movedIds).toEqual([])
  })

  it('pins a subtree when any descendant is locked and handles empty or fully pinned containers', () => {
    const { data, boxes } = sample()
    const plan = arrange(data, boxes, 'outer', { lockedIds: ['a'] })
    expect(plan.movedIds).toEqual(['b'])
    expect(plan.positions.get('child')).toEqual({ x: 100, y: 160 })
    expect(arrange(data, boxes, 'outer', { lockedIds: ['a', 'b'] }).movedIds).toEqual([])
    data.nodes[0].parent = undefined
    expect(arrange(data, boxes, 'child').movedIds).toEqual([])
  })

  it('wraps rows and jumps over successive obstacles', () => {
    const { data, boxes } = sample()
    boxes.get('db')!.x = 0
    boxes.get('db')!.y = 148
    const p = arrange(data, boxes, 'outer', { columns: 1, gap: 10 }).positions
    expect(p.get('child')!.y).toBe(198)
    expect(p.get('b')!.y).toBe(323)
  })

  it('rejects invalid graphs, boxes, parameters and out-of-range destinations before changing inputs', () => {
    const { data, boxes } = sample()
    for (const options of [{ columns: 0 }, { columns: 2.5 }, { gap: -1 }, { gap: NaN }, { gap: 100_001 }]) {
      expect(() => arrange(data, boxes, 'outer', options)).toThrow(RangeError)
    }
    expect(() => arrange(data, boxes, 'other')).toThrow(RangeError)
    expect(() => arrange(data, new Map(), 'outer')).toThrow(RangeError)
    expect({ data, boxes }).toEqual(sample())
    data.nodes[3].parent = 'child'
    expect(() => arrange(data, boxes, 'outer')).toThrow(TypeError)
  })
})

function dragSession() {
  const { data, boxes } = sample()
  const instance = createGraphInstance(data)
  const host = createGraphPluginHost(instance)
  const editor = bindGraphEditor(instance)
  const containers = host.use(graphContainerPlugin(editor))
  const source = instance.getSnapshot().data
  const points = new Map([...boxes].map(([key, { x, y }]) => [key, { x, y }]))
  const drop = { containers, layout: false as const }
  const begin = (id: string, ids = [id]) => beginContainerDrag(drop, source, source, boxes, id, ids)!
  const makeBoxes = () => boxes
  return { instance, host, containers, editor, begin, source, boxes, points, drop, makeBoxes }
}

describe('container hit testing and transactions', () => {
  it('rejects a plugin from a different instance even when both share the same initial data', () => {
    const { source, drop } = dragSession()
    const instance = createGraphInstance(source)
    expect(() => bindGraphState({ instance, containerDrop: drop }, instance.getSnapshot(), {},
      () => {}, () => {})).toThrow(/same graph instance/)
  })

  it('changes membership once for sibling roots and preserves descendants and relations', () => {
    const { instance, begin, source, points, drop, makeBoxes, editor } = dragSession()
    const drag = begin('child', ['a','child','b'])
    points.set('child', { x: -300, y: 200 })
    expect(drag.preview(points)?.['data-drop-action']).toBe('leave')
    expect(drag.finish(drop, source, points, makeBoxes)).toBe(points)
    const { data, revision } = instance.getSnapshot()
    expect(revision).toBe(1)
    expect(data.nodes.map(n => n.parent)).toEqual(['child', undefined, undefined, undefined, undefined, undefined])
    expect(data.relations).toEqual(source.relations)
    editor.undo()
    expect(instance.getSnapshot().data).toEqual(source)
  })

  it('moves a member into the containing ancestor and ignores its own current parent', () => {
    const { instance, begin, source, points, drop, makeBoxes } = dragSession()
    const drag = begin('a')
    expect(drag.preview(points)).toBeUndefined()
    points.set('a', { x: 20, y: 20 })
    expect(drag.preview(points)?.['data-drop-target']).toBe('outer')
    drag.finish(drop, source, points, makeBoxes)
    expect(instance.getSnapshot().data.nodes[0].parent).toBe('outer')
  })

  it('blocks cross-layer drops and avoids rewriting business parents', () => {
    const { begin, instance, source, points, drop, makeBoxes, boxes } = dragSession()
    points.set('db', { x: 100, y: 160 })
    const drag = begin('db')
    expect(drag.preview(points)?.['data-drop-action']).toBe('blocked')
    expect(drag.finish(drop, source, points, makeBoxes)).toBe(false)
    expect(instance.getSnapshot().revision).toBe(0)
    const business = sample().data
    business.nodes[1].type = 'service'
    expect(beginContainerDrag(drop, business, business, boxes, 'a', ['a'])).toBeUndefined()
  })

  it('discards stale drags, disposed plugins and impossible layouts without an edit', () => {
    const { host, instance, source, points, drop, makeBoxes, boxes, begin } = dragSession()
    const invalid = { containers: drop.containers, layout: { gap: 200_000 } }
    const drag = beginContainerDrag(invalid, source, source, boxes, 'other', ['other'])!
    points.set('other', { x: 100, y: 160 })
    expect(drag.finish(invalid, source, points, makeBoxes)).toBe(false)
    const active = begin('other')
    expect(active.finish(drop, { ...source }, points, makeBoxes)).toBe(false)
    expect(active.finish(undefined, source, points, makeBoxes)).toBe(false)
    host.dispose()
    expect(active.finish(drop, source, points, makeBoxes)).toBe(false)
    expect(instance.getSnapshot().revision).toBe(0)
  })
})
