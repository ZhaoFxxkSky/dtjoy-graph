import type { NodeSpec, StrataData } from '@dtjoy-graph/model'
import type { GraphEdit } from '../editor.js'

/** Containers are ordinary, persisted nodes of type "container". */
export type GraphContainerEdit =
  | { action: 'group'; ids: readonly string[]; id?: string; label?: string }
  | { action: 'ungroup'; id: string }
  | { action: 'move'; ids: readonly string[]; parent: string | null }
  | { action: 'lift'; ids: readonly string[] }

export interface GraphContainerPlan {
  edits: GraphEdit[]
  selectedIds: string[]
}

export class GraphContainerError extends TypeError {
  constructor(readonly code: 'missing' | 'empty' | 'layer' | 'siblings' | 'cycle' | 'duplicate' |
    'container' | 'connected' | 'label' | 'unchanged' | 'limit' | 'blocked') {
    super('Graph container edit: ' + code)
    this.name = 'GraphContainerError'
  }
}

function reparent(ids: readonly string[], parent?: string): GraphEdit[] {
  return ids.map(id => ({ type: 'updateNode', id, changes: { parent } }))
}

/** Plan a single editor transaction on a validated graph, without mutating its nodes or edges. */
export function planGraphContainer(data: StrataData, edit: GraphContainerEdit): GraphContainerPlan {
  const nodes = new Map(data.nodes.map(node => [node.id, node]))
  function read(id: string) {
    const node = nodes.get(id)
    if (!node) throw new GraphContainerError('missing')
    return node
  }
  function container(id: string | undefined) {
    if (id === undefined || read(id).type !== 'container') throw new GraphContainerError('container')
    return read(id)
  }
  if (edit.action === 'ungroup') {
    const node = container(edit.id)
    // removeNode deletes incident relations. Never silently delete a business edge.
    if (data.relations.some(edge => edge.source === node.id || edge.target === node.id)) {
      throw new GraphContainerError('connected')
    }
    const ids = data.nodes.filter(child => child.parent === node.id).map(child => child.id)
    return { edits: [...reparent(ids, node.parent), { type: 'removeNode', id: node.id }], selectedIds: ids }
  }

  if (!Array.isArray(edit.ids) || !edit.ids.length) throw new GraphContainerError('empty')
  const selected = new Set<string>(edit.ids)
  const ids = [...selected]
  const first = read(ids[0])
  for (const id of ids) {
    const node = read(id)
    if (node.layer !== first.layer) throw new GraphContainerError('layer')
    if (node.parent !== first.parent) throw new GraphContainerError('siblings')
  }

  if (edit.action === 'group') {
    let index = 1
    while (nodes.has('container-' + index)) index++
    const id = edit.id ?? 'container-' + index
    if (typeof id !== 'string' || !id.trim() || nodes.has(id)) throw new GraphContainerError('duplicate')
    if (edit.label !== undefined && (typeof edit.label !== 'string' || !edit.label.trim())) {
      throw new GraphContainerError('label')
    }
    const node: NodeSpec = {
      id, layer: first.layer, type: 'container',
      label: edit.label?.trim() ?? { en: 'Group ' + index, 'zh-CN': '容器 ' + index },
      ...(first.parent !== undefined && { parent: first.parent }),
    }
    return { edits: [{ type: 'addNode', node }, ...reparent(ids, id)], selectedIds: [id] }
  }

  let parent: string | undefined
  if (edit.action === 'lift') {
    parent = container(first.parent).parent
  } else if (edit.action === 'move') {
    if (edit.parent !== null) {
      const target = container(edit.parent)
      if (target.layer !== first.layer) throw new GraphContainerError('layer')
      parent = target.id
    }
  } else throw new TypeError('Unknown container edit')
  if (parent === first.parent) throw new GraphContainerError('unchanged')
  const visited = new Set<string>()
  for (let id = parent; id !== undefined; id = read(id).parent) {
    if (selected.has(id) || visited.has(id)) throw new GraphContainerError('cycle')
    visited.add(id)
  }
  return { edits: reparent(ids, parent), selectedIds: ids }
}
