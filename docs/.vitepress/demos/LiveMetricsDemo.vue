<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/vue/graph'
import type { LayoutProvider } from 'dtjoy-graph'
import { createWorkspaceMetricStore, layoutStrata, type StrataData, type WorkspacePosition } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'
import { orders, useNarrow } from './sample'

const { host, narrow } = useNarrow()
const { isDark } = useData()
const mode = ref<GraphMode>('2d')
const selected = ref(['pay'])
const moved = shallowRef<Map<string, WorkspacePosition>>()
const data: StrataData = {
  version:2, layers:orders.layers,
  nodes:[
    {id:'gateway',layer:'api',label:'交易网关'},
    {id:'pay',layer:'service',label:'支付服务'},
    {id:'ledger',layer:'table',label:'交易流水'},
  ],
  relations:[
    {source:'gateway',target:'pay',label:'扣款'},
    {source:'pay',target:'ledger',label:'入账'},
  ],
}
const positions = computed(() => moved.value ?? (narrow.value
  ? new Map([['gateway',{x:0,y:-142}],['pay',{x:0,y:0}],['ledger',{x:0,y:142}]])
  : new Map([['gateway',{x:-196,y:54}],['pay',{x:0,y:-64}],['ledger',{x:196,y:54}]])))
// Separate the three labels in the initial camera projection, including on narrow screens.
const spatialLayout: LayoutProvider = (graph,defaults) => {
  const layout = layoutStrata(graph,defaults)
  const points = new Map([['gateway',[-12,9]],['pay',[0,0]],['ledger',[12,-5]]])
  for (const [id,node] of layout.nodes) {
    const point = points.get(id)
    if (point) { node.x = point[0]; node.z = point[1] }
  }
  return layout
}
const metrics = createWorkspaceMetricStore(data)
const running = ref(false)
const fault = ref(false)
const notice = ref('')
const trend = ref([78,85,72,68,93,112,108,94,82,78,104,120,82,76,85,94,112,87,96])
const latest = computed(() => trend.value.at(-1)!)
const points = computed(() => trend.value.map((value,i) => [i * 12,46 - value / 12].join(',')).join(' '))
const wave = [0,8,-5,14,22,9,5,-12,7,-6]
let seq = 0
let timer: number | undefined

function publish() {
  const n = seq++ % wave.length
  const pay = fault.value ? 420 + 3 * wave[n] : 88 + 2 * wave[n]
  metrics.apply([
    {id:'gateway',seq,label:'P95',value:30 + wave[(n+3) % wave.length] + ' ms',tone:'success'},
    {id:'pay',seq,label:'P95',value:pay + ' ms',tone:pay > 300 ? 'danger' : 'success'},
    {id:'ledger',seq,label:'P95',value:18 + wave[(n+6) % wave.length] + ' ms',tone:'success'},
  ])
  trend.value = [...trend.value.slice(-19),pay]
}
function simulate() {
  fault.value = !fault.value
  notice.value = ''
  publish()
}
function sendLate() {
  const previous = metrics.getSnapshot()
  const result = metrics.apply([{id:'pay',seq:seq - 1,label:'P95',value:'999 ms',tone:'danger'}])
  notice.value = result === previous ? '旧消息已忽略 · 999 ms' : '已接收旧消息'
}
function toggle() {
  running.value = !running.value
  if (running.value) timer = window.setInterval(publish,2000)
  else window.clearInterval(timer)
}
publish()
onMounted(() => { if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) toggle() })
onBeforeUnmount(() => window.clearInterval(timer))
</script>

<template>
  <section ref="host" class="vp-raw live-metrics-demo" aria-label="交易链路实时监控">
    <div class="bar">
      <strong>交易链路</strong>
      <button type="button" @click="toggle">{{ running ? '暂停更新' : '继续更新' }}</button>
      <button type="button" @click="sendLate">发送旧消息</button>
      <button type="button" class="simulate" @click="simulate">{{ fault ? '恢复正常' : '模拟异常' }}</button>
    </div>
    <GraphCanvas v-model:mode="mode" :data="data" :metrics="metrics" :positions="positions"
      :selected-ids="selected" :light="!isDark" :read-only="false" locale="zh-CN"
      :spatial-layout="spatialLayout" :style="{height:narrow ? '484px' : '360px'}"
      @positions="moved = $event ?? undefined" @selection-change="selected = $event" @edge="selected = []" />
    <div class="summary" :class="{fault}">
      <div class="stat">
        <span>支付服务 · P95</span>
        <strong>{{ latest }} ms</strong>
      </div>
      <svg viewBox="-2 0 232 50" role="img" aria-label="支付服务最近 20 次采样，虚线为 300 毫秒告警线">
        <path d="M0 21H228" stroke="var(--vp-c-danger-1)" stroke-dasharray="4 4" opacity=".55"/>
        <path :d="'M0 49 L' + points + ' L228 49 Z'" fill="currentColor" opacity=".09" />
        <polyline :points="points" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
        <circle cx="228" :cy="46 - latest / 12" r="3" fill="currentColor"/>
      </svg>
      <div class="status">
        <span>{{ running ? '模拟数据 · 每 2 秒更新' : '模拟数据 · 已暂停' }}</span>
        <span role="status">{{ notice || (fault ? '已超出 300 ms 告警线' : '告警线 300 ms') }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped src="./edit-demo.css"></style>
<style scoped>
.live-metrics-demo { container-type:inline-size }
.bar .simulate { color:var(--vp-c-brand-1); background:var(--vp-c-brand-soft); border-color:transparent }
.summary { --line:var(--vp-c-brand-1); padding:14px 16px; gap:12px }
.summary.fault { --line:var(--vp-c-danger-1) }
.stat,.status { display:grid; gap:2px; font-size:12px }
.stat strong { color:var(--line); font-size:21px; line-height:1.3; font-variant-numeric:tabular-nums }
.status { text-align:right }
.status span:last-child { color:var(--vp-c-text-1) }
.summary svg { width:42%; max-width:232px; color:var(--line); overflow:visible }
@container (max-width:509px) {
  .live-metrics-demo :deep(.ec-surface .ec-canvas) { top:44px; height:calc(100% - 96px) }
  .bar { padding:10px 8px; gap:4px }
  .bar strong { display:none }
  .bar button { flex:1 0 auto; padding:6px 3px; font-size:12px }
  .summary { gap:8px; padding:12px }
  .summary svg { width:52% }
  .status { width:100%; display:flex; flex-wrap:wrap; justify-content:space-between }
}
</style>
