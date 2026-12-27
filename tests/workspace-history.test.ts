import { describe, expect, it, vi } from 'vitest'
import {
  createGraphWorkspace, createWorkspaceHistory, WorkspaceHistoryError, type WorkspaceHistory,
} from '../packages/core/src/headless'

const fixture = (title = 'A') => createGraphWorkspace({
  title, version: 2, layers: [{ id: 'sites', name: 'Sites' }],
  nodes: [{ id: 'a', label: 'A', layer: 'sites', attrs: { name: 'user' } }], relations: [],
}, { positions: new Map([['a', { x: 8, y: 12 }]]) })

describe('workspace history', () => {
  it('tracks a lock-only edit and treats an empty set of locks as an unchanged legacy file', () => {
    const file = fixture(), h = createWorkspaceHistory(file)
    expect(h.commit({ ...file, lockedIds: [] }, 0)).toBe(0)
    expect(h.commit({ ...file, lockedIds: ['a'] }, 0)).toBe(1)
    h.snapshot().lockedIds!.pop()
    expect(h.dirty).toBe(true)
    h.undo(1)
    expect(h.snapshot()).toStrictEqual(file)
    expect(h.dirty).toBe(false)
    h.redo(2)
    expect(h.snapshot().lockedIds).toEqual(['a'])
  })

  it('tracks canvas-only changes and restores omission when undoing to an older file', () => {
    const h = createWorkspaceHistory(fixture())
    const file = h.snapshot()
    file.canvas = { showLabels: false, snap: true, direction: 'TB' }
    expect(h.commit(file, 0)).toBe(1)
    expect(h.dirty).toBe(true)
    expect(h.commit({ ...file, canvas: { direction: 'TB', snap: true, showLabels: false } }, 1)).toBe(1)
    file.canvas.showLabels = true
    h.undo(1)
    expect(h.snapshot()).not.toHaveProperty('canvas')
    expect(h.dirty).toBe(false)
    h.redo(2)
    expect(h.snapshot().canvas).toStrictEqual({ direction: 'TB', snap: true, showLabels: false })
  })

  it('tracks the saved content, independent of monotonically increasing revisions', () => {
    const h = createWorkspaceHistory(fixture())
    expect(h.dirty).toBe(false)
    expect(h.commit(fixture('b'), 0)).toBe(1)
    expect(h.dirty).toBe(true)
    h.markSaved(1)
    expect(h.undo(1)).toBe(2)
    expect(h.dirty).toBe(true)
    expect(h.redo(2)).toBe(3)
    expect(h.dirty).toBe(false)
    expect(h.redo(3)).toBe(3)
  })
  it('rejects delayed saves and changes including stale no-ops after undo', () => {
    const h = createWorkspaceHistory(fixture())
    h.commit(fixture('b'), 0)
    h.commit(fixture('c'), 1)
    h.undo(2)
    for (const attempt of [() => h.markSaved(1), () => h.commit(fixture('b'), 1), () => h.undo(0), () => h.redo(1)]) {
      expect(attempt).toThrow(new WorkspaceHistoryError('stale'))
    }
    expect([h.revision, h.dirty, h.canRedo]).toEqual([3, true, true])
  })
  it('checks policy on every transition and never leaks mutable data into history', () => {
    let allow = true
    const first = fixture()
    const policy = vi.fn(({ current, next }) => {
      current.data.title = next.data.title = 'edited'
      return allow
    })
    const h = createWorkspaceHistory(first, {canChange:policy})
    first.data.title = 'changed'
    h.snapshot().positions.length = 0
    h.commit(fixture('b'), 0)
    allow = false
    expect(() => h.undo(1)).toThrow(new WorkspaceHistoryError('denied'))
    expect(h.snapshot()).toEqual(fixture('b'))
    allow = true
    h.undo(1)
    allow = false
    expect(() => h.redo(2)).toThrow(new WorkspaceHistoryError('denied'))
    expect(() => h.commit(fixture('d'), 2)).toThrow(new WorkspaceHistoryError('denied'))
    expect(h.snapshot()).toEqual(fixture())
    expect(h.canRedo).toBe(true)
    expect(policy).toHaveBeenCalledTimes(5)
  })
  it('preserves redo on no-op or malformed changes and clears it on a new branch', () => {
    const h = createWorkspaceHistory(fixture())
    h.commit(fixture('b'), 0)
    h.undo(1)
    expect(h.commit(fixture(), 2)).toBe(2)
    const bad = fixture()
    bad.positions[0].x = NaN
    expect(() => h.commit(bad, 2)).toThrow(TypeError)
    expect(h.canRedo).toBe(true)
    h.commit(fixture('c'), 2)
    expect(h.canRedo).toBe(false)
    expect(h.snapshot()).toEqual(fixture('c'))
  })
  it('rejects reentrant operations and releases the guard after exceptions', () => {
    let h: WorkspaceHistory
    let nested = true
    h = createWorkspaceHistory(fixture(), {canChange:() => {
      if (nested) h.markSaved(0)
      return true
    }})
    expect(() => h.commit(fixture('b'), 0)).toThrow(new WorkspaceHistoryError('busy'))
    nested = false
    expect(h.commit(fixture('b'), 0)).toBe(1)
  })
  it.each([-1, 0.5, Infinity, NaN])('rejects invalid limit %s', historyLimit => {
    expect(() => createWorkspaceHistory(fixture(), {historyLimit})).toThrow(RangeError)
  })
  it.each([0, 1, 2])('keeps at most %i earlier revisions', historyLimit => {
    const h = createWorkspaceHistory(fixture(), {historyLimit})
    for (let i = 0; i < 5; i++) h.commit(fixture(String(i)), i)
    for (let i = 0; i < 5; i++) h.undo(h.revision)
    expect(h.revision).toBe(5 + historyLimit)
    expect(h.snapshot().data.title).toBe(String(4 - historyLimit))
  })
})
