import type { NodeSpec } from './types.js'
import type { WorkspaceNodeStyle } from './workspace.js'

/** Plain display text and a semantic status tone for a business card. */
export interface WorkspaceBusinessCard {
  status: string
  tone: 'success' | 'warning' | 'danger' | 'neutral'
  metricLabel: string
  metricValue: string
}

// Shared by the workspace codec and renderers that receive style maps directly.
export function businessStyleText(value: unknown, limit: number): string | undefined {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f-\u009f]/.test(value)) return
  const text = value.trim()
  if (text.length && text.length <= limit) return text
}

function own(record: unknown, key: string): unknown {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return
  const field = Object.getOwnPropertyDescriptor(record, key)
  if (field && Object.hasOwn(field, 'value')) return field.value
}

function display(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value
  if (typeof value === 'boolean' || Number.isFinite(value)) return String(value)
  return '—'
}

function tone(status: string): WorkspaceBusinessCard['tone'] {
  const text = status.trim()
  if (/^(true|ok|normal|healthy|success|online|up|running|active|ready|available|正常|健康|成功|在线|运行中|可用)$/i.test(text)) return 'success'
  if (/^(warn|warning|alert|degraded|pending|maintenance|in maintenance|告警|警告|预警|降级|维护|维护中|待处理)$/i.test(text)) return 'warning'
  if (/^(false|error|failed|failure|critical|danger|down|offline|unhealthy|abnormal|unavailable|异常|故障|失败|错误|离线|不可用)$/i.test(text)) return 'danger'
  return 'neutral'
}

/**
 * Read literal top-level attribute keys without evaluating accessors or traversing prototypes.
 * Only non-blank strings, finite numbers and booleans are displayed. Missing values use an em dash.
 */
export function workspaceBusinessCard(
  node: NodeSpec, style: WorkspaceNodeStyle, locale: 'en' | 'zh-CN' = 'en',
): WorkspaceBusinessCard {
  const attrs = own(node, 'attrs')
  const status = display(own(attrs, businessStyleText(own(style, 'statusKey'), 64) ?? 'status'))
  const metricValue = display(own(attrs, businessStyleText(own(style, 'metricKey'), 64) ?? 'metric'))
  const metricLabel = businessStyleText(own(style, 'metricLabel'), 12) ?? (locale === 'zh-CN' ? '指标' : 'Metric')
  return { status, tone: tone(status), metricLabel, metricValue }
}

/** Estimate SVG text width consistently on the server and client, reserving one em for an ellipsis. */
export function workspaceBusinessText(value: string, size: number, width: number): { text: string; width: number } {
  if (!Number.isFinite(size) || !Number.isFinite(width) || size <= 0 || width < size) return { text: '', width: 0 }
  // Accumulate hundredths of an em so a run exactly at the limit is not rounded up prematurely.
  let units = 0, end = 0
  for (const c of value) {
    units += c.charCodeAt(0) > 255 || /[W@%]/.test(c) ? 100
      : /[ ilItf.:]/.test(c) ? 32 : c === 'r' ? 40
      : c === 'M' ? 90 : c === 'm' ? 86 : c === 'w' ? 82
      : /[A-Z]/.test(c) ? 78 : /[0-9]/.test(c) ? 60 : 56
    const used = units * size / 100
    if (used > width) return { text: value.slice(0, end) + '…', width }
    if (used + size <= width) end += c.length
  }
  return { text: value, width: Math.min(width, Math.ceil(units * size / 100)) }
}
