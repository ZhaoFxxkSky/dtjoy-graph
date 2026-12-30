import type { WorkspaceLayoutOptions } from '@dtjoy-graph/layout/workspace'
import type { WorkspaceCanvasSettings, WorkspaceRouting, WorkspaceView } from '../../workspace.js'
import { workspaceTokens, type WorkspaceTokens } from '../../workspace-theme.js'
import type { WorkspaceEditor } from '../../workspace-editor/index.js'
export type { WorkspaceEditor }

interface Display extends Omit<WorkspaceCanvasSettings, 'mode' | 'direction'> {
  layout?: WorkspaceLayoutOptions
  routing?: WorkspaceRouting
  tokens?: WorkspaceTokens
}

/** Explicit host settings override saved preferences, including false. */
export function workspaceEditorDisplay(view: WorkspaceView | undefined, props: Display, defaultLight: boolean) {
  const { mode, direction, light, snap, showEdges, showLabels } = view?.canvas ?? {}
  const bright = props.light ?? light ?? defaultLight
  return {
    layout: mode || direction ? { mode, direction, ...props.layout } : props.layout,
    routing: props.routing ?? view?.routing,
    light: bright,
    snap: props.snap ?? snap,
    showEdges: props.showEdges ?? showEdges ?? true,
    showLabels: props.showLabels ?? showLabels ?? true,
    tokens: view?.theme ? workspaceTokens(view.theme, bright, props.tokens) : props.tokens,
  }
}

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
