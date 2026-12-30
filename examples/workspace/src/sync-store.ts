import {
  createHttpWorkspaceStorage, createWorkspaceSync, readGraphWorkspace,
  type WorkspaceStorage, type WorkspaceSyncState, type WorkspaceVersion,
} from 'dtjoy-graph/headless'
import {
  openIndexedDBWorkspaceStorage, IndexedDBWorkspaceError, type IndexedDBWorkspaceStorage,
} from 'dtjoy-graph/indexeddb'
import { shared } from './sample'

const seed:WorkspaceVersion = {version:'"v1"',workspace:shared}

function nextVersion(version:string) {
  if (!/^"v[1-9]\d*"$/.test(version)) throw new Error('Invalid version')
  return '"v'+(BigInt(version.slice(2,-1))+1n)+'"'
}

function temporaryStore():WorkspaceStorage {
  let current=seed
  return {
    async load(){return structuredClone(current)},
    async save(workspace,version){
      if (current.version!==version) return {status:'conflict',current:structuredClone(current)}
      current={workspace:structuredClone(workspace),version:nextVersion(current.version)}
      return {status:'saved',version:current.version}
    },
  }
}

export interface Controls {offline:boolean,readOnly:boolean}
export type Connection = Awaited<ReturnType<typeof connectWorkspace>>

export async function connectWorkspace(controls:Controls,http:boolean) {
  let db: IndexedDBWorkspaceStorage | undefined
  if (!http) {
    try {
      db = await openIndexedDBWorkspaceStorage('payment', { database: 'dtjoy-graph-demo-v1', initial: shared })
    } catch (cause) {
      // Only restricted environments may use a temporary document. Never hide
      // a damaged or incompatible existing document behind a new empty store.
      if (!(cause instanceof IndexedDBWorkspaceError) || cause.code !== 'unavailable') throw cause
    }
  }
  const mode = http ? 'http' : db ? 'indexedDB' : 'memory'
  const adapter = http ? createHttpWorkspaceStorage('/api/payment') : db ?? temporaryStore()
  const key='dtjoy-graph:sync:payment:'+mode+':1'
  const storage:WorkspaceStorage={
    async load(){
      if (controls.offline) throw new Error('Offline')
      return adapter.load()
    },
    async save(workspace,version){
      if (controls.offline) throw new Error('Offline')
      if (controls.readOnly) return {status:'denied'}
      readGraphWorkspace(workspace)
      return adapter.save(workspace,version)
    },
  }
  const close=()=>db?.close()
  let damaged=false
  function draft() {
    let raw:string|null
    try {raw=sessionStorage.getItem(key)} catch {return}
    if (raw) {
      try {
        const {base,local}=JSON.parse(raw)
        if (!base?.version || !local?.data?.nodes?.length) throw new TypeError('Invalid draft')
        return createWorkspaceSync(base,storage,local)
      } catch {
        // Preserve malformed drafts separately before loading the shared version.
        sessionStorage.setItem(key+':invalid:'+Date.now(),raw)
        sessionStorage.removeItem(key)
        damaged=true
      }
    }
  }
  function keep(state:WorkspaceSyncState) {
    try {
      if (state.dirty) sessionStorage.setItem(key,JSON.stringify({base:state.base,local:state.local}))
      else sessionStorage.removeItem(key)
      return true
    } catch {return false}
  }
  try {
    const recovered=draft()
    const sync=recovered ?? createWorkspaceSync(await adapter.load(),storage)
    if (!sync.snapshot().local.data.nodes.length) throw new TypeError('Expected a non-empty payment workspace')
    return {sync,storage,mode,keep,close,recovered:!!recovered,damaged}
  } catch (error) {
    close()
    throw error
  }
}
