import { createGraphWorkspace, readGraphWorkspace, type GraphWorkspace } from './workspace.js'
import type { WorkspaceStorage, WorkspaceSyncState, WorkspaceVersion } from './workspace-sync.js'

// Match workspace history's codec and equality rule. Strings also isolate the
// in-flight request from mutable snapshots owned by the host or its adapter.
export type Revision = { version: string, workspace: string }

export function encode(input: GraphWorkspace): string {
  const { data, view } = readGraphWorkspace(input)
  return JSON.stringify(createGraphWorkspace(data, view))
}

function token(value: string): string {
  if (typeof value !== 'string') throw new TypeError('Invalid workspace version')
  return value
}

export function revision(input: WorkspaceVersion): Revision {
  return { version: token(input.version), workspace: encode(input.workspace) }
}

function detached({ version, workspace }: Revision): WorkspaceVersion {
  return { version, workspace: JSON.parse(workspace) }
}

/** Internal, validated JSON. Local edits can share the editor's serialized snapshot. */
export interface Replica {
  base: Revision
  local: string
  remote?: Revision
  // A timeout does not say whether the server committed this exact file.
  // Keep it through retries, even when the user has undone to the old base.
  unconfirmed?: string
  status: WorkspaceSyncState['status']
  error?: string
}

export function initialReplica(initial: WorkspaceVersion, storage: WorkspaceStorage, draft?: GraphWorkspace): Replica {
  if (typeof storage?.load !== 'function' || typeof storage.save !== 'function') throw new TypeError('Invalid workspace storage')
  const base = revision(initial)
  return { base, local: draft === undefined ? base.workspace : encode(draft), status: 'ready' }
}

export function snapshot({ base, local, remote, status, error }: Replica): WorkspaceSyncState {
  return {
    base: detached(base), local: JSON.parse(local), dirty: local !== base.workspace, status,
    ...(remote && { remote: detached(remote) }), ...(error && { error }),
  }
}

export const busy = (state: Replica) => state.status === 'loading' || state.status === 'saving'

function failed(state: Replica, cause: unknown): Replica {
  const message = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : undefined
  return { ...state, status: 'error', error: message || 'Workspace storage failed' }
}

// Always read the latest local content after I/O. Capture the submitted
// document and token before notifying observers, who can edit synchronously.
export function requests(storage: WorkspaceStorage, read: () => Replica, write: (next: Replica) => void) {
  async function save() {
    const start = read()
    const { base, local: sent } = start
    if (busy(start) || start.remote || sent === base.workspace) return
    write({ ...start, unconfirmed: sent, status: 'saving', error: undefined })
    let next: Replica
    try {
      const result = await storage.save(JSON.parse(sent), base.version)
      if (result.status === 'denied') {
        next = { ...read(), unconfirmed: start.unconfirmed, status: 'denied' }
      } else if (result.status === 'saved') {
        const version = token(result.version)
        next = { base: { version, workspace: sent }, local: read().local, status: 'ready' }
      } else if (result.status === 'conflict') {
        const current = revision(result.current)
        const { local } = read()
        // A retry can encounter the exact write whose acknowledgement was lost.
        next = current.workspace === local || current.workspace === sent || current.workspace === start.unconfirmed
          ? { base: current, local, status: 'ready' }
          : { base, local, remote: current, status: 'conflict' }
      } else throw new TypeError('Invalid workspace save result')
    } catch (cause) {
      next = failed(read(), cause)
    }
    write(next)
  }

  async function refresh() {
    const start = read()
    if (busy(start)) return
    write({ ...start, status: 'loading', error: undefined })
    let next: Replica
    try {
      const current = revision(await storage.load())
      const { local, base, remote, unconfirmed } = read()
      if (current.workspace === local || current.workspace === unconfirmed) {
        next = { base: current, local, status: 'ready' }
      } else if (!remote && !unconfirmed && start.local === base.workspace && local === base.workspace) {
        next = { base: current, local: current.workspace, status: 'ready' }
      } else if (remote || current.version !== base.version || current.workspace !== base.workspace) {
        next = { base, local, remote: current, status: 'conflict' }
      } else {
        next = { base, local, status: 'ready' }
      }
    } catch (cause) {
      next = failed(read(), cause)
    }
    write(next)
  }

  return { save, refresh }
}
