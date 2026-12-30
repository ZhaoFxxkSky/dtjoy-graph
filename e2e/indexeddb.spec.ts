import { expect, test, type Page } from '@playwright/test'
import { openFixture } from './fixtures/open-graph'

async function ready(page: Page) {
  const { errors, requests } = await openFixture(page, '', 'indexeddb')
  await page.waitForFunction(() => !!window.idbTest)
  expect(requests.filter(url => /\/three[.\/]|\/(vue|react)\/graph/.test(url))).toEqual([])
  expect(errors).toEqual([])
}

async function connect(page: Page, title: string) {
  await ready(page)
  return page.evaluate(async value => {
    const store = window.idbStore = await window.idbTest.open(value)
    window.notices = []
    store.subscribe(async () => {
      const { workspace } = await store.load()
      window.notices.push(workspace.data.title as string)
    })
    return store.load()
  }, title)
}

const save = (page: Page, title: string, version: string) => page.evaluate(({ title, version }) =>
  window.idbStore.save(window.idbTest.file(title), version), { title, version })

test('two tabs atomically seed once and only one conditional write succeeds', async ({ page, context }) => {
  const peer = await context.newPage()
  const [left, right] = await Promise.all([connect(page, 'left'), connect(peer, 'right')])
  expect(left).toEqual(right)
  expect(['left', 'right']).toContain(left.workspace.data.title)
  const results = await Promise.all([save(page, 'A', left.version), save(peer, 'B', left.version)])
  expect(results.map(r => r.status).sort()).toEqual(['conflict', 'saved'])
  const index = results[0].status === 'saved' ? 0 : 1
  const winningTitle = index === 0 ? 'A' : 'B'
  const [winner, loser] = index === 0 ? [page, peer] : [peer, page]
  const current = await winner.evaluate(() => window.idbStore.load())
  expect(current.workspace.data.title).toBe(winningTitle)
  expect(results[index]).toEqual({ status: 'saved', version: current.version })
  expect(results[1 - index]).toEqual({ status: 'conflict', current })
  await expect.poll(() => loser.evaluate(() => window.notices)).toEqual([winningTitle])
  expect(await winner.evaluate(() => window.notices)).toEqual([])
  expect(await connect(loser, 'do not replace')).toEqual(current)
})

test('watching a second tab updates clean sessions and queues conflicting changes for explicit merge', async ({ page, context }) => {
  const peer = await context.newPage()
  const seed = await connect(page, 'seed')
  await connect(peer, 'unused')
  await page.evaluate(async () => {
    const store = window.idbStore
    window.idbEditor = window.idbTest.createWorkspaceSession(await store.load(), store, { watch: store.subscribe })
  })
  const snapshot = () => page.evaluate(() => window.idbEditor.getSnapshot())
  expect(await save(peer, 'remote', seed.version)).toEqual({ status: 'saved', version: '"v2"' })
  await expect.poll(snapshot).toMatchObject({ version: '"v2"', status: 'ready', dirty: false })
  await page.evaluate(() => window.idbEditor.editor.commit({ lockedIds: ['a'] }))
  expect(await save(peer, 'newer', '"v2"')).toEqual({ status: 'saved', version: '"v3"' })
  await expect.poll(snapshot).toMatchObject({ version: '"v2"', status: 'conflict', dirty: true, remoteVersion: '"v3"' })
  const merged = await page.evaluate(async () => {
    const session = window.idbEditor
    const expected = session.getSnapshot()
    const plan = session.previewMerge(expected)
    if (!plan.workspace) throw Error('Changes are disjoint')
    session.resolve(expected, plan.workspace)
    const result = await session.save()
    session.dispose()
    return result
  })
  expect(merged).toMatchObject({ version: '"v4"', status: 'ready', dirty: false })
  const stored = await peer.evaluate(() => window.idbStore.load())
  expect(stored.workspace).toMatchObject({ data: { title: 'newer' }, lockedIds: ['a'] })
  await save(peer, 'after close', stored.version)
  await expect.poll(() => page.evaluate(() => window.notices)).toContain('after close')
  expect(await snapshot()).toMatchObject({ status: 'disposed', version: '"v4"' })
})

test('reload after an interrupted acknowledgement recovers a pending undo without replaying the write', async ({ page }) => {
  await connect(page, 'initial')
  await page.evaluate(async () => {
    const store = window.idbStore
    const key = 'team-a/payment'
    let committed!: () => void
    const saved = new Promise<void>(resolve => { committed = resolve })
    const session = window.idbTest.createWorkspaceSession(await store.load(), {
      load: store.load,
      async save(workspace, version) {
        await store.save(workspace, version)
        committed()
        // The page will be closed before the acknowledgement reaches the editor.
        return new Promise<never>(() => {})
      },
    })
    session.subscribe(() => {
      const draft = session.exportDraft(key)
      if (draft) sessionStorage.setItem(key, JSON.stringify(draft))
      else sessionStorage.removeItem(key)
    })
    session.editor.commit({ lockedIds: ['a'] })
    void session.save()
    session.editor.undo()
    await saved
  })
  await page.reload()
  await page.waitForFunction(() => !!window.idbTest)
  const result = await page.evaluate(async () => {
    const store = await window.idbTest.open()
    const key = 'team-a/payment'
    const draft = JSON.parse(sessionStorage.getItem(key)!)
    const session = window.idbTest.restoreWorkspaceSession(key, draft, store)
    const before = await store.load()
    const checked = await session.refresh()
    const preserved = session.editor.snapshot()
    const written = await session.save()
    const after = await store.load()
    const clean = session.exportDraft(key) === null
    session.dispose()
    store.close()
    return { before, checked, preserved, written, after, clean }
  })
  expect(result.before).toMatchObject({ version: '"v2"', workspace: { lockedIds: ['a'] } })
  expect(result.checked).toMatchObject({ version: '"v2"', status: 'ready', dirty: true })
  expect(result.preserved).not.toHaveProperty('lockedIds')
  expect(result.written).toMatchObject({ version: '"v3"', status: 'ready', dirty: false })
  expect(result.after.workspace).toEqual(result.preserved)
  expect(result.clean).toBe(true)
})

test('write isolation, detached snapshots, separate keys and close during a pending transaction', async ({ page }) => {
  const initial = await connect(page, 'seed')
  const result = await page.evaluate(async version => {
    const { open, file, code } = window.idbTest
    const store = window.idbStore
    const other = await open('unrelated', 'other')
    const value = file('submitted')
    const send = store.save(value, version)
    value.data.nodes.length = 0
    store.close()
    store.close()
    const sent = await send
    const fresh = await open()
    const snapshot = await fresh.load()
    snapshot.workspace.data.title = 'mutated'
    const result = {
      sent, closed: store.closed, loaded: (await fresh.load()).workspace.data.title,
      closedRead: await code(store.load()), closedWrite: await code(store.save(file('late'), version)),
      other: (await other.load()).workspace.data.title, missing: await code(open(undefined, 'absent')),
    }
    fresh.close()
    other.close()
    return result
  }, initial.version)
  expect(result).toEqual({
    sent: { status: 'saved', version: '"v2"' }, closed: true, loaded: 'submitted',
    closedRead: 'closed', closedWrite: 'closed', other: 'unrelated', missing: 'missing',
  })
})

test('a failed transaction never acknowledges a write or changes its stored baseline', async ({ page }) => {
  const initial = await connect(page, 'intact')
  const result = await page.evaluate(async version => {
    const original = IDBCursor.prototype.update
    IDBCursor.prototype.update = function (input: unknown) {
      const request = original.call(this, input)
      request.transaction!.abort()
      return request
    }
    const store = window.idbStore
    try {
      const error = await window.idbTest.code(store.save(window.idbTest.file('aborted'), version))
      return { error, current: await store.load() }
    } finally { IDBCursor.prototype.update = original }
  }, initial.version)
  expect(result).toEqual({ error: 'transaction', current: initial })
})

test('corrupt records are preserved and schema upgrades close older handles', async ({ page }) => {
  const initial = await connect(page, 'first')
  const outcome = await page.evaluate(async version => {
    const { open, file, database, code } = window.idbTest
    const store = window.idbStore
    function connection(v: number) {
      return new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(database, v)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => resolve(req.result)
      })
    }
    const db = await connection(1)
    const damaged = { version, workspace: { schema: 'broken' } }
    const tx = db.transaction('documents', 'readwrite')
    tx.objectStore('documents').put(damaged, 'payment')
    tx.objectStore('documents').put(undefined, 'empty')
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
    const read = await code(store.load())
    const write = await code(store.save(file('replacement'), version))
    const seed = await code(open('new seed'))
    const empty = await code(open('new seed', 'empty'))
    const preserved = await new Promise((resolve, reject) => {
      const req = db.transaction('documents').objectStore('documents').get('payment')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    db.close()
    const newer = await connection(2)
    newer.close()
    return { read, write, seed, empty, preserved, closed: store.closed, incompatible: await code(open('other')) }
  }, initial.version)
  expect(outcome).toEqual({
    read: 'invalid-record', write: 'invalid-record', seed: 'invalid-record', empty: 'invalid-record',
    preserved: { version: initial.version, workspace: { schema: 'broken' } }, closed: true, incompatible: 'schema',
  })
})

test('conditional writes remain safe without cross-tab notifications', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'BroadcastChannel', { value: undefined }) })
  await ready(page)
  const result = await page.evaluate(async () => {
    const { open, file } = window.idbTest
    const left = await open('draft'), right = await open()
    const { version } = await right.load()
    await left.save(file('shared'), version)
    const conflict = await right.save(file('late'), version)
    const notifications = left.notifications || right.notifications
    left.close()
    right.close()
    return { conflict, notifications }
  })
  expect(result).toMatchObject({
    conflict: { status: 'conflict', current: { workspace: { data: { title: 'shared' } } } }, notifications: false,
  })
})
