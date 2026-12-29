<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { bindGraphEditor, createGraphInstance, type WorkspacePosition } from 'dtjoy-graph/headless'
import { graphContainerPlugin } from 'dtjoy-graph/containers'
import { createGraphPluginHost } from 'dtjoy-graph/plugins'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { useNarrow } from './sample'

const { host, narrow } = useNarrow()
const { isDark } = useData()
const instance = createGraphInstance({
  version: 2,
  layers: [{ id: 'api', name: '入口' }, { id: 'app', name: '交易' }, { id: 'db', name: '存储' }],
  nodes: [
    { id: 'order', layer: 'api', label: '订单网关' },
    { id: 'flow', layer: 'app', type: 'container', label: '订单履约' },
    { id: 'pay', layer: 'app', parent: 'flow', label: '支付服务' },
    { id: 'stock', layer: 'app', parent: 'flow', label: '库存服务' },
    { id: 'log', layer: 'db', label: '交易流水' },
  ],
  relations: [
    { source: 'order', target: 'pay' }, { source: 'order', target: 'stock' },
    { source: 'pay', target: 'log' }, { source: 'stock', target: 'log' },
  ],
}, { selectedIds: ['pay', 'stock'] })
const plugins = createGraphPluginHost(instance)
const containers = plugins.use(graphContainerPlugin(bindGraphEditor(instance), { history: true }))
const canvas = shallowRef<GraphCanvasHandle>()
const state = shallowRef(instance.getSnapshot())
const stop = instance.subscribe(({ current }) => { state.value = current })
onBeforeUnmount(() => { stop(); plugins.dispose() })

type Positions = Map<string, WorkspacePosition>
const desktop = new Map([
  ['order', { x: -246, y: 110 }], ['log', { x: 246, y: 110 }],
  ['flow', { x: 0, y: -168 }], ['pay', { x: 0, y: 52 }], ['stock', { x: 0, y: 168 }],
])
const phone = new Map([
  ['order', { x: 0, y: 0 }], ['log', { x: 0, y: 430 }],
  ['flow', { x: 0, y: 106 }], ['pay', { x: -96, y: 322 }], ['stock', { x: 96, y: 322 }],
])
const edits = [shallowRef<Positions>(), shallowRef<Positions>()]
const positions = computed(() => new Map([...(narrow.value ? phone : desktop), ...edits[Number(narrow.value)].value ?? []]))
function moved(points: Positions | null) {
  edits[Number(narrow.value)].value = points ?? undefined
}
const styles = computed(() => new Map([
  ['flow', { color: isDark.value ? '#b5a1fa' : '#7356bd' }],
  ['container-1', { color: isDark.value ? '#5adac8' : '#008575' }],
]))
const count = computed(() => state.value.data.nodes.filter(node => node.type === 'container').length)
const containerDrop = computed(() => ({ containers, layout: { columns: narrow.value ? 1 : 2 } }))
const target = computed(() => {
  const { data, selectedIds } = state.value
  const selected = data.nodes.find(node => node.id === selectedIds[0])
  const id = selected?.type === 'container' ? selected.id : selected?.parent ?? 'flow'
  return data.nodes.some(node => node.parent === id) ? id : undefined
})
function arrange() {
  if (target.value && canvas.value?.arrangeContainer(target.value, containerDrop.value.layout)) canvas.value.fit()
}
</script>

<template>
  <section class="vp-raw container-demo" ref="host" aria-label="嵌套容器编辑示例">
    <header>
      <strong>订单履约</strong>
      <span role="status">{{ count }} 个容器 · 已选 {{ state.selectedIds.length }} 项</span>
      <button type="button" :disabled="!target || state.mode !== '2d'" @click="arrange">排列成员</button>
    </header>
    <GraphCanvas ref="canvas" :instance="instance" :plugins="plugins" :command-palette="!narrow" :light="!isDark"
      :container-drop="containerDrop"
      :read-only="false" show-containers move-subtrees incremental :motion="{ layout: 380 }" locale="zh-CN"
      :layout="{ gapY: 108 }" :positions="positions" :node-styles="styles" :show-labels="false"
      :style="{ height: narrow ? '596px' : '484px' }" routing="smart" @positions="moved" />
  </section>
</template>

<style scoped>
.container-demo { border:1px solid var(--vp-c-divider); border-radius:12px; overflow:hidden; margin:20px 0 }
header {
  padding:10px 14px; display:flex; gap:8px; align-items:center; justify-content:space-between;
  font-size:14px; border-bottom:1px solid var(--vp-c-divider);
}
header span { font-size:13px; color:var(--vp-c-text-2); font-variant-numeric:tabular-nums }
header button {
  padding:4px 10px; border:1px solid var(--vp-c-brand-1); border-radius:6px;
  color:var(--vp-c-brand-1); font-size:13px; font-weight:600; white-space:nowrap;
}
header button:enabled:hover { background:var(--vp-c-brand-soft) }
header button:disabled { opacity:.5; cursor:default }
@media (max-width: 520px) {
  header { padding:8px 10px }
  header strong { display:none }
}
</style>
