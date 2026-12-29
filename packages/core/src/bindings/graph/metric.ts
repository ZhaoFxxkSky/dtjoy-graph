import type { NodeLook } from '../../types.js'
import type { WorkspaceMetric } from '../../workspace-metrics/store.js'

// 每帧从基础样式开始叠加读数。按节点记录告警开始时间，连续采样不重播动画。
const alerts = new WeakMap<NodeLook, { tone: WorkspaceMetric['tone']; start: number }>()

export function paintMetric(node: NodeLook, metric: WorkspaceMetric | undefined, light: boolean, reduced: boolean, now: number) {
  const tone = metric?.tone
  const alert = tone === 'danger' || tone === 'warning'
  if (!alert) alerts.delete(node)
  if (!metric) return
  if (node.label) {
    node.label.text += ' · ' + (metric.label ? metric.label + ' ' : '') + metric.value
    if (alert) {
      node.label.priority += 100
      node.label.alpha = 1
    }
  }
  if (!alert) return
  const color = tone === 'danger' ? light ? '#c32b45' : '#ff7d91' : light ? '#bb6100' : '#ffc05a'
  node.color = color
  node.ring = {color,alpha:1}
  if (node.label) node.label.color = color
  const previous = alerts.get(node)
  if (previous?.tone !== tone) alerts.set(node,{tone,start:now})
  else if (!reduced && now - previous.start < 4500) node.pulse = ((now - previous.start) % 1500) / 1500
}
