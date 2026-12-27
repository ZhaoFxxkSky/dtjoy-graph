// 适合有向层次布局的演示数据：服务依赖、表外键和跨层映射都有明确方向。
// 另保留两个循环（通知 ↔ 审计、分析 ↔ 推荐），用于观察循环处理。
import type { GroupSpec, MessageOverrides, NodeSpec, NodeStyle, RelationSpec, StrataData } from 'dtjoy-graph'
import type { DemoLang, DemoPath } from './data'

const say = (zh: string, en: string, lang: DemoLang) => (lang === 'zh' ? zh : en)
const GROUPS = [
  { id: 'all', name: ['服务全景', 'Service landscape'], color: '#a590ff' },
  { id: 'operations', name: ['业务链路', 'Business flows'], color: '#78dcec', parent: 'all' },
  { id: 'core', name: ['核心服务', 'Core services'], color: '#58c6ff', parent: 'operations' },
  { id: 'commerce', name: ['交易链路', 'Commerce'], color: '#ecb556', parent: 'operations' },
  { id: 'data', name: ['数据与分析', 'Data & analytics'], color: '#46d8a8', parent: 'all' },
] as const

export function groups(lang: DemoLang = 'zh'): (GroupSpec & { name: string })[] {
  return GROUPS.map((g) => ({ ...g, name: say(g.name[0], g.name[1], lang) }))
}

const SERVICES: [string, string, string, (typeof GROUPS)[number]['id']][] = [
  ['gateway', '网关', 'Gateway', 'core'],
  ['auth', '认证', 'Authentication', 'core'],
  ['user', '用户', 'User', 'core'],
  ['order', '订单', 'Order', 'commerce'],
  ['payment', '支付', 'Payment', 'commerce'],
  ['inventory', '库存', 'Inventory', 'commerce'],
  ['shipping', '物流', 'Shipping', 'commerce'],
  ['billing', '账单', 'Billing', 'commerce'],
  ['notification', '通知', 'Notification', 'data'],
  ['analytics', '分析', 'Analytics', 'data'],
  ['recommendation', '推荐', 'Recommendation', 'data'],
  ['search', '搜索', 'Search', 'data'],
  ['audit', '审计', 'Audit', 'data'],
]
const TABLES: [string, string, string, (typeof GROUPS)[number]['id']][] = [
  ['customers', 'customers', 'Customers', 'core'],
  ['orders', 'orders', 'Orders', 'commerce'],
  ['payments', 'payments', 'Payments', 'commerce'],
  ['warehouses', 'warehouses', 'Warehouses', 'commerce'],
  ['shipments', 'shipments', 'Shipments', 'commerce'],
  ['events', 'events', 'Events', 'data'],
]
const DEPENDS: [string, string][] = [
  ['gateway', 'auth'], ['gateway', 'user'], ['gateway', 'order'], ['user', 'auth'],
  ['order', 'payment'], ['order', 'inventory'], ['order', 'shipping'], ['order', 'billing'],
  ['payment', 'billing'], ['payment', 'notification'], ['inventory', 'shipping'], ['shipping', 'notification'],
  ['billing', 'analytics'], ['search', 'recommendation'], ['analytics', 'recommendation'],
  ['notification', 'audit'], ['audit', 'notification'], ['recommendation', 'analytics'],
]
const FOREIGN_KEYS: [string, string][] = [
  ['orders', 'payments'], ['orders', 'shipments'], ['payments', 'events'], ['shipments', 'events'], ['warehouses', 'shipments'],
]
const MAPPINGS: [string, string, boolean?][] = [
  ['user', 'customers', true], ['order', 'orders', true], ['payment', 'payments', true], ['inventory', 'warehouses'],
  ['shipping', 'shipments'], ['billing', 'payments'], ['notification', 'events'], ['analytics', 'events'], ['recommendation', 'events'],
]
const DASHBOARDS: [string, string, string][] = [
  ['ops_dashboard', '运营看板', 'Operations dashboard'],
  ['sales_dashboard', '销售看板', 'Sales dashboard'],
]

const rel = (type: string, label: string): Pick<RelationSpec, 'type' | 'label'> => ({ type, label })
const serviceNodes = (lang: DemoLang): NodeSpec[] => SERVICES.map(([id, zh, en, domain]) => ({ id, layer: 'service', label: say(zh, en, lang), type: 'service', groups: { domain } }))
const tableNodes = (): NodeSpec[] => TABLES.map(([id, , , domain]) => ({ id, layer: 'table', label: id, type: 'table', groups: { domain } }))
const serviceRelations = (): RelationSpec[] => DEPENDS.map(([source, target]) => ({ source, target, ...rel('depends', 'depends') }))
const tableRelations = (): RelationSpec[] => FOREIGN_KEYS.map(([source, target]) => ({ source, target, ...rel('fk', 'foreign key') }))
const mappings = (): RelationSpec[] => MAPPINGS.map(([source, target, primary]) => ({ source, target, ...rel('maps-to', 'maps to'), ...(primary ? { primary } : {}) }))

export function panorama(lang: DemoLang = 'zh'): StrataData {
  return {
    version: 2,
    title: say('服务依赖图谱', 'Service dependency graph', lang),
    layers: [{ id: 'service', name: say('服务', 'Services', lang) }, { id: 'table', name: say('数据表', 'Tables', lang) }],
    groupings: [{ id: 'domain', name: say('领域', 'Domain', lang), groups: groups(lang) }],
    nodes: [...serviceNodes(lang), ...tableNodes()],
    relations: [...serviceRelations(), ...tableRelations(), ...mappings()],
  }
}

export function layered(count: number, lang: DemoLang = 'zh'): StrataData {
  const d = panorama(lang)
  if (count < 3) return d
  d.layers.unshift({ id: 'dashboard', name: say('看板', 'Dashboards', lang) })
  for (const [id, zh, en] of DASHBOARDS) d.nodes.push({ id, layer: 'dashboard', label: say(zh, en, lang), type: 'dashboard', groups: { domain: 'data' } })
  d.relations.push(
    { source: 'ops_dashboard', target: 'analytics', ...rel('reads', 'reads') },
    { source: 'sales_dashboard', target: 'billing', ...rel('reads', 'reads') },
  )
  return d
}

export function diffAfter(base: StrataData, lang: DemoLang = 'zh'): StrataData {
  const d = structuredClone(base)
  d.nodes.push({ id: 'invoice', layer: 'service', label: say('发票', 'Invoice', lang), type: 'service', groups: { domain: 'commerce' } })
  d.relations.push(
    { source: 'order', target: 'invoice', ...rel('depends', 'depends') },
    { source: 'invoice', target: 'payments', ...rel('maps-to', 'maps to'), primary: true },
  )
  d.relations = d.relations.filter((r) => !(r.source === 'search' && r.target === 'recommendation'))
  return d
}

export const DIFF_REPLACES: Record<string, string[]> = {}
export const NODE_STYLES: Record<string, NodeStyle> = {
  service: { shape: 'octa' },
  table: { shape: 'page' },
  dashboard: { shape: 'tablet' },
}
export const AUDIT = { upper: 'service', lower: 'table', joinTypes: ['depends', 'fk'] }
export const paths = (lang: DemoLang = 'zh'): DemoPath[] => [
  { id: 'order-lineage', question: say('订单如何到达通知和事件表？', 'How does an order reach notifications and the events table?', lang), nodes: ['order', 'payment', 'notification', 'events'] },
]
export const layeredPaths = (count: number, lang: DemoLang = 'zh'): DemoPath[] =>
  count < 3 ? [] : [{ id: 'dashboard-lineage', question: say('看板如何追溯到数据？', 'How does a dashboard trace back to data?', lang), nodes: ['ops_dashboard', 'analytics', 'recommendation', 'events'] }]
export const messages = (_lang: DemoLang): MessageOverrides => ({})
