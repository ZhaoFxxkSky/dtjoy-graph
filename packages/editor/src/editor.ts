import { relationId, validate } from '@dtjoy-graph/model'
import type { NodeSpec, RelationSpec, StrataData } from '@dtjoy-graph/model'

/** A change to the original graph. Relation lookups accept generated ids from relationId. */
export type GraphEdit =
  | { type: 'addNode'; node: NodeSpec }
  | { type: 'updateNode'; id: string; changes: Partial<Omit<NodeSpec, 'id'>> }
  | { type: 'removeNode'; id: string }
  | { type: 'addRelation'; relation: RelationSpec }
  | { type: 'updateRelation'; id: string; changes: Partial<RelationSpec> }
  | { type: 'removeRelation'; id: string }

export interface GraphEditorOptions {
  /** Maximum undoable transactions. Defaults to 50. Zero disables history. */
  historyLimit?: number
  /** Synchronous application validation of a changed candidate. Throw to reject it. Do not modify the snapshot or re-enter the editor. */
  beforeCommit?: (next: StrataData) => void
}

/** An editor for one graph. All returned snapshots are immutable. */
export interface GraphEditor {
  readonly data: StrataData
  readonly canUndo: boolean
  readonly canRedo: boolean
  /** Apply edits in order as one transaction. A failed or unchanged batch preserves both history stacks. */
  apply(edit: GraphEdit | readonly GraphEdit[]): StrataData
  /** Restore the previous snapshot, or return the current one if there is none. */
  undo(): StrataData
  /** Restore the next snapshot, or return the current one if there is none. */
  redo(): StrataData
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function copy<T>(value: T): T {
  try {
    return structuredClone(value)
  } catch (cause) {
    throw new TypeError('Graph data and edits must be cloneable', { cause })
  }
}

// 所有数据都来自独立副本，冻结过的旧数组及记录可以跨版本共享。
function freeze(value: unknown): void {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return
  Object.freeze(value)
  for (const child of Array.isArray(value) ? value : Object.values(value)) freeze(child)
}

export function snapshot(data: StrataData): StrataData {
  // 即使是隐式重号也必须拒绝，否则后续按 id 更新或删除时会产生歧义。
  const issue = validate(data).find(item => item.level === 'error' || item.code === 'duplicate-relation')
  if (issue) throw new TypeError(issue.message)
  freeze(data)
  return data
}

function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => equal(item, b[i]))
  if (!record(a) || !record(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]))
}

function checkId(id: unknown) {
  if (typeof id !== 'string') throw new TypeError('Expected a string id')
}

// 单次事务中的行号保持不变，删除只留空位，提交时统一压紧。没有修改的表直接沿用旧数组。
class Rows<T extends NodeSpec | RelationSpec> {
  private positions?: Map<string, number>
  private draft?: (T | undefined)[]
  private removed = false
  constructor(private original: T[], private key: (item: T) => string, private name: string) {}

  private index() {
    if (!this.positions) {
      this.positions = new Map()
      this.original.forEach((item, i) => this.positions!.set(this.key(item), i))
    }
    return this.positions
  }

  at(i: number) {
    return (this.draft ?? this.original)[i]
  }

  find(id: string) {
    checkId(id)
    const i = this.index().get(id)
    if (i === undefined) throw new RangeError('Unknown ' + this.name + ': ' + id)
    return i
  }

  put(item: T, at?: number): number {
    const id = this.key(item)
    checkId(id)
    const positions = this.index()
    if (positions.has(id) && positions.get(id) !== at) throw new TypeError('Duplicate ' + this.name + ' id: ' + id)
    const rows = this.draft ??= this.original.slice()
    const i = at ?? rows.length
    if (at !== undefined) positions.delete(this.key(rows[i]!))
    positions.set(id, i)
    rows[i] = item
    return i
  }

  remove(i: number) {
    const rows = this.draft ??= this.original.slice()
    this.index().delete(this.key(rows[i]!))
    rows[i] = undefined
    this.removed = true
  }

  finish(): T[] {
    if (!this.draft) return this.original
    const rows = this.removed ? this.draft.filter((r): r is T => r !== undefined) : this.draft as T[]
    return equal(rows, this.original) ? this.original : rows
  }
}

function patch<T extends object>(item: T, changes: Partial<T>): T {
  if (!record(changes)) throw new TypeError('Expected a changes object')
  const next = { ...item, ...changes }
  for (const key of Object.keys(changes) as (keyof T)[]) {
    if (changes[key] === undefined) delete next[key]
  }
  return next
}

function transact(data: StrataData, edits: readonly GraphEdit[]): StrataData {
  const nodes = new Rows(data.nodes, n => n.id, 'node')
  const relations = new Rows(data.relations, relationId, 'relation')
  // 只索引待删除节点的子项与关联边。后续变更追加行号，执行删除时复查当前端点。
  const affected = new Map<string, { children: Set<number>; edges: Set<number> }>()
  for (const e of edits) {
    if (!record(e)) throw new TypeError('Expected a graph edit')
    if (e.type === 'removeNode') affected.set(e.id, { children: new Set(), edges: new Set() })
  }
  const trackNode = (n: NodeSpec, i: number) => {
    if (n.parent !== undefined) affected.get(n.parent)?.children.add(i)
  }
  const trackEdge = (e: RelationSpec, i: number) => {
    affected.get(e.source)?.edges.add(i)
    affected.get(e.target)?.edges.add(i)
  }
  if (affected.size) {
    data.nodes.forEach(trackNode)
    data.relations.forEach(trackEdge)
  }

  for (const edit of edits) {
    switch (edit.type) {
      case 'addNode': {
        if (!record(edit.node)) throw new TypeError('Expected a node')
        trackNode(edit.node, nodes.put(edit.node))
        break
      }
      case 'updateNode': {
        const i = nodes.find(edit.id)
        const next = patch<NodeSpec>(nodes.at(i)!, edit.changes)
        if (Object.hasOwn(edit.changes, 'id')) throw new TypeError('Node ids cannot be edited')
        trackNode(next, nodes.put(next, i))
        break
      }
      case 'removeNode': {
        nodes.remove(nodes.find(edit.id))
        const { children, edges } = affected.get(edit.id)!
        for (const i of children) {
          const child = nodes.at(i)
          if (child?.parent === edit.id) nodes.put(patch(child, { parent: undefined }), i)
        }
        for (const i of edges) {
          const edge = relations.at(i)
          if (edge && (edge.source === edit.id || edge.target === edit.id)) relations.remove(i)
        }
        children.clear()
        edges.clear()
        break
      }
      case 'addRelation': {
        if (!record(edit.relation)) throw new TypeError('Expected a relation')
        trackEdge(edit.relation, relations.put(edit.relation))
        break
      }
      case 'updateRelation': {
        const i = relations.find(edit.id)
        const previous = relations.at(i)!
        const next = patch(previous, edit.changes)
        // 修改隐式边的端点或类型后，将原 id 显式写回，避免引用失效。
        if (edit.changes.id === undefined && (previous.id !== undefined || relationId(next) !== edit.id)) next.id = edit.id
        trackEdge(next, relations.put(next, i))
        break
      }
      case 'removeRelation':
        relations.remove(relations.find(edit.id))
        break
      default:
        throw new TypeError('Unknown graph edit')
    }
  }
  const nextNodes = nodes.finish(), nextRelations = relations.finish()
  if (nextNodes === data.nodes && nextRelations === data.relations) return data
  return snapshot({ ...data, nodes: nextNodes, relations: nextRelations })
}

export function editOptions(options: GraphEditorOptions) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Invalid editor options')
  const { historyLimit = 50, beforeCommit } = options
  if (!Number.isSafeInteger(historyLimit) || historyLimit < 0) throw new RangeError('historyLimit must be a non-negative integer')
  if (beforeCommit !== undefined && typeof beforeCommit !== 'function') throw new TypeError('beforeCommit must be a function')
  return { historyLimit, beforeCommit }
}

export function applyBatch(current: StrataData, edit: GraphEdit | readonly GraphEdit[], check?: GraphEditorOptions['beforeCommit']) {
  const next = transact(current, copy(Array.isArray(edit) ? edit : [edit]))
  if (next !== current) check?.(next)
  return next
}

/**
 * Creates a renderer-independent editor over a private copy of the graph.
 * Node ids are fixed. Relation updates keep their original id unless a new one is supplied.
 * Removing a node removes incident relations and detaches its immediate children.
 * Each changed batch is validated once, then offered to beforeCommit before history changes.
 * Graph errors and duplicate ids throw TypeError. Unknown ids and invalid history limits throw RangeError.
 */
export function createGraphEditor(data: StrataData, options: GraphEditorOptions = {}): GraphEditor {
  const { historyLimit, beforeCommit } = editOptions(options)
  let current = snapshot(copy(data))
  const past: StrataData[] = [], future: StrataData[] = []
  let editing = false
  const checkIdle = () => {
    if (editing) throw new Error('Cannot re-enter a graph edit')
  }
  return {
    get data() { return current },
    get canUndo() { return past.length > 0 },
    get canRedo() { return future.length > 0 },
    apply(edit) {
      checkIdle()
      editing = true
      try {
        const next = applyBatch(current, edit, beforeCommit)
        if (next === current) return current
        if (historyLimit) {
          past.push(current)
          if (past.length > historyLimit) past.shift()
        }
        future.length = 0
        return current = next
      } finally {
        editing = false
      }
    },
    undo() {
      checkIdle()
      if (past.length) {
        future.push(current)
        current = past.pop()!
      }
      return current
    },
    redo() {
      checkIdle()
      if (future.length) {
        past.push(current)
        current = future.pop()!
      }
      return current
    },
  }
}
