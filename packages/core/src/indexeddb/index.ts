import type { GraphWorkspace } from '../workspace.js'
import type { WorkspaceStorage } from '../workspace-sync.js'
import { copy, openDatabase, transact } from './database.js'
import { IndexedDBWorkspaceError } from './error.js'

export { IndexedDBWorkspaceError, type IndexedDBWorkspaceErrorCode } from './error.js'

export interface IndexedDBWorkspaceOptions {
  /** A dedicated database. Defaults to "dtjoy-graph-workspaces-v1". */
  database?: string
  /** Seed a missing document once. Existing records never get replaced on open. */
  initial?: GraphWorkspace
}

export interface IndexedDBWorkspaceStorage extends WorkspaceStorage {
  readonly closed: boolean
  /** Whether other open handles can signal changes in this browser. */
  readonly notifications: boolean
  /** Invalidation hints from other handles. Read the document to obtain the trusted version. */
  subscribe(listener: () => void): () => void
  /** Reject new requests, finish pending transactions and release the connection. */
  close(): void
}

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
    async save(workspace, version) {
      checkOpen()
      const save = { version, workspace: copy(workspace) }
      pending++
      try {
        const { current, written } = await transact(db, key, { save })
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
