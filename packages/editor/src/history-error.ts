export class WorkspaceHistoryError extends Error {
  constructor(readonly code: 'stale' | 'denied' | 'busy') {
    super('Workspace change rejected: ' + code)
    this.name = 'WorkspaceHistoryError'
  }
}
