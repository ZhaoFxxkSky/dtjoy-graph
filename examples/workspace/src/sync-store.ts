import {
  createHttpWorkspaceStorage, createWorkspaceSync, readGraphWorkspace,
  type WorkspaceStorage, type WorkspaceSyncState, type WorkspaceVersion,
} from 'dtjoy-graph/headless'
import { shared } from './sample'

const seed:WorkspaceVersion = {version:'"v1"',workspace:shared}

function nextVersion(version:string) {
  if (!/^"v[1-9]\d*"$/.test(version)) throw new Error('Invalid version')
  return '"v'+(BigInt(version.slice(2,-1))+1n)+'"'
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('dtjoy-graph-demo-v1',1)
    let blocked=false
    request.onupgradeneeded=()=>request.result.createObjectStore('documents')
    request.onsuccess=()=>blocked ? request.result.close() : resolve(request.result)
    request.onerror=()=>reject(request.error)
    request.onblocked=()=>{blocked=true;reject(new Error('Blocked'))}
  })
}

// Both the version comparison and mutation run in one readwrite transaction.
// A write is acknowledged only after the transaction completes.
function localStorageAdapter(db:IDBDatabase):WorkspaceStorage {
  function readOrWrite(update?:WorkspaceVersion) {
    return new Promise<{current:WorkspaceVersion,written:boolean}>((resolve,reject)=>{
      const tx=db.transaction('documents',update?'readwrite':'readonly')
      const store=tx.objectStore('documents')
      const request=store.get('payment')
      let current:WorkspaceVersion, written=false
      request.onsuccess=()=>{
        current=request.result ?? seed
        if(update && update.version===current.version) {
          try {
            current={workspace:update.workspace,version:nextVersion(current.version)}
            store.put(current,'payment')
            written=true
          } catch {tx.abort()}
        }
      }
      tx.oncomplete=()=>resolve({current,written})
      tx.onabort=()=>reject(tx.error ?? new Error('Transaction aborted'))
    })
  }
  return {
    async load(){return (await readOrWrite()).current},
    async save(workspace,version){
      const {current,written}=await readOrWrite({workspace,version})
      return written ? {status:'saved',version:current.version} : {status:'conflict',current}
    },
  }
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
  let db:IDBDatabase|undefined
  if (!http) {
    try { db=await openDatabase() } catch { /* file: and private windows may restrict IndexedDB */ }
  }
  const mode=http?'http':db?'indexedDB':'memory'
  const adapter=http?createHttpWorkspaceStorage('/api/payment'):db?localStorageAdapter(db):temporaryStore()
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
