<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useData } from 'vitepress'
import type { StrataData, WorkspaceDirection, WorkspaceLayout, WorkspacePosition } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, type WorkspaceCanvasHandle, workspaceTokens } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { orders, useNarrow } from './sample'

const { isDark } = useData()
const { host, narrow } = useNarrow()
const canvas = shallowRef<WorkspaceCanvasHandle>()
const modes = { tree:'树形', layered:'分层', force:'力导向', radial:'放射', grid:'网格' } as const
const mode = ref<WorkspaceLayout>('tree')
const direction = ref<WorkspaceDirection>('LR')
const root = ref('gateway')
const rooted = computed(() => ['tree', 'radial', 'force'].includes(mode.value))
const extended: StrataData = {
  ...orders,
  nodes: [...orders.nodes, { id:'refund', layer:'service', label:'退款服务' }],
  relations: [...orders.relations, { source:'pay', target:'refund', type:'退款' }],
}
const added = ref(false)
const data = computed(() => added.value ? extended : orders)
const selection = ref(['pay'])
const previous = shallowRef<Map<string, WorkspacePosition>>()
const edits = shallowRef(new Map<string, WorkspacePosition>())
const layout = computed(() => ({
  mode:mode.value, direction:direction.value, root:rooted.value ? root.value : undefined,
  previous:previous.value, gapX:200, gapY:113,
}))
const tokens = computed(() => workspaceTokens('default', !isDark.value, {
  accent:isDark.value ? '#5ddbc1' : '#08796b',
  layerColors:isDark.value ? ['#5ddbc1','#9cbaff','#c4a5ff'] : ['#00836c','#406bc1','#8153bb'],
}))
function place(snapshot?: Map<string, WorkspacePosition>) {
  previous.value = snapshot
  edits.value = new Map()
  nextTick(() => canvas.value?.fit())
}
function toggleService() {
  const snapshot = canvas.value!.getPositions()
  snapshot.delete('refund')
  added.value = !added.value
  selection.value = [added.value ? 'refund' : 'pay']
  place(snapshot)
}
watch(narrow, value => { direction.value = value ? 'TB' : 'LR' })
watch([mode, direction, root], () => place())
</script>

<template>
  <section ref="host" class="vp-raw layout-demo" aria-label="自动布局试验台">
    <div class="modes" role="group" aria-label="布局算法">
      <button v-for="(label, key) in modes" :key="key" type="button"
        :aria-pressed="mode === key" @click="mode = key">{{ label }}</button>
    </div>
    <div class="settings">
      <label>方向
        <select v-model="direction">
          <option value="LR">向右 →</option><option value="TB">向下 ↓</option>
          <option value="RL">向左 ←</option><option value="BT">向上 ↑</option>
        </select>
      </label>
      <label v-if="rooted">{{ mode === 'tree' ? '根节点' : '中心' }}
        <select v-model="root">
          <option v-for="node in orders.nodes" :key="node.id" :value="node.id">{{ node.label }}</option>
        </select>
      </label>
    </div>
    <WorkspaceCanvas ref="canvas" class="stage" locale="zh-CN" :data="data" :layout="layout" motion
      :tokens="tokens" :light="!isDark" :read-only="false" :positions="edits" :selected-ids="selection"
      hide-controls @selection-change="selection = $event" @positions="edits = $event ?? new Map()" />
    <div class="actions">
      <span role="status">{{ previous ? '已保留 ' + previous.size + ' 个节点位置' : data.nodes.length + ' 个节点 · ' + data.relations.length + ' 条关系' }}</span>
      <button type="button" @click="place()">重新排布</button>
      <button type="button" class="add" @click="toggleService">{{ added ? '移除退款服务' : '接入退款服务' }}</button>
    </div>
  </section>
</template>

<style scoped>
.layout-demo { margin:20px 0; border:1px solid var(--vp-c-divider); border-radius:14px; overflow:hidden; font:500 14px/1.5 var(--vp-font-family-base) }
.modes, .settings, .actions { display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding:12px 16px }
.modes { display:grid; grid-template-columns:repeat(5,1fr); background:var(--vp-c-bg-soft); gap:4px; padding:6px }
button, select { border:1px solid var(--vp-c-divider); border-radius:7px; padding:6px 10px; cursor:pointer; white-space:nowrap; color:inherit; background:var(--vp-c-bg); font:inherit }
select { appearance:auto; margin-left:4px; padding:4px }
button:hover { color:var(--vp-c-brand-1) }
.modes button { padding:7px 1px; border-color:transparent; background:transparent }
.modes [aria-pressed=true] { color:var(--vp-c-brand-1); background:var(--vp-c-bg); font-weight:650; box-shadow:0 1px 4px #10233316 }
.settings { color:var(--vp-c-text-2); gap:16px }
.stage { height:322px; border-block:1px solid var(--vp-c-divider) }
.actions { justify-content:flex-end }
.actions span { margin-right:auto; font-size:13px; color:var(--vp-c-text-2) }
.add { color:var(--vp-button-brand-text); background:var(--vp-button-brand-bg); border-color:transparent }
.add:hover { color:var(--vp-button-brand-hover-text); background:var(--vp-button-brand-hover-bg) }
@media(max-width:560px) {
  .layout-demo { font-size:13px }
  .settings,.actions { gap:8px; padding:10px }
  .actions span { flex-basis:100% }
  .actions button { flex:1 }
}
</style>
