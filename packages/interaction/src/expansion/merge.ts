import { relationId, type StrataData } from '@dtjoy-graph/model'
import type { GraphFragment } from './types.js'

export interface Branch {
  nodes: Set<string>
  relations: Set<string>
  layers: Set<string>
}

// Existing records win, including local labels and attributes. Identity conflicts
// reject the entire response before it can change the shared graph.
function append<T>(source: T[], extra: readonly T[], key: (item: T) => string, fields: readonly (keyof T)[]) {
  if (!extra.length) return source
  const seen = new Map(source.map(item => [key(item), item]))
  const added: T[] = []
  for (const item of extra) {
    const id = key(item)
    if (typeof id !== 'string' || !id.length) throw new TypeError('Invalid expansion id')
    const previous = seen.get(id)
    if (!previous) {
      added.push(item)
      seen.set(id, item)
    } else if (fields.some(field => item[field] !== previous[field])) {
      throw new TypeError('Conflicting graph expansion record: ' + id)
    }
  }
  return added.length ? source.concat(added) : source
}

export function mergeFragment(data: StrataData, fragment: GraphFragment, maxNodes: number, maxRelations: number) {
  if (!Array.isArray(fragment?.nodes) || !Array.isArray(fragment.relations) ||
      (fragment.layers !== undefined && !Array.isArray(fragment.layers))) {
    throw new TypeError('Expected a graph fragment with nodes and relations')
  }
  const records = structuredClone({ layers: fragment.layers ?? [], nodes: fragment.nodes, relations: fragment.relations })
  const layers = append(data.layers, records.layers, layer => layer.id, ['grouping'])
  const nodes = append(data.nodes, records.nodes, node => node.id, ['layer', 'parent', 'type'])
  const relations = append(data.relations, records.relations, relationId, ['source', 'target', 'type', 'sourcePort', 'targetPort'])
  if (nodes.length > maxNodes || relations.length > maxRelations) {
    throw new RangeError('Graph expansion exceeds maxNodes or maxRelations')
  }
  const branch: Branch = {
    layers: new Set(records.layers.map(layer => layer.id)),
    nodes: new Set(records.nodes.map(node => node.id)),
    relations: new Set(records.relations.map(relationId)),
  }
  // An edge-only response can keep nodes first supplied by a different request.
  for (const edge of records.relations) branch.nodes.add(edge.source).add(edge.target)
  const unchanged = layers === data.layers && nodes === data.nodes && relations === data.relations
  return { branch, data: unchanged ? data : { ...data, layers, nodes, relations } }
}

/** Reachability starts at the original source. Reference counting alone leaks cyclic branches. */
export function retainBranches(base: StrataData, current: StrataData, branches: Map<string, Branch>) {
  if (!branches.size) return base
  const nodes = new Set(base.nodes.map(node => node.id))
  const layers = new Set(base.layers.map(layer => layer.id))
  const relations = new Set(base.relations.map(relationId))
  const byId = new Map(current.nodes.map(node => [node.id, node]))
  // Set iteration visits newly discovered owners, including required parent nodes.
  for (const id of nodes) {
    const node = byId.get(id)!
    layers.add(node.layer)
    if (node.parent !== undefined) nodes.add(node.parent)
    const branch = branches.get(id)
    if (!branch) continue
    for (const key of branch.nodes) nodes.add(key)
    for (const key of branch.layers) layers.add(key)
    for (const key of branch.relations) relations.add(key)
  }
  for (const id of branches.keys()) if (!nodes.has(id)) branches.delete(id)
  if (!branches.size) return base
  const kept = {
    ...current,
    layers: current.layers.filter(layer => layers.has(layer.id)),
    nodes: current.nodes.filter(node => nodes.has(node.id)),
    relations: current.relations.filter(edge => relations.has(relationId(edge))),
  }
  if (kept.nodes.length === current.nodes.length && kept.relations.length === current.relations.length &&
      kept.layers.length === current.layers.length) return current
  return kept
}
