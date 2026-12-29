<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import { workspaceTokens } from 'dtjoy-graph/vue/workspace'
import type { LayoutProvider } from 'dtjoy-graph'
import { filterWorkspace, layoutStrata, type StrataData, type WorkspaceFilter } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'
import { useNarrow } from './sample'

const { host, narrow } = useNarrow()
const { isDark } = useData()
const data: StrataData = {
  version:2,
  layers:[{id:'web',name:'接入层'},{id:'api',name:'服务层'},{id:'db',name:'存储层'}],
  nodes:[
    {id:'shop',label:'商城前台',type:'页面',layer:'web'},
    {id:'order',label:'订单服务',type:'接口',layer:'api'},
    {id:'stock',label:'库存服务',type:'接口',layer:'api'},
    {id:'risk',label:'风控服务',type:'接口',layer:'api'},
    {id:'pay',label:'支付服务',type:'接口',layer:'api'},
    {id:'inventory',label:'库存表',type:'数据表',layer:'db'},
    {id:'audit',label:'风控记录',type:'数据表',layer:'db'},
    {id:'ledger',label:'交易流水',type:'数据表',layer:'db'},
    {id:'reconcile',label:'对账任务',type:'任务',layer:'api'},
  ],
  relations:[
    {source:'shop',target:'order',type:'请求'},
    {source:'order',target:'pay',type:'调用'},
    {source:'order',target:'stock',type:'调用'},
    {source:'stock',target:'inventory',type:'写入'},
    {source:'pay',target:'risk',type:'调用'},
    {source:'risk',target:'audit',type:'写入'},
    {source:'pay',target:'ledger',type:'写入'},
    {source:'ledger',target:'reconcile',type:'同步'},
  ],
}
const selected = ref(['pay'])
const filter = shallowRef<WorkspaceFilter | null>(null)
const shown = computed(() => filter.value ? filterWorkspace(data,filter.value).data : data)
const label = computed(() => shown.value.nodes.filter(n => selected.value.includes(n.id)).map(n => n.label).join('、'))
const points = computed(() => {
  const grid = narrow.value
    ? [[0,0],[0,1],[1,1],[1,2],[0,2],[1,0],[1,3],[0,3],[0,4]]
    : [[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[0,2],[1,2],[2,2]]
  return new Map(data.nodes.map(({id},i) => [id,{x:grid[i][0]*210,y:grid[i][1]*125}]))
})
// Keep each service above its table, even after a filter removes another branch.
const spatialLayout: LayoutProvider = (graph,defaults) => {
  const layout = layoutStrata(graph,defaults)
  const positions = new Map([
    ['shop',[-10,5]],['order',[-7,-11]],['stock',[13,-10]],
    ['risk',[-14,9]],['pay',[1,6]],['reconcile',[16,9]],
    ['audit',[-14,8]],['ledger',[1,5]],['inventory',[13,-11]],
  ])
  for (const [id,node] of layout.nodes) {
    const point = positions.get(id)
    if (point) { node.x = point[0]; node.z = point[1] }
  }
  return layout
}
const tokens = computed(() => workspaceTokens('default', !isDark.value, {
  layerColors:isDark.value ? ['#91beff','#50d6bc','#c6a5ff'] : ['#4266bd','#087b69','#8152ae'],
}))
function preset(upstream:boolean) {
  selected.value = ['pay']
  filter.value = upstream
    ? { roots:['pay'],direction:'incoming',maxHops:2 }
    : { roots:['pay'],direction:'outgoing',maxHops:2,relationTypes:['调用','写入'] }
}
</script>

<template>
  <section ref="host" class="vp-raw filter-demo" aria-label="订单履约筛选示例">
    <div class="bar">
      <strong>订单履约</strong>
      <button type="button" @click="preset(true)">支付上游</button>
      <button type="button" @click="preset(false)">下游写入</button>
    </div>
    <GraphCanvas v-model:filter="filter" filterable :data="data" :tokens="tokens" :positions="points" :spatial-layout="spatialLayout"
      :selected-ids="selected" @selection-change="selected = $event" :light="!isDark"
      :search="{from:'shop'}" hide-controls locale="zh-CN" :style="{height:narrow?'570px':'456px'}" />
    <div class="summary" role="status">
      <span v-if="label">已选 <b>{{ label }}</b></span>
      <span v-else>点击节点后可隔离它的邻居</span>
      <span>{{ filter ? '只读预览' : '全图' }} · {{ shown.nodes.length }} 个节点 · {{ shown.relations.length }} 条关系</span>
    </div>
  </section>
</template>

<style scoped>
.filter-demo { margin:20px 0; border:1px solid var(--vp-c-divider); border-radius:14px; overflow:hidden; font:500 14px/1.5 var(--vp-font-family-base) }
.bar,.summary { display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:12px 14px }
.bar { border-bottom:1px solid var(--vp-c-divider) }
.bar strong { margin-right:auto; font-size:15px }
.bar button { padding:5px 10px; font-size:13px; border-radius:7px; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); color:var(--vp-c-text-1) }
.bar button:hover { color:var(--vp-c-brand-1); border-color:currentColor }
.summary { justify-content:space-between; border-top:1px solid var(--vp-c-divider); font-size:13px; color:var(--vp-c-text-2) }
.summary b { color:var(--vp-c-brand-1) }
@media(max-width:510px) {
  .bar,.summary { padding:10px; gap:6px }
  .bar button { padding:6px }
  .summary { font-size:12px }
}
</style>
