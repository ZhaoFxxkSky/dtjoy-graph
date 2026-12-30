export type IndexedDBWorkspaceErrorCode = 'unavailable' | 'blocked' | 'schema' | 'missing' | 'invalid-record' | 'transaction' | 'closed'

export class IndexedDBWorkspaceError extends Error {
  constructor(readonly code: IndexedDBWorkspaceErrorCode, cause?: unknown) {
    super('IndexedDB workspace: ' + code, { cause })
    this.name = 'IndexedDBWorkspaceError'
  }
}
