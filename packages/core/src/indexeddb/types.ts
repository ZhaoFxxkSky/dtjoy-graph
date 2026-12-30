import type { GraphWorkspace } from '../workspace.js'
import type { WorkspaceStorage, WorkspaceVersion } from '../workspace-sync.js'

/** Metadata only. archivedAt is the time this version was superseded, in epoch milliseconds. */
export interface IndexedDBWorkspaceRevision {
  readonly version: string
  readonly archivedAt: number
  readonly nodeCount: number
  readonly relationCount: number
}

export interface IndexedDBWorkspaceOptions {
  /** A dedicated database. Defaults to "dtjoy-graph-workspaces-v1". */
  database?: string
  /** Seed a missing document once. Existing records never get replaced on open. */
  initial?: GraphWorkspace
  /** Archive this many previous versions on successful writes. Omit or set 0 to leave archives untouched. */
  retainVersions?: number
}

export interface IndexedDBWorkspaceStorage extends WorkspaceStorage {
  readonly closed: boolean
  /** Whether other open handles can signal changes in this browser. */
  readonly notifications: boolean
  /** Previous versions, newest first, without reading their workspace bodies. Excludes the live document. */
  listArchivedVersions(): Promise<readonly IndexedDBWorkspaceRevision[]>
  /** Read a detached snapshot. Does not replace the live document. */
  loadArchivedVersion(version: string): Promise<WorkspaceVersion>
  /** Invalidation hints from other handles. Read the document to obtain the trusted version. */
  subscribe(listener: () => void): () => void
  /** Reject new requests, finish pending transactions and release the connection. */
  close(): void
}
