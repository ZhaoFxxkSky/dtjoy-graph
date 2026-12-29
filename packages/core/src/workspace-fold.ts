import { relationId, validate } from './resolve.js'
import type { NodeSpec, StrataData } from './types.js'

export interface WorkspaceFold {
  /** Visible graph. Unchanged nodes and relations are shared with the input. */
  data: StrataData
  /** Valid collapsed parents, including those inside another collapsed branch. */
  collapsedIds: string[]
  /** All descendants per parent, excluding the parent itself. */
  counts: Map<string, number>
  /** Hidden id to its nearest visible ancestor. */
  hiddenBy: Map<string, string>
}

/** Project containment without changing relation identities, styles or the source graph. */
export function foldWorkspace(data: StrataData, collapsedIds: readonly string[]): WorkspaceFold {
  if (!Array.isArray(collapsedIds) || collapsedIds.some(id => typeof id !== 'string')) {
    throw new TypeError('Expected an array of collapsed node ids')
  }
  const error = validate(data).find(issue => issue.level === 'error')
  if (error) throw new TypeError(error.message)
  const children = new Map<string, NodeSpec[]>()
  const queue: NodeSpec[] = []
  for (const node of data.nodes) {
    if (node.parent === undefined) queue.push(node)
    else {
      const list = children.get(node.parent)
      if (list) list.push(node)
      else children.set(node.parent, [node])
    }
  }
  const closed = new Set(collapsedIds.filter(id => children.has(id)))
  const hiddenBy = new Map<string, string>()
  // Parents precede children even for unordered data and arbitrarily deep trees.
  for (let i = 0; i < queue.length; i++) {
    const { id } = queue[i]
    const owner = hiddenBy.get(id) ?? (closed.has(id) ? id : undefined)
    for (const child of children.get(id) ?? []) {
      queue.push(child)
      if (owner !== undefined) hiddenBy.set(child.id, owner)
    }
  }
  const counts = new Map<string, number>()
  for (let i = queue.length - 1; i >= 0; i--) {
    const { id, parent } = queue[i]
    if (parent !== undefined) counts.set(parent, (counts.get(parent) ?? 0) + 1 + (counts.get(id) ?? 0))
  }
  const result = { data, collapsedIds:[...closed], counts, hiddenBy }
  if (!hiddenBy.size) return result
  const nodes = data.nodes.filter(n => !hiddenBy.has(n.id))
  const relations: StrataData['relations'] = []
  const seen = new Set<string>()
  for (const edge of data.relations) {
    const id = relationId(edge)
    if (seen.has(id)) continue
    seen.add(id)
    const source = hiddenBy.get(edge.source), target = hiddenBy.get(edge.target)
    if (source === undefined && target === undefined) {
      relations.push(edge)
      continue
    }
    if ((source ?? edge.source) === (target ?? edge.target)) continue
    // Keep parallel edges individually selectable. A child port is not a parent port.
    const projected = { ...edge, id }
    if (source !== undefined) { projected.source = source; delete projected.sourcePort }
    if (target !== undefined) { projected.target = target; delete projected.targetPort }
    relations.push(projected)
  }
  result.data = { ...data, nodes, relations }
  return result
}
