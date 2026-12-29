import type { StrataData } from '../types.js'
import type { WorkspaceNodeStyle } from '../workspace.js'
import { nodeStyle } from '../workspace-fields.js'
import { editFrames } from './frames.js'
import type { WorkspaceSelectionEdit, WorkspaceSelectionResult, WorkspaceSelectionState } from './types.js'

export { WorkspaceFrameError } from './frames.js'
export type * from './types.js'

function checkRecord(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new TypeError('Invalid selection edit')
}

const fields = ['color', 'shape', 'template', 'icon', 'statusKey', 'metricKey', 'metricLabel'] as const

function editStyles(input: WorkspaceSelectionState['nodeStyles'], ids: string[],
  patch: Exclude<WorkspaceSelectionEdit['style'], undefined>, changed: Set<string>) {
  if (patch !== null) {
    checkRecord(patch)
    const allowed: readonly string[] = fields
    if (Object.keys(patch).some(key => !allowed.includes(key))) throw new TypeError('Invalid node style field')
  }
  const styles = new Map<string, WorkspaceNodeStyle>()
  for (const [id, style] of input ?? []) styles.set(id, { ...style })
  let dirty = false
  for (const id of ids) {
    const original = styles.get(id)
    const next = patch === null ? {} : { ...original }
    if (patch) for (const key of fields) {
      const value = patch[key]
      if (value === null) delete next[key]
      else if (value !== undefined) Object.assign(next, { [key]: value })
    }
    const style = nodeStyle(next)
    const empty = Object.keys(style).length === 0
    if (empty ? !original : fields.every(key => style[key] === original?.[key])) continue
    if (empty) styles.delete(id)
    else styles.set(id, style)
    dirty = true
    changed.add(id)
  }
  return dirty ? styles : undefined
}

/** Prepare one atomic update. Unknown nodes, conflicting memberships and invalid fields throw before publication. */
export function editWorkspaceSelection(data: StrataData, state: WorkspaceSelectionState, selection: readonly string[],
  edit: WorkspaceSelectionEdit): WorkspaceSelectionResult {
  checkRecord(edit)
  if (!Array.isArray(selection)) throw new TypeError('Expected selected node ids')
  if (Object.keys(edit).some(key => !['style', 'locked', 'frame'].includes(key))) throw new TypeError('Invalid selection field')
  const nodes = new Set(data.nodes.map(node => node.id))
  const selected = new Set<string>(selection)
  const ids = [...selected]
  if (!ids.length || ids.some(id => !nodes.has(id))) throw new TypeError('Expected existing selected nodes')
  const changes: WorkspaceSelectionResult['changes'] = {}
  const changed = new Set<string>()
  let frameId: string | undefined
  if (edit.frame !== undefined) {
    checkRecord(edit.frame)
    const result = editFrames(state.frames, nodes, selected, edit.frame)
    frameId = result.frameId
    if (result.changed.size) changes.frames = result.frames
    for (const id of result.changed) changed.add(id)
  }
  if (edit.style !== undefined) {
    const styles = editStyles(state.nodeStyles, ids, edit.style, changed)
    if (styles) changes.nodeStyles = styles
  }
  if (edit.locked !== undefined) {
    if (typeof edit.locked !== 'boolean') throw new TypeError('Expected a position lock flag')
    const locks = new Set(state.lockedIds)
    for (const id of locks) if (!nodes.has(id)) throw new TypeError('Unknown locked node')
    let dirty = false
    for (const id of ids) {
      if (locks.has(id) === edit.locked) continue
      if (edit.locked) locks.add(id)
      else locks.delete(id)
      changed.add(id)
      dirty = true
    }
    if (dirty) changes.lockedIds = [...nodes].filter(id => locks.has(id))
  }
  return { ids, changes, changedIds: ids.filter(id => changed.has(id)), ...(frameId !== undefined && { frameId }) }
}
