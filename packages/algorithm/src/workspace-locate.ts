import { shortestPath, type GraphPath } from './analysis.js'
import { foldWorkspace } from './workspace-fold.js'
import type { StrataData } from '@dtjoy-graph/model'

export interface WorkspaceLocateOptions {
  /** Optional start for an outgoing shortest path. */
  from?: string
  collapsedIds?: readonly string[]
}

export interface WorkspaceLocation {
  /** Found target, even when the optional source is missing or disconnected. */
  id: string
  /** Only the previously closed ancestors needed to expose this path. */
  expandedIds: string[]
  /** Remaining closed branches. */
  collapsedIds: string[]
  /** Null when there is no directed path or no source was supplied. */
  path: GraphPath | null
}

/** Resolve a search selection against the full graph before rendering a local projection. */
export function locateWorkspaceNode(data: StrataData, id: string, options: WorkspaceLocateOptions = {}): WorkspaceLocation | null {
  const { from, collapsedIds = [] } = options
  if (typeof id !== 'string' || (from !== undefined && typeof from !== 'string')) throw new TypeError('Expected node ids')
  const fold = foldWorkspace(data, collapsedIds)
  const parents = new Map(data.nodes.map(n => [n.id, n.parent]))
  if (!parents.has(id)) return null
  const path = from !== undefined && parents.has(from) ? shortestPath(data, { source:from, target:id }) : null
  const open = new Set<string>()
  for (const node of path?.nodes ?? [id]) {
    let parent = parents.get(node)
    while (parent !== undefined && !open.has(parent)) {
      open.add(parent)
      parent = parents.get(parent)
    }
  }
  const expandedIds = fold.collapsedIds.filter(key => open.has(key))
  return { id, path, expandedIds, collapsedIds:fold.collapsedIds.filter(key => !open.has(key)) }
}
