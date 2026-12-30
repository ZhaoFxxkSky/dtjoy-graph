import type { GraphInstance, GraphNavigation } from '@dtjoy-graph/interaction'
import type { GraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import type { WorkspaceEditor, WorkspaceEditorOptions } from '../workspace-editor/index.js'
import type { WorkspaceSyncState } from '../workspace-sync.js'
import type { GraphWorkspace } from '../workspace.js'
import type { WorkspaceSessionDraft } from './draft.js'
import type { WorkspaceMergeResult } from '../workspace-merge.js'

export interface WorkspaceAutosaveOptions {
  /** Idle delay in milliseconds. The default is 800. */
  delayMs?: number
  /** Limit postponement during continuous edits. Defaults to at least 10 seconds. */
  maxWaitMs?: number
}

export interface WorkspaceSessionOptions extends Omit<WorkspaceEditorOptions, 'view'> {
  /** Open a local draft against the initial storage version. No I/O on creation. */
  draft?: GraphWorkspace
  /** Initial selection, folds, filter and mode. Navigation is never saved. */
  navigation?: Partial<GraphNavigation>
  /** Opt in to debounced writes. Errors, denial and conflicts pause automatic writes. */
  autosave?: WorkspaceAutosaveOptions | false
  /** Subscribe to external change hints. Each burst schedules one read
   * after pending I/O. The returned cleanup runs on session disposal. */
  watch?: (invalidate: () => void) => () => void
  /** Hide the save button while retaining the command and shortcut. */
  showSave?: boolean
}

/** Stable, immutable status for Vue shallowRef or React useSyncExternalStore. */
export interface WorkspaceSessionState {
  readonly status: WorkspaceSyncState['status'] | 'disposed'
  /** The last confirmed storage token, independent of the editor revision. */
  readonly version: string
  readonly remoteVersion?: string
  readonly revision: number
  readonly dirty: boolean
  /** A debounced write or an edit waiting for an in-flight request. */
  readonly scheduled: boolean
  readonly error?: string
}

export type WorkspaceMergeChoices = ReadonlyMap<string, 'local' | 'remote'>

export interface WorkspaceSession {
  readonly instance: GraphInstance
  readonly plugins: GraphPluginHost
  /** Session-owned. Use save() instead of marking individual revisions as saved. */
  readonly editor: WorkspaceEditor
  getSnapshot(): WorkspaceSessionState
  subscribe(listener: () => void): () => void
  /** Detached base, local and pending remote documents for inspection or draft recovery. */
  snapshot(): WorkspaceSyncState
  /** Return a detached recovery file, or null if nothing needs recovery.
   * Use a stable key scoped to the current user and document. */
  exportDraft(key: string): WorkspaceSessionDraft | null
  /** Save the current document, or join an in-flight request. Never overwrites a pending conflict. */
  save(): Promise<WorkspaceSessionState>
  /** Read the latest version. Adopting new remote content starts an independent undo stack. */
  refresh(): Promise<WorkspaceSessionState>
  /** Await pending I/O and a coalesced refresh, then save remaining changes once.
   * A continuing stream of updates can leave the session busy. Leave only when ready and clean. */
  flush(): Promise<WorkspaceSessionState>
  /** Apply a validated workspace as one local edit on a clean, ready session.
   * Requires the exact state captured before preview. Keeps the current storage version. */
  restore(expected: WorkspaceSessionState, workspace: GraphWorkspace): void
  /** Require the exact status used to present this conflict. Previewing is side effect free. */
  previewMerge(expected: WorkspaceSessionState, choices?: WorkspaceMergeChoices): WorkspaceMergeResult
  /** Start a new history against the remote base. The choice is never written automatically. */
  resolve(expected: WorkspaceSessionState, choice: 'local' | 'remote' | GraphWorkspace): void
  /** Cancel timers and detach subscriptions. Late replies cannot mutate the closed session. */
  dispose(): void
}
