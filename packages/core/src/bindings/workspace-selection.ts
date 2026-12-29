import type { StrataData } from '../types.js'
import { editWorkspaceSelection, type WorkspaceSelectionHandle, type WorkspaceSelectionResult,
  type WorkspaceSelectionState } from '../workspace-selection/index.js'

/** Use the full graph for validation but only modify visible selected ids. */
export function selectionEditor(data: StrataData, state: WorkspaceSelectionState, active: Set<string>, readOnly: boolean,
  publish: (result: WorkspaceSelectionResult) => void): WorkspaceSelectionHandle['editSelection'] {
  return (edit, options) => {
    if (!active.size || (readOnly && !options?.preview)) return null
    const result = editWorkspaceSelection(data, state, [...active], edit)
    if (result.changedIds.length && !options?.preview) publish(result)
    return result
  }
}
