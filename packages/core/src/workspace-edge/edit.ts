import { relationId } from '@dtjoy-graph/model'
import type { StrataData, WorkspacePortSelection } from '../types.js'
import type { WorkspaceEdgeStyle, WorkspacePosition } from '../workspace.js'
import { edgeStyle, field } from '../workspace-fields.js'
import { reconnectWorkspaceRelation, type WorkspaceConnectionIssue, type WorkspaceConnectionRules } from '@dtjoy-graph/editor/connections'

type Paint = Omit<WorkspaceEdgeStyle, 'waypoints'>

export interface WorkspaceEdgeEdit {
  /** Merge into every selected edge. Null clears paint without changing the path. */
  style?: { [K in keyof Paint]?: Paint[K] | null } | null
  /** Single edge only. Null returns to the automatic router. */
  waypoints?: readonly WorkspacePosition[] | null
  /** Single edge only. The original id, attributes, style and manual path are retained. */
  reconnect?: { source: string; target: string } & WorkspacePortSelection
}

export interface WorkspaceEdgeResult {
  data: StrataData
  edgeStyles: Map<string, WorkspaceEdgeStyle>
  ids: string[]
  changedIds: string[]
}

export class WorkspaceReconnectError extends TypeError {
  constructor(readonly issue: WorkspaceConnectionIssue) {
    super(issue.message)
    this.name = 'WorkspaceReconnectError'
  }
}

function check(value: unknown, keys: string[]) {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new TypeError('Invalid workspace edge edit')
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (!keys.includes(key)) throw new TypeError('Invalid workspace edge edit field')
    field(value, key)
  }
}

const paintFields = ['color', 'pattern', 'width', 'flow'] as const

/** Validate an edge edit and prepare a single controlled update. Does not mutate either input. */
export function editWorkspaceEdges(data: StrataData, styles: ReadonlyMap<string, WorkspaceEdgeStyle> | undefined,
  selection: readonly string[], edit: WorkspaceEdgeEdit, rules?: WorkspaceConnectionRules): WorkspaceEdgeResult {
  check(edit, ['style', 'waypoints', 'reconnect'])
  if (!Array.isArray(selection)) throw new TypeError('Expected relation ids')
  const ids = [...new Set<string>(selection)]
  const edges = new Map(data.relations.map(edge => [relationId(edge), edge]))
  if (!ids.length || ids.some(id => !edges.has(id))) throw new TypeError('Unknown or empty relation selection')
  const { style, waypoints, reconnect } = edit
  if (ids.length !== 1 && (waypoints !== undefined || reconnect !== undefined)) {
    throw new TypeError('Select a single relation for path or endpoint edits')
  }
  if (style !== undefined && style !== null) check(style, [...paintFields])
  let next = data
  if (reconnect !== undefined) {
    check(reconnect, ['source', 'target', 'sourcePort', 'targetPort'])
    const id = ids[0], old = edges.get(id)!
    const { source, target, sourcePort, targetPort } = reconnect
    if (typeof source !== 'string' || typeof target !== 'string' ||
        (sourcePort !== undefined && typeof sourcePort !== 'string') ||
        (targetPort !== undefined && typeof targetPort !== 'string')) throw new TypeError('Invalid endpoint')
    const result = reconnectWorkspaceRelation(data, id, source, target, rules, { sourcePort, targetPort })
    if (!result.ok) throw new WorkspaceReconnectError(result.issue)
    const updated = result.data.relations[data.relations.indexOf(old)]
    if (old.source !== updated.source || old.target !== updated.target ||
        old.sourcePort !== updated.sourcePort || old.targetPort !== updated.targetPort) next = result.data
  }
  const edgeStyles = new Map(styles)
  const changedIds: string[] = []
  for (const id of ids) {
    const previous = edgeStyle(styles?.get(id) ?? {})
    const row: Record<string, unknown> = { ...previous }
    for (const key of paintFields) {
      const value = style === null ? null : style?.[key]
      if (value === null) delete row[key]
      else if (value !== undefined) row[key] = value
    }
    if (waypoints === null) delete row.waypoints
    else if (waypoints !== undefined) row.waypoints = waypoints
    const updated = edgeStyle(row)
    const changed = JSON.stringify(previous) !== JSON.stringify(updated)
    if (changed || next !== data) changedIds.push(id)
    if (!changed) continue
    if (Object.keys(updated).length) edgeStyles.set(id, updated)
    else edgeStyles.delete(id)
  }
  return { data: next, edgeStyles, ids, changedIds }
}
