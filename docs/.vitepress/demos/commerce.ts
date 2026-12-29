import type { LayoutProvider } from 'dtjoy-graph'
import { layoutStrata, type StrataData } from 'dtjoy-graph/headless'

// Both case studies use the same service ids and the same direction of dependency.
export const commerce: StrataData = {
  version: 2,
  layers: [
    { id:'app', name:'业务入口' }, { id:'api', name:'交易服务' }, { id:'db', name:'数据存储' },
  ],
  nodes: [
    { id:'shop', layer:'app', label:'商城前台' },
    { id:'admin', layer:'app', label:'商家后台' },
    { id:'orders', layer:'api', type:'service', label:'订单服务', attrs:{ owner:'交易组', timeout:1, retries:0 } },
    { id:'stock', layer:'api', type:'service', label:'库存服务' },
    { id:'price', layer:'api', type:'service', label:'计价服务' },
    { id:'items', layer:'db', label:'库存表' },
    { id:'rates', layer:'db', label:'价格表' },
  ],
  relations: [
    { id:'checkout', source:'shop', target:'orders', type:'call' },
    { id:'manage', source:'admin', target:'orders', type:'call' },
    { id:'reserve', source:'orders', target:'stock', type:'call' },
    { id:'quote', source:'orders', target:'price', type:'call' },
    { id:'inventory', source:'stock', target:'items', type:'read' },
    { id:'rates-query', source:'price', target:'rates', type:'read' },
  ],
}

export function positions(vertical: boolean) {
  const coords = [[0,-1],[0,1],[1,0],[2,-1],[2,1],[3,-1],[3,1]]
  return new Map(commerce.nodes.map(({ id }, i) => {
    const [column, row] = coords[i]
    return [id, vertical ? { x:row * 93, y:column * 99 } : { x:column * 211, y:row * 89 }]
  }))
}

// Fixed positions keep the rows aligned when a filter hides one or both database edges.
export const serviceLayout: LayoutProvider = (data, defaults) => {
  const layout = layoutStrata(data, defaults)
  const points = new Map([
    ['shop',[-15,6]], ['admin',[15,6]], ['orders',[0,-3]],
    ['stock',[-14,9]], ['price',[14,9]], ['items',[-14,3]], ['rates',[14,3]],
  ])
  for (const [id, node] of layout.nodes) {
    const point = points.get(id)
    if (point) { node.x = point[0]; node.z = point[1] }
  }
  return layout
}
