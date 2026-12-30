import type { GraphWorkspace } from '../workspace.js'
import type { WorkspaceVersion } from '../workspace-sync.js'
import { archive } from './archive.js'
import { decode, transaction } from './database.js'
import { IndexedDBWorkspaceError } from './error.js'

type Operation = { init: GraphWorkspace } | { save: WorkspaceVersion, retain: number }
type Result = { current: WorkspaceVersion, written: boolean }

// 游标区分缺少记录与值无效。版本比较、归档、修剪和更新在同一个事务中提交。
export function transact(db: IDBDatabase, key: string, operation?: Operation) {
  return transaction<Result>(db, operation ? 'readwrite' : 'readonly', (store, observe, complete) => {
    observe(store.openCursor(key), cursor => {
      if (!cursor) {
        if (!operation || !('init' in operation)) throw new IndexedDBWorkspaceError('missing')
        const current = { version: '"v1"', workspace: operation.init }
        store.add(current, key)
        return complete({ current, written: true })
      }
      const previous = decode(cursor.value)
      if (!operation || !('save' in operation) || operation.save.version !== previous.version) {
        return complete({ current: previous, written: false })
      }
      if (operation.retain) archive(store, observe, key, previous, operation.retain)
      const number = BigInt(previous.version.slice(2, -1)) + 1n
      const current = { version: '"v' + number + '"', workspace: operation.save.workspace }
      cursor.update(current)
      complete({ current, written: true })
    })
  })
}
