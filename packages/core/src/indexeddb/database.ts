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

export function validVersion(token: unknown): token is string {
  return typeof token === 'string' && /^"v[1-9]\d*"$/.test(token)
}

export function decode(record: WorkspaceVersion): WorkspaceVersion {
  try {
    const { version, workspace } = record
    if (!validVersion(version)) throw new TypeError('Invalid version')
    return { version, workspace: copy(workspace) }
  } catch (cause) {
    throw new IndexedDBWorkspaceError('invalid-record', cause)
  }
}

export type RequestHandler = <T>(query: IDBRequest<T>, onSuccess: (value: T) => void) => void

// 在事件回调中发起后续请求，保持事务活跃。单个请求成功后事务仍可能中止。
export function transaction<T>(db: IDBDatabase, mode: 'readonly' | 'readwrite',
  run: (store: IDBObjectStore, observe: RequestHandler, complete: (value: T) => void) => void) {
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction, problem: unknown, result: T
    try { tx = db.transaction(storeName, mode) } catch (cause) {
      reject(new IndexedDBWorkspaceError('transaction', cause))
      return
    }
    function guard(action: () => void) {
      try { action() } catch (cause) {
        problem = cause
        tx.abort()
      }
    }
    const observe: RequestHandler = (query, onSuccess) => {
      query.onsuccess = () => guard(() => onSuccess(query.result))
    }
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(problem instanceof IndexedDBWorkspaceError ? problem
      : new IndexedDBWorkspaceError('transaction', problem ?? tx.error))
    guard(() => {
      const store = tx.objectStore(storeName)
      if (store.keyPath !== null || store.autoIncrement) throw new IndexedDBWorkspaceError('schema')
      run(store, observe, value => { result = value })
    })
  })
}
