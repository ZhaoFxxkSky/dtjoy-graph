import { validate } from './resolve.js'
import type { NodeSpec, StrataData } from './types.js'

/** Traversal rules for a neighborhood of the original, unfolded graph. */
export interface NeighborhoodQuery {
  root: string
  /** Follow edges toward their sources, toward their targets, or in either direction. */
  direction: 'incoming' | 'outgoing' | 'both'
  /** Non-negative integer. Zero selects only the root. */
  maxHops: number
  /** Positive integer counting the root. Omit for no node limit. */
  maxNodes?: number
  /** Restrict traversal and output edges to these types. Omit to include untyped edges too. */
  types?: readonly string[]
}

export interface NeighborhoodResult {
  /** Induced graph with original edge directions, layer order, grouping definitions and localized text. */
  data: StrataData
  /** Root first, then shortest distance and node id. The same order is used in data.nodes. */
  nodes: { id: string; distance: number }[]
  /** True only if a hop or node limit excluded at least one reachable node. */
  truncated: boolean
}

/** A reusable neighborhood lookup for one immutable graph revision. */
export interface NeighborhoodIndex {
  /** Same selection, ordering and limits as extractNeighborhood. Throws on invalid queries or unknown roots. */
  query(query: NeighborhoodQuery): NeighborhoodResult
}

interface Vertex {
  node: NodeSpec
  incoming?: number[]
  outgoing?: number[]
}

// 存原关系的下标，既能按方向访问邻居，也能还原输入顺序。单次查询只建需要的方向。
export function buildIndex(data: StrataData, direction: NeighborhoodQuery['direction']) {
  const error = validate(data).find(issue => issue.level === 'error')
  if (error) throw new TypeError(error.message)
  const byId = new Map<string, Vertex>()
  for (const node of data.nodes) byId.set(node.id, { node })
  for (let i = 0; i < data.relations.length; i++) {
    const edge = data.relations[i]
    if (direction !== 'incoming') (byId.get(edge.source)!.outgoing ??= []).push(i)
    if (direction !== 'outgoing') (byId.get(edge.target)!.incoming ??= []).push(i)
  }
  const layerAt = new Map(data.layers.map((layer, i) => [layer.id, i]))
  const groups = new Map<string, Set<string>>()
  for (const dimension of data.groupings ?? []) {
    if (!groups.has(dimension.id)) groups.set(dimension.id, new Set(dimension.groups.map(group => group.id)))
  }
  return { data, byId, layerAt, groups, direction }
}

type Index = ReturnType<typeof buildIndex>
type Matches = (type: string | undefined) => boolean

function checkQuery(query: NeighborhoodQuery) {
  if (typeof query?.root !== 'string') throw new TypeError('Specify a neighborhood root')
  const { direction, maxHops, maxNodes, types } = query
  if (direction !== 'incoming' && direction !== 'outgoing' && direction !== 'both') throw new TypeError('Invalid neighborhood direction')
  if (!Number.isSafeInteger(maxHops) || maxHops < 0) throw new RangeError('maxHops must be a non-negative integer')
  if (maxNodes !== undefined && (!Number.isSafeInteger(maxNodes) || maxNodes < 1)) throw new RangeError('maxNodes must be a positive integer')
  if (types !== undefined) {
    if (!Array.isArray(types) || !types.length) throw new TypeError('Specify a non-empty list of relation types')
    for (const type of types) if (typeof type !== 'string') throw new TypeError('Relation types must be strings')
  }
}

// 先合并同一跳的候选，再按 id 截取，避免结果取决于父节点或关系的输入顺序。
function visit({ byId, data }: Index, query: NeighborhoodQuery, matches: Matches) {
  const { root, maxHops, maxNodes = Infinity } = query
  const directions = query.direction === 'both' ? ['outgoing', 'incoming'] as const : [query.direction]
  const nodes = [{ id: root, distance: 0 }]
  const selected = new Set([root])
  for (let start = 0; start < nodes.length;) {
    const end = nodes.length
    const distance = nodes[start].distance + 1
    const next = new Set<string>()
    for (let i = start; i < end; i++) {
      const vertex = byId.get(nodes[i].id)!
      for (const direction of directions) {
        for (const position of vertex[direction] ?? []) {
          const edge = data.relations[position]
          const id = direction === 'incoming' ? edge.source : edge.target
          if (selected.has(id) || !matches(edge.type)) continue
          if (distance > maxHops || end >= maxNodes) return { nodes, selected, truncated: true }
          next.add(id)
        }
      }
    }
    for (const id of [...next].sort()) {
      if (nodes.length >= maxNodes) return { nodes, selected, truncated: true }
      selected.add(id)
      nodes.push({ id, distance })
    }
    start = end
  }
  return { nodes, selected, truncated: false }
}

// 父节点没有入选时将子节点提升到原层的顶层，不额外占用名额。每个缺失维度取最近祖先的有效归属。
export function copyNode(node: NodeSpec, { byId, groups }: Index, selected: Set<string>): NodeSpec {
  const copy = { ...node }
  if (node.groups) copy.groups = { ...node.groups }
  if (node.parent === undefined || selected.has(node.parent)) return copy
  delete copy.parent
  const memberships = new Map(Object.entries(node.groups ?? {}))
  for (let id: string | undefined = node.parent; id !== undefined;) {
    const parent: NodeSpec = byId.get(id)!.node
    for (const [dimension, group] of Object.entries(parent.groups ?? {})) {
      if (!memberships.has(dimension) && groups.get(dimension)?.has(group)) memberships.set(dimension, group)
    }
    id = parent.parent
  }
  if (memberships.size) copy.groups = Object.fromEntries(memberships)
  return copy
}

// 从入选节点的同一端取边，自环只取一次，平行边各自保留。全图入选时原数组已排好序。
function inducedEdges({ data, byId, direction }: Index, selected: Set<string>, matches: Matches) {
  if (selected.size === byId.size) return data.relations.filter(edge => matches(edge.type)).map(edge => ({ ...edge }))
  // 若边界上恰好有一个连接全图的中心节点，选总边数较少的一侧提取诱导边。
  let incoming = direction === 'incoming'
  if (direction === 'both') {
    let balance = 0
    for (const id of selected) {
      const vertex = byId.get(id)!
      balance += (vertex.outgoing?.length ?? 0) - (vertex.incoming?.length ?? 0)
    }
    incoming = balance > 0
  }
  const positions: number[] = []
  for (const id of selected) {
    const vertex = byId.get(id)!
    const list = incoming ? vertex.incoming : vertex.outgoing
    if (!list) continue
    for (const position of list) {
      const edge = data.relations[position]
      if (selected.has(incoming ? edge.source : edge.target) && matches(edge.type)) positions.push(position)
    }
  }
  return positions.sort((a, b) => a - b).map(position => ({ ...data.relations[position] }))
}

function select(index: Index, query: NeighborhoodQuery): NeighborhoodResult {
  const { data, byId, layerAt } = index
  if (!byId.has(query.root)) throw new RangeError('Unknown neighborhood root: ' + query.root)
  const types = query.types === undefined ? null : new Set(query.types)
  const matches = (type: string | undefined) => !types || (type !== undefined && types.has(type))
  const { nodes, selected, truncated } = visit(index, query, matches)
  const members = nodes.map(({ id }) => copyNode(byId.get(id)!.node, index, selected))
  const layers = new Set(members.map(node => layerAt.get(node.layer)!))
  const result: StrataData = {
    ...data,
    layers: [...layers].sort((a, b) => a - b).map(i => ({ ...data.layers[i] })),
    nodes: members,
    relations: inducedEdges(index, selected, matches),
  }
  if (data.groupings) result.groupings = data.groupings.map(g => ({ ...g, groups: g.groups.map(group => ({ ...group })) }))
  return { data: result, nodes, truncated }
}

/**
 * Validates the graph once and indexes incoming and outgoing relations for repeated queries.
 * Throws on graph errors. Treat the input as immutable and rebuild the index for each revision.
 * Each query returns fresh records and arrays. Readonly localized text and attributes may be
 * shared with the original graph.
 */
export function createNeighborhoodIndex(data: StrataData): NeighborhoodIndex {
  const index = buildIndex(data, 'both')
  return {
    query(query) {
      checkQuery(query)
      return select(index, query)
    },
  }
}

/**
 * Selects nodes by shortest relation distance and keeps every matching edge between them,
 * in its original direction and input order. Containment does not count as a traversal step.
 * Empty layers are removed. Nodes whose parent was omitted become top-level nodes and inherit
 * missing group assignments from their closest ancestors. The input is never modified.
 * Throws for invalid queries, unknown roots or graph errors. Use validate for diagnostics.
 */
export function extractNeighborhood(data: StrataData, query: NeighborhoodQuery): NeighborhoodResult {
  checkQuery(query)
  return select(buildIndex(data, query.direction), query)
}
