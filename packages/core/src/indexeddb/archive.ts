import type { IndexedDBWorkspaceRevision } from './types.js'
import { decode, transaction, validVersion, type RequestHandler } from './database.js'
import { IndexedDBWorkspaceError } from './error.js'
import type { WorkspaceVersion } from '../workspace-sync.js'

// 当前文档使用字符串键。历史版本用数组键，旧客户端仍可打开 v1 数据库。
// 按标识长度和标识本身排序，系统时钟回拨不会改变版本顺序。
const prefix = (key: string) => ['dtjoy-graph/archive-v1', key]
const range = (start: IDBValidKey[]) => IDBKeyRange.bound(start, [...start, []])
const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

function metadata(key: IDBValidKey): IndexedDBWorkspaceRevision {
  if (Array.isArray(key) && key.length === 7) {
    const [, , length, version, archivedAt, nodeCount, relationCount] = key
    if (validVersion(version) && version.length === length &&
        count(archivedAt) && count(nodeCount) && count(relationCount)) {
      return { version, archivedAt, nodeCount, relationCount }
    }
  }
  throw new IndexedDBWorkspaceError('invalid-record')
}

export function list(db: IDBDatabase, key: string) {
  return transaction<IndexedDBWorkspaceRevision[]>(db, 'readonly', (store, observe, complete) => {
    // 列表只读键，选中某版后再读取完整工作区。
    observe(store.getAllKeys(range(prefix(key))), keys => complete(keys.reverse().map(metadata)))
  })
}

export function load(db: IDBDatabase, key: string, version: string) {
  if (!validVersion(version)) throw new TypeError('Invalid archived version')
  return transaction<WorkspaceVersion>(db, 'readonly', (store, observe, complete) => {
    observe(store.openCursor(range([...prefix(key), version.length, version])), cursor => {
      if (!cursor) throw new IndexedDBWorkspaceError('missing')
      const info = metadata(cursor.key)
      const record = decode(cursor.value)
      if (record.version !== version || record.workspace.data.nodes.length !== info.nodeCount ||
          record.workspace.data.relations.length !== info.relationCount) {
        throw new IndexedDBWorkspaceError('invalid-record')
      }
      complete(record)
    })
  })
}

// 只在版本检查通过后调用，与当前文档写入共用同一事务。
export function archive(store: IDBObjectStore, observe: RequestHandler, key: string,
  previous: WorkspaceVersion, limit: number) {
  const start = prefix(key)
  const { version, workspace: { data } } = previous
  let advanced = false
  observe(store.openKeyCursor(range(start), 'prev'), cursor => {
    if (cursor && !advanced) {
      // 外部程序重置版本号后，保留已有历史并拒绝覆盖。
      const last = metadata(cursor.key).version
      if (last.length > version.length || (last.length === version.length && last >= version)) {
        throw new IndexedDBWorkspaceError('invalid-record')
      }
      if (limit > 1) {
        advanced = true
        cursor.advance(limit - 1)
        return
      }
    }
    if (cursor) store.delete(IDBKeyRange.bound(start, cursor.key))
    store.add(previous, [...start, version.length, version, Date.now(), data.nodes.length, data.relations.length])
  })
}
