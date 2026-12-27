import { createGraphWorkspace, readGraphWorkspace, type GraphWorkspace } from './workspace.js'

export interface WorkspaceChange {
  kind: 'commit' | 'undo' | 'redo'
  /** Local revision before this change. */
  revision: number
  /** Detached copies. Changing these has no effect on history. */
  current: GraphWorkspace
  next: GraphWorkspace
}

export interface WorkspaceHistoryOptions {
  /** Number of complete snapshots retained for undo. Default 20. Zero disables undo. */
  historyLimit?: number
  /** Synchronous application policy, checked again on undo and redo. Only true allows a change. */
  canChange?: (change: WorkspaceChange) => boolean
}

export class WorkspaceHistoryError extends Error {
  constructor(readonly code: 'stale' | 'denied' | 'busy') {
    super('Workspace change rejected: ' + code)
    this.name = 'WorkspaceHistoryError'
  }
}

export interface WorkspaceHistory {
  /** Local to this history instance, monotonically increasing even on undo. */
  readonly revision: number
  readonly dirty: boolean
  readonly canUndo: boolean
  readonly canRedo: boolean
  /** Return a fresh, independent workspace-v1 snapshot. */
  snapshot(): GraphWorkspace
  /** Return the resulting revision. Identical serialized content is a no-op. */
  commit(next: GraphWorkspace, expectedRevision: number): number
  undo(expectedRevision: number): number
  redo(expectedRevision: number): number
  /** Call only after persistence succeeded. An outdated acknowledgement throws without clearing dirty. */
  markSaved(expectedRevision: number): void
}

// Validate through the same codec as file imports. Internally keep only strings, so callbacks,
// caller-owned graph objects and maps never share mutable references with a retained version.
function encode(input: GraphWorkspace): string {
  const { data, view } = readGraphWorkspace(input)
  return JSON.stringify(createGraphWorkspace(data, view))
}

/** Bounded, synchronous history for small workspaces. Host persistence and remote concurrency are external. */
export function createWorkspaceHistory(initial: GraphWorkspace, options: WorkspaceHistoryOptions = {}): WorkspaceHistory {
  const { historyLimit = 20, canChange } = options
  if (!Number.isSafeInteger(historyLimit) || historyLimit < 0) throw new RangeError('Invalid history limit')
  if (canChange !== undefined && typeof canChange !== 'function') throw new TypeError('Invalid change policy')
  let current = encode(initial)
  let saved = current
  const past: string[] = []
  const future: string[] = []
  let revision = 0
  let busy = false

  function guard(expected: number) {
    if (busy) throw new WorkspaceHistoryError('busy')
    if (expected !== revision) throw new WorkspaceHistoryError('stale')
  }
  function change(kind: WorkspaceChange['kind'], expected: number, input?: GraphWorkspace) {
    guard(expected)
    busy = true
    try {
      const next = kind === 'commit' ? encode(input!) : (kind === 'undo' ? past : future).at(-1)
      if (next === undefined || next === current) return revision
      if (canChange && canChange({ kind, revision, current: JSON.parse(current), next: JSON.parse(next) }) !== true)
        throw new WorkspaceHistoryError('denied')
      if (kind === 'undo') {
        past.pop()
        future.push(current)
      } else {
        if (kind === 'redo') future.pop()
        else future.length = 0
        if (historyLimit) {
          if (past.length === historyLimit) past.shift()
          past.push(current)
        }
      }
      current = next
      return ++revision
    } finally {
      busy = false
    }
  }

  return {
    get revision() { return revision },
    get dirty() { return current !== saved },
    get canUndo() { return past.length > 0 },
    get canRedo() { return future.length > 0 },
    snapshot: () => JSON.parse(current),
    commit: (next, expected) => change('commit', expected, next),
    undo: expected => change('undo', expected),
    redo: expected => change('redo', expected),
    markSaved(expected) { guard(expected); saved = current },
  }
}
