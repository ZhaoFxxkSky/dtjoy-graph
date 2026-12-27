import { pickText, type StrataData } from 'dtjoy-graph/headless'

// 让演示数据与下载的简化 JSON 通过同一条校验和转换路径。
export function exampleJSON(zh: boolean, cycles = false): string {
  const layers = zh ? ['应用', '服务', '数据表'] : ['Apps', 'Services', 'Tables']
  const node = (id: string, layer: number, name: string, en: string) => ({
    id, name: zh ? name : en, layer: layers[layer], type: ['app', 'service', 'table'][layer],
  })
  const graph = {
    title: zh ? '商城支付链路' : 'Store payments',
    nodes: [
      node('mobile', 0, '移动商城', 'Mobile shop'),
      node('payment', 1, '支付服务', 'Payments'),
      node('console', 0, '商户后台', 'Seller portal'),
      node('order', 1, '订单服务', 'Orders'),
      node('billing', 1, '账单服务', 'Billing'),
      node('risk', 1, '风控服务', 'Risk checks'),
      node('alerts', 1, '通知服务', 'Alerts'),
      node('refund', 1, '退款服务', 'Refunds'),
      node('payments', 2, '支付表', 'Payments DB'),
      node('orders', 2, '订单表', 'Orders DB'),
      node('events', 2, '事件表', 'Events DB'),
      node('reports', 0, '销售看板', 'Sales dashboard'),
      node('archive', 2, '归档表', 'Archive'),
    ],
    edges: [
      ['mobile', 'order', 'calls'], ['console', 'refund', 'calls'],
      ['order', 'payment', 'calls'], ['refund', 'payment', 'calls'], ['order', 'orders', 'reads'],
      ['payment', 'risk', 'calls'], ['payment', 'payments', 'writes'], ['payment', 'billing', 'calls'],
      ['billing', 'payments', 'reads'], ['billing', 'alerts', 'calls'], ['alerts', 'events', 'writes'],
      ['reports', 'billing', 'reads'], ['events', 'archive', 'writes'],
    ].map(([from, to, type]) => ({ from, to, type })),
  }
  if (cycles) {
    graph.title = zh ? '支付链路与循环依赖' : 'Payments and cyclic dependencies'
    graph.edges.push(
      { from: 'risk', to: 'payment', type: 'calls' },
      { from: 'alerts', to: 'billing', type: 'calls' },
      { from: 'archive', to: 'events', type: 'writes' },
    )
  }
  return JSON.stringify(graph, null, 2)
}

// 只输出当前语言下的可见结构。不要把源对象展开后再删除少量已知私有字段。
export function exportGraph(data: StrataData, locale: 'zh-CN' | 'en'): StrataData {
  return {
    version: 2,
    layers: data.layers.map(({ id, name }) => ({ id, name: pickText(name, locale) ?? id })),
    nodes: data.nodes.map(({ id, label, layer, type, parent }) => ({
      id, label: pickText(label, locale) ?? id, layer, type, parent,
    })),
    relations: data.relations.map(({ id, source, target, type, label }) => ({
      id, source, target, type, label: pickText(label, locale) ?? undefined,
    })),
  }
}

export function downloadJSON(text: string, name: string) {
  downloadText(text, name, 'application/json')
}

export function downloadText(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.download = name
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
