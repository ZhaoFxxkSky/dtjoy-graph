<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import { createGraphInstance } from 'dtjoy-graph/headless'
import { graphExpansionPlugin } from 'dtjoy-graph/expansion'
import { createGraphPluginHost } from 'dtjoy-graph/plugins'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { orders, useNarrow } from './sample'

const { host, narrow } = useNarrow()
const { isDark } = useData()
const serviceIds = new Set(['pay', 'stock', 'risk'])
// Limit each row to two cards so new neighbors stay readable on phones.
const mobile = new Map([
  ['gateway', { x: 0, y: 0 }],
  ['pay', { x: -96, y: 86 }], ['stock', { x: 96, y: 86 }],
  ['risk', { x: 0, y: 172 }],
  ['payments', { x: -96, y: 258 }], ['inventory', { x: 96, y: 258 }],
  ['rules', { x: 0, y: 344 }],
])
const graph = createGraphInstance({
  ...orders,
  nodes: orders.nodes.filter(node => node.layer !== 'table'),
  relations: orders.relations.filter(edge => edge.source === 'gateway'),
}, { selectedIds: ['pay'] })
const plugins = createGraphPluginHost(graph)
const expansion = plugins.use(graphExpansionPlugin({
  canExpand: id => serviceIds.has(id),
  async load(id, { signal }) {
    const response = await fetch(withBase('/samples/neighbors/' + encodeURIComponent(id) + '.json'), { signal })
    if (!response.ok) throw new Error('加载失败，请重试')
    return response.json()
  },
}))
const status = ref('')
function refresh() {
  const { data } = graph.getSnapshot()
  status.value = expansion.loadingIds.length ? '正在加载邻居…' : data.nodes.length + ' 个节点 · ' + data.relations.length + ' 条连线'
}
refresh()
const stop = plugins.subscribe(refresh)
onBeforeUnmount(() => {
  stop()
  plugins.dispose()
})
</script>

<template>
  <section ref="host" class="vp-raw expansion-demo" aria-label="按需加载示例">
    <header>
      <strong>交易链路</strong>
      <span role="status">{{ status }}</span>
    </header>
    <GraphCanvas :instance="graph" :plugins="plugins" command-palette locale="zh-CN" :light="!isDark"
      incremental :motion="{ layout: 480, enter: 260, exit: 180 }"
      :positions="narrow ? mobile : undefined" :show-labels="false"
      :style="{ height: narrow ? '530px' : '412px' }" @graph-error="status = '加载失败，请重新展开'" />
  </section>
</template>

<style scoped>
.expansion-demo { border:1px solid var(--vp-c-divider); border-radius:12px; overflow:hidden; margin:20px 0 }
header {
  padding:10px 14px; display:flex; gap:8px; align-items:center; justify-content:space-between;
  font-size:14px; border-bottom:1px solid var(--vp-c-divider);
}
header span { color:var(--vp-c-text-2); font-size:13px; font-variant-numeric:tabular-nums }
</style>
