<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useData } from 'vitepress'
import { createGraphInstance } from 'dtjoy-graph/headless'
import { createGraphPluginHost, navigationHistoryPlugin } from 'dtjoy-graph/plugins'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { downstreamPlugin } from './downstream-plugin'
import { orders, useNarrow } from './sample'

const { host, narrow } = useNarrow()
const { isDark } = useData()
const graph = createGraphInstance(orders, { selectedIds: ['pay'] })
const plugins = createGraphPluginHost(graph)
plugins.use(navigationHistoryPlugin())
plugins.use(downstreamPlugin)
const installed = ref(true)
function toggle() {
  if (installed.value) plugins.remove(downstreamPlugin)
  else plugins.use(downstreamPlugin)
  installed.value = !installed.value
}
onBeforeUnmount(plugins.dispose)
</script>

<template>
  <section ref="host" class="vp-raw plugin-demo" aria-label="图插件示例">
    <header>
      <span>交易依赖</span>
      <label><input type="checkbox" :checked="installed" @change="toggle" /> 下游筛选插件</label>
    </header>
    <GraphCanvas :instance="graph" :plugins="plugins" command-palette :light="!isDark" locale="zh-CN"
      :layout="{ mode: 'layered', direction: narrow ? 'TB' : 'LR' }"
      :show-labels="false" :style="{ height: narrow ? '510px' : '390px' }" />
  </section>
</template>

<style scoped>
.plugin-demo { border:1px solid var(--vp-c-divider); border-radius:12px; overflow:hidden; margin:20px 0 }
header { padding:10px 14px; display:flex; align-items:center; gap:8px; justify-content:space-between;
  border-bottom:1px solid var(--vp-c-divider); font-size:14px; font-weight:600 }
label { display:inline-flex; align-items:center; gap:6px; font-size:13px; font-weight:400; cursor:pointer }
input { appearance:auto; margin:0; width:16px; height:16px; accent-color:var(--vp-c-brand-1); cursor:pointer }
</style>
