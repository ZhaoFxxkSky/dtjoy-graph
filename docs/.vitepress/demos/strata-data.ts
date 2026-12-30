import type { StrataData } from 'dtjoy-graph'

export const layers = [{ id: 'app', name: '应用层' }, { id: 'api', name: '服务层' }, { id: 'db', name: '数据层' }]
export const graph: StrataData = {
  version: 2, layers,
  nodes: [
    { id: 'shop', layer: 'app', label: '移动商城' },
    { id: 'desk', layer: 'app', label: '商家后台' },
    { id: 'report', layer: 'app', label: '销售看板' },
    { id: 'order', layer: 'api', label: '订单服务' },
    { id: 'payment', layer: 'api', label: '支付服务' },
    { id: 'billing', layer: 'api', label: '清结算' },
    { id: 'risk', layer: 'api', label: '风控服务' },
    { id: 'orders', layer: 'db', label: '订单表' },
    { id: 'payments', layer: 'db', label: '支付流水' },
    { id: 'users', layer: 'db', label: '用户表' },
  ],
  relations: [
    ['shop','desk'], ['desk','report'], ['shop','order'], ['desk','payment'],
    ['report','billing'], ['order','payment'], ['payment','risk'], ['payment','billing'],
    ['order','orders'], ['payment','payments'], ['risk','users'], ['billing','payments'],
    ['orders','payments'], ['orders','users'],
  ].map(([source,target])=>({source,target,type:'依赖'})),
}
