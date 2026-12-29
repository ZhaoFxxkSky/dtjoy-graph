<script setup lang="ts">
import { computed, ref } from 'vue'
import { useData } from 'vitepress'
import { GraphCanvas, type GraphMode } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { commerce, serviceLayout } from './commerce'
import { useNarrow } from './sample'

const { isDark } = useData()
const { host, narrow } = useNarrow()
const mode = ref<GraphMode>('2d')
const selected = ref(['orders'])
const duration = ref(600)
const pathIds = ['shop', 'orders', 'stock', 'items']
const label = computed(() => commerce.nodes.find(n => n.id === selected.value[0])?.label)
</script>

<template>
  <div ref="host" class="graph-demo">
    <GraphCanvas v-model:mode="mode" :data="commerce" :transition="{ duration }"
      :selected-ids="selected" @selection-change="selected = $event" :path-ids="pathIds"
      :spatial-layout="serviceLayout" :read-only="false" :show-labels="false"
      :layout="{ mode:'layered', direction:narrow?'TB':'LR' }"
      locale="zh-CN" :light="!isDark" snap :style="{height:narrow?'480px':'420px'}" />
    <div class="settings">
      <span>当前选中 <b>{{ label ?? '无' }}</b></span>
      <label>过渡时长
        <select v-model="duration">
          <option :value="600">600 毫秒</option>
          <option :value="1800">慢放 · 1.8 秒</option>
          <option :value="0">关闭动画</option>
        </select>
      </label>
    </div>
  </div>
</template>

<style scoped>
.graph-demo { border:1px solid var(--vp-c-divider); border-radius:12px; overflow:hidden }
.settings { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:12px 16px; font-size:14px; color:var(--vp-c-text-2); border-top:1px solid var(--vp-c-divider) }
.settings b { color:var(--vp-c-text-1); margin-left:6px }
.settings select { appearance:auto; background:var(--vp-c-bg-soft); border-radius:6px; padding:6px; margin-left:4px; cursor:pointer }
</style>
