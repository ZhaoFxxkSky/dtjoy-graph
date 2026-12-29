import type { WorkspaceEditor } from '../../workspace-editor/index.js'
export type { WorkspaceEditor }

type Events = Pick<WorkspaceEditor, 'onPositions' | 'onSelectionEdit' | 'onEdgeEdit'>

/** Publish before notifying the host. Callers observing undo/redo should
 * subscribe to the editor itself, since replay is not a new canvas gesture. */
export function workspaceEditorEvents(editor: WorkspaceEditor, events: Partial<Events>): Events {
  return {
    onPositions(points) {
      // A container drop already committed its layout with the graph edit.
      // Selection may have changed permissions since that transaction.
      const previous = editor.getSnapshot().positions
      if (!points || previous.size !== points.size || [...points].some(([id, p]) => {
        const before = previous.get(id)
        return !before || before.x !== p.x || before.y !== p.y
      })) editor.onPositions(points)
      events.onPositions?.(points)
    },
    onSelectionEdit(result) { editor.onSelectionEdit(result); events.onSelectionEdit?.(result) },
    onEdgeEdit(result) { editor.onEdgeEdit(result); events.onEdgeEdit?.(result) },
  }
}
