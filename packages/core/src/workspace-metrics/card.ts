import type { WorkspaceBusinessCard } from '../workspace-business.js'
import type { WorkspaceMetric } from './store.js'

const states = {
  'zh-CN': {success:'正常',warning:'预警',danger:'异常',neutral:'监测'},
  en: {success:'OK',warning:'Warn',danger:'Error',neutral:'Live'},
}

/** Format a live reading without writing to the node or its saved business fields. */
export function workspaceMetricCard(metric: WorkspaceMetric, locale: 'en'|'zh-CN' = 'en'): WorkspaceBusinessCard {
  return {
    status:states[locale][metric.tone], tone:metric.tone,
    metricLabel:metric.label ?? (locale === 'zh-CN' ? '指标' : 'Metric'),
    metricValue:String(metric.value),
  }
}
