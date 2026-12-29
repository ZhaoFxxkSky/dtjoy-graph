<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/vue/graph'
import { workspaceTokens } from 'dtjoy-graph/vue/workspace'
import {
  createGraphWorkspace, createWorkspaceHistory, readGraphWorkspace,
  type WorkspaceSelectionResult, type WorkspaceView,
} from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'
import { orders as data, orderPositions, useNarrow } from './sample'

const { host, narrow } = useNarrow()
const { isDark } = useData()
const mode = ref<GraphMode>('2d')
const ids = ref(['pay', 'stock'])
const history = createWorkspaceHistory(createGraphWorkspace(data, {
  frames: new Map([['tables', { title: '交易数据', color: '#8152ae', members: ['payments', 'inventory'] }]]),
}))
const view = shallowRef(readGraphWorkspace(history.snapshot()).view)
const undo = ref(false), redo = ref(false)
const steps = ref(0)
const positions = computed(() => new Map([...orderPositions(narrow.value), ...view.value.positions]))
const tokens = computed(() => workspaceTokens('default', !isDark.value, {
  layerColors: isDark.value ? ['#91beff','#50d6bc','#c6a5ff'] : ['#4266bd','#087b69','#8152ae'],
}))
const selected = computed(() => data.nodes.filter(node => ids.value.includes(node.id)).map(node => node.label).join('、'))
function refresh() {
  view.value = readGraphWorkspace(history.snapshot()).view
  undo.value = history.canUndo
  redo.value = history.canRedo
}
function commit(changes: Partial<WorkspaceView>) {
  const revision = history.revision
  history.commit(createGraphWorkspace(data, { ...view.value, ...changes }), revision)
  if (history.revision !== revision) steps.value++
  refresh()
}
function apply(result: WorkspaceSelectionResult) {
  commit(result.changes)
}
function navigate(direction: 'undo' | 'redo') {
  history[direction](history.revision)
  steps.value += direction === 'undo' ? -1 : 1
  refresh()
}
</script>

<template>
  <section ref="host" class="vp-raw selection-demo" aria-label="交易节点批量编辑示例">
    <div class="bar">
      <strong>交易拓扑</strong>
      <button type="button" @click="ids = ['pay', 'stock']">选中服务</button>
      <button type="button" @click="ids = ['payments', 'inventory']">选中数据表</button>
      <button type="button" :disabled="!undo || mode !== '2d'" @click="navigate('undo')">撤销</button>
      <button type="button" :disabled="!redo || mode !== '2d'" @click="navigate('redo')">重做</button>
    </div>
    <GraphCanvas v-model:mode="mode" :data="data" :positions="positions" :tokens="tokens"
      :light="!isDark" :read-only="false" :selected-ids="ids" :node-styles="view.nodeStyles"
      :frames="view.frames" :locked-ids="view.lockedIds" selection-tools filterable
      locale="zh-CN" :style="{ height: narrow ? '496px' : '456px' }"
      @selection-change="ids = $event" @edge="ids = []" @selection-edit="apply"
      @positions="commit({ positions: $event ?? new Map() })" />
    <div class="summary" role="status">
      <span>已选 <b>{{ selected || '无' }}</b></span>
      <span>{{ steps }} 步编辑 · {{ view.frames?.size ?? 0 }} 个分组 · {{ view.lockedIds?.length ?? 0 }} 个锁定</span>
    </div>
  </section>
</template>

<style scoped>
.selection-demo { margin:22px 0; border:1px solid var(--vp-c-divider); border-radius:14px; overflow:hidden; font:500 14px/1.5 var(--vp-font-family-base) }
.bar,.summary { display:flex; align-items:center; flex-wrap:wrap; gap:6px; padding:12px 14px }
.bar { border-bottom:1px solid var(--vp-c-divider) }
.bar strong { margin-right:auto; font-size:15px }
.bar button { padding:5px 9px; font-size:13px; border-radius:7px; border:1px solid var(--vp-c-divider); background:var(--vp-c-bg-soft); color:var(--vp-c-text-1) }
.bar button:disabled { opacity:.45; cursor:default }
.bar button:enabled:hover { border-color:currentColor; color:var(--vp-c-brand-1) }
.summary { justify-content:space-between; border-top:1px solid var(--vp-c-divider); font-size:13px; color:var(--vp-c-text-2) }
.summary b { color:var(--vp-c-brand-1); margin-left:3px }
@media (max-width:510px) {
  .bar,.summary { padding:10px }
  .bar strong { display:none }
  .bar button { flex:1 0 auto; padding:6px }
}
</style>
