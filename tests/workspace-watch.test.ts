import { describe, expect, it, vi } from 'vitest'
import { createGraphWorkspace } from 'dtjoy-graph/headless'
import { createWorkspaceSession, type WorkspaceSession, type WorkspaceStorage, type WorkspaceVersion } from 'dtjoy-graph/session'

function document(version: string, label: string): WorkspaceVersion {
  const workspace = createGraphWorkspace({
    version: 2, layers: [{ id: 'app', name: 'Services' }],
    nodes: [{ id: 'pay', label, layer: 'app' }], relations: [],
  })
  return { version, workspace }
}

function open() {
  const storage = { load: vi.fn<WorkspaceStorage['load']>(), save: vi.fn<WorkspaceStorage['save']>() }
  const stop = vi.fn()
  let changed!: () => void
  const session = createWorkspaceSession(document('1', 'Original'), storage, {
    watch(fn) { changed = fn; return stop },
  })
  return { session, storage, changed, stop }
}

function until(session: WorkspaceSession, status: string) {
  return new Promise<void>(resolve => {
    const off = session.subscribe(() => {
      if (session.getSnapshot().status !== status) return
      off()
      resolve()
    })
  })
}

describe('workspace storage invalidation', () => {
  it('coalesces synchronous signals and lets an explicit refresh consume a pending signal', async () => {
    const { session, storage, changed } = open()
    expect(storage.load).not.toHaveBeenCalled()
    storage.load.mockResolvedValueOnce(document('2', 'New'))
    changed()
    changed()
    expect(await session.refresh()).toMatchObject({ version: '2', dirty: false })
    expect(storage.load).toHaveBeenCalledOnce()
    expect(session.editor.snapshot().data.nodes[0].label).toBe('New')
    expect(storage.save).not.toHaveBeenCalled()
    session.dispose()
  })

  it('reads once after a burst received during a save and preserves the intervening edit', async () => {
    const { session, storage, changed } = open()
    let accept!: () => void
    storage.save.mockImplementationOnce(() => new Promise(resolve => {
      accept = () => resolve({ status: 'saved', version: '2' })
    }))
    storage.load.mockResolvedValueOnce(document('3', 'Remote'))
    session.editor.commit({ lockedIds: ['pay'] })
    const first = session.save()
    session.editor.undo()
    changed()
    changed()
    await Promise.resolve()
    expect(storage.load).not.toHaveBeenCalled()
    const complete = until(session, 'conflict')
    accept()
    await first
    await complete
    expect(session.getSnapshot()).toMatchObject({ version: '2', remoteVersion: '3', dirty: true })
    expect(session.editor.snapshot()).toEqual(document('1', 'Original').workspace)
    expect(storage.load).toHaveBeenCalledOnce()
    expect(storage.save).toHaveBeenCalledOnce()
    session.dispose()
  })

  it('queues a new read when the notification arrives after a read has begun', async () => {
    const { session, storage, changed } = open()
    let release!: (result: WorkspaceVersion) => void
    storage.load.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
      .mockResolvedValueOnce(document('3', 'Newest'))
    const loading = until(session, 'loading')
    changed()
    changed()
    await loading
    changed()
    changed()
    expect(storage.load).toHaveBeenCalledOnce()
    const again = until(session, 'loading')
    release(document('2', 'Older'))
    await again
    await session.refresh()
    expect(session.getSnapshot()).toMatchObject({ version: '3', status: 'ready' })
    expect(storage.load).toHaveBeenCalledTimes(2)
    session.dispose()
  })

  it('flushes an undo after the trailing read confirms the in-flight write', async () => {
    const { session, storage, changed } = open()
    let acknowledge!: () => void
    let release!: () => void
    storage.save.mockImplementationOnce(() => new Promise(resolve => {
      acknowledge = () => resolve({ status: 'saved', version: '2' })
    })).mockResolvedValueOnce({ status: 'saved', version: '3' })
    session.editor.commit({ lockedIds: ['pay'] })
    const sent = session.editor.snapshot()
    storage.load.mockImplementationOnce(() => new Promise(resolve => {
      release = () => resolve({ workspace: sent, version: '2' })
    }))
    const first = session.save()
    session.editor.undo()
    changed()
    changed()
    const complete = session.flush()
    acknowledge()
    await first
    expect(session.getSnapshot().status).toBe('loading')
    expect(storage.save).toHaveBeenCalledOnce()
    release()
    expect(await complete).toMatchObject({ status: 'ready', version: '3', dirty: false })
    expect(storage.save).toHaveBeenCalledTimes(2)
    expect(storage.save).toHaveBeenLastCalledWith(document('1', 'Original').workspace, '2')
    expect(storage.load).toHaveBeenCalledOnce()
    session.dispose()
  })

  it('checks a queued invalidation before flushing a local edit and never overwrites a newer file', async () => {
    const { session, storage, changed } = open()
    storage.load.mockResolvedValueOnce(document('2', 'Newer'))
    session.editor.commit({ lockedIds: ['pay'] })
    changed()
    const result = await session.flush()
    expect(result).toMatchObject({ status: 'conflict', version: '1', remoteVersion: '2', dirty: true })
    expect(storage.save).not.toHaveBeenCalled()
    expect(session.editor.snapshot().lockedIds).toEqual(['pay'])
    session.dispose()
  })

  it('waits for a notification during its own write and surfaces any follow-up read failure', async () => {
    const { session, storage, changed } = open()
    storage.save.mockImplementationOnce(async () => {
      changed()
      return { status: 'saved', version: '2' }
    })
    storage.load.mockRejectedValueOnce(new Error('cannot confirm'))
    session.editor.commit({ lockedIds: ['pay'] })
    const result = await session.flush()
    expect(result).toMatchObject({ status: 'error', version: '2', dirty: false, error: 'cannot confirm' })
    expect(storage.load).toHaveBeenCalledOnce()
    expect(storage.save).toHaveBeenCalledOnce()
    session.dispose()
  })

  it('does not chase an unbounded series of invalidations or save through an active read', async () => {
    const { session, storage, changed } = open()
    storage.load.mockImplementationOnce(async () => { changed(); return document('1', 'Original') })
      .mockImplementationOnce(async () => { changed(); return document('1', 'Original') })
    let release!: () => void
    storage.load.mockImplementationOnce(() => new Promise(resolve => {
      release = () => resolve(document('1', 'Original'))
    }))
    session.editor.commit({ lockedIds: ['pay'] })
    changed()
    const result = await session.flush()
    expect(result).toMatchObject({ status: 'loading', dirty: true })
    expect(storage.load).toHaveBeenCalledTimes(3)
    expect(storage.save).not.toHaveBeenCalled()
    const last = session.refresh()
    release()
    expect(await last).toMatchObject({ status: 'ready', dirty: true })
    session.dispose()
  })

  it('drops queued refreshes on dispose and detaches the observer exactly once', async () => {
    const { session, storage, changed, stop } = open()
    changed()
    session.dispose()
    session.dispose()
    changed()
    await Promise.resolve()
    expect(storage.load).not.toHaveBeenCalled()
    expect(stop).toHaveBeenCalledOnce()
    expect(session.getSnapshot().status).toBe('disposed')
  })

  it('does not leave an active callback if subscribing fails', async () => {
    const storage = { load: vi.fn(), save: vi.fn() }
    expect(() => createWorkspaceSession(document('1', 'Initial'), storage, {
      watch(fn) { fn(); throw new Error('no connection') },
    })).toThrow('no connection')
    await Promise.resolve()
    expect(storage.load).not.toHaveBeenCalled()
  })
})
