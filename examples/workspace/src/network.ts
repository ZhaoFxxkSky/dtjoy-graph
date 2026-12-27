import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'

export const domains = ['交易','会员','供应链','物流','获客','风控','订单','支付','清算','财务','售后','商品','库存','仓配','客服','渠道','商家','门店','推荐','营销']
export const layers = [
  { id:'service', name:'业务服务' },
  { id:'gateway', name:'接入网关' },
  { id:'storage', name:'数据存储' },
  { id:'event', name:'消息队列' },
]
export const colors = ['#0c9983','#447add','#9560c8','#d78233']
const roles = ['服务','网关','数据表','队列']
const types = ['调用','请求','读写','订阅']
export const sizes = [500,2000,10000] as const
export type Size = typeof sizes[number]

export const keyOf = (i: number) => 'svc-' + String(i+1).padStart(5, '0')

// A fixed seed makes the three fixtures, performance checks and screenshots reproducible.
// Each service has three unique outgoing neighbors. Most requests stay in a domain.
export function network(size: Size) {
  const data: StrataData = { version:2, title:'服务依赖全景', nodes:[], layers, relations:[] }
  const positions = new Map<string,WorkspacePosition>()
  const count = size / domains.length
  const unit = Math.sqrt(count / 500)
  let seed = 719
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  for (const [group,domain] of domains.entries()) {
    const col = group % 5, row = Math.floor(group / 5)
    const x = ((col-2) * 15400 + (row%2 ? 2900 : -2400) + (random()-.5)*3300) * unit
    const y = ((row-1.5) * 11900 + (random()-.5)*1800 + Math.sin(col*2)*1200) * unit
    const width = 5700 + random()*1350
    const height = 4350 + random()*850
    const phase = random()*Math.PI*2
    const start = group * count
    const rings: number[][] = [[0]]
    let used = 1
    while (used < count) {
      let n = Math.min(9*rings.length, count-used)
      if (count-used-n < 5) n = count-used
      rings.push(Array.from({length:n}, (_,j) => used+j))
      used += n
    }
    for (const [level,ring] of rings.entries()) {
      for (const [j,k] of ring.entries()) {
        const id = keyOf(start+k)
        const angle = phase + (j + 0.36*level + 0.42*random()) / ring.length * Math.PI*2
        const radius = !k ? 0 : (level + (random()-.5)*.46) / (rings.length-1) * unit
        const r = radius * (1 + .085*Math.sin(3*angle+phase) + .048*Math.sin(7*angle))
        positions.set(id,{x:x+width*r*Math.cos(angle),y:y+height*r*Math.sin(angle)})
        const type = !k ? 1 : random() < .57 ? group%4 : Math.floor(random()*4)
        data.nodes.push({ id, layer:layers[type].id, label:domain + roles[type] + (k ? ' '+k : ''),
          type:layers[type].id, attrs:{domain} })
        const targets = new Set<number>()
        if (!level) {
          const beside = col===4 ? group-1 : group+1
          const below = row===3 ? group-5 : group+5
          const third = col===0 || col===4 ? (row===0 || row===3 ? beside + below - group : group-5) : group-1
          for (const g of [beside,below,third]) targets.add(g * count)
        } else {
          const inner = rings[level-1]
          const p = Math.round((j + .36*level) * inner.length / ring.length - .36*(level-1))
          targets.add(start + inner[(p+inner.length)%inner.length])
          targets.add(start + ring[(j+1)%ring.length])
          targets.add(start + (level===1 ? ring[(j+2)%ring.length] : inner[(p+1+inner.length)%inner.length]))
        }
        for (const target of targets) {
          data.relations.push({source:id,target:keyOf(target),type:types[type]})
        }
      }
    }
  }
  return { data,positions }
}
