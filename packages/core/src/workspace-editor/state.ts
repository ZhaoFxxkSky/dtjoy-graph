import type { GraphState } from '@dtjoy-graph/interaction'
import { relationId, type StrataData } from '@dtjoy-graph/model'
import { createGraphWorkspace, readGraphWorkspace, type GraphWorkspace, type WorkspaceView } from '../workspace.js'

export interface Frame {
  file: GraphWorkspace
  selectedIds: readonly string[]
  edgeId: string | null
  collapsedIds: readonly string[]
}

export function capture(file: GraphWorkspace, { selectedIds, edgeId, collapsedIds }: GraphState): Frame {
  return { file, selectedIds, edgeId, collapsedIds }
}

/** Keep navigation on surviving branches, but restore folds lost when a
 * container or its last child disappeared. */
export function restore(frame: Frame, state: GraphState) {
  const parents = new Set(state.data.nodes.map(node => node.parent))
  return {
    selectedIds: frame.selectedIds, edgeId: frame.edgeId,
    collapsedIds: [...state.collapsedIds, ...frame.collapsedIds.filter(id => !parents.has(id))],
  }
}

/** Remove only references invalidated by a graph edit. A newly supplied view
 * patch still goes through the strict workspace codec, including its ids. */
function retain(view: WorkspaceView, data: StrataData) {
  const nodes = new Set(data.nodes.map(node => node.id))
  const edges = new Set(data.relations.map(relationId))
  for (const id of view.positions.keys()) if (!nodes.has(id)) view.positions.delete(id)
  for (const id of view.nodeStyles.keys()) if (!nodes.has(id)) view.nodeStyles.delete(id)
  for (const id of view.edgeStyles?.keys() ?? []) if (!edges.has(id)) view.edgeStyles!.delete(id)
  if (view.lockedIds) view.lockedIds = view.lockedIds.filter(id => nodes.has(id))
  for (const [id, frame] of view.frames ?? []) {
    frame.members = frame.members.filter(key => nodes.has(key))
    if (!frame.members.length) view.frames!.delete(id)
  }
}

export function candidate(current: GraphWorkspace, data: StrataData, patch?: Partial<WorkspaceView>) {
  const { view } = readGraphWorkspace(current)
  if (data !== current.data) retain(view, data)
  const next = createGraphWorkspace(data, { ...view, ...patch })
  // This private identity keeps view-only undo/redo from replacing graph data.
  if (data === current.data) next.data = current.data
  return next
}
