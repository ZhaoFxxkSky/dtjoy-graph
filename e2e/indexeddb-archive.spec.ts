import { expect, test } from '@playwright/test'
import { openFixture } from './fixtures/open-graph'

test.beforeEach(async ({ page }) => {
  await openFixture(page, '', 'indexeddb')
  await page.waitForFunction(() => !!window.idbTest)
})

test('archives only opted-in commits and trims by version across reloads and v9 → v10', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { open, file, code } = window.idbTest
    const basic = await open('seed')
    await basic.save(file('two'), '"v1"')
    const empty = await basic.listArchivedVersions()
    const writer = await open(undefined, 'payment', 3)
    const other = await open('sibling', 'payment-2', 2)
    await other.save(file('sibling-2'), '"v1"')
    for (let i = 2; i < 13; i++) {
      const r = await writer.save(file('new-' + (i + 1)), '"v' + i + '"')
      if (r.status !== 'saved') throw Error(r.status)
    }
    const list = await writer.listArchivedVersions()
    const read = await writer.loadArchivedVersion('"v11"')
    read.workspace.data.title = 'mutated'
    const again = await writer.loadArchivedVersion('"v11"')
    const evicted = await code(writer.loadArchivedVersion('"v9"'))
    const live = await code(writer.loadArchivedVersion('"v13"'))
    const stale = await writer.save(file('stale'), '"v12"')
    // A connection that did not opt in neither creates nor clears archives.
    await basic.save(file('untracked'), '"v13"')
    const preserved = await basic.listArchivedVersions()
    const neighbor = await other.loadArchivedVersion('"v1"')
    writer.close()
    basic.close()
    other.close()
    return { empty, list, again, evicted, live, stale: stale.status, preserved, neighbor }
  })
  expect(result.empty).toEqual([])
  expect(result.list.map(v => v.version)).toEqual(['"v12"', '"v11"', '"v10"'])
  for (const item of result.list) {
    expect(item).toEqual({ version: item.version, archivedAt: expect.any(Number), nodeCount: 1, relationCount: 0 })
    expect(item.archivedAt).toBeGreaterThan(0)
  }
  expect(result.preserved).toEqual(result.list)
  expect(result.again.workspace.data.title).toBe('new-11')
  expect(result.neighbor.workspace.data.title).toBe('sibling')
  expect(result.stale).toBe('conflict')
  expect(result.evicted).toBe('missing')
  expect(result.live).toBe('missing')
  await page.reload()
  await page.waitForFunction(() => !!window.idbTest)
  const after = await page.evaluate(async () => {
    const { open, file, code } = window.idbTest
    const store = await open(undefined, 'payment', 1)
    const before = await store.listArchivedVersions()
    await store.save(file('latest'), '"v14"')
    const last = await store.listArchivedVersions()
    const previous = await store.loadArchivedVersion('"v14"')
    store.close()
    return {
      before, last, previous, closedList: await code(store.listArchivedVersions()),
      closedRead: await code(store.loadArchivedVersion('"v14"')),
    }
  })
  expect(after.before).toEqual(result.list)
  expect(after.last.map(v => v.version)).toEqual(['"v14"'])
  expect(after.previous.workspace.data.title).toBe('untracked')
  expect([after.closedList, after.closedRead]).toEqual(['closed', 'closed'])
})

test('one archived copy per winning write, with version-checked restoration after competing edits', async ({ page, context }) => {
  const peer = await context.newPage()
  await openFixture(peer, '', 'indexeddb')
  await peer.waitForFunction(() => !!window.idbTest)
  await Promise.all([page, peer].map(p => p.evaluate(async () => {
    window.idbStore = await window.idbTest.open('start', 'orders', 4)
  })))
  const writes = await Promise.all([page, peer].map((p, i) => p.evaluate(async title =>
    window.idbStore.save(window.idbTest.file(title), '"v1"'), 'writer-' + i)))
  expect(writes.map(r => r.status).sort()).toEqual(['conflict', 'saved'])
  const winner = 'writer-' + writes.findIndex(x => x.status === 'saved')
  const staged = await page.evaluate(async () => {
    const store = window.idbStore
    const rows = await store.listArchivedVersions()
    const session = window.idbEditor = window.idbTest.createWorkspaceSession(await store.load(), store)
    const expected = session.getSnapshot()
    const entry = await store.loadArchivedVersion(rows[0].version)
    session.restore(expected, entry.workspace)
    const before = session.getSnapshot()
    session.editor.undo()
    const undone = session.getSnapshot()
    session.editor.redo()
    return { rows, before, undone, live: await store.load(), local: session.editor.snapshot() }
  })
  expect(staged.rows.map(r => r.version)).toEqual(['"v1"'])
  expect(staged.before).toMatchObject({ dirty: true, version: '"v2"', revision: 1 })
  expect(staged.undone.dirty).toBe(false)
  expect(staged.live.workspace.data.title).toBe(winner)
  expect(staged.local.data.title).toBe('start')
  await peer.evaluate(() => window.idbStore.save(window.idbTest.file('new remote'), '"v2"'))
  const result = await page.evaluate(async () => {
    const session = window.idbEditor
    const conflict = await session.save()
    const remote = session.snapshot().remote
    session.resolve(conflict, 'local')
    const saved = await session.save()
    session.dispose()
    const list = await window.idbStore.listArchivedVersions()
    window.idbStore.close()
    return { conflict, remote, saved, list }
  })
  expect(result.conflict).toMatchObject({ status: 'conflict', version: '"v2"', remoteVersion: '"v3"' })
  expect(result.remote?.workspace.data.title).toBe('new remote')
  expect(result.saved).toMatchObject({ status: 'ready', version: '"v4"', dirty: false })
  expect(result.list.map(r => r.version)).toEqual(['"v3"', '"v2"', '"v1"'])
  const names = await peer.evaluate(async () => {
    const store = window.idbStore
    const files = await Promise.all([store.load(), ...['"v3"', '"v2"', '"v1"'].map(v => store.loadArchivedVersion(v))])
    store.close()
    return files.map(v => v.workspace.data.title)
  })
  expect(names).toEqual(['start', 'new remote', winner, 'start'])
})

test('an archive failure also rolls back pruning and the live version', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { open, file, code } = window.idbTest
    const store = await open('initial', 'atomic', 1)
    await store.save(file('written'), '"v1"')
    const list = await store.listArchivedVersions()
    const original = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (value: unknown, key?: IDBValidKey) {
      const request = original.call(this, value, key)
      if (Array.isArray(key)) request.transaction!.abort()
      return request
    }
    let failure: string
    try {
      failure = await code(store.save(file('aborted'), '"v2"'))
    } finally { IDBObjectStore.prototype.add = original }
    const current = await store.load()
    const after = await store.listArchivedVersions()
    const retained = await store.loadArchivedVersion('"v1"')
    const retry = await store.save(file('retried'), '"v2"')
    store.close()
    return { list, failure, current, after, retained, retry }
  })
  expect(result.failure).toBe('transaction')
  expect(result.after).toEqual(result.list)
  expect(result.current).toMatchObject({ version: '"v2"', workspace: { data: { title: 'written' } } })
  expect(result.retained.workspace.data.title).toBe('initial')
  expect(result.retry).toEqual({ status: 'saved', version: '"v3"' })
})

test('rejects invalid retention, version tokens and malformed snapshots without overwriting data', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { open, file, database, code } = window.idbTest
    const errors: string[] = []
    for (const limit of [-1, NaN, 1.5, Infinity, 2 ** 32]) {
      try { await open('wrong', 'invalid', limit) } catch (e) { errors.push((e as Error).name) }
    }
    const noSeed = await code(open(undefined, 'invalid'))
    const store = await open('base', 'docs', 2)
    await store.save(file('current'), '"v1"')
    for (const token of ['', 'v1', '"v01"']) {
      try { await store.loadArchivedVersion(token) } catch (e) { errors.push((e as Error).name) }
    }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database, 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = db.transaction('documents', 'readwrite')
    const documents = tx.objectStore('documents')
    const cursor = documents.openCursor()
    cursor.onsuccess = () => {
      const entry = cursor.result
      if (!entry) return
      if (Array.isArray(entry.key)) entry.update({ version: '"v7"', workspace: file('wrong') })
      else entry.continue()
    }
    // Simulate an old client resetting the version token outside this adapter.
    documents.put({ version: '"v1"', workspace: file('reset') }, 'docs')
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    db.close()
    const read = await code(store.loadArchivedVersion('"v1"'))
    const overwrite = await code(store.save(file('duplicate'), '"v1"'))
    const live = await store.load()
    store.close()
    return { errors, noSeed, read, overwrite, live }
  })
  expect(result.errors).toEqual([...Array(5).fill('RangeError'), ...Array(3).fill('TypeError')])
  expect(result.noSeed).toBe('missing')
  expect(result.read).toBe('invalid-record')
  expect(result.overwrite).toBe('invalid-record')
  expect(result.live.workspace.data.title).toBe('reset')
})
