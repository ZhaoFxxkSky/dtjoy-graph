import { createGraphWorkspace, readGraphWorkspace, type GraphWorkspace } from '../workspace.js'
import type { WorkspaceVersion } from '../workspace-sync.js'
import { IndexedDBWorkspaceError } from './error.js'

const storeName = 'documents'

export function openDatabase(name: string) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest
    try { request = globalThis.indexedDB.open(name, 1) } catch (cause) {
      reject(new IndexedDBWorkspaceError('unavailable', cause))
      return
    }
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new IndexedDBWorkspaceError('blocked'))
    }
    request.onupgradeneeded = () => {
      if (blocked) request.transaction?.abort()
      else request.result.createObjectStore(storeName)
    }
    request.onerror = () => {
      const code = request.error?.name === 'VersionError' ? 'schema' : 'unavailable'
      reject(new IndexedDBWorkspaceError(code, request.error))
    }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) return db.close()
      if (!db.objectStoreNames.contains(storeName)) {
        db.close()
        return reject(new IndexedDBWorkspaceError('schema'))
      }
      resolve(db)
    }
  })
}

export function copy(input: unknown): GraphWorkspace {
  const { data, view } = readGraphWorkspace(input)
  return createGraphWorkspace(data, view)
}

function decode(record: WorkspaceVersion): WorkspaceVersion {
  try {
    const { version, workspace } = record
    if (typeof version !== 'string' || !/^"v[1-9]\d*"$/.test(version)) throw new TypeError('Invalid version')
    return { version, workspace: copy(workspace) }
  } catch (cause) {
    throw new IndexedDBWorkspaceError('invalid-record', cause)
  }
}

type Operation = { init: GraphWorkspace } | { save: WorkspaceVersion } | undefined

/** A cursor distinguishes a missing key from a stored invalid value. The
 * revision check and the put run in the same transaction, with no await. */
export function transact(db: IDBDatabase, key: string, operation?: Operation) {
  return new Promise<{ current: WorkspaceVersion, written: boolean }>((resolve, reject) => {
    let tx: IDBTransaction, request: IDBRequest<IDBCursorWithValue | null>
    let current: WorkspaceVersion, problem: unknown, written = false
    try {
      tx = db.transaction(storeName, operation ? 'readwrite' : 'readonly')
      const store = tx.objectStore(storeName)
      if (store.keyPath !== null || store.autoIncrement) throw new IndexedDBWorkspaceError('schema')
      request = store.openCursor(key)
    } catch (cause) {
      reject(cause instanceof IndexedDBWorkspaceError ? cause : new IndexedDBWorkspaceError('transaction', cause))
      return
    }
    request.onsuccess = () => {
      try {
        const cursor = request.result
        if (!cursor) {
          if (!operation || !('init' in operation)) throw new IndexedDBWorkspaceError('missing')
          current = { version: '"v1"', workspace: operation.init }
          tx.objectStore(storeName).add(current, key)
        } else {
          current = decode(cursor.value)
          if (!operation || !('save' in operation) || operation.save.version !== current.version) return
          const number = BigInt(current.version.slice(2, -1)) + 1n
          current = { version: '"v' + number + '"', workspace: operation.save.workspace }
          cursor.update(current)
        }
        written = true
      } catch (cause) {
        problem = cause
        tx.abort()
      }
    }
    // A successful request may still be followed by a transaction abort.
    tx.oncomplete = () => resolve({ current, written })
    tx.onabort = () => reject(problem instanceof IndexedDBWorkspaceError ? problem
      : new IndexedDBWorkspaceError('transaction', problem ?? tx.error))
  })
}
