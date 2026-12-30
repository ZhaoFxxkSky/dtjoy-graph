import type { GraphWorkspace } from './workspace.js'
import { busy, encode, initialReplica, requests, snapshot, type Replica } from './workspace-replica.js'

export interface WorkspaceVersion {
  /** Opaque token supplied by the storage adapter. */
  version: string
  workspace: GraphWorkspace
}

export type WorkspaceSaveResult =
  | { status: 'saved', version: string }
  | { status: 'conflict', current: WorkspaceVersion }
  | { status: 'denied' }

export interface WorkspaceStorage {
  load(): Promise<WorkspaceVersion>
  /** Check expectedVersion and write atomically. Report the current version on mismatch. */
  save(workspace: GraphWorkspace, expectedVersion: string): Promise<WorkspaceSaveResult>
}

export interface WorkspaceSyncState {
  /** Last accepted storage version. */
  base: WorkspaceVersion
  local: GraphWorkspace
  /** Present until a conflict is resolved, including during a failed refresh. */
  remote?: WorkspaceVersion
  /** Whether the current local content differs from the accepted base. */
  dirty: boolean
  status: 'ready' | 'saving' | 'loading' | 'conflict' | 'denied' | 'error'
  error?: string
}

export interface WorkspaceSync {
  /** A new, fully detached snapshot on every call. */
  snapshot(): WorkspaceSyncState
  /** Replace the local workspace, including while an operation is in flight. */
  edit(workspace: GraphWorkspace): void
  /** Skipped if busy, clean, or waiting for conflict resolution. */
  save(): Promise<void>
  /** Skipped if busy. Conflicting remote changes leave local edits intact. */
  refresh(): Promise<void>
  /** Adopt the pending remote version as base and set the local choice without saving. */
  resolve(workspace: GraphWorkspace): void
  /** Listen to subsequent changes. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void
}

/** Host-managed optimistic concurrency for workspace-v1 snapshots. No I/O until save or refresh. */
export function createWorkspaceSync(initial: WorkspaceVersion, storage: WorkspaceStorage, draft?: GraphWorkspace): WorkspaceSync {
  let state = initialReplica(initial, storage, draft)
  const listeners = new Set<() => void>()
  function publish(next: Replica) {
    state = next
    for (const listener of [...listeners]) {
      // A subscriber cannot turn a successful write into a storage failure.
      try { listener() } catch (cause) { console.error('Workspace sync listener failed', cause) }
    }
  }
  return {
    ...requests(storage, () => state, publish),
    snapshot: () => snapshot(state),
    edit(input) {
      const local = encode(input)
      if (local !== state.local) publish({ ...state, local })
    },
    resolve(input) {
      if (!state.remote || busy(state)) throw new Error('No pending workspace conflict available to resolve')
      publish({ base: state.remote, local: encode(input), status: 'ready' })
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
