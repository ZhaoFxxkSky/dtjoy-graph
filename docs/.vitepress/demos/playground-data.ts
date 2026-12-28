import { type StrataData, type WorkspaceNodeStyle, type WorkspaceEdgeStyle, type WorkspaceFrame } from 'dtjoy-graph/headless'

export const presets: { id: string; name: string; data: StrataData }[] = [
  {
    id: 'payment', name: '支付链路',
    data: {
      version: 2,
      layers: [
        { id: 'app', name: '交易入口' },
        { id: 'service', name: '业务服务' },
        { id: 'table', name: '交易数据' },
      ],
      nodes: [
        { id: 'cashier', layer: 'app', label: '商城收银台' },
        { id: 'order', layer: 'app', label: '订单中心' },
        { id: 'pay', layer: 'service', label: '支付服务' },
        { id: 'stock', layer: 'service', label: '库存服务' },
        { id: 'payments', layer: 'table', label: '支付流水' },
        { id: 'inventory', layer: 'table', label: '库存明细' },
      ],
      relations: [
        { id: 'charge', source: 'cashier', target: 'pay', label: '发起支付' },
        { id: 'status', source: 'order', target: 'pay', label: '查单' },
        { id: 'reserve', source: 'order', target: 'stock', label: '预占' },
        { id: 'record', source: 'pay', target: 'payments', label: '写入' },
        { id: 'deduct', source: 'stock', target: 'inventory', label: '扣减' },
      ],
    },
  },
  {
    id: 'lineage', name: '数据血缘',
    data: {
      version: 2,
      layers: [
        { id: 'raw', name: '原始明细' },
        { id: 'metric', name: '汇总指标' },
        { id: 'report', name: '分析报表' },
      ],
      nodes: [
        { id: 'orders', layer: 'raw', label: '成交明细' },
        { id: 'refunds', layer: 'raw', label: '退款记录' },
        { id: 'costs', layer: 'raw', label: '广告消耗' },
        { id: 'revenue', layer: 'metric', label: '净销售额' },
        { id: 'spend', layer: 'metric', label: '渠道成本' },
        { id: 'daily', layer: 'report', label: '经营日报' },
        { id: 'roi', layer: 'report', label: '投产分析' },
      ],
      relations: [
        { id: 'sales', source: 'orders', target: 'revenue', label: '汇总' },
        { id: 'subtract', source: 'refunds', target: 'revenue', label: '扣除' },
        { id: 'allocate', source: 'costs', target: 'spend', label: '分摊' },
        { id: 'trend', source: 'revenue', target: 'daily', label: '按日统计' },
        { id: 'return', source: 'revenue', target: 'roi', label: '产出' },
        { id: 'invest', source: 'spend', target: 'roi', label: '投入' },
      ],
    },
  },
  {
    id: 'deploy', name: '服务部署',
    data: {
      version: 2,
      layers: [
        { id: 'entry', name: '访问入口' },
        { id: 'workload', name: '容器服务' },
        { id: 'storage', name: '持久存储' },
      ],
      nodes: [
        { id: 'gateway', layer: 'entry', label: '公网网关' },
        { id: 'scheduler', layer: 'entry', label: '任务调度器' },
        { id: 'web', layer: 'workload', label: '商城前端' },
        { id: 'api', layer: 'workload', label: '订单 API' },
        { id: 'worker', layer: 'workload', label: '归档任务' },
        { id: 'bucket', layer: 'storage', label: '对象存储' },
        { id: 'database', layer: 'storage', label: '订单主库' },
      ],
      relations: [
        { id: 'site', source: 'gateway', target: 'web', label: '页面' },
        { id: 'route', source: 'gateway', target: 'api', label: '接口' },
        { id: 'trigger', source: 'scheduler', target: 'worker', label: '定时触发' },
        { id: 'assets', source: 'web', target: 'bucket', label: '读取资源' },
        { id: 'upload', source: 'api', target: 'bucket', label: '存凭证' },
        { id: 'query', source: 'api', target: 'database', label: '读写' },
        { id: 'archive', source: 'worker', target: 'database', label: '归档' },
      ],
    },
  },
]

/** Build a fresh set of overrides for both the interactive guide and playground. */
export function paymentDesign(flow:WorkspaceEdgeStyle['flow']='normal') {
  return {
    styles:new Map<string,WorkspaceNodeStyle>([
      ['pay',{ icon:'service', color:'#00816a' }], ['stock',{ icon:'service', color:'#00816a' }],
      ['payments',{ icon:'database', color:'#2875dd' }], ['inventory',{ icon:'database', color:'#2875dd' }],
    ]),
    frames:new Map<string,WorkspaceFrame>([
      ['services',{ title:'核心服务', color:'#00816a', members:['stock','pay'] }],
      ['tables',{ title:'交易数据', color:'#2875dd', members:['inventory','payments'] }],
    ]),
    edgeStyles:new Map<string,WorkspaceEdgeStyle>([
      ['charge',{ color:'#00816a', width:3, flow }],
      ['record',{ color:'#00816a', width:3, flow }],
      ['reserve',{ color:'#2875dd', width:2, flow:'slow', pattern:'dashed' }],
      ['deduct',{ color:'#2875dd', width:2, flow:'slow', pattern:'dashed' }],
    ]),
  }
}

/** The top row is deliberately staggered, with uneven horizontal gaps. */
export function alignmentExample() {
  const { styles, edgeStyles } = paymentDesign()
  return {
    id:'align', name:'支付链路排列', data:presets[0].data, styles, edgeStyles,
    points:new Map([
      ['cashier',{ x:-270, y:-112 }], ['pay',{ x:-42, y:-26 }], ['payments',{ x:270, y:-78 }],
      ['order',{ x:-270, y:132 }], ['stock',{ x:0, y:132 }], ['inventory',{ x:270, y:132 }],
    ]),
    ids:['cashier','pay','payments'],
  }
}

/** Two overlapping pairs, with a fixed top row and a clear last column. */
export function overlapExample() {
  const { styles, edgeStyles } = paymentDesign()
  return {
    id:'overlap', name:'支付链路排版', data:presets[0].data, styles, edgeStyles,
    points:new Map([
      ['cashier',{ x:-240, y:-48 }], ['pay',{ x:0, y:-48 }], ['payments',{ x:240, y:-48 }],
      ['order',{ x:-240, y:-10 }], ['stock',{ x:0, y:-10 }], ['inventory',{ x:240, y:48 }],
    ]),
    ids:['stock'], lockedIds:['cashier','pay'],
  }
}

/** Two bypasses, one with fixed port names and one with automatic endpoints. */
export function routingExample() {
  const data = structuredClone(presets[0].data)
  const { styles, edgeStyles } = paymentDesign()
  const byId = new Map(data.nodes.map(n => [n.id,n]))
  byId.get('cashier')!.ports = { outputs:['核账','支付'] }
  byId.get('payments')!.ports = { inputs:['查询','入账'] }
  data.relations = [
    { id:'charge', source:'cashier', target:'pay', sourcePort:'支付', label:'发起支付' },
    { id:'record', source:'pay', target:'payments', targetPort:'入账', label:'写入' },
    { id:'audit', source:'cashier', target:'payments', sourcePort:'核账', targetPort:'查询', label:'核对流水' },
    { id:'reserve', source:'order', target:'stock', label:'预占' },
    { id:'deduct', source:'stock', target:'inventory', label:'扣减' },
    { id:'lookup', source:'order', target:'inventory', label:'核对库存' },
  ]
  edgeStyles.set('audit',{ color:'#8651cf', width:3, flow:'normal' })
  edgeStyles.set('lookup',{ color:'#bb5a14', width:3, flow:'normal' })
  return {
    id:'routing', name:'支付与库存核对', data, styles, edgeStyles,
    points:new Map([
      ['cashier',{ x:-268, y:-96 }], ['pay',{ x:0, y:-96 }], ['payments',{ x:268, y:-96 }],
      ['order',{ x:-268, y:96 }], ['stock',{ x:0, y:96 }], ['inventory',{ x:268, y:96 }],
    ]),
    ids:[] as string[], lockedIds:['cashier'],
  }
}

export function portExample(): StrataData {
  const graph = structuredClone(presets[0].data)
  const sockets:Record<string,NonNullable<StrataData['nodes'][number]['ports']>> = {
    cashier:{ outputs:['退款','支付'] }, order:{ outputs:['预占','查单'] },
    pay:{ inputs:['查询','收款'], outputs:['入账','退回'] },
    stock:{ inputs:['锁定','释放'], outputs:['扣减'] },
    payments:{ inputs:['新增','冲正'] }, inventory:{ inputs:['更新'] },
  }
  const bindings:Record<string,[string,string]> = {
    charge:['支付','收款'], status:['查单','查询'], reserve:['预占','锁定'],
    record:['入账','新增'], deduct:['扣减','更新'],
  }
  for (const node of graph.nodes) node.ports = sockets[node.id]
  for (const edge of graph.relations) [edge.sourcePort, edge.targetPort] = bindings[edge.id!]
  return graph
}

/** A self-contained snapshot. No background requests or simulated data changes. */
export function businessExample() {
  const data = structuredClone(presets[0].data)
  const { edgeStyles } = paymentDesign()
  const styles = new Map<string, WorkspaceNodeStyle>()
  const metrics: Record<string, [string, string, string, string, NonNullable<WorkspaceNodeStyle['icon']>]> = {
    cashier:['正常', 'qps', '请求', '865/s', 'app'],
    order:['正常', 'qps', '请求', '430/s', 'app'],
    pay:['告警', 'p95', '延迟', '382ms', 'service'],
    stock:['正常', 'p95', '延迟', '36ms', 'service'],
    payments:['正常', 'usage', '占用', '65%', 'database'],
    inventory:['正常', 'usage', '占用', '48%', 'database'],
  }
  for (const node of data.nodes) {
    const [health, metricKey, metricLabel, value, icon] = metrics[node.id]
    node.type = icon
    node.attrs = { health, [metricKey]:value, owner:node.layer==='app' ? '产品组' : '平台组' }
    styles.set(node.id, { template:'business', statusKey:'health', metricKey, metricLabel, icon })
  }
  return { id:'business', name:'业务监控', data, styles, edgeStyles, ids:['pay'] }
}

export { parseGraph } from './playground-validation.ts'
