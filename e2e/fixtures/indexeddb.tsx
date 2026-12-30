import { createGraphWorkspace } from 'dtjoy-graph/headless'
import { createWorkspaceSession, restoreWorkspaceSession, type WorkspaceSession } from 'dtjoy-graph/session'
import { openIndexedDBWorkspaceStorage, IndexedDBWorkspaceError, type IndexedDBWorkspaceStorage } from 'dtjoy-graph/indexeddb'

const database = 'dtjoy-graph-browser-test'
const file = (title: string) => createGraphWorkspace({
  title, version: 2, layers: [{ id: 'app', name: 'Services' }],
  nodes: [{ id: 'a', label: 'Orders', layer: 'app' }], relations: [],
})

async function code(pending: Promise<unknown>) {
  try { await pending } catch (error) {
    if (error instanceof IndexedDBWorkspaceError) return error.code
    throw error
  }
  throw Error('Operation unexpectedly succeeded')
}

function open(initial?: string, key = 'payment', retainVersions?: number) {
  return openIndexedDBWorkspaceStorage(key, { database, initial: initial ? file(initial) : undefined, retainVersions })
}

const api = { database, file, open, code, createWorkspaceSession, restoreWorkspaceSession }
declare global {
  interface Window {
    idbTest: typeof api
    idbStore: IndexedDBWorkspaceStorage
    idbEditor: WorkspaceSession
    notices: string[]
  }
}
window.idbTest = api
