import { describe, expect, it, vi } from 'vitest'
import {
  createGraphWorkspace, createWorkspaceSync,
  type WorkspaceSaveResult, type WorkspaceStorage, type WorkspaceVersion,
} from '../packages/core/src/headless'

const workspace = (title: string) => createGraphWorkspace({
  version: 2, title, layers: [{ id: 'api', name: 'Services' }],
  nodes: [{ id: 'pay', layer: 'api', label: 'Payment', attrs: { names: ['one'] } }], relations: [],
}, {
  routing: 'orthogonal', positions: new Map([['pay', { x: 8, y: 12 }]]),
  frames: new Map([['f', { title: 'Group', color: '#127887', members: ['pay'] }]]),
})
const revision = (version = 'v1', title = 'original'): WorkspaceVersion => ({ version, workspace: workspace(title) })
const adapter = () => ({ load: vi.fn<WorkspaceStorage['load']>(), save: vi.fn<WorkspaceStorage['save']>() })
function deferred<T>() {
  let resolve!: (result: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

describe('workspace synchronization', () => {
  it('saves lock membership changes once and accepts remote unlocks', async () => {
    const storage = adapter(), initial = revision()
    initial.workspace.data.nodes.push({ id: 'other', label: 'Other', layer: 'api' })
    const sync = createWorkspaceSync(initial, storage)
    const lockedIds = ['other', 'pay']
    sync.edit({ ...initial.workspace, lockedIds })
    lockedIds.pop()
    expect(sync.snapshot().dirty).toBe(true)
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v2' })
    await sync.save()
    expect(storage.save.mock.calls[0][0].lockedIds).toEqual(['pay', 'other'])
    sync.edit({ ...initial.workspace, lockedIds: ['other', 'pay'] })
    expect(sync.snapshot().dirty).toBe(false)
    await sync.save()
    expect(storage.save).toHaveBeenCalledTimes(1)
    storage.load.mockResolvedValueOnce({ version: 'v3', workspace: initial.workspace })
    await sync.refresh()
    expect(sync.snapshot().local).not.toHaveProperty('lockedIds')
  })

  it('persists canvas-only changes and adopts a later removal of the settings', async () => {
    const storage = adapter()
    const sync = createWorkspaceSync(revision(), storage)
    const draft = sync.snapshot().local
    draft.canvas = { mode: 'grid', light: false }
    sync.edit(draft)
    draft.canvas.mode = 'layered'
    expect(sync.snapshot().dirty).toBe(true)
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v2' })
    await sync.save()
    expect(storage.save.mock.calls[0][0].canvas).toStrictEqual({ mode: 'grid', light: false })
    expect(sync.snapshot().base.workspace.canvas).toStrictEqual({ mode: 'grid', light: false })
    expect(sync.snapshot().dirty).toBe(false)
    storage.load.mockResolvedValueOnce(revision('v3'))
    await sync.refresh()
    expect(sync.snapshot().local).not.toHaveProperty('canvas')
  })

  it('isolates inputs, snapshots and storage arguments, including equal local and base content', async () => {
    const storage = adapter()
    const initial = revision(), draft = workspace('draft')
    const sync = createWorkspaceSync(initial, storage, draft)
    initial.workspace.frames![0].members.length = 0
    draft.positions[0].x = 111
    const state = sync.snapshot()
    expect(state).toEqual({ base: revision(), local: workspace('draft'), dirty: true, status: 'ready' })
    state.base.version = 'tampered'
    state.local.routing = 'curve'
    storage.save.mockImplementation(async (input, expected) => {
      expect(expected).toBe('v1')
      expect(input).toEqual(workspace('draft'))
      input.data.title = 'rewritten'
      return { status: 'saved', version: 'v2' }
    })
    await sync.save()
    const result = sync.snapshot()
    result.local.frames![0].members.pop()
    expect(result.base).toEqual(revision('v2', 'draft'))
    result.base.workspace.positions.length = 0
    expect(sync.snapshot()).toEqual({
      status: 'ready', base: revision('v2', 'draft'), local: workspace('draft'), dirty: false,
    })
  })

  it('captures the submitted version before notifying listeners and preserves later edits', async () => {
    const storage = adapter(), gate = deferred<WorkspaceSaveResult>()
    storage.save.mockReturnValueOnce(gate.promise).mockResolvedValueOnce({ status: 'saved', version: 'v3' })
    const sync = createWorkspaceSync(revision(), storage)
    const events: string[] = []
    const off = sync.subscribe(() => {
      const { status, local } = sync.snapshot()
      events.push(status + '/' + local.data.title)
      if (status === 'saving' && local.data.title === 'sent') sync.edit(workspace('next'))
    })
    await sync.save()
    sync.edit(workspace('original'))
    expect(events).toEqual([])
    sync.edit(workspace('sent'))
    const pending = sync.save()
    await sync.save()
    await sync.refresh()
    expect(storage.save).toHaveBeenCalledExactlyOnceWith(workspace('sent'), 'v1')
    expect(storage.load).not.toHaveBeenCalled()
    expect(sync.snapshot()).toMatchObject({ status: 'saving', local: workspace('next'), dirty: true })
    gate.resolve({ status: 'saved', version: 'v2' })
    await pending
    expect(sync.snapshot()).toEqual({
      status: 'ready', base: revision('v2', 'sent'), local: workspace('next'), dirty: true,
    })
    expect(events).toEqual(['ready/sent', 'saving/sent', 'saving/next', 'ready/next'])
    off()
    off()
    await sync.save()
    expect(storage.save).toHaveBeenLastCalledWith(workspace('next'), 'v2')
    expect(sync.snapshot().dirty).toBe(false)
    expect(events).toHaveLength(4)
  })

  it('restoring the old base during a write is dirty relative to the new acknowledgement', async () => {
    const storage = adapter()
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v2' })
    const sync = createWorkspaceSync(revision(), storage, workspace('sent'))
    const pending = sync.save()
    sync.edit(workspace('original'))
    expect(sync.snapshot().dirty).toBe(false)
    await pending
    expect(sync.snapshot()).toMatchObject({ dirty: true, local: workspace('original'), base: revision('v2', 'sent') })
  })

  it('adopts a clean refresh and leaves dirty content alone if the server did not change', async () => {
    const storage = adapter(), current = revision('v2', 'published')
    storage.load.mockResolvedValueOnce(current).mockResolvedValueOnce(structuredClone(current))
    const sync = createWorkspaceSync(revision(), storage)
    await sync.refresh()
    current.workspace.positions.length = 0
    expect(sync.snapshot()).toEqual({
      status: 'ready', dirty: false, base: revision('v2', 'published'), local: workspace('published'),
    })
    sync.edit(workspace('mine'))
    await sync.refresh()
    expect(sync.snapshot()).toEqual({ status: 'ready', dirty: true, base: revision('v2', 'published'), local: workspace('mine') })
  })

  it('conflicts on a refresh that races a local edit and requires a separate save after resolving', async () => {
    const storage = adapter(), gate = deferred<WorkspaceVersion>()
    storage.load.mockReturnValueOnce(gate.promise)
    storage.save.mockResolvedValueOnce({ status: 'saved', version: 'v3' })
    const sync = createWorkspaceSync(revision(), storage)
    const pending = sync.refresh()
    sync.edit(workspace('mine'))
    await sync.refresh()
    await sync.save()
    expect(sync.snapshot().status).toBe('loading')
    expect(storage.load).toHaveBeenCalledTimes(1)
    const theirs = revision('v2', 'theirs')
    gate.resolve(theirs)
    await pending
    theirs.workspace.data.title = 'mutated'
    sync.snapshot().remote!.workspace.positions.pop()
    expect(sync.snapshot()).toEqual({
      status: 'conflict', dirty: true, base: revision(), local: workspace('mine'), remote: revision('v2', 'theirs'),
    })
    sync.edit(workspace('updated draft'))
    await sync.save()
    expect(sync.snapshot().status).toBe('conflict')
    const merged = workspace('merged')
    sync.resolve(merged)
    merged.data.title = 'mutated'
    expect(sync.snapshot()).toEqual({ status: 'ready', dirty: true, base: revision('v2', 'theirs'), local: workspace('merged') })
    expect(storage.save).not.toHaveBeenCalled()
    await sync.save()
    expect(storage.save).toHaveBeenCalledExactlyOnceWith(workspace('merged'), 'v2')
    expect(sync.snapshot().dirty).toBe(false)
  })

  it('retains a pending conflict through a failed refresh and can explicitly discard the local draft', async () => {
    const storage = adapter(), current = revision('v2', 'other')
    storage.save.mockResolvedValueOnce({ status: 'conflict', current })
    storage.load.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(revision('v3', 'newer'))
    const sync = createWorkspaceSync(revision(), storage, workspace('draft'))
    await sync.save()
    expect(sync.snapshot()).toMatchObject({ status: 'conflict', remote: current, local: workspace('draft') })
    await sync.refresh()
    expect(sync.snapshot()).toMatchObject({ status: 'error', error: 'offline', remote: current })
    await sync.save()
    const second = sync.refresh()
    expect(() => sync.resolve(current.workspace)).toThrow()
    await second
    const state = sync.snapshot()
    expect(state.status).toBe('conflict')
    expect(state).not.toHaveProperty('error')
    sync.resolve(state.remote!.workspace)
    await sync.save()
    expect(storage.save).toHaveBeenCalledTimes(1)
    expect(sync.snapshot()).toEqual({ status: 'ready', dirty: false, base: revision('v3', 'newer'), local: workspace('newer') })
  })

  it('does not silently replace a reverted edit when a timed-out write was followed by another writer', async () => {
    const storage = adapter()
    const sync = createWorkspaceSync(revision(), storage, workspace('submitted'))
    storage.save.mockRejectedValueOnce(new Error('offline'))
    await sync.save()
    sync.edit(workspace('original'))
    storage.load.mockRejectedValueOnce(new Error('still offline')).mockResolvedValueOnce(revision('v3', 'other'))
    await sync.refresh()
    await sync.refresh()
    expect(sync.snapshot()).toMatchObject({
      status: 'conflict', local: workspace('original'), remote: revision('v3', 'other'), base: revision(),
    })
  })

  it('accepts an already-persisted copy on retry after a lost acknowledgement', async () => {
    const storage = adapter()
    storage.save.mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ status: 'conflict', current: revision('v2', 'mine') })
    const sync = createWorkspaceSync(revision(), storage, workspace('mine'))
    await sync.save()
    expect(sync.snapshot()).toMatchObject({ status: 'error', error: 'timeout', dirty: true, base: revision() })
    expect(storage.save).toHaveBeenCalledTimes(1)
    await sync.save()
    expect(sync.snapshot()).toEqual({ status: 'ready', dirty: false, base: revision('v2', 'mine'), local: workspace('mine') })
    expect(storage.save.mock.calls.map(([, version]) => version)).toEqual(['v1', 'v1'])
  })

  it('keeps newer edits dirty when a conflict reply matches the submitted snapshot', async () => {
    const storage = adapter()
    storage.save.mockResolvedValueOnce({ status: 'conflict', current: revision('v2', 'sent') })
    storage.load.mockResolvedValueOnce(revision('v3', 'latest'))
    const sync = createWorkspaceSync(revision(), storage, workspace('sent'))
    const pending = sync.save()
    sync.edit(workspace('latest'))
    await pending
    expect(sync.snapshot()).toEqual({ status: 'ready', dirty: true, base: revision('v2', 'sent'), local: workspace('latest') })
    await sync.refresh()
    expect(sync.snapshot()).toEqual({ status: 'ready', dirty: false, base: revision('v3', 'latest'), local: workspace('latest') })
  })

  it('keeps denied edits local and only retries when asked', async () => {
    const storage = adapter()
    storage.save.mockResolvedValueOnce({ status: 'denied' }).mockResolvedValueOnce({ status: 'saved', version: 'v2' })
    const sync = createWorkspaceSync(revision(), storage, workspace('draft'))
    await sync.save()
    sync.edit(workspace('later'))
    expect(sync.snapshot()).toEqual({ status: 'denied', dirty: true, base: revision(), local: workspace('later') })
    expect(storage.save).toHaveBeenCalledTimes(1)
    await sync.save()
    expect(storage.save).toHaveBeenLastCalledWith(workspace('later'), 'v1')
    expect(sync.snapshot().status).toBe('ready')
  })

  it('validates inbound versions and workspaces before changing any retained content', async () => {
    const bad = workspace('bad')
    bad.positions[0].x = NaN
    const storage = adapter()
    expect(() => createWorkspaceSync(revision(), storage, bad)).toThrow(TypeError)
    expect(() => createWorkspaceSync({ ...revision(), version: 9 as never }, storage)).toThrow(TypeError)
    expect(() => createWorkspaceSync(revision(), {} as WorkspaceStorage)).toThrow(TypeError)
    const sync = createWorkspaceSync(revision(), storage, workspace('mine'))
    expect(() => sync.resolve(workspace('arbitrary'))).toThrow()
    expect(() => sync.edit(bad)).toThrow(TypeError)
    storage.save.mockResolvedValueOnce({ status: 'saved', version: null as never })
      .mockResolvedValueOnce({ status: 'conflict', current: revision('v2', 'other') })
    storage.load.mockResolvedValueOnce({ version: 'v2', workspace: bad })
    await sync.save()
    expect(sync.snapshot()).toMatchObject({ status: 'error', base: revision(), dirty: true })
    await sync.refresh()
    expect(sync.snapshot()).toMatchObject({ status: 'error', base: revision(), local: workspace('mine') })
    await sync.save()
    const pending = sync.snapshot()
    expect(pending.status).toBe('conflict')
    expect(() => sync.resolve(bad)).toThrow(TypeError)
    expect(sync.snapshot()).toEqual(pending)
  })
})
