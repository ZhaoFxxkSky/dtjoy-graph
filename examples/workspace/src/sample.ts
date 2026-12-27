import { createGraphWorkspace, type StrataData, type WorkspaceEdgeStyle, type WorkspacePosition } from 'dtjoy-graph/headless'

type Kind = 'app' | 'gateway' | 'service' | 'storage' | 'stream'
export interface Service {
  name: string
  kind: Kind
  owner: string
  ms: number
  rpm: number
  position: [number, number]
  phone: [number, number]
}

export const services: Record<string, Service> = {
  mobile:   { name:'移动商城', kind:'app',     owner:'移动应用', ms:32, rpm:3760, position:[0,0.5], phone:[0.5,0] },
  checkout: { name:'网页收银台', kind:'app',   owner:'交易前端', ms:26, rpm:1080, position:[0,1.5], phone:[1.5,0] },
  gateway:  { name:'接入网关', kind:'gateway', owner:'接入平台', ms:12, rpm:4840, position:[1,1], phone:[1,1] },
  auth:     { name:'身份认证', kind:'service', owner:'用户平台', ms:22, rpm:4702, position:[1,0], phone:[0,1] },
  cache:    { name:'会话缓存', kind:'storage', owner:'用户平台', ms:4, rpm:3160, position:[1,2], phone:[2,1] },
  payment:  { name:'支付服务', kind:'service', owner:'交易平台', ms:78, rpm:4230, position:[2,1], phone:[1,2] },
  risk:     { name:'风控引擎', kind:'service', owner:'风险策略', ms:35, rpm:4050, position:[2,0], phone:[0,2] },
  billing:  { name:'清结算', kind:'service', owner:'账务平台', ms:46, rpm:3360, position:[2,2], phone:[2,2] },
  policy:   { name:'规则库', kind:'storage', owner:'风险策略', ms:8, rpm:2160, position:[3,0], phone:[0,3] },
  ledger:   { name:'交易主库', kind:'storage', owner:'交易平台', ms:18, rpm:6220, position:[3,1], phone:[1,3] },
  events:   { name:'事件总线', kind:'stream', owner:'消息平台', ms:9, rpm:3185, position:[3,2], phone:[2,3] },
}
export const kinds: Record<Kind, string> = {
  app:'应用', gateway:'网关', service:'服务', storage:'数据存储', stream:'消息队列',
}

const links = [
  ['mobile', 'gateway', '请求'], ['checkout', 'gateway', '请求'], ['gateway', 'auth', '验签'],
  ['gateway', 'cache', '读取'], ['gateway', 'payment', '调用'], ['payment', 'risk', '校验'],
  ['payment', 'ledger', '写入'], ['payment', 'billing', '调用'], ['risk', 'policy', '读取'],
  ['billing', 'events', '发布'],
]
export const graph: StrataData = {
  title:'支付链路拓扑', version:2,
  layers: Object.entries(kinds).map(([id, name]) => ({ id, name })),
  nodes: Object.entries(services).map(([id, s]) => ({
    id, label:s.name, layer:s.kind, type:s.kind,
    attrs:{ owner:s.owner, requestsPerMinute:s.rpm, p95:s.ms },
  })),
  relations: links.map(([source,target,type]) => ({ id:source + '-' + target, source,target,type })),
}

export function initialPositions(phone: boolean) {
  const positions = new Map<string, WorkspacePosition>()
  for (const [id, item] of Object.entries(services)) {
    const [x,y] = phone ? item.phone : item.position
    positions.set(id, { x:x * (phone ? 141 : 236), y:y * (phone ? 119 : 152) })
  }
  return positions
}

export const start = createGraphWorkspace(graph, {
  edgeStyles: new Map<string, WorkspaceEdgeStyle>(graph.relations.map(edge => [
    edge.id!, { width:1.8, flow:edge.source === 'payment' ? 'fast' : 'normal', color:'#219884' },
  ])),
})

// Both the local demo and the loopback HTTP example start with this same document.
export const shared = createGraphWorkspace(graph, {
  routing:'orthogonal',
  edgeStyles: new Map(start.edgeStyles?.map(({id,...style})=>[id,style])),
  nodeStyles: new Map(Object.entries(services).map(([id,s])=>[id,{
    icon: s.kind==='storage' ? 'database' : s.kind==='gateway' || s.kind==='stream' ? 'cloud' : s.kind,
    template:'detail',
    color: {app:'#477ada',gateway:'#8b65df',service:'#009483',storage:'#4d7bab',stream:'#de951f'}[s.kind],
  }])),
})

// Sample values only. Selection and the incident scenario never change the stored graph.
export function historyOf(id: string, incident: boolean): number[] {
  const s = services[id]
  const base = s.ms
  const slots = [0.86,0.84,0.92,0.9,0.98,0.81,0.89,0.96,0.9,0.97,0.79,0.93,0.88,0.93,1]
  if (incident && id === 'payment') slots.splice(10, 5, 1.45, 2.95, 3.22, 4.14, 3.87)
  return slots.map((v,i) => Math.round(base * v + (i < 14 ? Math.sin(i*3.5+base) * base * 0.065 : 0)))
}
