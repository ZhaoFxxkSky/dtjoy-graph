import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { StrataData } from 'dtjoy-graph/headless'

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
