import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'

// 按画布实际宽度切换排布，侧栏展开时也能适配。
export function useNarrow() {
  const host = ref<HTMLElement>()
  const narrow = ref(false)
  let observer: ResizeObserver | undefined
  onMounted(() => {
    const measure = () => { narrow.value = host.value!.clientWidth < 510 }
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(host.value!)
    }
  })
  onBeforeUnmount(() => observer?.disconnect())
  return { host, narrow }
}

export const paymentGraph: StrataData = {
  version:2,
  layers:[{id:'app',name:'接入层'},{id:'api',name:'支付域'},{id:'db',name:'存储层'}],
  nodes:[
    {id:'checkout',layer:'app',label:'收银台'},
    {id:'pay',layer:'api',label:'支付服务'},
    {id:'ledger',layer:'db',label:'交易流水'},
    {id:'risk',layer:'api',parent:'pay',label:'风险校验'},
    {id:'settle',layer:'api',parent:'pay',label:'清结算'},
    {id:'refund',layer:'api',parent:'settle',label:'退款处理'},
  ],
  relations:[
    {source:'checkout',target:'pay',type:'请求'},
    {source:'pay',target:'risk',type:'校验'},
    {source:'pay',target:'settle',type:'清算'},
    {source:'settle',target:'refund',type:'退款'},
    {id:'write',source:'settle',target:'ledger',type:'入账'},
    {id:'revert',source:'refund',target:'ledger',type:'冲正'},
  ],
}

export const orders: StrataData = {
  version: 2,
  layers: [
    { id: 'api', name: '接入层' },
    { id: 'service', name: '业务层' },
    { id: 'table', name: '存储层' },
  ],
  nodes: [
    { id: 'gateway', layer: 'api', label: '交易网关' },
    { id: 'pay', layer: 'service', label: '支付服务' },
    { id: 'stock', layer: 'service', label: '库存服务' },
    { id: 'payments', layer: 'table', label: '支付流水' },
    { id: 'inventory', layer: 'table', label: '库存表' },
  ],
  relations: [
    { source: 'gateway', target: 'pay', type: '支付' },
    { source: 'gateway', target: 'stock', type: '预占' },
    { source: 'pay', target: 'stock', type: '确认' },
    { source: 'pay', target: 'payments', type: '写入' },
    { source: 'stock', target: 'inventory', type: '更新' },
  ],
}

export function orderPositions(narrow: boolean) {
  const points = narrow
    ? [[102, 0], [0, 133], [204, 133], [0, 266], [204, 266]]
    : [[0, 75], [220, 0], [220, 150], [440, 0], [440, 150]]
  return new Map(orders.nodes.map(({ id }, i) => [id, { x: points[i][0], y: points[i][1] }]))
}

// 每个业务域包含一个中心和四圈子节点，无需网络或随机数。
export function serviceNetwork(narrow: boolean) {
  const data: StrataData = { version: 2, layers: [], nodes: [], relations: [] }
  const positions = new Map<string, WorkspacePosition>()
  const domains = ['订单', '支付', '账户', '库存', '配送', '售后']
  // 窄屏只交换行列，保留业务域之间的调用关系。
  const columns = 3
  for (const [i, name] of domains.entries()) {
    const layer = 'd' + i
    const column = i % columns
    const row = Math.floor(i / columns)
    const cx = (narrow ? row : column) * 2420
    const cy = (narrow ? column : row) * 2160
    data.layers.push({ id: layer, name })
    let previous: string[] = []
    let number = 0
    for (let ring = 0; ring <= 4; ring++) {
      const count = ring * 7 || 1
      const current: string[] = []
      for (let j = 0; j < count; j++) {
        const id = layer + '-' + number
        const label = ring ? name + '服务 ' + number : name + '中心'
        const angle = j / count * 2 * Math.PI + i * 0.63
        const radius = 212 * ring * (1 + 0.09 * Math.sin(angle * 3 + i))
        positions.set(id, { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius })
        data.nodes.push({ id, label, layer })
        current.push(id)
        if (ring) {
          const parent = previous[Math.round(j * previous.length / count) % previous.length]
          data.relations.push({ source: parent, target: id, type: '调用' })
        }
        number++
      }
      if (ring) current.forEach((source, k) => {
        data.relations.push({ source, target: current[(k + 1) % count], type: '同步' })
      })
      previous = current
    }
    if (i % columns) data.relations.push({ source: 'd' + (i - 1) + '-0', target: layer + '-0' })
    if (i >= columns) data.relations.push({ source: 'd' + (i - columns) + '-0', target: layer + '-0' })
  }
  return { data, positions }
}
