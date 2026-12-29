import { businessStyleText } from './workspace-business.js'
import type { WorkspaceEdgeStyle, WorkspacePosition, WorkspaceFrame, WorkspaceNodeStyle } from './workspace.js'

const hex = /^#[0-9a-f]{6}$/i

export function invalid(path: string): never {
  throw new TypeError('Invalid graph workspace: ' + path)
}

// 只读自有数据字段，避免导入时执行 getter。额外的显示字段无需访问。
export function field(row: object, key: string, path = key): unknown {
  const prop = Object.getOwnPropertyDescriptor(row, key)
  if (!prop) return undefined
  if (!prop.enumerable || !('value' in prop)) invalid(path)
  return prop.value
}

export function colorOf(value: unknown): string {
  if (typeof value !== 'string' || !hex.test(value)) invalid('color')
  return value
}

export function choice<const T extends string>(value: unknown, allowed: readonly T[], name: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) invalid(name)
  return value as T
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

export type CheckId = (value: unknown) => string

export function frameId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) invalid('frame id')
  return value
}

export function frameDetails(row: object) {
  const title = field(row, 'title')
  if (typeof title !== 'string' || !title.trim()) invalid('frame title')
  return { title, color: colorOf(field(row, 'color')) }
}

// 整份工作区共用一份成员表，组内和跨组重复都要拒绝。按原顺序复制，避免共享可变数组。
export function frameReader(nodeId: CheckId) {
  const assigned = new Set<string>()
  return (row: object): WorkspaceFrame => {
    const { title, color } = frameDetails(row)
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

export const maxWaypoints = 16

export function readWaypoints(value: unknown): WorkspacePosition[] {
  if (!Array.isArray(value) || !value.length || value.length > maxWaypoints) invalid('edge style waypoints')
  const result = []
  for (let i = 0; i < value.length; i++) {
    const point = field(value, String(i))
    if (!point || typeof point !== 'object' || Array.isArray(point)) invalid('edge style waypoint')
    const x = field(point, 'x'), y = field(point, 'y')
    if (typeof x !== 'number' || typeof y !== 'number' || !(Math.abs(x) <= 100000 && Math.abs(y) <= 100000)) {
      invalid('edge style waypoint coordinates')
    }
    result.push({ x, y })
  }
  return result
}

export function edgeStyle(row: object): WorkspaceEdgeStyle {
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
  const path = field(row, 'waypoints')
  if (path !== undefined) out.waypoints = readWaypoints(path)
  return out
}
