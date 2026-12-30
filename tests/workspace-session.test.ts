import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphWorkspace, type GraphWorkspace } from 'dtjoy-graph/headless'
import { createWorkspaceSession, type WorkspaceSaveResult, type WorkspaceStorage,
  type WorkspaceVersion } from 'dtjoy-graph/session'

const points = (x: number) => new Map([['a', { x, y: 20 }]])
const file = (x = 1, name = 'Orders') => createGraphWorkspace({
  version: 2,
  layers: [{ id: 's', name: 'Service' }],
  nodes: [{ id: 'a', label: name, layer: 's' }, { id: 'b', label: 'Pay', layer: 's' }],
  relations: [{ id: 'edge', source: 'a', target: 'b' }],
}, {
  positions: points(x), lockedIds: ['b'], theme: 'ocean', routing: 'smart',
  canvas: { direction: 'LR', snap: true }, edgeStyles: new Map([['edge', { flow: 'slow' }]]),
})
const base = (version = 'v1', workspace = file()): WorkspaceVersion => ({ version, workspace })
const adapter = () => ({ load: vi.fn<WorkspaceStorage['load']>(), save: vi.fn<WorkspaceStorage['save']>() })
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(finish => { resolve = finish })
  return { promise, resolve }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('versioned workspace sessions', () => {
  it('isolates drafts, retains stable status through navigation and registers one save action', async () => {
    const initial = base(), draft = file(2), storage = adapter()
    const session = createWorkspaceSession(initial, storage, { draft, navigation: { selectedIds: ['b'] } })
    const { editor, instance, plugins } = session
    const changed = vi.fn(), off = session.subscribe(changed)
    const status = session.getSnapshot()
    expect(Object.isFrozen(status)).toBe(true)
    expect(status).toEqual({ version: 'v1', revision: 0, dirty: true, status: 'ready', scheduled: false })
    initial.workspace.positions.length = 0
    draft.data.nodes[0].label = 'Changed'
    session.snapshot().local.positions[0].x = 42
    expect(session.snapshot()).toEqual({ base: base(), local: file(2), status: 'ready', dirty: true })
    expect(editor.snapshot()).toEqual(file(2))
    expect(editor.dirty).toBe(true)
    expect(editor.canUndo).toBe(false)
    expect(() => editor.markSaved(0)).toThrow(/denied/)
    instance.update({ mode: '3d', selectedIds: ['a'] })
    expect(session.getSnapshot()).toBe(status)
    expect(changed).not.toHaveBeenCalled()
    expect(storage.load).not.toHaveBeenCalled()
    expect(storage.save).not.toHaveBeenCalled()
    expect(plugins.commands().filter(c => c.shortcut === 'Mod+S')).toHaveLength(1)
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v2' })
    expect(await plugins.run('workspace.save')).toBe(true)
    expect(storage.save).toHaveBeenCalledWith(file(2), 'v1')
    expect(changed).toHaveBeenCalledTimes(2)
    expect(plugins.run('workspace.save')).toBe(false)
    expect(editor.dirty).toBe(false)
    off()
    session.dispose()
    expect(changed).toHaveBeenCalledTimes(2)
  })

  it('treats undo during a write as unsaved once that write succeeds', async () => {
    const storage = adapter(), gate = deferred<WorkspaceSaveResult>()
    storage.save.mockReturnValueOnce(gate.promise)
    const session = createWorkspaceSession(base(), storage)
    const { editor } = session
    editor.onPositions(points(2))
    const save = session.save()
    expect(session.getSnapshot().status).toBe('saving')
    expect(session.save()).toBe(save)
    expect(session.refresh()).toBe(save)
    editor.undo()
    expect(editor.dirty).toBe(false)
    expect(session.getSnapshot().dirty).toBe(false)
    gate.resolve({ status: 'saved', version: 'v2' })
    expect(await save).toMatchObject({ dirty: true, status: 'ready', version: 'v2', revision: 2 })
    expect(editor.dirty).toBe(true)
    expect(session.snapshot()).toMatchObject({ local: file(1), base: base('v2', file(2)) })
    editor.redo()
    expect(editor.dirty).toBe(false)
    expect(session.getSnapshot().dirty).toBe(false)
    editor.undo()
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v3' })
    await session.save()
    expect(storage.save).toHaveBeenLastCalledWith(file(1), 'v2')
    expect(storage.save).toHaveBeenCalledTimes(2)
  })

  it('captures before subscribers run and flushes one trailing version without parallel writes', async () => {
    const storage = adapter(), gate = deferred<WorkspaceSaveResult>()
    storage.save.mockReturnValueOnce(gate.promise).mockResolvedValueOnce({ status: 'saved', version: 'v3' })
    const session = createWorkspaceSession(base(), storage)
    const { editor } = session
    editor.onPositions(points(3))
    session.subscribe(() => {
      const s = session.getSnapshot()
      if (s.status === 'saving' && s.revision === 1) {
        editor.onPositions(points(5))
        void session.save()
      }
    })
    const first = session.save()
    const last = session.flush()
    expect(storage.save).toHaveBeenCalledExactlyOnceWith(file(3), 'v1')
    storage.save.mock.calls[0][0].data.nodes.length = 0
    gate.resolve({ status: 'saved', version: 'v2' })
    expect(await first).toMatchObject({ dirty: true, version: 'v2' })
    expect(await last).toMatchObject({ dirty: false, version: 'v3' })
    expect(storage.save).toHaveBeenCalledTimes(2)
    expect(storage.save).toHaveBeenLastCalledWith(file(5), 'v2')
    expect(editor.canUndo).toBe(true)
    expect(editor.snapshot()).toEqual(file(5))
  })

  it('refreshes the visible workspace atomically and drops only stale navigation ids', async () => {
    const storage = adapter()
    const session = createWorkspaceSession(base(), storage, { navigation: { selectedIds: ['a', 'b'] } })
    const { instance, editor } = session
    const before = instance.getSnapshot()
    editor.onPositions(points(10))
    editor.undo()
    storage.load.mockResolvedValueOnce(base('v2', file(42)))
    await session.refresh()
    expect(instance.getSnapshot()).toBe(before)
    expect(editor.canRedo).toBe(false)
    expect(editor.getSnapshot().positions.get('a')?.x).toBe(42)
    expect(editor.dirty).toBe(false)
    const next = file(4, 'Remote')
    next.data.nodes.pop()
    next.data.relations = []
    delete next.lockedIds
    delete next.edgeStyles
    const during: GraphWorkspace[] = []
    instance.subscribe(() => {
      during.push(session.snapshot().local)
      expect(session.getSnapshot().dirty).toBe(false)
    })
    storage.load.mockResolvedValueOnce(base('v3', next))
    await session.refresh()
    expect(during).toEqual([next])
    expect(editor.snapshot()).toEqual(next)
    expect(instance.getSnapshot().selectedIds).toEqual(['a'])
    expect(editor.canUndo).toBe(false)
    expect(storage.save).not.toHaveBeenCalled()
  })

  it('preserves edits made during refresh and rejects obsolete choices even after undo', async () => {
    const storage = adapter(), gate = deferred<WorkspaceVersion>()
    storage.load.mockReturnValueOnce(gate.promise)
    const session = createWorkspaceSession(base(), storage)
    const { editor, instance } = session
    const refresh = session.refresh()
    editor.onPositions(points(5))
    gate.resolve(base('v2', file(2, 'Remote')))
    const conflict = await refresh
    expect(conflict).toMatchObject({ status: 'conflict', remoteVersion: 'v2', dirty: true })
    expect(editor.snapshot()).toEqual(file(5))
    const preview = session.previewMerge(conflict)
    expect(preview.conflicts).toHaveLength(1)
    expect(preview.workspace).toBeUndefined()
    const choices = new Map([[preview.conflicts[0].key, 'local' as const]])
    editor.onPositions(points(9))
    editor.undo()
    expect(() => session.resolve(conflict, 'remote')).toThrow(/stale/)
    expect(() => session.previewMerge(conflict, choices)).toThrow(/stale/)
    const current = session.getSnapshot()
    expect(() => session.resolve({ ...current }, 'local')).toThrow(/stale/)
    instance.update({ selectedIds: ['a'] })
    const result = session.previewMerge(current, choices)
    expect(result.workspace).toEqual(file(5, 'Remote'))
    session.resolve(current, result.workspace!)
    result.workspace!.positions.length = 0
    expect(editor.snapshot()).toEqual(file(5, 'Remote'))
    expect(editor.canUndo || editor.canRedo).toBe(false)
    expect(editor.dirty).toBe(true)
    expect(session.getSnapshot()).toMatchObject({ version: 'v2', dirty: true, status: 'ready' })
    expect(storage.save).not.toHaveBeenCalled()
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v3' })
    await session.save()
    expect(storage.save).toHaveBeenCalledWith(file(5, 'Remote'), 'v2')
    expect(editor.dirty).toBe(false)
    expect(() => session.resolve(current, 'local')).toThrow(/stale/)
  })

  it('retains both sides across invalid merges and network failures, and can adopt the remote copy', async () => {
    const storage = adapter(), remote = base('v2', file(10))
    storage.save.mockResolvedValueOnce({ status: 'conflict', current: remote })
    storage.load.mockRejectedValueOnce(new Error('offline'))
    const session = createWorkspaceSession(base(), storage, { draft: file(2) })
    const conflict = await session.save()
    const invalid = file()
    invalid.positions[0].x = NaN
    expect(() => session.resolve(conflict, invalid)).toThrow(TypeError)
    expect(session.getSnapshot()).toBe(conflict)
    const latest = await session.refresh()
    expect(latest).toMatchObject({ status: 'error', remoteVersion: 'v2', error: 'offline' })
    expect(() => session.resolve(conflict, 'remote')).toThrow(/stale/)
    await session.save()
    expect(storage.save).toHaveBeenCalledTimes(1)
    session.resolve(latest, 'remote')
    expect(session.editor.snapshot()).toEqual(remote.workspace)
    expect(session.getSnapshot()).toMatchObject({ version: 'v2', status: 'ready', dirty: false })
    expect(session.snapshot().remote).toBeUndefined()
  })

  it('rechecks permissions and recovers after a lost acknowledgement without another write', async () => {
    let allowed = true
    const storage = adapter()
    const session = createWorkspaceSession(base(), storage, { canEdit: () => allowed, draft: file(2) })
    const off = session.subscribe(() => { if (session.getSnapshot().status === 'saving') allowed = false })
    const result = await session.save()
    expect(result.status).toBe('denied')
    expect(storage.save).not.toHaveBeenCalled()
    expect(session.plugins.run('workspace.save')).toBe(false)
    off()
    allowed = true
    storage.save.mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ status: 'conflict', current: base('v2', file(2)) })
    expect((await session.save()).status).toBe('error')
    expect((await session.save()).status).toBe('ready')
    expect(session.editor.dirty).toBe(false)
    expect(session.snapshot().base).toEqual(base('v2', file(2)))
    expect(storage.save).toHaveBeenCalledTimes(2)
  })

  it('keeps an undo across a timeout when a refresh confirms the original submission', async () => {
    const storage = adapter()
    storage.save.mockRejectedValueOnce(new Error('timeout'))
    storage.load.mockResolvedValueOnce(base('v2', file(2)))
    const session = createWorkspaceSession(base(), storage)
    session.editor.onPositions(points(2))
    const request = session.save()
    session.editor.undo()
    expect(await request).toMatchObject({ status: 'error', dirty: false })
    expect(await session.refresh()).toMatchObject({ status: 'ready', dirty: true, version: 'v2' })
    expect(session.editor.snapshot()).toEqual(file())
    expect(session.editor.canRedo).toBe(true)
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v3' })
    expect(await session.flush()).toMatchObject({ status: 'ready', dirty: false, version: 'v3' })
    expect(storage.save).toHaveBeenLastCalledWith(file(), 'v2')
  })

  it('retains the conflict token if a subscriber tries to resolve inside a busy edit', async () => {
    const storage = adapter()
    storage.save.mockResolvedValueOnce({ status: 'conflict', current: base('v2', file(3)) })
    const session = createWorkspaceSession(base(), storage, { draft: file(2) })
    await session.save()
    let observed = session.getSnapshot(), rejection: unknown
    const off = session.subscribe(() => {
      observed = session.getSnapshot()
      try { session.resolve(observed, 'remote') } catch (error) { rejection = error }
    })
    session.editor.onPositions(points(4))
    off()
    expect(rejection).toMatchObject({ code: 'busy' })
    expect(session.getSnapshot()).toBe(observed)
    expect(session.snapshot()).toMatchObject({ local: file(4), remote: base('v2', file(3)) })
    session.resolve(observed, 'remote')
    expect(session.editor.snapshot()).toEqual(file(3))
  })

  it('does not write after a permission callback closes the session', async () => {
    const storage = adapter()
    const session = createWorkspaceSession(base(), storage, {
      draft: file(2), canEdit() { session.dispose(); return true },
    })
    expect(await session.save()).toMatchObject({ status: 'disposed' })
    expect(storage.save).not.toHaveBeenCalled()
  })

  it('retires timers and listeners even when the plugin host is disposed before a late response', async () => {
    const storage = adapter(), gate = deferred<WorkspaceVersion>()
    storage.load.mockReturnValueOnce(gate.promise)
    const session = createWorkspaceSession(base(), storage, { shortcuts: false, showSave: false })
    expect(session.plugins.commands().some(c => c.shortcut)).toBe(false)
    expect(session.plugins.commands().find(c => c.id === 'workspace.save')!.toolbar).toBe(false)
    const changed = vi.fn()
    session.subscribe(changed)
    const initial = session.instance.getSnapshot()
    const request = session.refresh()
    session.plugins.dispose()
    session.dispose()
    expect(session.getSnapshot().status).toBe('disposed')
    expect(changed).toHaveBeenCalledTimes(2)
    gate.resolve(base('v2', file(10, 'Other')))
    await request
    expect(changed).toHaveBeenCalledTimes(2)
    expect(session.instance.getSnapshot()).toBe(initial)
    expect(session.editor.snapshot()).toEqual(file())
    expect(() => session.editor.onPositions(points(3))).toThrow(/denied/)
    await session.refresh()
    expect(storage.load).toHaveBeenCalledTimes(1)
  })

  it('shares the session state with graph subscribers and isolates throwing listeners', async () => {
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {})
    const storage = adapter()
    const session = createWorkspaceSession(base(), storage)
    const seen: GraphWorkspace[] = []
    session.instance.subscribe(() => seen.push(session.snapshot().local))
    session.subscribe(() => { throw Error('bad observer') })
    const listener = vi.fn()
    session.subscribe(listener)
    session.editor.commit({ positions: points(4) }, { type: 'updateNode', id: 'a', changes: { label: 'New' } })
    expect(seen).toEqual([file(4, 'New')])
    expect(listener).toHaveBeenCalledOnce()
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v2' })
    await session.save()
    expect(session.editor.dirty).toBe(false)
    expect(warn).toHaveBeenCalledTimes(3)
  })
})

describe('explicitly enabled autosave', () => {
  it('validates timing and never writes on open, navigation, or undo to the saved file', async () => {
    vi.useFakeTimers()
    const storage = adapter()
    for (const autosave of [{ delayMs: -1 }, { delayMs: 1.5 }, { delayMs: 3, maxWaitMs: 2 },
      { maxWaitMs: Infinity }, true as never]) {
      expect(() => createWorkspaceSession(base(), storage, { autosave })).toThrow()
    }
    const draft = createWorkspaceSession(base(), storage, { draft: file(6), autosave: {} })
    draft.instance.update({ selectedIds: ['a'] })
    await vi.runAllTimersAsync()
    expect(draft.getSnapshot()).toMatchObject({ dirty: true, scheduled: false })
    draft.dispose()
    const session = createWorkspaceSession(base(), storage, { autosave: { delayMs: 50 } })
    session.editor.onPositions(points(5))
    expect(session.getSnapshot().scheduled).toBe(true)
    session.editor.undo()
    expect(vi.getTimerCount()).toBe(0)
    session.editor.redo()
    session.dispose()
    await vi.runAllTimersAsync()
    expect(storage.save).not.toHaveBeenCalled()
  })

  it('coalesces bursts, bounds postponement and queues an undo across the write boundary', async () => {
    vi.useFakeTimers()
    const storage = adapter(), gate = deferred<WorkspaceSaveResult>()
    storage.save.mockReturnValueOnce(gate.promise).mockResolvedValueOnce({ status: 'saved', version: 'v3' })
    const session = createWorkspaceSession(base(), storage, { autosave: { delayMs: 100, maxWaitMs: 180 } })
    const { editor } = session
    editor.onPositions(points(2))
    await vi.advanceTimersByTimeAsync(80)
    editor.onPositions(points(3))
    await vi.advanceTimersByTimeAsync(80)
    editor.onPositions(points(4))
    await vi.advanceTimersByTimeAsync(19)
    expect(storage.save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(storage.save).toHaveBeenCalledExactlyOnceWith(file(4), 'v1')
    editor.undo()
    editor.undo()
    editor.undo()
    expect(session.getSnapshot()).toMatchObject({ dirty: false, status: 'saving', scheduled: true })
    await vi.advanceTimersByTimeAsync(500)
    expect(storage.save).toHaveBeenCalledTimes(1)
    gate.resolve({ status: 'saved', version: 'v2' })
    await vi.runAllTimersAsync()
    expect(storage.save).toHaveBeenCalledTimes(2)
    expect(storage.save).toHaveBeenLastCalledWith(file(), 'v2')
    expect(session.getSnapshot()).toMatchObject({ status: 'ready', version: 'v3', dirty: false, scheduled: false })
  })

  it.each(['error','denied','conflict'] as const)('pauses on %s and never auto-submits a conflict choice', async status => {
    vi.useFakeTimers()
    const storage = adapter()
    if (status === 'error') storage.save.mockRejectedValueOnce(Error('offline'))
    else if (status === 'denied') storage.save.mockResolvedValueOnce({ status })
    else storage.save.mockResolvedValueOnce({ status, current: base('v2', file(6)) })
    const session = createWorkspaceSession(base(), storage, { autosave: { delayMs: 5 } })
    session.editor.onPositions(points(3))
    await vi.runAllTimersAsync()
    session.editor.onPositions(points(4))
    expect(session.getSnapshot()).toMatchObject({ status, scheduled: false, dirty: true })
    await session.flush()
    if (status === 'conflict') session.resolve(session.getSnapshot(), 'local')
    await vi.runAllTimersAsync()
    expect(storage.save).toHaveBeenCalledTimes(1)
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v3' })
    await session.save()
    expect(storage.save).toHaveBeenLastCalledWith(file(4), status === 'conflict' ? 'v2' : 'v1')
    expect(session.getSnapshot().dirty).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
})
