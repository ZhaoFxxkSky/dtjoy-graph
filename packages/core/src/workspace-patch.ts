import { createGraphEditor, type GraphEdit } from './editor.js'
import { isLocalizedText } from './locale.js'
import { relationId } from './resolve.js'
import type { NodeSpec, RelationSpec, StrataData } from './types.js'
import { WorkspaceHistoryError } from './workspace-history.js'

/** Net changes by id, including removed incident relations and detached children. */
export interface WorkspacePatchStats {
  nodesAdded: number
  nodesUpdated: number
  nodesRemoved: number
  relationsAdded: number
  relationsUpdated: number
  relationsRemoved: number
}

export interface WorkspacePatchResult {
  /** Frozen graph at the resulting revision. */
  data: StrataData
  revision: number
  stats: WorkspacePatchStats
}

/** A single local stream of graph edits. Store view settings separately. */
export interface WorkspacePatchStore {
  readonly revision: number
  readonly data: StrataData
  /** Same immutable graph as data. A no-op preserves its identity. */
  snapshot(): StrataData
  getNode(id: string): NodeSpec | undefined
  /** Accepts explicit and generated relation ids. */
  getRelation(id: string): RelationSpec | undefined
  /** Apply in order as one transaction. Stale revisions throw WorkspaceHistoryError. */
  apply(edit: GraphEdit | readonly GraphEdit[], expectedRevision: number): WorkspacePatchResult
}

type Metadata = Pick<RelationSpec, 'attrs' | 'label'>
type MetadataEdit = { type: 'updateNode' | 'updateRelation'; id: string; changes: Metadata }
type Row = NodeSpec | RelationSpec

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
}

// 检查私有副本。属性必须能作为 JSON 数据安全地保留在旧快照里。
function lockValue(value: unknown, path: Set<object>) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return
  if (!Array.isArray(value) && !record(value)) throw new TypeError('Expected JSON attribute values')
  if (path.has(value)) throw new TypeError('Cyclic graph attributes')
  path.add(value)
  for (const child of Array.isArray(value) ? value : Object.values(value)) lockValue(child, path)
  path.delete(value)
  Object.freeze(value)
}

function checkMetadata(row: Metadata) {
  if (!record(row)) throw new TypeError('Expected a graph record or changes object')
  if (row.label !== undefined) {
    if (!isLocalizedText(row.label)) throw new TypeError('Invalid graph label')
    if (typeof row.label === 'object') Object.freeze(row.label)
  }
  if (row.attrs !== undefined) {
    if (!record(row.attrs)) throw new TypeError('Expected an attributes object')
    lockValue(row.attrs, new Set())
  }
}

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]))
  if (!record(a) || !record(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && same(a[k], b[k]))
}

function metadataOnly(edit: GraphEdit): edit is MetadataEdit {
  return (edit?.type === 'updateNode' || edit?.type === 'updateRelation') && record(edit.changes) &&
    Object.keys(edit.changes).every(k => k === 'label' || k === 'attrs')
}

function indexRows<T extends Row>(rows: T[], key: (row: T) => string) {
  const index = new Map<string, number>()
  rows.forEach((row, i) => index.set(key(row), i))
  return index
}

// 先合并同一行的多次替换，完成所有检查后才复制有变化的表。
function updateRows<T extends Row>(rows: T[], edits: Map<number, Metadata>) {
  let copy: T[] | undefined
  for (const [i, changes] of edits) {
    const row = rows[i]
    const next = { ...row, ...changes }
    if (Object.hasOwn(changes, 'attrs') && changes.attrs === undefined) delete next.attrs
    if (Object.hasOwn(changes, 'label') && changes.label === undefined) delete next.label
    if (same(row, next)) {
      edits.delete(i)
      continue
    }
    copy ??= [...rows]
    copy[i] = Object.freeze(next)
  }
  if (copy) Object.freeze(copy)
  return copy ?? rows
}

// 编辑器负责结构事务。将它的结果按 id 与对外快照对齐，保留未改记录的引用。
function reconcile<T extends Row>(before: T[], index: Map<string, number>, after: T[], key: (row: T) => string) {
  let added = 0, updated = 0
  if (before === after) return { rows: before, index, added, updated, removed: 0 }
  let reordered = before.length !== after.length
  let copy: T[] | undefined
  for (let i = 0; i < after.length; i++) {
    const row = after[i]
    if (row === before[i]) continue
    const old = index.get(key(row))
    if (old !== i) reordered = true
    if (old === undefined) added++
    else if (row !== before[old]) {
      if (!same(before[old], row)) updated++
      else {
        copy ??= [...after]
        copy[i] = before[old]
      }
    }
  }
  if (copy) Object.freeze(copy)
  const rows = reordered || updated ? copy ?? after : before
  return { rows, index: reordered ? indexRows(rows, key) : index, added, updated, removed: before.length + added - after.length }
}

const nodeId = (node: NodeSpec) => node.id

/**
 * Create a revision-checked store for v2 data. Reuses the editor's structural validation
 * and deletion rules. Label and attribute updates reuse indexes without rescanning graph edges.
 * Only successful changes advance the revision. The initial revision is zero.
 */
export function createWorkspacePatchStore(data: StrataData): WorkspacePatchStore {
  const editor = createGraphEditor(data, { historyLimit: 0 })
  let current = editor.data
  current.nodes.forEach(checkMetadata)
  current.relations.forEach(checkMetadata)
  let nodes = indexRows(current.nodes, nodeId)
  let relations = indexRows(current.relations, relationId)
  let revision = 0, busy = false
  // 快速更新不改行号。压缩成每行最多一项，等下次结构操作时一并交给编辑器。
  const pendingNodes = new Map<number, Metadata>()
  const pendingRelations = new Map<number, Metadata>()

  function applyMetadata(batch: MetadataEdit[], stats: WorkspacePatchStats) {
    const nodeChanges = new Map<number, Metadata>(), edgeChanges = new Map<number, Metadata>()
    for (const { type, id, changes } of batch) {
      if (typeof id !== 'string') throw new TypeError('Expected a string id')
      const node = type === 'updateNode'
      const i = (node ? nodes : relations).get(id)
      if (i === undefined) throw new RangeError('Unknown ' + (node ? 'node' : 'relation') + ': ' + id)
      checkMetadata(changes)
      const edits = node ? nodeChanges : edgeChanges
      edits.set(i, { ...edits.get(i), ...changes })
    }
    const nextNodes = updateRows(current.nodes, nodeChanges)
    const nextRelations = updateRows(current.relations, edgeChanges)
    stats.nodesUpdated = nodeChanges.size
    stats.relationsUpdated = edgeChanges.size
    if (!nodeChanges.size && !edgeChanges.size) return
    for (const [i, fields] of nodeChanges) pendingNodes.set(i, { ...pendingNodes.get(i), ...fields })
    for (const [i, fields] of edgeChanges) pendingRelations.set(i, { ...pendingRelations.get(i), ...fields })
    current = Object.freeze({ ...current, nodes: nextNodes, relations: nextRelations })
    revision++
  }

  function applyStructure(batch: GraphEdit[], stats: WorkspacePatchStats) {
    const edits: GraphEdit[] = []
    for (const [i, changes] of pendingNodes) edits.push({ type: 'updateNode', id: current.nodes[i].id, changes })
    for (const [i, changes] of pendingRelations) edits.push({ type: 'updateRelation', id: relationId(current.relations[i]), changes })
    for (const edit of batch) {
      if (edit?.type === 'addNode') checkMetadata(edit.node)
      if (edit?.type === 'addRelation') checkMetadata(edit.relation)
      if (edit?.type === 'updateNode' || edit?.type === 'updateRelation') checkMetadata(edit.changes)
      edits.push(edit)
    }
    const next = editor.apply(edits)
    const n = reconcile(current.nodes, nodes, next.nodes, nodeId)
    const r = reconcile(current.relations, relations, next.relations, relationId)
    pendingNodes.clear()
    pendingRelations.clear()
    if (n.rows === current.nodes && r.rows === current.relations) return
    stats.nodesAdded = n.added
    stats.nodesUpdated = n.updated
    stats.nodesRemoved = n.removed
    stats.relationsAdded = r.added
    stats.relationsUpdated = r.updated
    stats.relationsRemoved = r.removed
    nodes = n.index
    relations = r.index
    current = Object.freeze({ ...current, nodes: n.rows, relations: r.rows })
    revision++
  }

  return {
    get revision() { return revision },
    get data() { return current },
    snapshot: () => current,
    getNode(id) {
      const i = nodes.get(id)
      return i === undefined ? undefined : current.nodes[i]
    },
    getRelation(id) {
      const i = relations.get(id)
      return i === undefined ? undefined : current.relations[i]
    },
    apply(edit, expectedRevision) {
      if (busy) throw new WorkspaceHistoryError('busy')
      if (expectedRevision !== revision) throw new WorkspaceHistoryError('stale')
      busy = true
      try {
        let batch: GraphEdit[]
        try {
          batch = structuredClone(Array.isArray(edit) ? edit : [edit])
        } catch (cause) {
          if (cause instanceof WorkspaceHistoryError) throw cause
          throw new TypeError('Graph edits must be cloneable', { cause })
        }
        const stats: WorkspacePatchStats = {
          nodesAdded: 0, nodesUpdated: 0, nodesRemoved: 0,
          relationsAdded: 0, relationsUpdated: 0, relationsRemoved: 0,
        }
        if (batch.every(metadataOnly)) applyMetadata(batch, stats)
        else applyStructure(batch, stats)
        return { data: current, revision, stats }
      } finally {
        busy = false
      }
    },
  }
}
