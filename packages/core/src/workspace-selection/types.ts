import type { WorkspaceFrame, WorkspaceNodeStyle, WorkspaceView } from '../workspace.js'

export type WorkspaceFrameEdit =
  | { action: 'create'; title: string; color: string; id?: string; move?: boolean }
  | { action: 'add'; id: string; move?: boolean }
  /** Requires all members of exactly one frame to be selected. */
  | { action: 'update'; title?: string; color?: string }
  /** Remove selected nodes only. Empty frames are deleted. */
  | { action: 'remove' }

export interface WorkspaceSelectionEdit {
  /** Null clears all overrides. Null on one field clears just that override. */
  style?: { [K in keyof WorkspaceNodeStyle]?: WorkspaceNodeStyle[K] | null } | null
  /** Position locks do not prevent changes to appearance or frame membership. */
  locked?: boolean
  frame?: WorkspaceFrameEdit
}

export interface WorkspaceSelectionState {
  nodeStyles?: ReadonlyMap<string, WorkspaceNodeStyle>
  frames?: ReadonlyMap<string, WorkspaceFrame>
  lockedIds?: readonly string[]
}

export interface WorkspaceSelectionResult {
  /** Deduplicated node ids in selection order. */
  ids: string[]
  /** Only nodes affected by this transaction. */
  changedIds: string[]
  /** Replace these fields together on the original workspace view. */
  changes: Partial<Pick<WorkspaceView, 'frames' | 'nodeStyles' | 'lockedIds'>>
  /** Created, extended or updated frame, including its generated id. */
  frameId?: string
}

export interface WorkspaceSelectionHandle {
  /** Edit visible selected nodes. Preview computes the result without emitting an event.
   * Returns null for an empty selection or a blocked commit. */
  editSelection(edit: WorkspaceSelectionEdit, options?: { preview?: boolean }): WorkspaceSelectionResult | null
}
