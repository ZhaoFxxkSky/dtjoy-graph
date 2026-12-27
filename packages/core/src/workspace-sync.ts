import { createGraphWorkspace, readGraphWorkspace, type GraphWorkspace } from './workspace.js'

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

// Match workspace history's codec and equality rule. Strings also isolate the
// in-flight request from mutable snapshots owned by the host or its adapter.
type Revision = { version: string, workspace: string }

function encode(input: GraphWorkspace): string {
  const { data, view } = readGraphWorkspace(input)
  return JSON.stringify(createGraphWorkspace(data, view))
}

function token(value: string): string {
  if (typeof value !== 'string') throw new TypeError('Invalid workspace version')
  return value
}

function revision(input: WorkspaceVersion): Revision {
  return { version: token(input.version), workspace: encode(input.workspace) }
}

function detached({ version, workspace }: Revision): WorkspaceVersion {
  return { version, workspace: JSON.parse(workspace) }
}

/** Host-managed optimistic concurrency for workspace-v1 snapshots. No I/O until save or refresh. */
export function createWorkspaceSync(initial: WorkspaceVersion, storage: WorkspaceStorage, draft?: GraphWorkspace): WorkspaceSync {
  if (typeof storage?.load !== 'function' || typeof storage.save !== 'function') throw new TypeError('Invalid workspace storage')
  let base = revision(initial)
  let local = draft === undefined ? base.workspace : encode(draft)
  let remote: Revision | undefined
  let status: WorkspaceSyncState['status'] = 'ready'
  let error: string | undefined
  const listeners = new Set<() => void>()
  const busy = () => status === 'loading' || status === 'saving'

  function notify() {
    for (const listener of [...listeners]) {
      // A subscriber cannot interrupt a write or turn an acknowledgement into a storage failure.
      try { listener() } catch (cause) { console.error('Workspace sync listener failed', cause) }
    }
  }
  function transition(next: WorkspaceSyncState['status'], message?: string) {
    status = next
    error = message
    notify()
  }

  async function save() {
    if (busy() || remote || local === base.workspace) return
    // Capture before notifying subscribers, which may synchronously edit again.
    const sent = local
    transition('saving')
    try {
      const result = await storage.save(JSON.parse(sent), base.version)
      if (result.status === 'denied') { transition('denied'); return }
      if (result.status === 'saved') {
        base = { version: token(result.version), workspace: sent }
      } else if (result.status === 'conflict') {
        const current = revision(result.current)
        // A retry can encounter the exact write whose acknowledgement was lost.
        if (current.workspace === local || current.workspace === sent) base = current
        else remote = current
      } else throw new TypeError('Invalid workspace save result')
    } catch (cause) {
      failed(cause)
      return
    }
    transition(remote ? 'conflict' : 'ready')
  }

  async function refresh() {
    if (busy()) return
    transition('loading')
    try {
      const current = revision(await storage.load())
      if (current.workspace === local || (!remote && local === base.workspace)) {
        base = current
        local = current.workspace
        remote = undefined
      } else if (remote || current.version !== base.version || current.workspace !== base.workspace) {
        remote = current
      }
    } catch (cause) {
      failed(cause)
      return
    }
    transition(remote ? 'conflict' : 'ready')
  }

  function failed(cause: unknown) {
    const message = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : undefined
    transition('error', message || 'Workspace storage failed')
  }

  return {
    snapshot: () => ({
      base: detached(base), local: JSON.parse(local), dirty: local !== base.workspace, status,
      ...(remote && { remote: detached(remote) }), ...(error && { error }),
    }),
    edit(input) {
      const next = encode(input)
      if (next === local) return
      local = next
      notify()
    },
    save,
    refresh,
    resolve(input) {
      if (!remote || busy()) throw new Error('No pending workspace conflict available to resolve')
      local = encode(input)
      base = remote
      remote = undefined
      transition('ready')
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
