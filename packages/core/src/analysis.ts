import type { ImpactQuery, ImpactResult } from './impact.js'
import { relationId, validate } from './resolve.js'
import type { StrataData } from './types.js'

/** An ordered walk in the original graph, before folding or layout. */
export interface GraphPath {
  /** Node ids in traversal order, including both endpoints. */
  nodes: string[]
  /** Original or generated relation ids, one per step, even for reversed steps. */
  relations: string[]
}

export interface ShortestPathQuery {
  source: string
  target: string
  /** Defaults to outgoing. Use both to allow a change of direction at any step. */
  direction?: 'incoming' | 'outgoing' | 'both'
  /** A non-empty list of relation types. Omit to include all relations, including untyped ones. */
  types?: readonly string[]
}

export interface CycleOptions {
  /** A non-empty list of relation types. Omit to include all relations, including untyped ones. */
  types?: readonly string[]
}

/** A strongly connected component containing a directed cycle. */
export interface GraphCycle {
  /** All members in ascending node id order. */
  members: string[]
  /** One directed cycle through the first member, repeated at the end. It may visit only a subset. */
  witness: GraphPath
}

/** The same rules as traceImpact, with an optional relation type filter. */
export interface AnalysisImpactQuery extends Omit<ImpactQuery, 'types'> {
  /** A non-empty list of relation types. Omit to include all relations, including untyped ones. */
  types?: readonly string[]
}

/** Reusable analysis of a single graph revision. Each query returns fresh arrays and records. */
export interface GraphAnalysisIndex {
  /** Fewest hops, then node id and relation id. Returns null if unreachable and a zero-step path for equal endpoints. */
  shortestPath(query: ShortestPathQuery): GraphPath | null
  /** One group per cyclic component, including self-loops, ordered by the smallest member id. */
  cycles(options?: CycleOptions): GraphCycle[]
  /** Breadth-first impact traversal. Only actual omissions count as truncation. */
  impact(query: AnalysisImpactQuery): ImpactResult
}

type Direction = NonNullable<ShortestPathQuery['direction']>
type Filter = ReadonlySet<string> | undefined
interface Vertex {
  id: string
  incoming: Step[]
  outgoing: Step[]
  both?: Step[]
}
interface Step {
  to: Vertex
  relation: string
  type?: string
}
type Graph = Map<string, Vertex>

const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const compareSteps = (a: Step, b: Step) => cmp(a.to.id, b.to.id) || cmp(a.relation, b.relation)
const matches = (types: Filter, step: Step) => !types || (step.type !== undefined && types.has(step.type))

function build(data: StrataData): Graph {
  const issues = validate(data)
  const error = issues.find(issue => issue.level === 'error')
  if (error) throw new TypeError(error.message)
  const graph: Graph = new Map()
  for (const { id } of data.nodes) graph.set(id, { id, incoming: [], outgoing: [] })
  // 与 normalize 一致：隐式 id 重复时只保留第一条。没有重号的图不再建第二份 id 集合。
  const seen = issues.some(issue => issue.code === 'duplicate-relation') ? new Set<string>() : null
  for (const edge of data.relations) {
    const relation = relationId(edge)
    if (seen?.has(relation)) continue
    seen?.add(relation)
    const source = graph.get(edge.source)!, target = graph.get(edge.target)!
    source.outgoing.push({ to: target, relation, type: edge.type })
    target.incoming.push({ to: source, relation, type: edge.type })
  }
  for (const v of graph.values()) {
    v.incoming.sort(compareSteps)
    v.outgoing.sort(compareSteps)
  }
  return graph
}

function filter(types: readonly string[] | undefined): Filter {
  if (types === undefined) return undefined
  if (!Array.isArray(types) || !types.length) throw new TypeError('Specify a non-empty list of relation types')
  for (const type of types) if (typeof type !== 'string') throw new TypeError('Relation types must be strings')
  return new Set(types)
}

function vertex(graph: Graph, id: string, name: string) {
  if (typeof id !== 'string') throw new TypeError('Specify a string ' + name)
  const found = graph.get(id)
  if (!found) throw new RangeError('Unknown ' + name + ': ' + id)
  return found
}

function steps(v: Vertex, direction: Direction) {
  if (direction !== 'both') return v[direction]
  if (!v.outgoing.length) return v.incoming
  if (!v.incoming.length) return v.outgoing
  return v.both ??= v.outgoing.concat(v.incoming).sort(compareSteps)
}

// 与 traceImpact 共用前驱记录格式，直接拿 hits 做队列。最短路在第一次到达终点时停止。
function walk(graph: Graph, root: Vertex, direction: Direction, types: Filter,
  options: { maxHops?: number; maxResults?: number; target?: Vertex; component?: ReadonlySet<Vertex> }) {
  const { maxHops = Infinity, maxResults = Infinity, target, component } = options
  const result: ImpactResult = { root: root.id, hits: [], truncated: false }
  const seen = new Set([root])
  const hits = result.hits
  for (let i = -1; i < hits.length; i++) {
    const via = i < 0 ? root : graph.get(hits[i].id)!
    const distance = i < 0 ? 1 : hits[i].distance + 1
    for (const step of steps(via, direction)) {
      const next = step.to
      if (!matches(types, step) || (next !== target && seen.has(next))) continue
      // 找闭环时允许回到根。多人分量中优先给出经过别的成员的环，不用根的自环代替。
      if (component && (!component.has(next) || (component.size > 1 && via === root && next === root))) continue
      if (distance > maxHops || hits.length >= maxResults) {
        result.truncated = true
        return result
      }
      hits.push({ id: next.id, distance, via: via.id, relation: step.relation })
      if (next === target) return result
      seen.add(next)
    }
  }
  return result
}

function path(graph: Graph, source: Vertex, target: Vertex, direction: Direction, types: Filter, component?: ReadonlySet<Vertex>): GraphPath | null {
  if (source === target && !component) return { nodes: [source.id], relations: [] }
  const { hits } = walk(graph, source, direction, types, { target, component })
  if (hits.at(-1)?.id !== target.id) return null
  // 前驱总在当前节点之前，倒序扫一遍即可同时还原节点和关系，不需要再建索引。
  const nodes = [target.id], relations: string[] = []
  for (let i = hits.length - 1; i >= 0; i--) {
    if (hits[i].id !== nodes[nodes.length - 1]) continue
    nodes.push(hits[i].via)
    relations.push(hits[i].relation)
  }
  return { nodes: nodes.reverse(), relations: relations.reverse() }
}

// Kosaraju 第一遍：显式保存每层尚未检查的边，深链也不依赖调用栈。
function finishOrder(graph: Graph, types: Filter) {
  const order: Vertex[] = []
  const seen = new Set<Vertex>()
  const stack: { vertex: Vertex; index: number }[] = []
  for (const v of graph.values()) {
    if (seen.has(v)) continue
    seen.add(v)
    stack.push({ vertex: v, index: 0 })
    while (stack.length) {
      const top = stack[stack.length - 1]
      const step = top.vertex.outgoing[top.index++]
      if (!step) {
        order.push(top.vertex)
        stack.pop()
      } else if (!seen.has(step.to) && matches(types, step)) {
        seen.add(step.to)
        stack.push({ vertex: step.to, index: 0 })
      }
    }
  }
  return order
}

function cycles(graph: Graph, types: Filter): GraphCycle[] {
  const order = finishOrder(graph, types)
  const seen = new Set<Vertex>()
  const result: GraphCycle[] = []
  // 第二遍：按完成时间逆序走反图。每个分量内只做一次找环的 BFS，各分量互不重叠。
  for (let i = order.length - 1; i >= 0; i--) {
    const root = order[i]
    if (seen.has(root)) continue
    const group = [root]
    seen.add(root)
    for (const v of group) {
      for (const step of v.incoming) {
        if (seen.has(step.to) || !matches(types, step)) continue
        seen.add(step.to)
        group.push(step.to)
      }
    }
    if (group.length === 1 && !root.outgoing.some(step => step.to === root && matches(types, step))) continue
    group.sort((a, b) => cmp(a.id, b.id))
    const witness = path(graph, group[0], group[0], 'outgoing', types, new Set(group))!
    result.push({ members: group.map(v => v.id), witness })
  }
  return result.sort((a, b) => cmp(a.members[0], b.members[0]))
}

/**
 * Validates once and indexes incoming and outgoing relations of the unfolded graph.
 * Containment and weights do not count as steps. Rebuild the index when the graph changes.
 * Graph errors and invalid query shapes throw TypeError. Unknown nodes and invalid limits throw RangeError.
 */
export function createAnalysisIndex(data: StrataData): GraphAnalysisIndex {
  const graph = build(data)
  return {
    shortestPath(query) {
      const { direction = 'outgoing' } = query
      if (direction !== 'incoming' && direction !== 'outgoing' && direction !== 'both') throw new TypeError('Invalid path direction')
      const types = filter(query.types)
      const source = vertex(graph, query.source, 'path source')
      const target = vertex(graph, query.target, 'path target')
      return path(graph, source, target, direction, types)
    },
    cycles(options = {}) {
      if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Invalid cycle options')
      return cycles(graph, filter(options.types))
    },
    impact(query) {
      const { direction, maxHops, maxResults } = query
      if (direction !== 'incoming' && direction !== 'outgoing') throw new TypeError('Invalid impact direction')
      const types = filter(query.types)
      for (const limit of [maxHops, maxResults]) {
        if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) throw new RangeError('Impact limits must be non-negative integers')
      }
      return walk(graph, vertex(graph, query.root, 'impact root'), direction, types, { maxHops, maxResults })
    },
  }
}

/** Finds one shortest path by hop count. For repeated queries, use createAnalysisIndex. */
export function shortestPath(data: StrataData, query: ShortestPathQuery): GraphPath | null {
  return createAnalysisIndex(data).shortestPath(query)
}

/** Finds cyclic strongly connected components and one directed witness per group, without enumerating all cycles. */
export function findCycles(data: StrataData, options?: CycleOptions): GraphCycle[] {
  return createAnalysisIndex(data).cycles(options)
}
