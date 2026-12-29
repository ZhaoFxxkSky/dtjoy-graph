import { relationId, validate } from './resolve.js'
import type { StrataData } from './types.js'
import type { WorkspaceDirection, WorkspaceLayout } from './workspace-layout.js'
import { businessStyleText } from './workspace-business.js'

export interface WorkspacePosition {
  /** Finite coordinates in the editing canvas. */
  x: number
  y: number
}

export interface WorkspaceNodeStyle {
  /** Six hexadecimal digits prefixed by #. */
  color?: string
  shape?: 'rect' | 'round' | 'pill'
  template?: 'card' | 'compact' | 'detail' | 'business'
  icon?: 'auto' | 'app' | 'service' | 'database' | 'people' | 'chart' | 'cloud'
  /** Top-level attribute key for business status. Defaults to "status". */
  statusKey?: string
  /** Top-level attribute key for the business metric. Defaults to "metric". */
  metricKey?: string
  /** Metric caption, up to 12 characters. Defaults to a localized "Metric". */
  metricLabel?: string
}

/** Appearance of a single original relation on the editing canvas. */
export interface WorkspaceEdgeStyle {
  /** Six hexadecimal digits prefixed by #. */
  color?: string
  pattern?: 'solid' | 'dashed' | 'dotted'
  /** A finite number from 1 to 6 inclusive. */
  width?: number
  flow?: 'off' | 'slow' | 'normal' | 'fast'
}

/** A named frame on the editing canvas, independent of graph groups and containment. */
export interface WorkspaceFrame {
  /** Non-blank display name. */
  title: string
  /** Six hexadecimal digits prefixed by #. */
  color: string
  /** At least one original node id. A node belongs to at most one frame. */
  members: string[]
}

/** Orthogonal and rounded obstacle-aware routing are opt-in. Older files default to curves. */
export type WorkspaceRouting = 'curve' | 'orthogonal' | 'smart'

export type WorkspaceTheme = 'default' | 'ocean' | 'sunset' | 'orchid'

/** Portable layout and display preferences. Missing fields use the host's defaults. */
export interface WorkspaceCanvasSettings {
  mode?: WorkspaceLayout
  direction?: WorkspaceDirection
  light?: boolean
  snap?: boolean
  showEdges?: boolean
  showLabels?: boolean
}

/** Editing canvas overrides. Node and relation ids refer to the full, unfolded graph. */
export interface WorkspaceView {
  positions: Map<string, WorkspacePosition>
  nodeStyles: Map<string, WorkspaceNodeStyle>
  /** Original node ids protected from movement, including nodes without manual positions. */
  lockedIds?: string[]
  /** Keys are original relation ids, including generated ids from relationId. */
  edgeStyles?: Map<string, WorkspaceEdgeStyle>
  /** Keys are non-blank frame ids. */
  frames?: Map<string, WorkspaceFrame>
  theme?: WorkspaceTheme
  routing?: WorkspaceRouting
  canvas?: WorkspaceCanvasSettings
}

/** A portable, independent snapshot of the full graph and its editing canvas. */
export interface GraphWorkspace {
  schema: 'dtjoy-graph/workspace-v1'
  data: StrataData
  positions: ({ id: string } & WorkspacePosition)[]
  nodeStyles: ({ id: string } & WorkspaceNodeStyle)[]
  /** Unique position locks in graph order. Omitted when no nodes are locked. */
  lockedIds?: string[]
  edgeStyles?: ({ id: string } & WorkspaceEdgeStyle)[]
  frames?: ({ id: string } & WorkspaceFrame)[]
  theme?: WorkspaceTheme
  routing?: WorkspaceRouting
  canvas?: WorkspaceCanvasSettings
}

const schema = 'dtjoy-graph/workspace-v1'
const hex = /^#[0-9a-f]{6}$/i

function invalid(path: string): never {
  throw new TypeError('Invalid graph workspace: ' + path)
}

function record(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

// 只读自有数据字段，避免导入时执行 getter。额外的显示字段无需访问。
function field(row: object, key: string, path = key): unknown {
  const prop = Object.getOwnPropertyDescriptor(row, key)
  if (!prop) return undefined
  if (!prop.enumerable || !('value' in prop)) invalid(path)
  return prop.value
}

// 先逐项确认原图可无损写成 JSON，防止 Infinity 变成 null、Map 变成 {} 或调用自定义 toJSON。
// 创建时允许省略值为 undefined 的可选字段。解码后的 JSON 和数组元素不能有 undefined。
export function copyWorkspaceJson(input: unknown, creating: boolean): unknown {
  const pending = [input]
  const seen = new Set<object>()
  while (pending.length) {
    const value = pending.pop()
    if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) continue
    if (typeof value !== 'object') invalid('data must contain JSON values')
    const array = Array.isArray(value)
    if (array ? Object.getPrototypeOf(value) !== Array.prototype : !record(value)) invalid('data must contain JSON values')
    if (seen.has(value)) continue
    seen.add(value)
    let count = 0
    for (const key of Reflect.ownKeys(value)) {
      if (array && key === 'length') continue
      if (typeof key !== 'string' || (array && key !== String(count++))) invalid('data property')
      const child = field(value, key)
      if (creating && !array && child === undefined) continue
      pending.push(child)
    }
    if (array && count !== value.length) invalid('sparse data array')
  }
  try {
    return JSON.parse(JSON.stringify(input))
  } catch {
    invalid('data must be serializable')
  }
}

function graph(input: unknown, creating: boolean) {
  const data = copyWorkspaceJson(input, creating) as StrataData
  const issue = validate(data).find(i => i.level === 'error' || i.code.startsWith('duplicate-') || i.code.startsWith('bad-'))
  if (issue) invalid(issue.message)
  if (data.title !== undefined && typeof data.title !== 'string') invalid('data.title')
  const ids = new Set<string>()
  for (const node of data.nodes) {
    if (node.attrs !== undefined && !record(node.attrs)) invalid('node attributes')
    for (const weight of [node.importance, node.weight]) {
      if (weight !== undefined && (typeof weight !== 'number' || weight < 0 || weight > 1)) invalid('node importance')
    }
    ids.add(node.id)
  }
  for (const edge of data.relations) {
    if (edge.attrs !== undefined && !record(edge.attrs)) invalid('relation attributes')
    if (edge.primary !== undefined && typeof edge.primary !== 'boolean') invalid('relation primary flag')
  }
  return { data, ids }
}

function position(row: object): WorkspacePosition {
  const x = field(row, 'x'), y = field(row, 'y')
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) invalid('position coordinates')
  return { x, y }
}

function colorOf(value: unknown): string {
  if (typeof value !== 'string' || !hex.test(value)) invalid('color')
  return value
}

function choice<const T extends string>(value: unknown, allowed: readonly T[], name: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) invalid(name)
  return value as T
}

// Both directions use the same whitelist and field order. Permissions belong to the host.
function settings(input: object, output: Pick<WorkspaceView, 'theme' | 'routing' | 'canvas' | 'lockedIds'>, ids: Set<string>) {
  const values = field(input, 'lockedIds')
  if (values !== undefined) {
    if (!Array.isArray(values)) invalid('lockedIds')
    const locked = new Set<string>(), nodeId = known(ids, 'node')
    for (let i = 0; i < values.length; i++) locked.add(nodeId(field(values, String(i))))
    if (locked.size !== values.length) invalid('duplicate locked node id')
    // Set order has no editing meaning. History and sync compare encoded snapshots.
    if (locked.size) output.lockedIds = [...ids].filter(id => locked.has(id))
  }
  const theme = field(input, 'theme'), routing = field(input, 'routing')
  if (theme !== undefined) output.theme = choice(theme, ['default', 'ocean', 'sunset', 'orchid'], 'theme')
  if (routing !== undefined) output.routing = choice(routing, ['curve', 'orthogonal', 'smart'], 'routing')
  const value = field(input, 'canvas')
  if (value === undefined) return
  if (!record(value)) invalid('canvas')
  const canvas: WorkspaceCanvasSettings = {}
  const mode = field(value, 'mode', 'canvas.mode'), direction = field(value, 'direction', 'canvas.direction')
  if (mode !== undefined) canvas.mode = choice(mode, ['layered', 'grid', 'radial', 'tree', 'force'], 'canvas.mode')
  if (direction !== undefined) canvas.direction = choice(direction, ['LR', 'TB', 'RL', 'BT'], 'canvas.direction')
  for (const key of ['light', 'snap', 'showEdges', 'showLabels'] as const) {
    const flag = field(value, key, 'canvas.' + key)
    if (flag === undefined) continue
    if (typeof flag !== 'boolean') invalid('canvas.' + key)
    canvas[key] = flag
  }
  output.canvas = canvas
}

export function nodeStyle(row: object): WorkspaceNodeStyle {
  const color = field(row, 'color'), shape = field(row, 'shape')
  const template = field(row, 'template'), icon = field(row, 'icon')
  const out: WorkspaceNodeStyle = {}
  if (color !== undefined) out.color = colorOf(color)
  if (shape !== undefined) out.shape = choice(shape, ['rect', 'round', 'pill'], 'node style shape')
  if (template !== undefined) out.template = choice(template, ['card', 'compact', 'detail', 'business'], 'node style template')
  if (icon !== undefined) out.icon = choice(icon, ['auto', 'app', 'service', 'database', 'people', 'chart', 'cloud'], 'node style icon')
  for (const key of ['statusKey', 'metricKey', 'metricLabel'] as const) {
    const value = field(row, key)
    if (value !== undefined) out[key] = businessStyleText(value, key === 'metricLabel' ? 12 : 64) ?? invalid('node style ' + key)
  }
  return out
}

function edgeStyle(row: object): WorkspaceEdgeStyle {
  const color = field(row, 'color'), pattern = field(row, 'pattern')
  const width = field(row, 'width'), flow = field(row, 'flow')
  const out: WorkspaceEdgeStyle = {}
  if (color !== undefined) out.color = colorOf(color)
  if (pattern !== undefined) out.pattern = choice(pattern, ['solid', 'dashed', 'dotted'], 'edge style pattern')
  if (width !== undefined) {
    if (typeof width !== 'number' || !Number.isFinite(width) || width < 1 || width > 6) invalid('edge style width')
    out.width = width
  }
  if (flow !== undefined) out.flow = choice(flow, ['off', 'slow', 'normal', 'fast'], 'edge style flow')
  return out
}

type CheckId = (value: unknown) => string

function known(ids: Set<string>, kind: 'node' | 'relation'): CheckId {
  return value => {
    if (typeof value !== 'string' || !ids.has(value)) invalid('unknown ' + kind + ' id')
    return value
  }
}

function frameId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) invalid('frame id')
  return value
}

// 整份工作区共用一份成员表，组内和跨组重复都要拒绝。按原顺序复制，避免共享可变数组。
function frameReader(nodeId: CheckId) {
  const assigned = new Set<string>()
  return (row: object): WorkspaceFrame => {
    const title = field(row, 'title')
    if (typeof title !== 'string' || !title.trim()) invalid('frame title')
    const color = colorOf(field(row, 'color'))
    const values = field(row, 'members')
    if (!Array.isArray(values) || !values.length) invalid('frame members')
    const members: string[] = []
    for (let i = 0; i < values.length; i++) {
      const id = nodeId(field(values, String(i)))
      if (assigned.has(id)) invalid('duplicate frame member')
      assigned.add(id)
      members.push(id)
    }
    return { title, color, members }
  }
}

function encode<T>(map: unknown, checkId: CheckId, parse: (row: object) => T): ({ id: string } & T)[] {
  if (map === undefined) return []
  if (!(map instanceof Map)) invalid('expected a Map for view entries')
  const rows: ({ id: string } & T)[] = []
  for (const [key, value] of map) {
    if (!record(value)) invalid('view entry')
    rows.push({ id: checkId(key), ...parse(value) })
  }
  return rows
}

function decode<T>(rows: unknown, checkId: CheckId, parse: (row: object) => T): Map<string, T> {
  if (!Array.isArray(rows)) invalid('expected an array of view entries')
  const map = new Map<string, T>()
  for (let i = 0; i < rows.length; i++) {
    const row = field(rows, String(i))
    if (!record(row)) invalid('view entry')
    const id = checkId(field(row, 'id'))
    if (map.has(id)) invalid('duplicate id in view entries')
    map.set(id, parse(row))
  }
  return map
}

/**
 * Copies the original graph and optional view maps into a JSON-serializable workspace.
 * Preserves map order and copies only supported fields from view entries.
 * Throws TypeError for invalid graph data, invalid overrides, unknown references or duplicate frame membership.
 */
export function createGraphWorkspace(data: StrataData, view: Partial<WorkspaceView> = {}): GraphWorkspace {
  if (!record(view)) invalid('view')
  const copy = graph(data, true)
  const nodeId = known(copy.ids, 'node')
  const snapshot: GraphWorkspace = {
    schema, data: copy.data,
    positions: encode(field(view, 'positions'), nodeId, position),
    nodeStyles: encode(field(view, 'nodeStyles'), nodeId, nodeStyle),
  }
  const edges = field(view, 'edgeStyles'), frames = field(view, 'frames')
  if (edges !== undefined) snapshot.edgeStyles = encode(edges, known(new Set(copy.data.relations.map(relationId)), 'relation'), edgeStyle)
  if (frames !== undefined) snapshot.frames = encode(frames, frameId, frameReader(nodeId))
  settings(view, snapshot, copy.ids)
  return snapshot
}

/**
 * Reads a decoded workspace object into an independent graph and fresh maps.
 * Optional fields absent from a v1 file remain absent. Throws TypeError on invalid data,
 * unsupported schema, unknown references or duplicate entries.
 */
export function readGraphWorkspace(input: unknown): { data: StrataData; view: WorkspaceView } {
  if (!record(input) || field(input, 'schema') !== schema) invalid('schema')
  const { data, ids } = graph(field(input, 'data'), false)
  const nodeId = known(ids, 'node')
  const view: WorkspaceView = {
    positions: decode(field(input, 'positions'), nodeId, position),
    nodeStyles: decode(field(input, 'nodeStyles'), nodeId, nodeStyle),
  }
  const edges = field(input, 'edgeStyles'), frames = field(input, 'frames')
  if (edges !== undefined) view.edgeStyles = decode(edges, known(new Set(data.relations.map(relationId)), 'relation'), edgeStyle)
  if (frames !== undefined) view.frames = decode(frames, frameId, frameReader(nodeId))
  settings(input, view, ids)
  return { data, view }
}
