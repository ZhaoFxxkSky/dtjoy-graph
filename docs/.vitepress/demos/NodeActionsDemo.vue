<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/vue/graph'
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'
import { orders, useNarrow } from './sample'

const { host, narrow } = useNarrow()
const { isDark } = useData()
const mode = ref<GraphMode>('2d')
const selected = ref(['pay'])
const details = ref(false)
const acknowledged = ref(false)
const moved = shallowRef<Map<string, WorkspacePosition>>()
const series = [
  { id:'gateway', layer:'api', name:'交易网关', values:[23,30,24,31,25,24,28,26,27,22], requests:1864 },
  { id:'pay', layer:'service', name:'支付服务', values:[72,91,108,85,152,210,180,265,318,286], requests:925 },
  { id:'stock', layer:'service', name:'库存服务', values:[54,67,52,46,53,62,59,46,52,48], requests:614 },
  { id:'ledger', layer:'table', name:'交易流水', values:[14,13,18,14,10,14,13,12,17,12], requests:925 },
]
const metrics = new Map(series.map(row => [row.id,row]))
const data: StrataData = {
  version:2, layers:orders.layers,
  nodes:series.map(({id,layer,name}) => ({id,layer,label:name})),
  relations:[
    {source:'gateway',target:'pay',label:'扣款'}, {source:'gateway',target:'stock',label:'预留'},
    {source:'pay',target:'ledger',label:'入账'}, {source:'stock',target:'ledger',label:'核对'},
  ],
}
const positions = computed(() => moved.value ?? (narrow.value
  ? new Map([['gateway',{x:0,y:-226}],['pay',{x:-91,y:0}],['stock',{x:91,y:0}],['ledger',{x:0,y:186}]])
  : new Map([['gateway',{x:-214,y:0}],['pay',{x:0,y:-104}],['stock',{x:0,y:104}],['ledger',{x:214,y:0}]])))
const current = computed(() => selected.value.length === 1 ? metrics.get(selected.value[0]) : undefined)
function tone(id: string) {
  if (id === 'pay') return acknowledged.value ? '#b56a06' : '#d9424d'
  return isDark.value ? '#63d9ba' : '#087b69'
}
const styles = computed(() => new Map(series.map(row => [row.id,{color:tone(row.id)}])))
function latency(id: string) {
  return metrics.get(id)!.values.at(-1)!
}
function trend(id: string, width: number, height: number) {
  const values = metrics.get(id)!.values
  const max = Math.max(...values)
  return values.map((v,i) => [i * width / (values.length-1),height * (1-v/max)].join(',')).join(' ')
}
function select(ids: string[]) {
  selected.value = ids
  details.value = false
}
function reset() {
  select(['pay'])
  moved.value = undefined
  acknowledged.value = false
}
</script>

<template>
  <section ref="host" class="vp-raw node-actions-demo" aria-label="服务监控节点示例">
    <div class="bar">
      <strong>交易链路</strong>
      <span>模拟数据 · 最近 10 分钟</span>
      <button type="button" :disabled="mode !== '2d'" @click="reset">重置示例</button>
    </div>
    <GraphCanvas v-model:mode="mode" :data="data" :positions="positions" :selected-ids="selected"
      :node-styles="styles" :light="!isDark" :read-only="false" locale="zh-CN"
      :style="{height:narrow ? '540px' : '424px'}"
      @positions="moved = $event ?? undefined" @selection-change="select" @edge="select([])">
      <template #node="{ node, name, color }">
        <text x="-59" y="-5" font-size="14" font-weight="650" fill="var(--ec-ink)">{{ name }}</text>
        <text x="-59" y="16" font-size="12" fill="var(--ec-muted)">{{ latency(node.id) }} ms</text>
        <polyline transform="translate(8 -11)" :points="trend(node.id,50,25)" fill="none"
          :stroke="color" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" />
      </template>
      <template #badge="{ node, color }">
        <circle :r="node.id === 'pay' ? 10 : 5" :fill="color" stroke="var(--ec-card)" stroke-width="2" />
        <text v-if="node.id === 'pay'" y="4" font-size="13" font-weight="700" fill="white" text-anchor="middle">
          {{ acknowledged ? '✓' : '!' }}
        </text>
      </template>
      <template #node-actions="{ node, readOnly }">
        <button type="button" :aria-expanded="details" @click="details = !details">
          {{ details ? '收起指标' : '查看指标' }}
        </button>
        <button v-if="node.id === 'pay'" class="confirm" type="button" :disabled="readOnly"
          @click="acknowledged = !acknowledged">{{ acknowledged ? '撤销确认' : '确认告警' }}</button>
      </template>
    </GraphCanvas>
    <div class="summary" role="status">
      <span v-if="current"><b>{{ current.name }}</b> · P95 {{ latency(current.id) }} ms</span>
      <span v-else>单选节点可查看指标</span>
      <span :class="{ warning:!acknowledged }">{{ acknowledged ? '告警已确认 · 延迟仍偏高' : '1 条延迟告警待确认' }}</span>
    </div>
    <div v-if="details && current" class="metrics">
      <svg viewBox="0 0 242 52" role="img" :aria-label="current.name + ' 最近 10 分钟延迟趋势'">
        <path d="M1 48H241 M1 25H241 M1 2H241" stroke="var(--vp-c-divider)" />
        <polyline transform="translate(2 3)" :points="trend(current.id,238,44)" fill="none"
          :stroke="tone(current.id)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <div>
        <div>每秒请求 {{ current.requests }} 次</div>
        <div>P95 峰值 {{ Math.max(...current.values) }} ms</div>
      </div>
    </div>
  </section>
</template>

<style scoped src="./edit-demo.css"></style>
<style scoped>
.bar span { color:var(--vp-c-text-2); font-size:12px; margin-right:6px }
.confirm { color:white; background:#087864 }
.node-actions-demo .confirm:enabled:hover { color:white; background:#075b4d }
.warning { color:var(--vp-c-danger-1) }
.metrics { display:flex; align-items:center; gap:18px; justify-content:space-between; padding:0 16px 16px; font-size:13px; line-height:1.8 }
.metrics svg { width:54%; min-width:80px }
@container (max-width:509px) {
  .node-actions-demo :deep(.ec-surface .ec-canvas) { top:44px; height:calc(100% - 96px) }
}
</style>
