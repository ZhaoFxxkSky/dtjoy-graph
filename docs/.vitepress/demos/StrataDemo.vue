<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { StrataCanvas, type StrataCanvasHandle } from 'dtjoy-graph/vue'
import type { SelectInfo } from 'dtjoy-graph'
import { graph, layers } from './strata-data'

const canvas = shallowRef<StrataCanvasHandle | null>(null)
const selected = ref('')
const ready = ref(false)
const motion = ref(true)
function select({node}:SelectInfo) {
  selected.value=node?.label ?? ''
}
function replay() {
  motion.value=canvas.value?.strata?.replayEntrance() ?? false
}
</script>

<template>
  <div class="vp-raw strata-demo">
    <div class="actions">
      <button v-for="layer in layers" :key="layer.id" :disabled="!ready"
        @click="canvas?.strata?.setHero(layer.id)">{{ layer.name }}</button>
      <button :disabled="!ready" @click="canvas?.strata?.shot('overview')">重置视角</button>
      <button :disabled="!ready" @click="replay">重播入场</button>
    </div>
    <StrataCanvas ref="canvas" :data="graph" :options="{ locale: 'zh-CN', hero: 'api', secondaryScale: 0.82 }"
      style="height: 420px" @ready="ready = true" @select="select">
      <template #fallback>
        <div class="fallback" role="status">三维画布未能启动。请确认浏览器支持 WebGL 2 并已开启图形加速，或展开下方的源码查看用法。</div>
      </template>
    </StrataCanvas>
    <div v-if="ready" class="result" aria-live="polite">
      {{ selected ? '选中节点 · '+selected : '拖动旋转视角，滚轮缩放，点选节点查看名称。' }}
      <span v-if="!motion">当前无法播放动画，请等待布局完成或检查系统的动态效果偏好。</span>
    </div>
  </div>
</template>

<style scoped>
.strata-demo { border:1px solid var(--vp-c-divider,#ccd7de); border-radius:14px; overflow:hidden }
.actions,.result { display:flex; gap:6px; flex-wrap:wrap; padding:12px; font-size:13px; line-height:1.6 }
.actions button { border-radius:6px; background:var(--vp-c-bg-soft,#ecf4f6); padding:6px 10px }
.actions button:enabled:hover { color:white; background:#00836c }
.actions button:disabled { opacity:.5 }
.fallback { padding:18px; min-height:240px; display:grid; place-content:center; line-height:1.7 }
</style>
