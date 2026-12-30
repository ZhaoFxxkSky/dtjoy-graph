import type { IndexedDBWorkspaceOptions, IndexedDBWorkspaceStorage } from './types.js'
import { copy, openDatabase } from './database.js'
import { transact } from './document.js'
import { list, load } from './archive.js'
import { IndexedDBWorkspaceError } from './error.js'

export type { IndexedDBWorkspaceOptions, IndexedDBWorkspaceStorage, IndexedDBWorkspaceRevision } from './types.js'
export { IndexedDBWorkspaceError, type IndexedDBWorkspaceErrorCode } from './error.js'

function name(value: string) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Expected a non-empty workspace key or database name')
  return value
}

/** Open one workspace in a dedicated IndexedDB database. Operations are
 * conditional across tabs even without BroadcastChannel support. */
export async function openIndexedDBWorkspaceStorage(
  key: string, options: IndexedDBWorkspaceOptions = {},
): Promise<IndexedDBWorkspaceStorage> {
  name(key)
  const database = name(options.database ?? 'dtjoy-graph-workspaces-v1')
  const retain = options.retainVersions === undefined ? 0 : options.retainVersions
  // cursor.advance 的位移参数为无符号长整型。
  if (!Number.isInteger(retain) || retain < 0 || retain > 0xffff_ffff) throw new RangeError('Invalid workspace retention')
  const initial = options.initial === undefined ? undefined : copy(options.initial)
  const db = await openDatabase(database)
  const listeners = new Set<() => void>()
  let closed = false, pending = 0
  let channel: BroadcastChannel | undefined
  function close() {
    if (closed) return
    closed = true
    db.close()
    listeners.clear()
    if (!pending) channel?.close()
  }
  db.onversionchange = db.onclose = close

  function checkOpen() {
    if (closed) throw new IndexedDBWorkspaceError('closed')
  }

  try {
    await transact(db, key, initial && { init: initial })
    checkOpen()
  } catch (cause) {
    close()
    throw cause
  }

  // Send an invalidation only. Never broadcast graph data, tokens or choices.
  try {
    channel = new BroadcastChannel('dtjoy-graph:' + JSON.stringify([database, key]))
    channel.onmessage = () => {
      for (const listener of [...listeners]) {
        try { listener() } catch (cause) { console.error('Workspace notification failed', cause) }
      }
    }
  } catch { /* Conditional writes also work when messaging is unavailable. */ }

  const storage: IndexedDBWorkspaceStorage = {
    get closed() { return closed },
    get notifications() { return !closed && !!channel },
    async load() {
      checkOpen()
      return (await transact(db, key)).current
    },
    async listArchivedVersions() {
      checkOpen()
      return list(db, key)
    },
    async loadArchivedVersion(version) {
      checkOpen()
      return load(db, key, version)
    },
    async save(workspace, version) {
      checkOpen()
      const save = { version, workspace: copy(workspace) }
      pending++
      try {
        const { current, written } = await transact(db, key, { save, retain })
        if (!written) return { status: 'conflict', current }
        // A failed notification cannot turn a committed write into an error.
        try { channel?.postMessage(null) } catch { /* Load again on focus. */ }
        return { status: 'saved', version: current.version }
      } finally {
        pending--
        if (!pending && closed) channel?.close()
      }
    },
    subscribe(listener) {
      checkOpen()
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    close,
  }
  return Object.freeze(storage)
}
