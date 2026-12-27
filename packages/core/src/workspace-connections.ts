import type { NodeSpec, StrataData, WorkspacePortSelection } from './types.js'
import { workspaceConnectionPorts } from './workspace-ports.js'
import { relationId } from './resolve.js'

export interface WorkspaceConnectionIssue {
  code: 'missing-source' | 'missing-target' | 'missing-relation' | 'source-port' | 'target-port' | 'self' | 'parallel' | 'cycle' |
    'incoming-limit' | 'outgoing-limit' | 'relation-limit' | 'invalid-limit' | 'custom' | 'check-failed'
  from: string
  to: string
  message: string
}

/** Pure, synchronous constraint. Return a reason to reject, or undefined to continue. */
export type WorkspaceConnectionCheck = (context: {
  readonly source: Readonly<NodeSpec>
  readonly target: Readonly<NodeSpec>
  readonly data: Readonly<StrataData>
  readonly locale: 'en' | 'zh-CN'
  readonly ports: Readonly<WorkspacePortSelection>
}) => string | undefined

export interface WorkspaceConnectionRules {
  locale?: 'en' | 'zh-CN'
  /** Self links and parallel edges on the same directed port pair are allowed by default. */
  allowSelf?: boolean
  allowParallel?: boolean
  /** Reject an edge if its target can already reach its source. */
  acyclic?: boolean
  /** Per-node limits count all existing original relationships, including parallel ones. */
  maxIncoming?: number
  maxOutgoing?: number
  /** Total graph capacity, independent of node degrees. */
  maxRelations?: number
  /** Run after built-in checks, in order. Only the first rejection is reported. */
  checks?: readonly WorkspaceConnectionCheck[]
}

function reaches(data: StrataData, start: string, end: string): boolean {
  const adjacent = new Map<string, string[]>()
  for (const { source, target } of data.relations) {
    const targets = adjacent.get(source)
    if (targets) targets.push(target)
    else adjacent.set(source, [target])
  }
  const pending = [start], seen = new Set(pending)
  for (const id of pending) {
    if (id === end) return true
    for (const next of adjacent.get(id) ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      pending.push(next)
    }
  }
  return false
}

/** Checks a proposed directed edge against the current graph. Never adds or edits edges. */
export function validateWorkspaceConnection(
  data: StrataData, from: string, to: string, rules: WorkspaceConnectionRules = {},
  selection: WorkspacePortSelection = {},
): WorkspaceConnectionIssue | undefined {
  const locale = rules.locale ?? 'en'
  const issue = (code: WorkspaceConnectionIssue['code'], en: string, zh: string) =>
    ({ from, to, code, message: locale === 'zh-CN' ? zh : en })
  const source = data.nodes.find(n => n.id === from)
  if (!source) return issue('missing-source', 'Source node not found.', '找不到起点节点。')
  const target = data.nodes.find(n => n.id === to)
  if (!target) return issue('missing-target', 'Target node not found.', '找不到终点节点。')
  const ports = workspaceConnectionPorts(source, target, selection)
  if (selection.sourcePort !== undefined && !source.ports?.outputs?.includes(selection.sourcePort)) {
    return issue('source-port', 'Unknown output port.', '起点没有这个输出端口。')
  }
  if (selection.targetPort !== undefined && !target.ports?.inputs?.includes(selection.targetPort)) {
    return issue('target-port', 'Unknown input port.', '终点没有这个输入端口。')
  }
  if (from === to && rules.allowSelf === false) {
    return issue('self', 'Choose a different target node.', '请选择另一个节点作为终点。')
  }
  const { maxIncoming, maxOutgoing, maxRelations } = rules
  for (const limit of [maxIncoming, maxOutgoing, maxRelations]) {
    if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) {
      return issue('invalid-limit', 'Connection limits must be nonnegative integers.', '连线数量上限必须是非负整数。')
    }
  }
  if (maxRelations !== undefined && data.relations.length >= maxRelations) {
    return issue('relation-limit', 'Connection limit reached (' + maxRelations + ').', '已达到 ' + maxRelations + ' 条连线的上限。')
  }
  if (rules.allowParallel === false || maxIncoming !== undefined || maxOutgoing !== undefined) {
    let incoming = 0, outgoing = 0
    for (const edge of data.relations) {
      if (edge.source === from) outgoing++
      if (edge.target === to) incoming++
      if (rules.allowParallel === false && edge.source === from && edge.target === to) {
        const existing = workspaceConnectionPorts(source, target, edge)
        if (existing.sourcePort === ports.sourcePort && existing.targetPort === ports.targetPort) {
          return issue('parallel', 'A connection already exists in this direction.', '这两个节点已有同向连线。')
        }
      }
    }
    if (maxOutgoing !== undefined && outgoing >= maxOutgoing) {
      return issue('outgoing-limit', 'Source has reached its outgoing limit.', '起点的出边数量已达上限。')
    }
    if (maxIncoming !== undefined && incoming >= maxIncoming) {
      return issue('incoming-limit', 'Target has reached its incoming limit.', '终点的入边数量已达上限。')
    }
  }
  if (rules.acyclic && reaches(data, to, from)) {
    return issue('cycle', 'This connection would create a cycle.', '这条连线会形成有向环。')
  }
  for (const check of rules.checks ?? []) {
    try {
      const message = check({ data, source, target, locale, ports })
      if (message === undefined) continue
      if (typeof message === 'string' && message.trim()) return { from, to, code: 'custom', message }
    } catch { /* Report a stable error to the UI without exposing host exceptions. */ }
    return issue('check-failed', 'Could not validate this connection.', '无法执行自定义连线校验。')
  }
  return undefined
}

/** Validate a replacement without counting the old edge, then preserve its identity and metadata. */
export function reconnectWorkspaceRelation(
  data: StrataData, id: string, from: string, to: string,
  rules: WorkspaceConnectionRules = {}, ports: WorkspacePortSelection = {},
): { ok: true; data: StrataData } | { ok: false; issue: WorkspaceConnectionIssue } {
  const index = data.relations.findIndex(r => relationId(r) === id)
  if (index < 0) return { ok: false, issue: {
    from, to, code: 'missing-relation', message: rules.locale === 'zh-CN' ? '找不到要改接的连线。' : 'Connection not found.',
  } }
  const old = data.relations[index]
  const selected = {
    sourcePort: ports.sourcePort ?? (old.source === from ? old.sourcePort : undefined),
    targetPort: ports.targetPort ?? (old.target === to ? old.targetPort : undefined),
  }
  const issue = validateWorkspaceConnection(
    { ...data, relations: data.relations.filter((_, i) => i !== index) }, from, to, rules, selected,
  )
  if (issue) return { ok:false, issue }
  const names = workspaceConnectionPorts(data.nodes.find(n => n.id === from)!, data.nodes.find(n => n.id === to)!, selected)
  const relations = data.relations.slice()
  const next = { ...old, id, source: from, target: to }
  delete next.sourcePort
  delete next.targetPort
  relations[index] = { ...next, ...names }
  return { ok: true, data: { ...data, relations } }
}
