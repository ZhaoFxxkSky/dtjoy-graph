<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/vue/graph'
import { workspaceTokens } from 'dtjoy-graph/vue/workspace'
import {
  createGraphWorkspace, createWorkspaceHistory, readGraphWorkspace, editWorkspaceEdges,
  type StrataData, type WorkspaceEdgeResult, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'
import { orders, useNarrow } from './sample'

const { host, narrow } = useNarrow()
const { isDark } = useData()
const mode = ref<GraphMode>('2d')
const ids = ref<string[]>([])
const selected = ref<string | undefined>('write')
const data: StrataData = {
  version:2, layers:orders.layers,
  nodes:[
    {id:'pay',layer:'service',label:'支付服务',ports:{outputs:['入账','冲正']}},
    {id:'ledger',layer:'table',label:'交易流水',ports:{inputs:['新增','更正']}},
    {id:'risk',layer:'service',label:'风险校验'},
    {id:'audit',layer:'table',label:'审计日志',ports:{inputs:['实时','归档']}},
  ],
  relations:[
    {id:'write',source:'pay',sourcePort:'入账',target:'ledger',targetPort:'新增',label:'写入'},
    {id:'check',source:'pay',sourcePort:'冲正',target:'risk',label:'复核'},
    {id:'record',source:'risk',target:'audit',targetPort:'实时',label:'记录'},
    {id:'sync',source:'ledger',target:'audit',targetPort:'归档',label:'同步'},
  ],
}
function initial(compact: boolean) {
  const positions = compact
    ? new Map([['pay',{x:-58,y:-188}],['ledger',{x:58,y:-30}],['risk',{x:-58,y:78}],['audit',{x:58,y:192}]])
    : new Map([['pay',{x:-188,y:-34}],['ledger',{x:188,y:-34}],['risk',{x:-188,y:135}],['audit',{x:188,y:135}]])
  const bends = compact ? [{x:64,y:-108},{x:-68,y:-108}] : [{x:-72,y:-128},{x:72,y:-128}]
  const history = createWorkspaceHistory(createGraphWorkspace(data, {
    positions, edgeStyles:new Map([['write',{color:'#078871',width:3,flow:'normal',waypoints:bends}]]),
  }))
  return { history, bends }
}
let { history, bends } = initial(false)
const state = shallowRef(readGraphWorkspace(history.snapshot()))
// 首次按容器宽度布置，之后旋转屏幕或调整窗口都保留已有编辑。
onMounted(() => {
  if (!narrow.value) return
  const layout = initial(true)
  bends = layout.bends
  history = layout.history
  refresh()
})
const view = computed(() => state.value.view)
const undo = ref(false), redo = ref(false)
const current = computed(() => state.value.data.relations.find(r => r.id === selected.value))
const count = computed(() => selected.value ? view.value.edgeStyles?.get(selected.value)?.waypoints?.length ?? 0 : 0)
const tokens = computed(() => workspaceTokens('default', !isDark.value, {
  layerColors:isDark.value ? ['#91beff','#50d6bc','#c6a5ff'] : ['#4266bd','#087b69','#8152ae'],
}))
function refresh() {
  state.value = readGraphWorkspace(history.snapshot())
  undo.value = history.canUndo
  redo.value = history.canRedo
}
function apply({data,edgeStyles}: WorkspaceEdgeResult) {
  history.commit(createGraphWorkspace(data,{...view.value,edgeStyles}),history.revision)
  refresh()
}
function move(positions: Map<string,WorkspacePosition> | null) {
  history.commit(createGraphWorkspace(state.value.data,{...view.value,positions:positions ?? new Map()}),history.revision)
  refresh()
}
function select(edge?: string, nodes:string[] = []) {
  selected.value = edge
  ids.value = nodes
}
function toggle() {
  select('write')
  const waypoints = view.value.edgeStyles?.get('write')?.waypoints ? null : bends
  apply(editWorkspaceEdges(state.value.data,view.value.edgeStyles,['write'],{waypoints}))
}
function navigate(direction: 'undo' | 'redo') {
  history[direction](history.revision)
  refresh()
}
</script>

<template>
  <section ref="host" class="vp-raw edge-edit-demo" aria-label="支付连线编辑示例">
    <div class="bar">
      <strong>支付链路</strong>
      <button type="button" :disabled="mode !== '2d'" @click="toggle">
        {{ view.edgeStyles?.get('write')?.waypoints ? '写入线改为自动' : '写入线手动绕行' }}
      </button>
      <button type="button" :disabled="!undo || mode !== '2d'" @click="navigate('undo')">撤销</button>
      <button type="button" :disabled="!redo || mode !== '2d'" @click="navigate('redo')">重做</button>
    </div>
    <GraphCanvas v-model:mode="mode" :data="state.data" :positions="view.positions" :tokens="tokens"
      :light="!isDark" :read-only="false" :selected-ids="ids" :edge-id="selected"
      :edge-styles="view.edgeStyles" edge-tools routing="smart" locale="zh-CN"
      :connection-rules="{ allowSelf:false, allowParallel:false, acyclic:true }"
      :style="{ height:narrow ? '572px' : '480px' }"
      @selection-change="select(undefined, $event)" @edge="select($event)" @edge-edit="apply" @positions="move" />
    <div class="summary" role="status">
      <span v-if="current">已选 <b>{{ current.label }}</b> {{ current.sourcePort ?? '' }} → {{ current.targetPort ?? state.data.nodes.find(n => n.id === current?.target)?.label }}</span>
      <span v-else>选中一条连线可编辑路径</span>
      <span v-if="current">{{ count ? count + ' 个控制点' : '自动布线' }}</span>
    </div>
  </section>
</template>

<style scoped src="./edit-demo.css"></style>
<style scoped>
@container (max-width:509px) {
  .edge-edit-demo :deep(.ec-surface .ec-canvas) { top:46px; height:calc(100% - 96px) }
}
</style>
