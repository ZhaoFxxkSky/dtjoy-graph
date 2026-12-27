import { normalize } from './resolve.js'
import type { StrataData } from './types.js'

/** Explicit traversal rules. Choose incoming when consumers point to their dependencies. */
export interface ImpactQuery {
  root: string
  direction: 'incoming' | 'outgoing'
  /** Only relations whose type is in this list are traversed. */
  types: readonly string[]
  /** Maximum distance from the root. Omit to visit all reachable nodes. */
  maxHops?: number
  /** Maximum number of hits, excluding the root. */
  maxResults?: number
}

/** A node and the last step of one shortest path from the root. */
export interface ImpactHit {
  id: string
  distance: number
  /** Predecessor closer to the root. */
  via: string
  /** Original relation id, including generated ids for unnamed relations. */
  relation: string
}

export interface ImpactResult {
  root: string
  hits: ImpactHit[]
  /** True only when at least one reachable node was left out. */
  truncated: boolean
}

/**
 * Follows typed, directed relations before folding, grouping or layout. A node appears once.
 * Ties are resolved by node id then relation id, independently of input order.
 * Throws for invalid queries, unknown roots, or graph errors. Use validate for diagnostics.
 */
export function traceImpact(data: StrataData, query: ImpactQuery): ImpactResult {
  const { root, direction, types } = query
  if (direction !== 'incoming' && direction !== 'outgoing') throw new TypeError('Invalid impact direction')
  if (!Array.isArray(types) || !types.length || types.some(t => typeof t !== 'string')) throw new TypeError('Specify the relation types to follow')
  for (const limit of [query.maxHops, query.maxResults]) {
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) throw new RangeError('Impact limits must be non-negative integers')
  }
  const { data: graph, issues } = normalize(data)
  const error = issues.find(issue => issue.level === 'error')
  if (error) throw new TypeError(error.message)
  if (!graph.nodes.some(n => n.id === root)) throw new RangeError('Unknown impact root: ' + root)

  const allowed = new Set(types)
  const adjacency = new Map<string, { id: string; relation: string }[]>()
  for (const edge of graph.relations) {
    if (edge.type === undefined || !allowed.has(edge.type)) continue
    const src = direction === 'incoming' ? edge.target : edge.source
    const id = direction === 'incoming' ? edge.source : edge.target
    const list = adjacency.get(src) ?? []
    list.push({ id, relation: edge.id })
    adjacency.set(src, list)
  }

  const result: ImpactResult = { root, hits: [], truncated: false }
  const seen = new Set([root])
  // 直接复用 hits 作为 BFS 队列，只存前驱，避免给每个结果复制整条路径。
  for (let i = -1; i < result.hits.length; i++) {
    const via = i < 0 ? root : result.hits[i].id
    const distance = i < 0 ? 1 : result.hits[i].distance + 1
    const edges = adjacency.get(via)
    if (!edges) continue
    edges.sort((a, b) => cmp(a.id, b.id) || cmp(a.relation, b.relation))
    for (const { id, relation } of edges) {
      if (seen.has(id)) continue
      if (distance > (query.maxHops ?? Infinity) || result.hits.length >= (query.maxResults ?? Infinity)) {
        result.truncated = true
        return result
      }
      seen.add(id)
      result.hits.push({ id, distance, via, relation })
    }
  }
  return result
}

const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

/** Node ids in traversal order, root first. Returns [] for an unknown id or a broken predecessor chain. */
export function impactPath(result: ImpactResult, id: string): string[] {
  const byId = new Map(result.hits.map(hit => [hit.id, hit]))
  const path = [id]
  while (id !== result.root) {
    const current = byId.get(id)
    if (!current) return []
    byId.delete(id)
    id = current.via
    path.push(id)
  }
  return path.reverse()
}
