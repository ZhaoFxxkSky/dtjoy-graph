import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphWorkspace } from 'dtjoy-graph/headless'
import {
  createWorkspaceSession, type WorkspaceSession, type WorkspaceStorage,
} from 'dtjoy-graph/session'

const file = (x = 0) => createGraphWorkspace({
  version: 2, layers: [{ id: 'l', name: 'Services' }],
  nodes: [{ id: 'p', layer: 'l', label: 'Pay' }, { id: 'q', layer: 'l', label: 'Queue' }],
  relations: [{ id: 'pq', source: 'p', target: 'q' }],
}, {
  positions: new Map([['p', { x, y: 48 }]]), lockedIds: ['q'], theme: 'ocean',
  edgeStyles: new Map([['pq', { flow: 'slow' }]]), canvas: { snap: false, direction: 'LR' },
})
const older = () => createGraphWorkspace({
  version: 2, layers: [{ id: 'l', name: 'Services' }],
  nodes: [{ id: 'p', layer: 'l', label: 'Payments' }], relations: [],
}, { routing: 'smart', canvas: { direction: 'TB', showEdges: false } })
const latest = { version: 'v41', workspace: file() }
const adapter = () => ({ load: vi.fn<WorkspaceStorage['load']>(), save: vi.fn<WorkspaceStorage['save']>() })

afterEach(() => { vi.useRealTimers() })

describe('restoring a workspace version', () => {
  it('stages a detached full replacement in one undo step, keeping the live version for the next write', async () => {
    const storage = adapter()
    const session = createWorkspaceSession(latest, storage, { navigation: { selectedIds: ['q'] } })
    const { editor, instance, getSnapshot } = session
    const source = older(), change = vi.fn()
    session.subscribe(change)
    const seen: string[] = []
    instance.subscribe(() => seen.push(editor.getSnapshot().canvas!.direction!))
    session.restore(getSnapshot(), source)
    source.data.nodes[0].label = 'mutated'
    expect(change).toHaveBeenCalledOnce()
    expect(seen).toEqual(['TB'])
    expect(session.snapshot()).toEqual({ base: latest, local: older(), dirty: true, status: 'ready' })
    expect(getSnapshot()).toMatchObject({ revision: 1, version: 'v41', dirty: true })
    expect(instance.getSnapshot().selectedIds).toEqual([])
    expect(editor.getSnapshot().lockedIds).toBeUndefined()
    expect(editor.getSnapshot().edgeStyles).toBeUndefined()
    expect(storage.save).not.toHaveBeenCalled()
    expect(storage.load).not.toHaveBeenCalled()
    editor.undo()
    expect(instance.getSnapshot().selectedIds).toEqual(['q'])
    expect(editor.snapshot()).toEqual(file())
    expect(getSnapshot().dirty).toBe(false)
    expect(editor.canUndo).toBe(false)
    editor.redo()
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v42' })
    await session.save()
    expect(storage.save).toHaveBeenCalledWith(older(), 'v41')
    expect(getSnapshot()).toMatchObject({ revision: 3, version: 'v42', dirty: false })
    editor.undo()
    expect(getSnapshot().dirty).toBe(true)
    expect(editor.snapshot()).toEqual(file())
    session.dispose()
  })

  it('preserves graph identity for view changes and leaves redo intact on an identical or invalid restore', () => {
    const session = createWorkspaceSession(latest, adapter())
    const { editor, instance, getSnapshot } = session
    const graph = instance.getSnapshot()
    session.restore(getSnapshot(), file(70))
    expect(instance.getSnapshot()).toBe(graph)
    expect(editor.getSnapshot().positions.get('p')?.x).toBe(70)
    editor.undo()
    const clean = getSnapshot()
    session.restore(clean, file())
    const bad = older()
    bad.positions.push({ id: 'q', x: 20, y: 30 })
    expect(() => session.restore(clean, bad)).toThrow(TypeError)
    expect(getSnapshot()).toBe(clean)
    expect(editor.canRedo).toBe(true)
    editor.redo()
    expect(editor.snapshot()).toEqual(file(70))
    expect(instance.getSnapshot()).toBe(graph)
    session.dispose()
  })

  it('guards read-only views, a changed permission policy and stale asynchronous previews', async () => {
    const storage = adapter()
    let allowed = false
    const session = createWorkspaceSession(latest, storage, { canEdit: () => allowed })
    const { editor, instance, getSnapshot } = session
    const first = getSnapshot()
    expect(() => session.restore(first, older())).toThrow(/denied/)
    allowed = true
    instance.update({ mode: '3d' })
    expect(() => session.restore(first, older())).toThrow(/denied/)
    instance.update({ mode: '2d' })
    editor.onPositions(null)
    expect(() => session.restore(first, older())).toThrow(/stale/)
    expect(() => session.restore(getSnapshot(), older())).toThrow(/busy/)
    editor.undo()
    expect(() => session.restore(first, older())).toThrow(/stale/)
    const clean = getSnapshot()
    storage.load.mockResolvedValueOnce({ ...latest, version: 'v43' })
    const pending = session.refresh()
    expect(() => session.restore(getSnapshot(), older())).toThrow(/busy/)
    await pending
    expect(() => session.restore(clean, older())).toThrow(/stale/)
    expect(editor.snapshot()).toEqual(file())
    expect(editor.canRedo).toBe(true)
    const final = getSnapshot()
    session.dispose()
    expect(() => session.restore(final, older())).toThrow(/stale/)
    expect(storage.save).not.toHaveBeenCalled()
  })

  it('rejects a permission callback that invalidates the preview before publication', () => {
    let armed = false
    const session: WorkspaceSession = createWorkspaceSession(latest, adapter(), {
      canEdit() { if (armed) session.dispose(); return true },
    })
    armed = true
    expect(() => session.restore(session.getSnapshot(), older())).toThrow(/stale/)
    expect(session.editor.snapshot()).toEqual(file())
    expect(session.editor.revision).toBe(0)
  })

  it('does not replace a pending conflict, timed-out request or dirty draft', async () => {
    const storage = adapter()
    const session = createWorkspaceSession(latest, storage)
    session.restore(session.getSnapshot(), older())
    storage.save.mockRejectedValueOnce(new Error('offline'))
    const saving = session.save()
    expect(() => session.restore(session.getSnapshot(), file())).toThrow(/busy/)
    await saving
    session.editor.undo()
    expect(session.getSnapshot()).toMatchObject({ status: 'error', dirty: false })
    expect(() => session.restore(session.getSnapshot(), older())).toThrow(/busy/)
    session.editor.redo()
    storage.load.mockResolvedValueOnce({ version: 'v42', workspace: file(7) })
    const conflict = await session.refresh()
    expect(conflict.status).toBe('conflict')
    expect(() => session.restore(conflict, file())).toThrow(/busy/)
    expect(session.getSnapshot()).toBe(conflict)
    expect(session.snapshot().remote?.workspace).toEqual(file(7))
    expect(session.snapshot().local).toEqual(older())
    session.dispose()
  })

  it('uses normal autosave and undo settings, and restores nothing on open', async () => {
    vi.useFakeTimers()
    const storage = adapter()
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v42' })
    const session = createWorkspaceSession(latest, storage, { autosave: { delayMs: 20 } })
    session.restore(session.getSnapshot(), older())
    expect(session.getSnapshot().scheduled).toBe(true)
    session.editor.undo()
    await vi.advanceTimersByTimeAsync(21)
    expect(storage.save).not.toHaveBeenCalled()
    session.editor.redo()
    await vi.advanceTimersByTimeAsync(21)
    expect(storage.save).toHaveBeenCalledTimes(1)
    expect(storage.save).toHaveBeenCalledWith(older(), latest.version)
    session.dispose()
    const noUndo = createWorkspaceSession(latest, storage, { historyLimit: 0 })
    noUndo.restore(noUndo.getSnapshot(), older())
    expect(noUndo.editor.canUndo).toBe(false)
    expect(noUndo.editor.dirty).toBe(true)
    noUndo.dispose()
  })
})
