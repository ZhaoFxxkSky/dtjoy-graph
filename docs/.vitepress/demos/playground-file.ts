import {
  createGraphWorkspace, readGraphWorkspace, relationId,
  type StrataData, type WorkspaceEdgeStyle, type WorkspaceFrame, type WorkspaceNodeStyle, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import type { PlayOptions } from './playground-code.ts'
import { parseGraph } from './playground-data.ts'

export type WorkspaceDocument = {
  data: StrataData
  points?: Map<string, WorkspacePosition>
  styles: Map<string, WorkspaceNodeStyle>
  options: PlayOptions
  edgeStyles?: Map<string, WorkspaceEdgeStyle>
  frames?: Map<string, WorkspaceFrame>
  lockedIds?: string[]
}
type Extras = Pick<WorkspaceDocument, 'edgeStyles' | 'frames' | 'lockedIds'>

export function cleanName(value:string) {
  const stem = value.replace(/(?:\.dtjoy)?\.json$/i,'').replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'-')
    .trim().slice(0,72).replace(/[. ]+$/,'')
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(stem) ? '_'+stem.slice(0,71) : stem
}

export const fileLimit = 1024 * 1024

function checkSize(text: string) {
  if (text.length > fileLimit || new TextEncoder().encode(text).length > fileLimit) {
    throw new Error('工作区文件不能超过 1 MiB，请减少图数据或样式。')
  }
}

// 与 React 画布支持的手动坐标范围一致，避免跨框架打开时丢失位置。
function checkPositions(points: Iterable<WorkspacePosition>) {
  for (const { x, y } of points) {
    if (Math.abs(x) > 100_000 || Math.abs(y) > 100_000) {
      throw new Error('坐标 x 和 y 必须在 -100000 到 100000 之间，请先重新布局。')
    }
  }
}

function workspace<T>(action: () => T): T {
  try {
    return action()
  } catch (error) {
    const field = error instanceof Error ? error.message.replace(/^Invalid graph workspace: /, '') : ''
    if (field === 'unknown node id') throw new Error('坐标、节点样式、位置锁定或分组引用了不存在的节点。')
    if (/lock/i.test(field)) throw new Error('位置锁定列表 lockedIds 应只包含存在的节点 ID，且不能重复。')
    if (field === 'unknown relation id') throw new Error('连线样式引用了不存在的关系。')
    if (field === 'duplicate id in view entries') throw new Error('坐标、样式或分组中存在重复 ID。')
    if (field === 'position coordinates') throw new Error('节点坐标 x 和 y 必须是有限数字。')
    if (field === 'color') throw new Error('节点、连线与分组颜色应使用 #rrggbb 格式。')
    if (field === 'duplicate frame member') throw new Error('分组中的成员重复，每个节点只能属于一个分组。')
    if (field.startsWith('frame ')) throw new Error('分组需要有效的 ID、名称、颜色和非空成员列表。')
    if (field.startsWith('node style')) throw new Error('节点样式无效，请检查外形、模板、图标和业务字段。')
    if (field.startsWith('edge style')) throw new Error('连线样式无效，请检查线型、流动速度和宽度（1 到 6）。')
    if (field === 'theme') throw new Error('工作区主题 theme 无效，请使用 default、ocean、sunset 或 orchid。')
    if (field === 'routing') throw new Error('路由 routing 无效，请使用 curve、orthogonal 或 smart。')
    if (field === 'canvas') throw new Error('画布选项 canvas 应为对象。')
    if (field === 'canvas.mode') throw new Error('布局 canvas.mode 无效，请使用 layered、tree、force、grid 或 radial。')
    if (field === 'canvas.direction') throw new Error('方向 canvas.direction 无效，请使用 LR、RL、TB 或 BT。')
    if (field.startsWith('canvas.')) throw new Error('画布选项 ' + field + ' 应为布尔值。')
    if (field === 'expected an array of view entries' || field === 'view entry') {
      throw new Error('工作区的 positions、nodeStyles 等视图字段应为对象数组。')
    }
    throw new Error('工作区内容无效，请检查图数据、坐标和样式。')
  }
}

export function encodeDocument(doc: WorkspaceDocument): string {
  const { theme, routing, mode, direction, light, snap, showEdges, showLabels } = doc.options
  const file = workspace(() => createGraphWorkspace(doc.data, {
    positions: doc.points, nodeStyles: doc.styles, edgeStyles: doc.edgeStyles, frames: doc.frames, lockedIds:doc.lockedIds,
    theme, routing, canvas: { mode, direction, light, snap, showEdges, showLabels },
  }))
  checkPositions(file.positions)
  // 在公开接口校验并复制数据之后再序列化，避免执行原图上的 getter 或 toJSON。
  parseGraph(JSON.stringify(file.data))
  const text = JSON.stringify(file)
  checkSize(text)
  return text
}

export function decodeDocument(text: string, defaults: PlayOptions): { document: WorkspaceDocument; warnings: string[] } {
  if (typeof text !== 'string') throw new Error('请提供工作区文件的 JSON 文本。')
  checkSize(text)
  let file: unknown
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ''), (_, value) => {
      // 1e999 能通过 JSON.parse，但压缩图数据时会被静默改写成 null。
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('工作区中的数值必须有限。')
      return value
    })
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('工作区 JSON 格式不正确，请检查文件是否完整。')
    if (error instanceof RangeError) throw new Error('工作区 JSON 嵌套过深，请简化自定义属性。')
    throw error
  }
  if (!file || typeof file !== 'object' || !('schema' in file) || file.schema !== 'dtjoy-graph/workspace-v1') {
    throw new Error('需要 dtjoy-graph/workspace-v1 文件。普通 v2 图数据请通过“编辑数据”导入。')
  }
  if (!('data' in file) || !file.data || typeof file.data !== 'object') throw new Error('工作区缺少有效的图数据 data。')
  const { data, warnings } = parseGraph(JSON.stringify(file.data))
  const { view } = workspace(() => readGraphWorkspace({ ...file, data }))
  checkPositions(view.positions.values())
  const canvas = view.canvas
  const document: WorkspaceDocument = {
    data, styles: view.nodeStyles,
    ...(view.positions.size && { points: view.positions }),
    ...(view.edgeStyles && { edgeStyles: view.edgeStyles }),
    ...(view.frames && { frames: view.frames }),
    ...(view.lockedIds && { lockedIds:view.lockedIds }),
    options: {
      theme: view.theme ?? 'default', routing: view.routing ?? 'curve',
      mode: canvas?.mode ?? defaults.mode, direction: canvas?.direction ?? defaults.direction,
      light: canvas?.light ?? defaults.light, snap: canvas?.snap ?? defaults.snap,
      showEdges: canvas?.showEdges ?? defaults.showEdges, showLabels: canvas?.showLabels ?? defaults.showLabels,
      editable: defaults.editable,
    },
  }
  // 旧文件补齐节点名称和显示选项后可能超过上限。替换当前工作区前确认仍能原样保存。
  encodeDocument(document)
  return { document, warnings }
}

/** 图发生变化后按原 ID 保留附加信息，不修改历史记录中的 Map 和成员数组。 */
export function retainExtras(doc: Extras, data: StrataData): Extras {
  const result: Extras = {}
  if (doc.lockedIds?.length) {
    const locked = new Set(doc.lockedIds)
    const retained = data.nodes.filter(n => locked.has(n.id)).map(n => n.id)
    if (retained.length) result.lockedIds = retained
  }
  if (doc.edgeStyles) {
    const edges = new Set(data.relations.map(relationId))
    result.edgeStyles = new Map()
    for (const [id, style] of doc.edgeStyles) {
      if (!edges.has(id)) continue
      const copy = { ...style }
      if (style.waypoints) copy.waypoints = style.waypoints.map(point => ({ ...point }))
      result.edgeStyles.set(id, copy)
    }
  }
  if (doc.frames) {
    const nodes = new Set(data.nodes.map(n => n.id))
    result.frames = new Map()
    for (const [id, frame] of doc.frames) {
      const members = frame.members.filter(member => nodes.has(member))
      if (members.length) result.frames.set(id, { ...frame, members })
    }
  }
  return result
}
