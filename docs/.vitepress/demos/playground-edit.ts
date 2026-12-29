import {
  copyWorkspaceSelection, createGraphEditor, createWorkspaceNodeCatalog, layoutWorkspace, pickText, relationId, validate,
  type GraphEdit, type LocalizedText, type NodeSpec, type StrataData, type WorkspaceEdgeStyle, type WorkspaceFrame,
  type WorkspaceNodeStyle, type WorkspaceNodeTemplate, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import { checkTemplateDepth } from './playground-palette.ts'
import { retainExtras } from './playground-file.ts'
import { reconnectWorkspaceRelation, validateWorkspaceConnection, workspaceConnectionPorts,
  type WorkspaceConnectionRules, type WorkspacePortSelection } from 'dtjoy-graph/headless'
import { portEdits, type PortFields } from './playground-ports.ts'
import { businessPatch, checkBusinessStyle, type BusinessFields } from './playground-business.ts'

export type EditState = {
  data: StrataData
  lockedIds?: string[]
  points: Map<string, WorkspacePosition>
  styles: Map<string, WorkspaceNodeStyle>
  edgeStyles?: Map<string, WorkspaceEdgeStyle>
  frames?: Map<string, WorkspaceFrame>
  ids: string[]
  edge?: string
}

export type EditCommand =
  | { type: 'duplicate' }
  | { type: 'remove' }
  | { type: 'addNode'; name: string; layer: string }
  | { type: 'addTemplate'; template: string; layer: string; at?: WorkspacePosition; customTemplates?: readonly WorkspaceNodeTemplate[] }
  | { type: 'ports'; fields: PortFields }
  | { type: 'business'; fields: BusinessFields }
  | { type: 'connect'; source: string; target: string; label: string; rules?: WorkspaceConnectionRules; ports?: WorkspacePortSelection }
  | { type: 'reconnect'; source: string; target: string; rules?: WorkspaceConnectionRules; ports?: WorkspacePortSelection }
  | { type: 'node'; name?: string; layer?: string; style?: WorkspaceNodeStyle }
  | { type: 'edge'; label: string }
  | { type: 'edgeStyle'; patch: Omit<WorkspaceEdgeStyle,'waypoints'> | null }
  | { type: 'frame'; title: string; color: string; id?: string; members?: string[] }
  | { type: 'unframe'; id: string }
  | { type: 'frameMembers'; id: string; action: 'add' | 'remove' }

function capacity(nodes: number, edges: number) {
  if (!nodes) throw new Error('画布至少保留一个节点，不能删除全部节点。')
  if (nodes > 60) throw new Error('局部画布最多支持 60 个节点，请减少新增或复制的节点。')
  if (edges > 200) throw new Error('局部画布最多支持 200 条关系，请减少连线或复制范围。')
}

function nextId(prefix: string, used: Set<string>) {
  let i = 1
  while (used.has(prefix + i)) i++
  return prefix + i
}

function nameOf(name: string) {
  if (!name.trim()) throw new Error('节点名称不能为空。')
  return name.trim()
}

function rename(label: LocalizedText | undefined, text: string): LocalizedText {
  return typeof label === 'object' ? { ...label, 'zh-CN': text } : text
}

function patchStyle(styles: EditState['styles'], id: string, patch: WorkspaceNodeStyle) {
  const style: WorkspaceNodeStyle = Object.keys(patch).length ? { ...styles.get(id), ...patch } : {}
  for (const key of Object.keys(style) as (keyof WorkspaceNodeStyle)[]) {
    if (style[key] === undefined) delete style[key]
  }
  if (style.color !== undefined && !/^#[0-9a-f]{6}$/i.test(style.color)) throw new Error('节点颜色请使用 #rrggbb 格式。')
  if (style.shape !== undefined && !['rect', 'round', 'pill'].includes(style.shape)) throw new Error('节点外形无效。')
  if (style.template !== undefined && !['card', 'compact', 'detail', 'business'].includes(style.template)) throw new Error('节点模板无效。')
  checkBusinessStyle(style)
  if (style.icon !== undefined && !['auto', 'app', 'service', 'database', 'people', 'chart', 'cloud'].includes(style.icon)) {
    throw new Error('节点图标无效。')
  }
  if (Object.keys(style).length) styles.set(id, style)
  else styles.delete(id)
}

function patchEdgeStyle(styles: Map<string, WorkspaceEdgeStyle>, id: string, patch: Omit<WorkspaceEdgeStyle,'waypoints'> | null) {
  if (patch === null) {
    const waypoints = styles.get(id)?.waypoints
    if (waypoints) styles.set(id, { waypoints })
    else styles.delete(id)
    return
  }
  if (typeof patch !== 'object' || Array.isArray(patch)) throw new Error('连线样式应为对象。')
  if ('waypoints' in patch) throw new Error('请在连线编辑器中修改控制点。')
  const style = { ...styles.get(id), ...patch }
  for (const key of Object.keys(style) as (keyof WorkspaceEdgeStyle)[]) {
    if (!['color', 'pattern', 'width', 'flow', 'waypoints'].includes(key)) throw new Error('连线样式字段无效。')
    if (style[key] === undefined) delete style[key]
  }
  const { color, pattern, width, flow } = style
  if (color !== undefined && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) {
    throw new Error('连线颜色请使用 #rrggbb 格式。')
  }
  if (pattern !== undefined && !['solid', 'dashed', 'dotted'].includes(pattern)) throw new Error('连线线型无效。')
  if (width !== undefined && !(Number.isFinite(width) && width >= 1 && width <= 6)) {
    throw new Error('连线宽度应为 1 到 6 之间的数字。')
  }
  if (flow !== undefined && !['off', 'slow', 'normal', 'fast'].includes(flow)) throw new Error('连线流动速度无效。')
  if (Object.keys(style).length) styles.set(id, style)
  else styles.delete(id)
}

type FrameCommand = Extract<EditCommand, { type: 'frame' | 'frameMembers' | 'unframe' }>

function editFrame(frames: Map<string, WorkspaceFrame>, command: FrameCommand, ids: string[], nodes: ReadonlyMap<string, unknown>) {
  const id = command.id ?? nextId('frame-', new Set(frames.keys()))
  const previous = frames.get(id)
  let frame: WorkspaceFrame
  if (command.type === 'frame') {
    if (command.id !== undefined && !previous) throw new Error('找不到分组框 ' + id + '。')
    const { color, title } = command
    if (typeof title !== 'string' || !title.trim()) throw new Error('分组框名称不能为空。')
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('分组框颜色请使用 #rrggbb 格式。')
    const members = command.members === undefined ? previous?.members ?? ids : command.members
    if (!Array.isArray(members) || !members.length) throw new Error('请为分组框至少选择一个节点。')
    frame = { title: title.trim(), color, members: [...new Set(members)] }
  } else {
    if (!previous) throw new Error('找不到分组框 ' + id + '。')
    if (command.type === 'unframe') {
      frames.delete(id)
      return [...previous.members]
    }
    if (command.action !== 'add' && command.action !== 'remove') throw new Error('请选择加入或移出分组框。')
    if (!ids.length) throw new Error('请先选择节点。')
    const members = new Set(previous.members)
    for (const member of ids) {
      if (command.action === 'add') members.add(member)
      else if (!members.delete(member)) throw new Error('只能移出属于当前分组框的节点。')
    }
    if (!members.size) throw new Error('分组框至少保留一个节点。要移出全部成员，请解散分组框。')
    frame = { ...previous, members: [...members] }
  }
  // 整批验证通过后再替换，不能从其他分组中静默移走节点。
  for (const member of frame.members) if (!nodes.has(member)) throw new Error('找不到节点 ' + member + '。')
  const selected = new Set(frame.members)
  for (const [key, other] of frames) {
    if (key === id) continue
    const conflict = other.members.find(member => selected.has(member))
    if (conflict !== undefined) throw new Error('节点 ' + conflict + ' 已在分组框“' + other.title + '”中，请先移出。')
  }
  frames.set(id, frame)
  return command.type === 'frame' ? [...frame.members] : ids
}

// 在当前布局中查找空位，优先与同层节点排在一起。保留已有的手动坐标。
function freePoint(points: EditState['points'], origin: WorkspacePosition, drop?: WorkspacePosition) {
  const occupied = [...points.values()]
  if (drop) {
    const { x, y } = drop
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) >= 1e12 || Math.abs(y) >= 1e12) {
      throw new Error('落点超出坐标范围，请先适应画布。')
    }
    if (occupied.every(p => Math.abs(p.x - x) >= 150 || Math.abs(p.y - y) >= 64)) return { x, y }
    origin = drop
  }
  for (let r = 1; r <= 60; r++) {
    for (const [dx, dy] of [[0, 120], [0, -120], [232, 0], [-232, 0]]) {
      const x = origin.x + dx * r, y = origin.y + dy * r
      if (Math.abs(x) >= 1e12 || Math.abs(y) >= 1e12) continue
      if (occupied.every(p => Math.abs(p.x - x) >= 166 || Math.abs(p.y - y) >= 90)) return { x, y }
    }
  }
  throw new Error('没有可用位置，请先重新布局。')
}

/** 一条命令只提交一次，交由页面统一记录图、视图和选择历史。 */
export function editGraph(input: EditState, command: EditCommand): EditState {
  const { data, edge } = input
  const nodes = new Map(data.nodes.map(n => [n.id, n]))
  const ids = edge === undefined ? [...new Set(input.ids)] : []
  let points: EditState['points'] = new Map()
  let styles: EditState['styles'] = new Map()
  let { edgeStyles, frames } = input
  for (const [id, p] of input.points) {
    if (nodes.has(id) && Math.abs(p.x) < 1e12 && Math.abs(p.y) < 1e12) points.set(id, { ...p })
  }
  for (const [id, style] of input.styles) if (nodes.has(id)) styles.set(id, { ...style })

  function completePositions() {
    if (points.size === nodes.size) return
    for (const [id, p] of layoutWorkspace(data)) if (!points.has(id)) points.set(id, p)
  }
  function commit(edits: GraphEdit[], selected: string[], relation?: string): EditState {
    let next = data
    if (edits.length) {
      try {
        const editor = createGraphEditor(data, { historyLimit: 0 })
        const original = editor.data
        const result = editor.apply(edits)
        if (result !== original) next = result
      } catch {
        const issue = validate(data, { locale: 'zh-CN' }).find(i => i.level === 'error' || i.code.startsWith('duplicate-'))
        throw new Error(issue?.message ?? '无法提交编辑，请检查节点 ID、层和关系端点。')
      }
    }
    capacity(next.nodes.length, next.relations.length)
    if (next !== data && new TextEncoder().encode(JSON.stringify(next)).length > 256 * 1024) {
      throw new Error('编辑后的图数据超过 256 KiB，请缩短文字或减少节点。')
    }
    const extras = retainExtras({ edgeStyles, frames, lockedIds:input.lockedIds }, next)
    return { data: next, points, styles, ...extras, ids: selected, ...(relation !== undefined && { edge: relation }) }
  }

  if (command.type === 'frame' || command.type === 'frameMembers' || command.type === 'unframe') {
    frames = new Map(frames)
    return commit([], editFrame(frames, command, ids, nodes))
  }

  if ((command.type === 'addNode' || command.type === 'addTemplate' || (command.type === 'node' && command.layer !== undefined)) &&
    !data.layers.some(layer => layer.id === command.layer)) throw new Error('找不到图层 ' + command.layer + '。')

  if (command.type === 'addNode' || command.type === 'addTemplate') {
    capacity(nodes.size + 1, data.relations.length)
    const id = nextId('node-', new Set(nodes.keys()))
    const layer = command.layer
    let node: NodeSpec
    if (command.type === 'addTemplate') {
      const template = createWorkspaceNodeCatalog(command.customTemplates, 'zh-CN').find(item => item.type === command.template)
      if (!template) throw new Error('找不到这个节点素材。')
      checkTemplateDepth(template.attrs)
      const names = new Set(data.nodes.map(n => pickText(n.label, 'zh-CN') || n.id))
      let label = template.label
      for (let i = 2; names.has(label); i++) label = template.label + ' ' + i
      node = { id, label, layer, type: template.type, attrs: template.attrs, ...(template.ports && { ports: template.ports }) }
      patchStyle(styles, id, template.style)
    } else node = { id, label: nameOf(command.name), layer }
    completePositions()
    const anchor = data.nodes.find(n => n.layer === command.layer) ?? data.nodes[0]
    points.set(id, freePoint(points, points.get(anchor.id)!, command.type === 'addTemplate' ? command.at : undefined))
    return commit([{ type: 'addNode', node }], [id])
  }

  if (command.type === 'connect') {
    const { source, target } = command
    const issue = validateWorkspaceConnection(data, source, target, { locale:'zh-CN', ...command.rules }, command.ports)
    if (issue) throw new Error(issue.message)
    capacity(nodes.size, data.relations.length + 1)
    const id = nextId('edge-', new Set(data.relations.map(relationId)))
    const label = command.label.trim()
    const ports = workspaceConnectionPorts(nodes.get(source)!, nodes.get(target)!, command.ports)
    return commit([{ type: 'addRelation', relation: { id, source, target, ...ports, ...(label && { label }) } }], [], id)
  }

  if (command.type === 'reconnect') {
    if (edge === undefined) throw new Error('请先选择一条关系。')
    const next = reconnectWorkspaceRelation(data, edge, command.source, command.target,
      { locale:'zh-CN', ...command.rules }, command.ports)
    if (!next.ok) throw new Error(next.issue.message)
    const { source, target, sourcePort, targetPort } = next.data.relations.find(r => relationId(r) === edge)!
    return commit([{ type:'updateRelation', id:edge, changes:{source,target,sourcePort,targetPort} }], [], edge)
  }

  if (command.type === 'edge' || command.type === 'edgeStyle' || (command.type === 'remove' && edge !== undefined)) {
    if (edge === undefined) throw new Error('请先选择一条关系。')
    const relation = data.relations.find(r => relationId(r) === edge)
    if (!relation) throw new Error('找不到关系 ' + edge + '。')
    if (command.type === 'remove') return commit([{ type: 'removeRelation', id: edge }], [])
    if (command.type === 'edgeStyle') {
      edgeStyles = new Map(edgeStyles)
      patchEdgeStyle(edgeStyles, edge, command.patch)
      return commit([], [], edge)
    }
    const label = rename(relation.label, command.label.trim())
    return commit([{ type: 'updateRelation', id: edge, changes: { label: label || undefined } }], [], edge)
  }

  if (!ids.length) throw new Error('请先选择节点。')
  for (const id of ids) if (!nodes.has(id)) throw new Error('找不到节点 ' + id + '。')
  if (command.type === 'remove') {
    capacity(nodes.size - ids.length, data.relations.length)
    for (const id of ids) {
      points.delete(id)
      styles.delete(id)
    }
    return commit(ids.map(id => ({ type: 'removeNode', id })), [])
  }

  if (command.type === 'duplicate') {
    const selected = new Set(ids)
    const internal = data.relations.filter(r => selected.has(r.source) && selected.has(r.target))
    capacity(nodes.size + ids.length, data.relations.length + internal.length)
    completePositions()
    const copy = copyWorkspaceSelection(data, { positions: points, nodeStyles: styles, edgeStyles, frames }, ids, '')
    for (const edit of copy.edits) {
      if (edit.type !== 'addNode') continue
      const node = edit.node
      node.label = rename(node.label, (pickText(node.label, 'zh-CN') || node.id) + ' 副本')
      const point = copy.view.positions.get(node.id)!
      if (Math.abs(point.x) >= 1e12 || Math.abs(point.y) >= 1e12) throw new Error('副本超出坐标范围，请先重新布局。')
    }
    points = copy.view.positions
    styles = copy.view.nodeStyles
    edgeStyles = copy.view.edgeStyles
    for (const [id, frame] of copy.view.frames ?? []) {
      if (!frames?.has(id)) frame.title += ' 副本'
    }
    frames = copy.view.frames
    return commit(copy.edits, copy.ids)
  }

  if (command.type === 'business') {
    const node = nodes.get(ids[0])
    if (ids.length !== 1 || !node) throw new Error('请只选中一个节点来编辑业务数据。')
    const { style, attrs } = businessPatch(node, command.fields)
    patchStyle(styles, node.id, style)
    return commit(attrs ? [{ type:'updateNode', id:node.id, changes:{ attrs } }] : [], ids)
  }
  if (command.type === 'ports') {
    if (ids.length !== 1) throw new Error('请只选中一个节点来编辑端口。')
    return commit(portEdits(data, nodes.get(ids[0])!, command.fields), ids)
  }
  const { name, layer, style } = command
  if (name !== undefined && ids.length !== 1) throw new Error('修改名称时请只选择一个节点。')
  if (layer !== undefined) {
    const selected = new Set(ids)
    for (const node of data.nodes) {
      if (node.parent !== undefined && node.layer !== layer && selected.has(node.parent) !== selected.has(node.id)) {
        throw new Error('父节点 ' + node.parent + ' 与子节点 ' + node.id + ' 必须在同一层，请一起选择后移动。')
      }
    }
  }
  const edits: GraphEdit[] = []
  for (const id of ids) {
    if (style !== undefined) patchStyle(styles, id, style)
    if (name !== undefined || layer !== undefined) {
      const changes = {
        ...(name !== undefined && { label: rename(nodes.get(id)!.label, nameOf(name)) }),
        ...(layer !== undefined && { layer }),
      }
      edits.push({ type: 'updateNode', id, changes })
    }
  }
  return commit(edits, ids)
}
