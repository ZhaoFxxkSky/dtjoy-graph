import type { StrataData } from '../types.js'
import type { WorkspaceFilter } from '@dtjoy-graph/algorithm'
import { readViewFilter, type GraphViewSnapshot } from '../graph-view/snapshot.js'
import { relationId, validate } from '@dtjoy-graph/model'

/** Shared navigation intent. Cameras, gestures and transition phases belong to each viewer. */
export interface GraphNavigation {
  readonly mode: GraphViewSnapshot['mode']
  readonly selectedIds: readonly string[]
  readonly edgeId: string | null
  readonly filter: Readonly<WorkspaceFilter> | null
  readonly collapsedIds: readonly string[]
}

export interface GraphState extends GraphNavigation {
  readonly revision: number
  /** Shared by reference. Replace this value to publish edits instead of mutating it. */
  readonly data: StrataData
}

export type GraphUpdate = Partial<Pick<GraphState, 'data' | keyof GraphNavigation>>

// Build the membership index only on data replacement. Selection is independent of graph size.
export function indexGraph(data: StrataData) {
  const issue = validate(data).find(item => item.level === 'error')
  if (issue) throw new TypeError(issue.message)
  const nodes = new Set<string>()
  const parents = new Set<string>()
  const edges = new Set<string>()
  for (const node of data.nodes) {
    nodes.add(node.id)
    if (node.parent !== undefined) parents.add(node.parent)
  }
  for (const edge of data.relations) edges.add(relationId(edge))
  return { nodes, parents, edges }
}

function ids(values: readonly string[], allowed: Set<string>, previous?: readonly string[]) {
  if (!Array.isArray(values)) throw new TypeError('Expected graph ids')
  const unique = new Set<string>()
  for (const id of values) {
    if (typeof id !== 'string') throw new TypeError('Expected a string graph id')
    if (allowed.has(id)) unique.add(id)
  }
  const next = [...unique]
  return previous && previous.length === next.length && next.every((id,i) => previous[i] === id)
    ? previous : Object.freeze(next)
}

function filterState(input: GraphNavigation['filter'], nodes: Set<string>, previous?: GraphNavigation['filter']) {
  const filter = readViewFilter(input)
  if (!filter) return null
  if (filter.roots) filter.roots = ids(filter.roots,nodes)
  if (previous && JSON.stringify(previous) === JSON.stringify(filter)) return previous
  for (const list of [filter.layers,filter.types,filter.relationTypes]) if (list) Object.freeze(list)
  return Object.freeze(filter)
}

/** Resolve ids against the source, never against a filtered or folded projection. */
export function nextState(data: StrataData, index: ReturnType<typeof indexGraph>, patch: GraphUpdate, prev?: GraphState): GraphState {
  const changed = data !== prev?.data
  const {
    mode = prev?.mode ?? '2d', filter = prev?.filter ?? null,
    selectedIds = patch.edgeId != null ? [] : prev?.selectedIds ?? [],
    edgeId = patch.selectedIds !== undefined ? null : prev?.edgeId ?? null,
    collapsedIds = prev?.collapsedIds ?? [],
  } = patch
  if (mode !== '2d' && mode !== '3d') throw new TypeError('Invalid graph mode')
  if (edgeId !== null && (typeof edgeId !== 'string' || selectedIds.length)) {
    throw new TypeError('Expected a single edge or a node selection')
  }
  return Object.freeze({
    revision: prev ? prev.revision + 1 : 0,
    data, mode,
    selectedIds: !changed && selectedIds === prev?.selectedIds ? selectedIds : ids(selectedIds,index.nodes,prev?.selectedIds),
    edgeId: edgeId !== null && index.edges.has(edgeId) ? edgeId : null,
    collapsedIds: !changed && collapsedIds === prev?.collapsedIds ? collapsedIds : ids(collapsedIds,index.parents,prev?.collapsedIds),
    filter: !changed && filter === prev?.filter ? filter : filterState(filter,index.nodes,prev?.filter),
  })
}
