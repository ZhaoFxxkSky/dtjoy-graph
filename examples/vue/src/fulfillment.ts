import type { GraphEdit, NodeSpec, StrataData, WorkspacePosition } from '@dtjoy-graph/core/headless'

// The host owns the event stream. These deterministic samples are never sent to a server.
const services = [
  ['gateway','下单网关','app',0,0,48],
  ['order','订单服务','app',225,0,124],
  ['inventory','库存服务','app',225,-136,63],
  ['cache','库存缓存','db',450,-136,16],
  ['pay','支付服务','app',450,0,152],
  ['ledger','支付流水','db',675,0,39],
  ['queue','消息队列','queue',225,136,22],
  ['delivery','发货服务','app',450,136,86],
  ['refund','退款服务','app',675,136,72],
] as const
export const anchors = new Map<string,WorkspacePosition>(services.map(([id,,,x,y])=>[id,{x,y}]))
const phone = [[0,0],[0,105],[200,105],[200,0],[0,210],[0,315],[200,210],[200,315],[200,420]]
export const narrowAnchors = new Map<string,WorkspacePosition>(services.map(([id],i)=>[id,{x:phone[i][0],y:phone[i][1]}]))
export const title = (id:string)=>services.find(s=>s[0]===id)![1]
export function sample(id:string, tick:number) {
  const i = services.findIndex(row=>row[0]===id)
  const baseline = services[i][5]
  const delay = [78,125,109,83,57,22,0,0,0,0,0,0,0,0,0,38]
  return Math.round(baseline*(1+.16*Math.sin(tick*1.7+i*3)+.055*Math.cos(tick/2))) +
    (id==='pay' ? delay[(tick+16)%16] : 0)
}
const node = (id:string,tick:number):NodeSpec => {
  const [,label,layer] = services.find(s=>s[0]===id)!
  return {id,layer,label,attrs:{p95:sample(id,tick)}}
}
export const original: StrataData = {
  version:2,title:'订单履约链路',
  layers:[{id:'app',name:'业务服务'},{id:'db',name:'数据存储'},{id:'queue',name:'消息队列'}],
  nodes:services.slice(0,-1).map(([id])=>node(id,0)),
  relations:[
    ['gateway','order','下单'],['order','inventory','锁定'],['inventory','cache','查询'],
    ['order','pay','扣款'],['pay','ledger','写入'],['order','queue','发布'],
    ['queue','delivery','订阅'],['pay','delivery','通知'],
  ].map(([source,target,type])=>({source,target,type})),
}
export function refundEdits(tick:number):GraphEdit[] {
  return [{type:'addNode',node:node('refund',tick)},
    {type:'addRelation',relation:{source:'refund',target:'ledger',type:'冲销'}},
    {type:'addRelation',relation:{source:'delivery',target:'refund',type:'退货'}}]
}
export function readings(data:StrataData,tick:number):GraphEdit[] {
  return data.nodes.filter(n=>n.id==='pay' || n.id==='order' || n.id==='ledger')
    .map(({id})=>({type:'updateNode',id,changes:{attrs:{p95:sample(id,tick)}}}))
}
