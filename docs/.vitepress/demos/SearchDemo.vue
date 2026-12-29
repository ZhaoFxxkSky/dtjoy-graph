<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useData } from 'vitepress'
import type { StrataData, WorkspaceLocation } from 'dtjoy-graph/headless'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/vue/graph'
import { workspaceTokens, type WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { paymentGraph, useNarrow } from './sample'

const { isDark } = useData()
const { host, narrow } = useNarrow()
const data: StrataData = {
  ...paymentGraph,
  nodes:[
    ...paymentGraph.nodes,
    {id:'notify',layer:'api',parent:'pay',label:'消息中心'},
    {id:'sms',layer:'api',parent:'notify',label:'短信通知'},
  ],
  relations:[
    ...paymentGraph.relations,
    {source:'pay',target:'notify',type:'通知'},
    {source:'notify',target:'sms',type:'发送'},
  ],
}
const mode = ref<GraphMode>('2d')
const canvas = shallowRef<WorkspaceCanvasHandle>()
const collapsed = ref(['settle','notify'])
const result = shallowRef<WorkspaceLocation | null>(null)
const revision = ref(0)
const names = new Map(data.nodes.map(n => [n.id,n.label]))
const points = computed(() => {
  const grid = narrow.value
    ? [[0,0],[0,1],[1,2],[1,0],[0,2],[0,3],[1,1],[1.85,1]]
    : [[0,1],[1,1],[2,1],[0,0],[1,2],[2,2],[1,0],[2,0]]
  return new Map(data.nodes.map(({id},i) => [id, {x:grid[i][0]*208, y:grid[i][1]*132}]))
})
const tokens = computed(() => workspaceTokens('default', !isDark.value, {
  layerColors:isDark.value ? ['#91beff','#50d6bc','#c6a5ff'] : ['#4266bd','#087b69','#8152ae'],
}))
function reset() {
  mode.value = '2d'
  collapsed.value = ['settle','notify']
  result.value = null
  revision.value++
}
</script>

<template>
  <section ref="host" class="vp-raw search-demo" aria-label="支付链路搜索示例">
    <div class="bar">
      <strong>支付链路</strong>
      <button type="button" :disabled="mode==='3d'" @click="canvas?.fit()">查看全图</button>
      <button type="button" @click="reset">重置</button>
    </div>
    <GraphCanvas :key="revision" ref="canvas" v-model:mode="mode" v-model:collapsed-ids="collapsed"
      :data="data" :tokens="tokens" :positions="points" :light="!isDark" :search="{ from:'checkout' }"
      hide-controls locale="zh-CN" :style="{height:narrow?'464px':'410px'}" @locate="result = $event" />
    <div class="summary" role="status">
      <template v-if="result">
        <strong>{{ result.path ? '调用路径' : '目标节点' }}</strong>
        <span>{{ result.path?.nodes.map(id => names.get(id)).join(' → ') ?? names.get(result.id) }}</span>
        <span v-if="result.expandedIds.length">已展开 {{ result.expandedIds.map(id => names.get(id)).join('、') }}</span>
      </template>
      <span v-else>试搜 <b>退处</b> 或 <b>rfnd</b> 定位退款处理，也可以搜 <b>短信</b>。</span>
    </div>
  </section>
</template>

<style scoped>
.search-demo { margin:20px 0; border:1px solid var(--vp-c-divider); border-radius:14px; overflow:hidden; font:500 14px/1.5 var(--vp-font-family-base) }
.bar,.summary { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:12px 16px }
.bar { border-bottom:1px solid var(--vp-c-divider) }
.bar strong { margin-right:auto; font-size:15px }
.bar button { padding:5px 10px; font-size:13px; border-radius:7px; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); color:var(--vp-c-text-1) }
.bar button:disabled { opacity:.5; cursor:default }
.bar button:enabled:hover { color:var(--vp-c-brand-1); border-color:currentColor }
.summary { border-top:1px solid var(--vp-c-divider); font-size:13px; color:var(--vp-c-text-2) }
.summary strong,.summary b { color:var(--vp-c-brand-1) }
.summary span + span { margin-left:auto; font-size:12px }
@media(max-width:510px) {
  .bar,.summary { padding:10px; gap:6px }
  .bar button { padding:6px }
  .summary span + span { margin-left:0 }
}
</style>
