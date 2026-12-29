<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { GraphCanvas, type GraphCanvasHandle, type GraphMode } from 'dtjoy-graph/vue/graph'
import { filterWorkspace, foldWorkspace, type WorkspaceFilter } from 'dtjoy-graph/headless'
import { workspaceTokens } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { paymentGraph as data, useNarrow } from './sample'

const { isDark } = useData()
const { host, narrow } = useNarrow()
const canvas = shallowRef<GraphCanvasHandle>()
const mode = ref<GraphMode>('2d')
const collapsed = ref<string[]>([])
const selected = ref(['pay'])
const edge = ref<string>()
const filter = shallowRef<WorkspaceFilter | null>(null)
const visible = computed(() => filter.value
  ? filterWorkspace(data, filter.value).data : foldWorkspace(data, collapsed.value).data)
const label = computed(() => edge.value
  ? data.relations.find(r => r.id === edge.value)?.type
  : data.nodes.filter(n => selected.value.includes(n.id)).map(n => n.label).join('、'))
const tokens = computed(() => workspaceTokens('default', !isDark.value, {
  layerColors: isDark.value ? ['#91beff','#50d6bc','#c6a5ff'] : ['#4266bd','#087b69','#8152ae'],
}))
const points = computed(() => {
  const grid = narrow.value ? [[0,0],[0,1],[0.5,3],[1,1],[0,2],[1,2]] : [[0,0],[1,0],[1.5,2],[2,0],[1,1],[2,1]]
  return new Map(data.nodes.map(({id}, i) => [id, {x: grid[i][0] * 216, y: grid[i][1] * 125}]))
})
function select(ids: string[], edgeId?: string) {
  selected.value = ids
  edge.value = edgeId
}
function preset(refund: boolean) {
  void canvas.value?.restoreView({
    kind: 'dtjoy-graph/view', version: 1, mode: mode.value,
    selectedIds: [refund ? 'refund' : 'pay'], edgeId: null,
    collapsedIds: refund ? [] : ['pay'],
    filter: refund ? { roots: ['refund'], direction: 'both', maxHops: 1 } : null,
    camera2d: null, camera3d: null,
  })
}
</script>

<template>
  <section ref="host" class="vp-raw bookmark-demo" aria-label="支付视图收藏示例">
    <div class="bar">
      <strong>交易追踪</strong>
      <button type="button" @click="preset(false)">支付概览</button>
      <button type="button" @click="preset(true)">退款链路</button>
    </div>
    <GraphCanvas ref="canvas" v-model:mode="mode" v-model:filter="filter" v-model:collapsed-ids="collapsed"
      bookmarks filterable search :data="data" :tokens="tokens" :positions="points" :light="!isDark"
      :selected-ids="selected" :edge-id="edge" @selection-change="select" @edge="select([], $event)"
      locale="zh-CN" :style="{height: narrow ? '536px' : '448px'}" />
    <div class="summary" role="status">
      <span>已选 <b>{{ label || '无' }}</b></span>
      <span>{{ mode.toUpperCase() }} · {{ visible.nodes.length }} 个节点 · {{ visible.relations.length }} 条关系</span>
    </div>
  </section>
</template>

<style scoped>
.bookmark-demo { margin:22px 0; border:1px solid var(--vp-c-divider); border-radius:14px; overflow:hidden; font:500 14px/1.5 var(--vp-font-family-base) }
.bar,.summary { display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding:12px 16px }
.bar { border-bottom:1px solid var(--vp-c-divider) }
.bar strong { margin-right:auto; font-size:15px }
.bar button { padding:5px 10px; font-size:13px; border-radius:7px; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); color:var(--vp-c-text-1) }
.bar button:hover { border-color:currentColor; color:var(--vp-c-brand-1) }
.summary { justify-content:space-between; border-top:1px solid var(--vp-c-divider); font-size:13px; color:var(--vp-c-text-2) }
.summary b { color:var(--vp-c-brand-1); margin-left:3px }
@media (max-width:510px) {
  .bar,.summary { padding:10px; gap:6px }
  .bar button { padding:5px 7px }
}
</style>
