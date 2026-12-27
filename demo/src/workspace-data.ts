import {
  createGraphEditor, createGraphWorkspace, readGraphWorkspace, type GraphEdit, type GraphEditor,
  relationId, type StrataData, type WorkspaceEdgeStyle, type WorkspaceFrame, type WorkspaceNodeStyle,
  type WorkspacePosition, type WorkspaceTheme, type WorkspaceRouting, type WorkspaceView,
} from 'dtjoy-graph/headless'
import { checkEdit, fullJSON } from './edit-data'
import { parseGraph } from './import-graph'

export const WORKSPACE_BYTES = 4 * 1024 * 1024
export const blankView = (): WorkspaceView => ({ positions: new Map(), nodeStyles: new Map() })
type Frame = { data: StrataData; view: WorkspaceView }
export type Command = GraphEdit | readonly GraphEdit[] | 'undo' | 'redo'
  | { kind: 'insert'; edits: GraphEdit[]; view: WorkspaceView }
  | { kind: 'routing'; value: WorkspaceRouting }
  | { kind: 'styles'; ids: string[]; style?: WorkspaceNodeStyle }
  | { kind: 'theme'; value: WorkspaceTheme }
  | { kind: 'edgeStyle'; id: string; style?: WorkspaceEdgeStyle }
  | { kind: 'frame'; id: string; frame?: WorkspaceFrame }
  | { kind: 'detach'; ids: string[] }
  | { kind: 'lock'; ids: readonly string[]; locked: boolean; positions: ReadonlyMap<string, WorkspacePosition> }
  | { kind: 'positions'; updates: Map<string, WorkspacePosition> | null; ids: string[] }

interface Session {
  editor: GraphEditor
  frame: Frame
  past: Frame[]
  future: Frame[]
  saved: Partial<Frame>
}

export function startSession(data: StrataData, fresh = false, view = blankView()): Session {
  const editor = createGraphEditor(data, { beforeCommit: next => checkEdit(next, typeof document === 'undefined' || document.documentElement.lang === 'zh-CN') })
  const frame = { data: editor.data, view }
  return { editor, frame, past: [], future: [], saved: fresh ? { view } : frame }
}

function restrict<T>(map: Map<string, T>, ids: Set<string>) {
  if (![...map.keys()].some(id => !ids.has(id))) return map
  return new Map([...map].filter(([id]) => ids.has(id)))
}

function withoutMembers(frames: WorkspaceView['frames'], removed: Set<string>) {
  if (!frames || !removed.size) return frames
  let next = frames
  for (const [id, frame] of frames) {
    const members = frame.members.filter(key => !removed.has(key))
    if (members.length === frame.members.length) continue
    if (next === frames) next = new Map(frames)
    if (!members.length) next.delete(id)
    else next.set(id, { ...frame, members })
  }
  return next
}

function withLocks(view: WorkspaceView, lockedIds: string[]): WorkspaceView {
  const next = { ...view }
  if (lockedIds.length) next.lockedIds = lockedIds
  else delete next.lockedIds
  return next
}

function prune(view: WorkspaceView, data: StrataData) {
  const ids = new Set(data.nodes.map(n => n.id))
  const lockedIds = view.lockedIds?.filter(id => ids.has(id))
  if (lockedIds && lockedIds.length !== view.lockedIds?.length) view = withLocks(view, lockedIds)
  const positions = restrict(view.positions, ids)
  const nodeStyles = restrict(view.nodeStyles, ids)
  const edgeStyles = view.edgeStyles?.size ? restrict(view.edgeStyles, new Set(data.relations.map(relationId))) : view.edgeStyles
  const removed = new Set<string>()
  view.frames?.forEach(group => { for (const id of group.members) if (!ids.has(id)) removed.add(id) })
  const frames = withoutMembers(view.frames, removed)
  if (positions === view.positions && nodeStyles === view.nodeStyles && edgeStyles === view.edgeStyles && frames === view.frames) return view
  return { ...view, positions, nodeStyles, ...(edgeStyles && { edgeStyles }), ...(frames && { frames }) }
}

function updateView({ data, view }: Frame, edit: Exclude<Extract<Command, { kind: string }>, { kind: 'insert' }>) {
  if (edit.kind === 'lock') {
    const locked = new Set(view.lockedIds)
    for (const id of edit.ids) {
      if (edit.locked) locked.add(id)
      else locked.delete(id)
    }
    if (locked.size === (view.lockedIds?.length ?? 0)) return view
    const next = withLocks(view, data.nodes.filter(node => locked.has(node.id)).map(node => node.id))
    // Capture the current layout and locks together. Keep coordinates outside this neighborhood.
    if (edit.locked) {
      next.positions = new Map(view.positions)
      for (const { id } of data.nodes) {
        const p = edit.positions.get(id)
        if (p) next.positions.set(id, { ...p })
      }
    }
    return next
  }
  if (edit.kind === 'routing') {
    return (view.routing ?? 'curve') === edit.value ? view : { ...view, routing:edit.value }
  }
  if (edit.kind === 'theme') {
    return (view.theme ?? 'default') === edit.value ? view : { ...view, theme: edit.value }
  }
  if (edit.kind === 'edgeStyle') {
    const before = view.edgeStyles?.get(edit.id)
    const style = edit.style && { ...before, ...edit.style }
    if (JSON.stringify(before) === JSON.stringify(style)) return view
    const edgeStyles = new Map(view.edgeStyles)
    if (style) edgeStyles.set(edit.id, style)
    else edgeStyles.delete(edit.id)
    return { ...view, edgeStyles }
  }
  if (edit.kind === 'detach') {
    const frames = withoutMembers(view.frames, new Set(edit.ids))
    return frames === view.frames ? view : { ...view, frames }
  }
  if (edit.kind === 'frame') {
    const old = view.frames?.get(edit.id)
    const group = edit.frame
    if (!group) {
      if (!old) return view
      const frames = new Map(view.frames)
      frames.delete(edit.id)
      return { ...view, frames }
    }
    const members = new Set(group.members)
    if (!group.title.trim() || !members.size || members.size !== group.members.length || !edit.id.trim()) throw new Error('Invalid frame')
    if (old && old.title === group.title && old.color === group.color &&
      old.members.length === members.size && old.members.every(id => members.has(id))) return view
    const frames = new Map(withoutMembers(view.frames, members))
    frames.set(edit.id, { ...group, members: [...members] })
    return { ...view, frames }
  }
  if (edit.kind === 'styles') {
    const nodeStyles = new Map(view.nodeStyles)
    let changed = false
    for (const id of edit.ids) {
      const previous = nodeStyles.get(id)
      const next = edit.style && { ...previous, ...edit.style }
      if (JSON.stringify(previous) === JSON.stringify(next)) continue
      changed = true
      if (next) nodeStyles.set(id, next)
      else nodeStyles.delete(id)
    }
    return changed ? { ...view, nodeStyles } : view
  }
  const positions = new Map(view.positions)
  const locked = new Set(view.lockedIds)
  let changed = false
  for (const id of edit.ids) {
    const p = edit.updates?.get(id)
    const old = positions.get(id)
    if (old && locked.has(id)) continue
    if (old?.x === p?.x && old?.y === p?.y) continue
    changed = true
    if (p) positions.set(id, { ...p })
    else positions.delete(id)
  }
  return changed ? { ...view, positions } : view
}

// 同一条时间线记录数据和视图。仅跨越图数据版本时移动底层编辑器的历史指针。
export function advance(session: Session, change: Command): Session {
  const { editor, past, future, frame } = session
  if (change === 'undo' || change === 'redo') {
    const undo = change === 'undo'
    const next = (undo ? past : future).at(-1)
    if (!next) return session
    if (next.data !== frame.data) editor[change]()
    return { ...session, frame: next, past: undo ? past.slice(0, -1) : [...past, frame],
      future: undo ? [...future, frame] : future.slice(0, -1) }
  }
  let next: Frame
  if ('kind' in change && change.kind === 'insert') {
    // Only adopt the prepared placement and styles after the entire graph batch succeeds.
    const data = editor.apply(change.edits)
    if (data === frame.data) return session
    next = {data, view:change.view}
  } else if ('kind' in change) {
    const selected = 'ids' in change ? change.ids : change.kind === 'frame' ? change.frame?.members : undefined
    if (selected) {
      const ids = new Set(frame.data.nodes.map(n => n.id))
      if (selected.some(id => !ids.has(id))) throw new Error('Unknown workspace node')
    }
    if (change.kind === 'edgeStyle' && !frame.data.relations.some(r => relationId(r) === change.id))
      throw new Error('Unknown workspace edge')
    const view = updateView(frame, change)
    if (view === frame.view) return session
    next = { ...frame, view }
  } else {
    const data = editor.apply(change)
    if (data === frame.data) return session
    next = { data, view: prune(frame.view, data) }
  }
  return { ...session, frame: next, past: [...past.slice(-49), frame], future: [] }
}

export function packWorkspace(data: StrataData, view: WorkspaceView, zh: boolean) {
  const graph = JSON.parse(fullJSON(data, zh)) as StrataData
  const text = JSON.stringify(createGraphWorkspace(graph, view))
  if (new TextEncoder().encode(text).length > WORKSPACE_BYTES) throw new Error(zh ? '工作区超过 4 MiB。' : 'Workspace exceeds 4 MiB.')
  return text
}

export function unpackWorkspace(text: string, zh: boolean) {
  if (new TextEncoder().encode(text).length > WORKSPACE_BYTES) throw new Error(zh ? '工作区超过 4 MiB。' : 'Workspace exceeds 4 MiB.')
  let workspace: unknown
  try { workspace = JSON.parse(text.replace(/^\uFEFF/, '')) } catch {
    throw new Error(zh ? '工作区 JSON 格式不正确。' : 'Invalid workspace JSON.')
  }
  const { data, view } = readGraphWorkspace(workspace)
  return { graph: parseGraph(fullJSON(data, zh), zh ? 'zh-CN' : 'en'), view }
}

// A visual layer for the sample only. Its graph remains identical to the analysis example.
export function studioView(zh: boolean): WorkspaceView {
  // Keep the responsive layout until the user drags a card.
  return {
    theme:'ocean', routing:'orthogonal', positions:new Map(),
    frames:new Map<string, WorkspaceFrame>([
      ['transaction', { title:zh ? '交易处理' : 'Transaction processing', color:'#38d6bd', members:['billing','payment'] }],
      ['records', { title:zh ? '事件与归档' : 'Events and archive', color:'#ae96ff', members:['events','archive'] }],
    ]),
    nodeStyles:new Map<string, WorkspaceNodeStyle>([
      ['reports', { icon:'chart' }],
      ['mobile', { icon:'app' }],
      ['console', { icon:'people' }],
      ['risk', { icon:'cloud', shape:'pill', color:'#f7be72' }],
      ['billing', { icon:'service', template:'detail', color:'#62dfc7' }],
      ['payment', { icon:'service', template:'detail', color:'#62dfc7' }],
      ['archive', { icon:'database', template:'compact', color:'#bea6ff' }],
      ['events', { icon:'database', color:'#bea6ff' }],
    ]),
    edgeStyles:new Map<string, WorkspaceEdgeStyle>([
      ['payment|calls|billing', { flow:'normal', width:3, color:'#60ead4' }],
      ['billing|calls|alerts', { flow:'normal', width:2, color:'#60ead4' }],
      ['alerts|writes|events', { flow:'normal', width:2, color:'#b99cff' }],
      ['events|writes|archive', { flow:'slow', width:2, color:'#b99cff' }],
      ['payment|calls|risk', { pattern:'dashed', width:2, color:'#f7be72' }],
    ]),
  }
}
