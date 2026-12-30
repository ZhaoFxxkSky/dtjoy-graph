import { describe, expect, it, vi } from 'vitest'
import { createGraphWorkspace } from 'dtjoy-graph/headless'
import { createWorkspaceSession, restoreWorkspaceSession, type WorkspaceStorage, type WorkspaceVersion } from 'dtjoy-graph/session'

const key = 'team-a/document-1'
const file = (label: string) => createGraphWorkspace({
  version: 2, layers: [{ id: 'layer', name: 'Main' }],
  nodes: [{ id: 'a', layer: 'layer', label }], relations: [],
})
const base = { version: '1', workspace: file('Original') }
const remote = { version: '2', workspace: file('Remote') }
const store = () => ({ load: vi.fn<WorkspaceStorage['load']>(), save: vi.fn<WorkspaceStorage['save']>() })
const detached = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

describe('recoverable workspace drafts', () => {
  it('exports only durable changes, binds the document key and restores without navigation, policies or history', () => {
    const storage = store()
    const session = createWorkspaceSession(base, storage)
    session.instance.update({ selectedIds: ['a'] })
    expect(session.exportDraft(key)).toBeNull()
    session.editor.commit({ lockedIds: ['a'] })
    const draft = session.exportDraft(key)!
    expect(draft).toEqual({
      schema: 'dtjoy-graph/session-draft-v1', key, base,
      local: { ...base.workspace, lockedIds: ['a'] },
    })
    const recovered = restoreWorkspaceSession(key, detached(draft), storage, { canEdit: () => false })
    draft.local.data.nodes.length = 0
    expect(recovered.editor.snapshot()).toEqual(session.editor.snapshot())
    expect(recovered.editor.writable).toBe(false)
    expect(recovered.editor.canUndo).toBe(false)
    expect(recovered.instance.getSnapshot().selectedIds).toEqual([])
    expect(recovered.getSnapshot()).toMatchObject({ status: 'ready', dirty: true, revision: 0, scheduled: false })
    expect(storage.save).not.toHaveBeenCalled()
    expect(storage.load).not.toHaveBeenCalled()
    session.editor.undo()
    expect(session.exportDraft(key)).toBeNull()
  })

  it('requires the old base, every valid workspace, the matching key and a single recovery scenario', () => {
    const storage = store(), watch = vi.fn()
    const session = createWorkspaceSession(base, storage, { draft: file('Changed') })
    const draft = session.exportDraft(key)!
    expect(() => session.exportDraft('  ')).toThrow(TypeError)
    expect(() => restoreWorkspaceSession('team-b/document-1', draft, storage, { watch })).toThrow(/key mismatch/)
    for (const input of [
      null, 'hello', [], {}, { ...draft, schema: 'unsupported' }, { ...draft, base: undefined },
      { ...draft, base: { ...base, version: 3 } }, { ...draft, local: undefined }, { ...draft, local: {} },
      { ...draft, remote: { version: '2', workspace: {} } }, { ...draft, submitted: {} },
      { ...draft, remote, submitted: remote.workspace },
    ]) {
      expect(() => restoreWorkspaceSession(key, input, storage, { watch })).toThrow(TypeError)
    }
    expect(watch).not.toHaveBeenCalled()
    expect(storage.load).not.toHaveBeenCalled()
    expect(storage.save).not.toHaveBeenCalled()
  })

  it('preserves an unresolved remote while offline even if undo made the local file clean', async () => {
    const storage = store()
    const session = createWorkspaceSession(base, storage)
    session.editor.commit({ lockedIds: ['a'] })
    storage.load.mockResolvedValueOnce(remote).mockRejectedValueOnce(Error('offline'))
    await session.refresh()
    session.editor.undo()
    expect(session.editor.dirty).toBe(false)
    const draft = session.exportDraft(key)!
    expect(draft.remote).toEqual(remote)
    const resumed = restoreWorkspaceSession(key, detached(draft), storage)
    const conflict = resumed.getSnapshot()
    expect(conflict).toMatchObject({ status: 'conflict', remoteVersion: '2' })
    const offline = await resumed.refresh()
    expect(offline).toMatchObject({ status: 'error', remoteVersion: '2' })
    expect(resumed.exportDraft(key)).toEqual(draft)
    expect(() => resumed.resolve(conflict, 'local')).toThrow(/stale/)
    resumed.resolve(offline, 'remote')
    expect(resumed.exportDraft(key)).toBeNull()
    expect(storage.save).not.toHaveBeenCalled()
  })

  it.each(['accepted', 'absent', 'other'] as const)('protects an interrupted save followed by undo when the write was %s', async outcome => {
    const storage = store()
    let finish!: (result: { status: 'saved', version: string }) => void
    storage.save.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const session = createWorkspaceSession(base, storage)
    session.editor.commit({ lockedIds: ['a'] })
    const submitted = session.editor.snapshot()
    const pending = session.save()
    session.editor.undo()
    const draft = session.exportDraft(key)
    expect(draft).toMatchObject({ key, submitted, local: base.workspace })
    session.dispose()
    finish({ status: 'saved', version: '2' })
    await pending
    const restored = restoreWorkspaceSession(key, detached(draft), storage)
    expect(await restored.flush()).toMatchObject({ status: 'error', dirty: false })
    const versions: Record<typeof outcome, WorkspaceVersion> = {
      accepted: { version: '2', workspace: submitted }, absent: base, other: remote,
    }
    storage.load.mockResolvedValueOnce(versions[outcome])
    const result = await restored.refresh()
    expect(restored.editor.snapshot()).toEqual(base.workspace)
    expect(storage.save).toHaveBeenCalledTimes(1)
    if (outcome === 'accepted') {
      expect(result).toMatchObject({ status: 'ready', version: '2', dirty: true })
      expect(restored.exportDraft(key)).not.toHaveProperty('submitted')
      storage.save.mockResolvedValueOnce({ status: 'saved', version: '3' })
      await restored.save()
      expect(storage.save).toHaveBeenLastCalledWith(base.workspace, '2')
      expect(restored.exportDraft(key)).toBeNull()
    } else if (outcome === 'absent') {
      expect(result).toMatchObject({ status: 'ready', version: '1', dirty: false })
      expect(restored.exportDraft(key)).toBeNull()
    } else {
      expect(result).toMatchObject({ status: 'conflict', version: '1', remoteVersion: '2' })
      expect(restored.exportDraft(key)?.remote).toEqual(remote)
    }
  })

  it('distinguishes explicit denial from a lost acknowledgement', async () => {
    const storage = store()
    const session = createWorkspaceSession(base, storage, { draft: file('Edit') })
    storage.save.mockResolvedValueOnce({ status: 'denied' }).mockRejectedValueOnce(Error('offline'))
    await session.save()
    expect(session.exportDraft(key)).not.toHaveProperty('submitted')
    await session.save()
    expect(session.exportDraft(key)?.submitted).toEqual(file('Edit'))
  })
})
