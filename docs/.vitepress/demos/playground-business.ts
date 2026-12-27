import type { NodeSpec, WorkspaceNodeStyle } from 'dtjoy-graph/headless'

export type BusinessFields = {
  statusKey:string
  metricKey:string
  metricLabel:string
  statusValue?:string
  metricValue?:string
}

export function businessFields(style?:WorkspaceNodeStyle): BusinessFields {
  return {
    statusKey:style?.statusKey ?? 'status',
    metricKey:style?.metricKey ?? 'metric',
    metricLabel:style?.metricLabel ?? '指标',
  }
}

export function fieldValue(node:NodeSpec, key:string) {
  return node.attrs && Object.hasOwn(node.attrs,key.trim()) ? node.attrs[key.trim()] : undefined
}

function scalar(previous:unknown, text:string) {
  if (previous !== null && typeof previous === 'object') throw new Error('请在「编辑数据」中修改对象或数组。')
  if (typeof previous === 'boolean') {
    if (text !== 'true' && text !== 'false') throw new Error('布尔字段只接受 true 或 false。')
    return text === 'true'
  }
  if (typeof previous === 'number') {
    if (!text.trim() || !Number.isFinite(Number(text))) throw new Error('数值字段需要有效数字。')
    return Number(text)
  }
  return text
}

export function checkBusinessStyle(style:WorkspaceNodeStyle) {
  for (const key of ['statusKey','metricKey','metricLabel'] as const) {
    const value = style[key]
    if (value === undefined) continue
    const max = key === 'metricLabel' ? 12 : 64
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\u0000-\u001f\u007f-\u009f]/.test(value)) {
      throw new Error(key === 'metricLabel' ? '指标名称须为 1 至 12 个字符。' : '字段名须为 1 至 64 个字符。')
    }
    style[key] = value.trim()
  }
}

// Binding changes never rename or delete source data. Only explicitly edited values are written.
export function businessPatch(node:NodeSpec, fields:BusinessFields) {
  const { statusKey, metricKey, metricLabel, statusValue, metricValue } = fields
  const style:WorkspaceNodeStyle = { template:'business', statusKey, metricKey, metricLabel }
  checkBusinessStyle(style)
  const a = style.statusKey!, b = style.metricKey!
  if (a === b && (statusValue !== undefined || metricValue !== undefined)) throw new Error('要编辑数值，请让状态和指标使用不同的字段。')
  const attrs = statusValue === undefined && metricValue === undefined ? undefined : {
    ...node.attrs,
    ...(statusValue !== undefined && { [a]:scalar(fieldValue(node,a),statusValue) }),
    ...(metricValue !== undefined && { [b]:scalar(fieldValue(node,b),metricValue) }),
  }
  return { style, attrs }
}
