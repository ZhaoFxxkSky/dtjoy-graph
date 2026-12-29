import { describe, expect, it, vi } from 'vitest'
import { createGraphInstance, type GraphChange, type StrataData } from '@dtjoy-graph/interaction'
import { bindGraphEditor, WorkspaceHistoryError, type GraphEdit } from '@dtjoy-graph/editor'
import * as headless from 'dtjoy-graph/headless'

function source(): StrataData {
  return {
    version: 2,
    layers: [{ id: 'shop', name: 'Shop' }],
    nodes: ['order', 'pay'].map(id => ({ id, layer: 'shop', label: id })),
    relations: [{ id: 'call', source: 'order', target: 'pay' }],
  }
}

const add: GraphEdit = { type: 'addNode', node: { id: 'log', layer: 'shop', label: 'Log' } }
const link: GraphEdit = { type: 'addRelation', relation: { id: 'write', source: 'pay', target: 'log' } }
const remove: GraphEdit = { type: 'removeNode', id: 'pay' }

describe('bindGraphEditor', () => {
  it('publishes a batch and its selection once, and restores selection without rolling back the view', () => {
    expect(headless.bindGraphEditor).toBe(bindGraphEditor)
    const original = source()
    const graph = createGraphInstance(original, { edgeId: 'call' })
    const editor = bindGraphEditor(graph)
    const changes: GraphChange[] = []
    graph.subscribe(change => changes.push(change))
    const next = editor.apply([add, link], { selectedIds: ['log', 'log', 'missing'] })
    expect(changes).toHaveLength(1)
    expect(changes[0].changed).toEqual(['data', 'selectedIds', 'edgeId'])
    expect(next).toBe(graph.getSnapshot())
    expect(next.selectedIds).toEqual(['log'])
    expect(next.edgeId).toBeNull()
    expect(next.data.relations).toHaveLength(2)
    expect(Object.isFrozen(next.data.nodes[0])).toBe(true)
    expect(Object.isFrozen(original.nodes[0])).toBe(false)
    original.nodes[0].label = 'Changed by host'
    graph.update({ mode: '3d', edgeId: 'write' })
    const previous = editor.undo()
    expect(previous).toMatchObject({ mode:'3d', edgeId:'call', revision:3, data:source() })
    expect(editor.redo()).toMatchObject({ mode:'3d', edgeId:'write', revision:4 })
    expect(graph.getSnapshot().data).toBe(next.data)
    expect(changes).toHaveLength(4)
  })

  it('removes incident edges atomically and preserves redo on rejected and unchanged batches', () => {
    const graph = createGraphInstance(source(), { edgeId:'call' })
    const editor = bindGraphEditor(graph, {
      beforeCommit(data) { if (data.nodes.length > 2) throw new Error('capacity') },
    })
    const removed = editor.apply(remove)
    expect(removed.data.relations).toEqual([])
    expect(removed.edgeId).toBeNull()
    const restored = editor.undo()
    expect(restored.edgeId).toBe('call')
    expect(editor.apply([], { selectedIds:['order'] })).toBe(restored)
    expect(() => editor.apply(add)).toThrow('capacity')
    expect(() => editor.apply(link)).toThrow()
    expect(() => editor.apply(remove, { selectedIds:[1 as unknown as string] })).toThrow(TypeError)
    expect(graph.getSnapshot()).toBe(restored)
    expect(editor.canUndo).toBe(false)
    expect(editor.canRedo).toBe(true)
    expect(editor.redo().data).toBe(removed.data)
  })

  it('clears both stacks on a host data replacement and reuses history across navigation', () => {
    const graph = createGraphInstance(source())
    const editor = bindGraphEditor(graph)
    editor.apply(add)
    editor.apply(link)
    editor.undo()
    graph.update({ selectedIds:['pay'] })
    expect(editor.canRedo && editor.canUndo).toBe(true)
    const data = source()
    data.nodes[0].label = 'Server version'
    const replaced = graph.update({ data })
    expect(editor.redo()).toBe(replaced)
    expect(editor.undo()).toBe(replaced)
    expect(editor.canUndo || editor.canRedo).toBe(false)
    editor.apply(add)
    expect(editor.undo().data.nodes[0].label).toBe('Server version')
  })

  it('limits history, discards redo after a branch and supports zero history', () => {
    const graph = createGraphInstance(source())
    const editor = bindGraphEditor(graph, { historyLimit:1 })
    editor.apply(add)
    editor.apply(link)
    const once = editor.undo()
    expect(editor.undo()).toBe(once)
    editor.apply(remove)
    expect(editor.canRedo).toBe(false)
    const writer = bindGraphEditor(graph, { historyLimit:0 })
    const result = writer.apply({ type:'removeNode', id:'log' })
    expect(writer.undo()).toBe(result)
    expect(editor.canUndo).toBe(false)
    expect(() => bindGraphEditor(graph, {historyLimit:-1})).toThrow(RangeError)
  })

  it('refuses a stale candidate when validation changes the graph', () => {
    const graph = createGraphInstance(source())
    const editor = bindGraphEditor(graph, { beforeCommit: () => graph.update({ data:source() }) })
    expect(() => editor.apply(add)).toThrow(/stale/)
    expect(graph.getSnapshot().data).toEqual(source())
    expect(editor.canUndo).toBe(false)
  })

  it('keeps the published history when subscribers fail and rejects nested writers', () => {
    const graph = createGraphInstance(source())
    const editor = bindGraphEditor(graph)
    const second = bindGraphEditor(graph)
    const observe = vi.fn(() => {
      expect(editor.canUndo).toBe(true)
      expect(() => editor.undo()).toThrow(WorkspaceHistoryError)
      expect(() => second.apply(remove)).toThrow(/publication/)
      expect(second.canUndo).toBe(false)
    })
    const off = graph.subscribe(observe)
    const stop = graph.subscribe(() => { throw new Error('subscriber') })
    expect(() => editor.apply(add)).toThrow(AggregateError)
    expect(observe).toHaveReturned()
    expect(editor.canUndo).toBe(true)
    off()
    stop()
    expect(editor.undo().data).toEqual(source())
  })
})
