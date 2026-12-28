<script setup lang="ts">
import { computed, shallowRef, watchPostEffect } from 'vue'
import { pickText, relationId, type WorkspacePosition, type WorkspaceRouting } from 'dtjoy-graph/headless'
import type { WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import type { Frame } from './playground-state'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{ frame:Frame; canvas?:WorkspaceCanvasHandle }>()
const emit = defineEmits<{
  routing:[mode:WorkspaceRouting]; highlight:[id:string]; positions:[points:Map<string,WorkspacePosition>]; tidy:[]
}>()
const choices = [['curve','曲线'],['orthogonal','正交'],['smart','智能']] as const
const options = computed(() => props.frame.options)
const report = shallowRef<ReturnType<WorkspaceCanvasHandle['getRoutingReport']>>([])
// The canvas is the source of truth for the rendered routes, including named ports.
watchPostEffect(() => {
  report.value = props.frame.options.routing==='smart' && props.frame.options.showEdges
    ? props.canvas?.getRoutingReport() ?? [] : []
})
const failures = computed(() => report.value.filter(item => item.blocked).length)
const rows = computed(() => {
  const names = new Map(props.frame.data.nodes.map(n => [n.id,pickText(n.label,'zh-CN') || n.id]))
  const links = new Map(props.frame.data.relations.map(r => [relationId(r),r]))
  return report.value.flatMap(r => {
    const link = links.get(r.id)
    if (!link || (!r.blocked && !r.obstacleIds.length)) return []
    const path = names.get(link.source)+' → '+names.get(link.target)
    return [{
      ...r, path, label:pickText(link.label,'zh-CN') || link.type || r.id,
      color:props.frame.edgeStyles?.get(r.id)?.color,
      detail:r.blocked ? '路线受阻' : '绕开'+r.obstacleIds.map(id => names.get(id)).join('、'),
    }]
  }).sort((a,b) => Number(b.blocked)-Number(a.blocked))
})
// This action only belongs to the guided exercise. It uses a normal undoable position edit.
const sample = computed(() => props.frame.id==='routing' && options.value.editable && props.frame.points &&
  !props.frame.lockedIds?.includes('pay') && props.frame.points.get('cashier')?.x===-268 &&
  props.frame.points.get('cashier')?.y===-96 && props.frame.points.get('pay')?.y===-96)
function obstruct() {
  if (!sample.value || !props.canvas) return
  const points = props.canvas.getPositions()
  points.set('pay',{ x:-146,y:-96 })
  emit('positions',points)
}
</script>

<template>
  <section class="routing" aria-label="连线样式">
    <div class="pg-row">
      <span>连线样式</span>
      <div class="pg-segments" role="group" aria-label="连线样式">
        <button v-for="[id,title] in choices" :key="id" :aria-pressed="options.routing===id" @click="emit('routing',id)">
          <PlayIcon :name="id" />{{ title }}
        </button>
      </div>
    </div>
    <div v-if="options.routing==='smart'" class="routes" :class="{ warning:failures }" role="region" aria-label="智能避障报告">
      <div class="summary" role="status">
        <PlayIcon :name="failures?'smart':'check'" />
        <span v-if="!options.showEdges">已隐藏连线</span>
        <span v-else-if="!report.length">暂无连线</span>
        <span v-else>{{ report.length }} 条连线 · 绕行 {{ rows.length-failures }} 条 · 受阻 {{ failures }} 条</span>
      </div>
      <div v-if="rows.length" class="list">
        <button v-for="row in rows" :key="row.id" :aria-pressed="frame.edge===row.id" :title="row.path+' · '+row.id"
          :class="{blocked:row.blocked}" @click="emit('highlight',row.id)">
          <i :style="{background:row.color}" /><span>{{ row.label }}</span><small>{{ row.detail }}</small>
        </button>
      </div>
      <template v-if="failures">
        <p>未找到可通行的路线。请移开端口附近的卡片，或增大节点间距。</p>
        <button v-if="options.editable" class="action" @click="emit('tidy')"><PlayIcon name="separate" />检查节点重叠</button>
      </template>
      <button v-else-if="sample && options.showEdges && frame.points?.get('pay')?.x===0" class="action"
        title="把支付服务移到收银台出口，可撤销" @click="obstruct"><PlayIcon name="smart" />模拟端口遮挡</button>
    </div>
  </section>
</template>

<style scoped>
.routing { min-width:0; container-type:inline-size }
.routing .pg-segments button { width:57px; font-size:12px; gap:4px }
.routing .pg-segments svg { width:15px }
.routes { margin-top:10px; border:1px solid var(--pg-line); border-radius:10px; font-size:12px; overflow:hidden }
.summary { display:flex; align-items:center; gap:6px; padding:8px 10px; font-weight:560; color:var(--pg-accent); background:var(--pg-soft) }
.summary svg,.routes .action svg { width:15px; height:15px }
.routes.warning .summary { color:var(--vp-c-warning-1); background:var(--vp-c-warning-soft) }
.list { max-height:148px; overflow:auto; padding:4px }
.list button { width:100%; padding:6px; gap:7px; border-radius:6px; text-align:left }
.list button:hover { background:var(--pg-shelf) }
.list button[aria-pressed=true] { background:var(--pg-soft) }
.list i { flex:none; width:12px; height:3px; border-radius:2px; background:var(--pg-accent) }
.list span,.list small { white-space:nowrap; text-overflow:ellipsis; overflow:hidden }
.list span { font-weight:540; flex:1 }
.list small { max-width:56%; font-size:12px; color:var(--pg-muted) }
.list .blocked small { color:var(--vp-c-warning-1); font-weight:600 }
.routes p { padding:2px 10px 10px; color:var(--pg-muted) }
.routes .action { width:100%; justify-content:center; border-top:1px solid var(--pg-line); color:var(--pg-accent); min-height:34px; gap:6px }
.routes .action:hover { background:var(--pg-shelf) }
@container (max-width:246px) {
  .routing .pg-segments button { width:51px }
  .routing .pg-segments svg { display:none }
}
</style>
