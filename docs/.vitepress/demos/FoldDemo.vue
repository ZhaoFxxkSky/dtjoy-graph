<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { foldWorkspace, type StrataData, type WorkspacePosition } from 'dtjoy-graph/headless'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/vue/graph'
import { workspaceTokens, type WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { useNarrow } from './sample'

const { isDark } = useData()
const { host, narrow } = useNarrow()
const canvas = shallowRef<WorkspaceCanvasHandle>()
const data: StrataData = {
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
const mode = ref<GraphMode>('2d')
const collapsed = ref<string[]>([])
const projection = computed(() => foldWorkspace(data, collapsed.value))
const projectionLabel = computed(() => {
  const from = projection.value.data.relations.find(r => r.id === 'revert')!.source
  return data.nodes.find(n => n.id === from)!.label
})
const edits = shallowRef(new Map<string, WorkspacePosition>())
const points = computed(() => new Map(data.nodes.map(({id},i) => {
  const row = Math.floor(i/3), column = i%3
  const p = narrow.value ? { x:row*205, y:column*127 } : { x:column*206, y:row*144 }
  return [id, edits.value.get(id) ?? p]
})))
const tokens = computed(() => workspaceTokens('default', !isDark.value, {
  layerColors:isDark.value ? ['#91beff','#50d6bc','#c6a5ff'] : ['#4266bd','#087b69','#8152ae'],
}))
function reset() {
  collapsed.value = []
  edits.value = new Map()
  canvas.value?.fit()
}
</script>

<template>
  <section ref="host" class="vp-raw fold-demo" aria-label="支付子图折叠示例">
    <div class="bar">
      <strong>支付链路</strong>
      <button type="button" :disabled="collapsed.length === 2" @click="collapsed = ['pay','settle']">全部收起</button>
      <button type="button" :disabled="!collapsed.length" @click="collapsed = []">全部展开</button>
      <button type="button" :disabled="mode==='3d'" @click="reset">重置</button>
    </div>
    <GraphCanvas ref="canvas" v-model:mode="mode" v-model:collapsed-ids="collapsed"
      :data="data" :tokens="tokens" :positions="points" :read-only="false" :light="!isDark"
      hide-controls locale="zh-CN" snap :style="{height:narrow?'416px':'352px'}"
      @positions="edits = $event ?? new Map()" />
    <div class="summary" role="status">
      <span>可见 <b>{{ projection.data.nodes.length }} / {{ data.nodes.length }}</b> 个节点</span>
      <span>冲正路径 <b>{{ projectionLabel }} → 交易流水</b></span>
    </div>
  </section>
</template>

<style scoped>
.fold-demo { border:1px solid var(--vp-c-divider); border-radius:14px; overflow:hidden; margin:22px 0; font:500 14px/1.5 var(--vp-font-family-base) }
.bar,.summary { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:12px 16px }
.bar { border-bottom:1px solid var(--vp-c-divider) }
.bar strong { margin-right:auto; font-size:15px }
.bar button { padding:5px 10px; font-size:13px; border-radius:7px; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); color:var(--vp-c-text-1) }
.bar button:disabled { opacity:.5; cursor:default }
.bar button:enabled:hover { color:var(--vp-c-brand-1); border-color:currentColor }
.summary { border-top:1px solid var(--vp-c-divider); justify-content:space-between; font-size:13px; color:var(--vp-c-text-2) }
.summary b { font-weight:600; color:var(--vp-c-brand-1); margin-left:3px }
@media(max-width:510px) {
  .bar,.summary { padding:10px; gap:6px }
  .bar button { padding:6px }
  .bar strong { font-size:13px }
}
</style>
