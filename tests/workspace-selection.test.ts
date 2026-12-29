import { describe, expect, it, vi } from 'vitest'
import {
  createGraphWorkspace, createWorkspaceHistory, editWorkspaceSelection, readGraphWorkspace,
  WorkspaceFrameError, type StrataData, type WorkspaceSelectionEdit, type WorkspaceView,
} from 'dtjoy-graph/headless'
import { selectionEditor } from '../packages/core/src/bindings/workspace-selection'

const data: StrataData = {
  version: 2, layers: [{ id: 'api', name: 'Services' }],
  nodes: ['a', 'b', 'c', 'd'].map(id => ({ id, layer: 'api', label: id })),
  relations: [{ id: 'call', source: 'a', target: 'b' }],
}
function initial(): WorkspaceView {
  return {
    frames: new Map([
      ['frame-1', { title: 'Orders', color: '#118866', members: ['a', 'b'] }],
      ['other', { title: 'Stock', color: '#4455ee', members: ['c'] }],
    ]),
    nodeStyles: new Map([
      ['a', { template: 'business', metricKey: 'sales', shape: 'pill' }],
      ['b', { color: '#118866' }],
    ]),
    positions: new Map([['b', { x: 100, y: 300 }]]),
    edgeStyles: new Map([['call', { flow: 'slow' }]]),
    lockedIds: ['b'], routing: 'smart',
  }
}
const combined: WorkspaceSelectionEdit = {
  frame: { action: 'create', title: '  Checkout ', color: '#223344', move: true },
  style: { color: '#223344', shape: 'rect' }, locked: true,
}

describe('atomic workspace selection edits', () => {
  it('allocates a free id, preserves hidden members and prunes empty source frames', () => {
    const view = initial()
    const snapshot = createGraphWorkspace(data, view)
    const result = editWorkspaceSelection(data, view, ['c', 'a', 'c'], combined)
    expect(result).toMatchObject({ ids: ['c', 'a'], changedIds: ['c', 'a'], frameId: 'frame-2' })
    expect(result.changes.frames?.get('frame-2')).toEqual({ title: 'Checkout', color: '#223344', members: ['c', 'a'] })
    expect(result.changes.frames?.get('frame-1')?.members).toEqual(['b'])
    expect(result.changes.frames?.has('other')).toBe(false)
    expect(result.changes.nodeStyles?.get('a')).toEqual({ template: 'business', metricKey: 'sales', shape: 'rect', color: '#223344' })
    expect(result.changes.lockedIds).toEqual(['a', 'b', 'c'])
    result.changes.frames!.get('frame-1')!.members.push('d')
    result.changes.nodeStyles!.get('b')!.color = '#000000'
    expect(createGraphWorkspace(data, view)).toEqual(snapshot)
  })

  it('requires explicit transfers and refuses to overwrite reserved ids', () => {
    const view = initial()
    for (const edit of [
      { action: 'create', title: 'New', color: '#223344' }, { action: 'add', id: 'other' },
      { action: 'create', title: 'New', color: '#223344', id: 'other', move: true },
      { action: 'add', id: 'unknown' }, { action: 'update', title: 'Partial' },
    ] as const) {
      expect(() => editWorkspaceSelection(data, view, ['a'], { frame: edit, locked: true })).toThrow(WorkspaceFrameError)
    }
    expect(view.lockedIds).toEqual(['b'])
    expect(view.frames?.get('frame-1')?.members).toEqual(['a', 'b'])
  })

  it('adds without duplicating existing members, moves explicitly and removes only selected nodes', () => {
    const view = initial()
    const first = editWorkspaceSelection(data, view, ['b', 'd', 'c'], { frame: {action:'add', id:'frame-1', move:true} })
    expect(first.changedIds).toEqual(['d', 'c'])
    expect(first.changes.frames?.get('frame-1')?.members).toEqual(['a','b','d','c'])
    const second = editWorkspaceSelection(data, first.changes, ['a', 'b', 'd'], { frame: {action:'remove'} })
    expect(second.changes.frames?.get('frame-1')?.members).toEqual(['c'])
    expect(editWorkspaceSelection(data, second.changes, ['c'], { frame: {action:'remove'} }).changes.frames?.size).toBe(0)
  })

  it('updates a complete frame in any selection order without changing member order', () => {
    const result = editWorkspaceSelection(data, initial(), ['b','a'], { frame: { action:'update', title:'Service' } })
    expect(result.changes.frames?.get('frame-1')).toEqual({title:'Service',color:'#118866',members:['a','b']})
    expect(result.changedIds).toEqual(['b','a'])
  })

  it('distinguishes omitted, cleared and reset fields, including position-locked nodes', () => {
    const result = editWorkspaceSelection(data, initial(), ['b','a'], {style: { color: null, shape: undefined }, locked:false})
    expect(result.changes.nodeStyles?.has('b')).toBe(false)
    expect(result.changes.nodeStyles?.get('a')?.shape).toBe('pill')
    expect(result.changedIds).toEqual(['b'])
    expect(result.changes.lockedIds).toEqual([])
    expect(editWorkspaceSelection(data, initial(), ['a','b'], {style:null}).changes.nodeStyles?.size).toBe(0)
    const noop = editWorkspaceSelection(data, initial(), ['b'], {locked:true,style:{color:'#118866'},frame:{action:'add',id:'frame-1'}})
    expect(noop.changedIds).toEqual([])
    expect(noop.changes).toEqual({})
  })

  it.each([
    { style: { color: '#fff' } }, { style: { template:'fake' } }, { style: { metricLabel: '1234567890123' } },
    { style: { extra:'bad' } }, { locked: 0 }, { frame: {action:'create', title:' ', color:'#224466'} },
    { frame: {action:'create', title:'Test', color:'#zzz', move:true} }, { frame:{action:'erase'} },
    { frame: {action:'remove', id:'other'} }, { frame:{action:'add', id:'other', move:1} },
  ])('rejects invalid changes without modifying any input %j', patch => {
    const view = initial()
    const before = createGraphWorkspace(data, view)
    expect(() => editWorkspaceSelection(data, view, ['a'], { ...combined, ...patch } as WorkspaceSelectionEdit)).toThrow(TypeError)
    expect(createGraphWorkspace(data, view)).toEqual(before)
  })

  it('rejects stale node references and duplicate membership in the source', () => {
    const view = initial()
    for (const ids of [[], ['a','missing']]) expect(() => editWorkspaceSelection(data, view, ids, combined)).toThrow(TypeError)
    view.frames!.get('other')!.members.push('a')
    expect(() => editWorkspaceSelection(data, view, ['a'], combined)).toThrow(TypeError)
  })

  it('round-trips a combined update in one undo and redo without altering positions or edges', () => {
    const view = initial()
    const history = createWorkspaceHistory(createGraphWorkspace(data, view))
    const before = history.snapshot()
    const { changes } = editWorkspaceSelection(data, view, ['a','c'], combined)
    history.commit(createGraphWorkspace(data, { ...view, ...changes }), 0)
    const after = history.snapshot()
    expect(after.positions).toEqual(before.positions)
    expect(after.edgeStyles).toEqual(before.edgeStyles)
    expect(readGraphWorkspace(after).view.frames).toEqual(changes.frames)
    history.undo(1)
    expect(history.snapshot()).toEqual(before)
    expect(history.canUndo).toBe(false)
    history.redo(2)
    expect(history.snapshot()).toEqual(after)
  })

  it('publishes once on apply and never for preview, no-op, read-only or empty selection', () => {
    const publish = vi.fn(), selected = new Set(['a'])
    const edit = selectionEditor(data, initial(), selected, false, publish)
    const preview = edit(combined, { preview: true })
    expect(edit({ locked: false })?.changedIds).toEqual([])
    expect(selectionEditor(data, initial(), selected, true, publish)(combined)).toBeNull()
    expect(selectionEditor(data, initial(), new Set(), false, publish)(combined)).toBeNull()
    expect(publish).not.toHaveBeenCalled()
    expect(edit(combined)).toEqual(preview)
    expect(publish).toHaveBeenCalledExactlyOnceWith(preview)
  })
})
