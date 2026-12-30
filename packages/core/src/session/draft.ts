import type { GraphWorkspace } from '../workspace.js'
import { encode, initialReplica, revision, snapshot, type Replica } from '../workspace-replica.js'
import type { WorkspaceStorage, WorkspaceVersion } from '../workspace-sync.js'

const schema = 'dtjoy-graph/session-draft-v1'

/** A portable, document-bound draft. Treat its contents like the original
 * workspace. No editor history, credentials or permissions are stored. */
export interface WorkspaceSessionDraft {
  schema: typeof schema
  key: string
  base: WorkspaceVersion
  local: GraphWorkspace
  remote?: WorkspaceVersion
  /** An in-flight or timed-out write whose outcome must be checked. */
  submitted?: GraphWorkspace
}

function checkKey(key: string) {
  if (typeof key !== 'string' || !key.trim()) throw new TypeError('Invalid workspace draft key')
}

export function exportDraft(key: string, state: Replica): WorkspaceSessionDraft | null {
  checkKey(key)
  if (state.local === state.base.workspace && !state.remote && !state.unconfirmed) return null
  const { base, local, remote } = snapshot(state)
  return {
    schema, key, base, local,
    ...(remote && { remote }),
    ...(state.unconfirmed && { submitted: JSON.parse(state.unconfirmed) }),
  }
}

export function readDraft(key: string, input: unknown, storage: WorkspaceStorage): Replica {
  checkKey(key)
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Invalid workspace draft')
  const draft = input as Partial<WorkspaceSessionDraft>
  if (draft.schema !== schema || !draft.base || !draft.local || (draft.remote !== undefined && draft.submitted !== undefined)) {
    throw new TypeError('Invalid workspace draft')
  }
  if (draft.key !== key) throw new TypeError('Workspace draft key mismatch')
  const state = initialReplica(draft.base, storage, draft.local)
  if (draft.remote !== undefined) return { ...state, remote: revision(draft.remote), status: 'conflict' }
  if (draft.submitted !== undefined) {
    // Never let a restored undo look safe to discard before reconciliation.
    return { ...state, unconfirmed: encode(draft.submitted), status: 'error', error: 'Previous workspace save needs confirmation' }
  }
  return state
}
