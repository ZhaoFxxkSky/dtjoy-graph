import { buildIndex, copyNode, type NeighborhoodQuery } from './neighborhood.js'
import { searchNodes, type SearchOptions } from './search.js'
import type { RelationSpec, StrataData } from '@dtjoy-graph/model'

/** Node conditions intersect. Each list accepts any of its values. */
export interface WorkspaceFilter extends Pick<SearchOptions, 'query' | 'fuzzy' | 'layers' | 'types'> {
  /** Restrict both traversal and output edges. Omit to include untyped relations. */
  relationTypes?: readonly string[]
  /** Restrict to the union of these neighborhoods within the filtered graph. */
  roots?: readonly string[]
  /** Defaults to both. */
  direction?: NeighborhoodQuery['direction']
  /** Nonnegative integer. Defaults to one. Zero retains just the eligible roots. */
  maxHops?: number
}

export interface WorkspaceFilterResult {
  /** Original node, relation and layer order. Empty layers keep their palette entries. */
  data: StrataData
  hiddenIds: string[]
  /** Minimum distance to any eligible root. Empty without a neighborhood restriction. */
  distances: Map<string, number>
}

function checkList(ids: readonly string[] | undefined) {
  if (ids !== undefined && (!Array.isArray(ids) || ids.some(id => typeof id !== 'string'))) {
    throw new TypeError('Expected a list of strings')
  }
}

/** Filter actual relations before traversal. A hidden node cannot bridge two visible nodes. */
export function filterWorkspace(data: StrataData, filter: WorkspaceFilter = {}): WorkspaceFilterResult {
  const { query, fuzzy, layers, types, roots, relationTypes, direction = 'both', maxHops = 1 } = filter
  checkList(roots)
  checkList(relationTypes)
  if (!Number.isSafeInteger(maxHops) || maxHops < 0) throw new RangeError('Invalid maxHops')
  if (direction !== 'incoming' && direction !== 'outgoing' && direction !== 'both') throw new TypeError('Invalid direction')
  const index = buildIndex(data, direction)
  const allowed = new Set(searchNodes(data,{query,fuzzy,layers,types}).hits.map(hit => hit.id))
  const links = relationTypes && new Set(relationTypes)
  const matches = (e: RelationSpec) => !links || (e.type !== undefined && links.has(e.type))
  const distances = new Map<string,number>()
  const visible = roots === undefined ? allowed : new Set<string>()
  if (roots !== undefined) {
    const queue: string[] = []
    function add(id: string, distance: number) {
      if (!allowed.has(id) || visible.has(id)) return
      visible.add(id)
      distances.set(id,distance)
      queue.push(id)
    }
    for (const id of roots) add(id,0)
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i], distance = distances.get(id)!
      if (distance >= maxHops) continue
      const node = index.byId.get(id)!
      for (const pos of node.incoming ?? []) {
        const edge = data.relations[pos]
        if (matches(edge)) add(edge.source,distance + 1)
      }
      for (const pos of node.outgoing ?? []) {
        const edge = data.relations[pos]
        if (matches(edge)) add(edge.target,distance + 1)
      }
    }
  }
  const nodes = [], hiddenIds = []
  for (const node of data.nodes) {
    if (visible.has(node.id)) nodes.push(copyNode(node,index,visible))
    else hiddenIds.push(node.id)
  }
  const relations = data.relations.filter(edge =>
    visible.has(edge.source) && visible.has(edge.target) && matches(edge))
  return { data:{...data,nodes,relations}, hiddenIds, distances }
}
