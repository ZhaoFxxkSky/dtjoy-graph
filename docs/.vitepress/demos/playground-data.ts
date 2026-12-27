import { isLocalizedText, validate, type StrataData, type WorkspaceNodeStyle, type WorkspaceEdgeStyle, type WorkspaceFrame } from 'dtjoy-graph/headless'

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

const maxBytes = 256 * 1024

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// JSON.parse 会接受 1e999。导出前拒绝会变成 null 的数，并限制嵌套深度。
function checkValues(value: unknown, depth = 0) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('JSON 中的数值必须有限，请检查指数或数值大小。')
  if (!value || typeof value !== 'object') return
  if (depth >= 64) throw new Error('JSON 嵌套不能超过 64 层，请简化自定义属性。')
  for (const item of Object.values(value)) checkValues(item, depth + 1)
}

function checkId(value: string, path: string) {
  if (!value.trim()) throw new Error(path + ' 需要非空 ID。')
}

function display(value: unknown, fallback: string, path: string) {
  if (value === undefined || (typeof value === 'string' && !value.trim())) return fallback
  if (!isLocalizedText(value)) throw new Error(path + ' 应为字符串或按语言提供名称的对象。')
  return value
}

function checkAttrs(attrs: unknown, path: string) {
  if (attrs !== undefined && !object(attrs)) throw new Error(path + '.attrs 应为 JSON 对象。')
}

export function parseGraph(text: string): { data: StrataData; warnings: string[] } {
  if (typeof text !== 'string' || !text.trim()) throw new Error('请先粘贴 v2 图数据的 JSON 文本。')
  if (text.length > maxBytes || new TextEncoder().encode(text).length > maxBytes) {
    throw new Error('JSON 文本不能超过 256 KiB，请截取较小的局部图。')
  }
  let input: unknown
  try {
    input = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    const match = error instanceof Error && /position (\d+)/.exec(error.message)
    const line = match ? '，请检查第 ' + text.slice(0, Number(match[1])).split('\n').length + ' 行' : ''
    throw new Error('JSON 格式不正确' + line + '，请检查双引号、逗号和括号。')
  }
  if (!object(input)) throw new Error('图数据应为 JSON 对象，包含 version、layers、nodes 和 relations。')
  if (input.version !== 2) throw new Error('图数据的 version 必须是数字 2。')
  if (!Array.isArray(input.nodes) || !input.nodes.length) throw new Error('nodes 应为数组，且至少需要一个节点。')
  if (input.nodes.length > 60) throw new Error('局部画布最多支持 60 个节点，请减少 nodes。')
  if (!Array.isArray(input.relations)) throw new Error('relations 应为数组，没有关系时请填写 []。')
  if (input.relations.length > 200) throw new Error('局部画布最多支持 200 条关系，请减少 relations。')
  if (!Array.isArray(input.layers) || !input.layers.length) throw new Error('layers 应为数组，且至少需要一个图层。')
  if (input.title !== undefined && typeof input.title !== 'string') throw new Error('title 应为字符串。')
  checkValues(input)

  // 复用组件的结构和引用校验。重号的隐式关系会产生相同的 SVG 键，需先消除歧义。
  const warnings: string[] = []
  for (const issue of validate(input, { locale: 'zh-CN' })) {
    if (issue.level === 'error' || issue.code.startsWith('duplicate-')) throw new Error(issue.message)
    if (!issue.code.startsWith('bad-')) warnings.push(issue.code === 'self-relation'
      ? '关系 ' + issue.id + ' 两端是同一个节点，请确认是否需要自环。'
      : issue.message)
  }
  const data = input as unknown as StrataData
  data.layers.forEach((layer, i) => {
    checkId(layer.id, `layers[${i}].id`)
    layer.name = display(layer.name, layer.id, `layers[${i}].name`)
  })
  data.nodes.forEach((node, i) => {
    const path = `nodes[${i}]`
    checkId(node.id, path + '.id')
    node.label = display(node.label, node.id, path + '.label')
    checkAttrs(node.attrs, path)
    for (const key of ['importance', 'weight'] as const) {
      const n = node[key]
      if (n !== undefined && !(typeof n === 'number' && n >= 0 && n <= 1)) {
        throw new Error(path + '.' + key + ' 应为 0 到 1 之间的数字。')
      }
    }
  })
  data.relations.forEach((edge, i) => {
    const path = `relations[${i}]`
    if (edge.id !== undefined) checkId(edge.id, path + '.id')
    if (edge.label !== undefined) display(edge.label, '', path + '.label')
    checkAttrs(edge.attrs, path)
    if (edge.weight !== undefined && !(typeof edge.weight === 'number' && edge.weight > 0)) {
      throw new Error(path + '.weight 应为正数。')
    }
    if (edge.primary !== undefined && typeof edge.primary !== 'boolean') throw new Error(path + '.primary 应为布尔值。')
  })
  data.groupings?.forEach((dim, i) => {
    const path = `groupings[${i}]`
    checkId(dim.id, path + '.id')
    if (dim.name !== undefined) display(dim.name, dim.id, path + '.name')
    const parents = new Map(dim.groups.map(group => [group.id, group.parent]))
    const checked = new Set<string>()
    dim.groups.forEach((group, j) => {
      const at = path + '.groups[' + j + ']'
      checkId(group.id, at + '.id')
      group.name = display(group.name, group.id, at + '.name')
      if (group.color !== undefined && !/^#[0-9a-f]{6}$/i.test(group.color)) throw new Error(at + '.color 应为 #rrggbb 颜色。')
      const chain = new Set<string>()
      for (let id: string | undefined = group.id; id !== undefined && !checked.has(id); id = parents.get(id)) {
        if (!parents.has(id)) throw new Error(at + ' 找不到父组 ' + id + '。')
        if (chain.has(id)) throw new Error(at + ' 的父组引用形成了循环。')
        chain.add(id)
      }
      for (const id of chain) checked.add(id)
    })
  })
  return { data, warnings }
}
