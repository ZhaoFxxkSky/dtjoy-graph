import type { StrataData } from 'dtjoy-graph'

// 虚构的零售系统。每条边从使用方指向它依赖的资源。
export const data = {
  version: 2,
  layers: [
    { id: 'apps', name: '应用层' },
    { id: 'services', name: '服务层' },
    { id: 'tables', name: '数据层' },
  ],
  nodes: [
    { id: 'mobile', label: '移动商城', layer: 'apps', type: '应用' },
    { id: 'pos', label: '门店收银台', layer: 'apps', type: '应用' },
    { id: 'finance', label: '财务后台', layer: 'apps', type: '应用' },
    { id: 'checkout', label: '下单服务', layer: 'services', type: '服务' },
    { id: 'billing', label: '支付服务', layer: 'services', type: '服务' },
    { id: 'audit', label: '对账服务', layer: 'services', type: '服务' },
    { id: 'inventory', label: '库存服务', layer: 'services', type: '服务' },
    { id: 'payments', label: '支付表', layer: 'tables', type: '表' },
    { id: 'orders', label: '订单表', layer: 'tables', type: '表' },
    { id: 'stock', label: '库存表', layer: 'tables', type: '表' },
  ],
  relations: [
    { source: 'mobile', target: 'checkout', type: 'calls' },
    { source: 'pos', target: 'billing', type: 'calls' },
    { source: 'finance', target: 'audit', type: 'calls' },
    { source: 'checkout', target: 'billing', type: 'calls' },
    { source: 'checkout', target: 'inventory', type: 'calls' },
    { source: 'checkout', target: 'orders', type: 'reads' },
    { source: 'billing', target: 'payments', type: 'reads' },
    { source: 'audit', target: 'payments', type: 'reads' },
    { source: 'inventory', target: 'stock', type: 'reads' },
  ],
} satisfies StrataData

export const nodes = new Map(data.nodes.map(node => [node.id, node]))
