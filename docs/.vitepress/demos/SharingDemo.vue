<script setup lang="ts">
import { ref } from 'vue'
import { useData } from 'vitepress'
import { WorkspaceCanvas, type WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { paymentDesign, presets } from './playground-data'
import { useNarrow } from './sample'
import PlayImage from './PlayImage.vue'
import PlayIcon from './PlayIcon.vue'
import './playground.css'
import './playground-files.css'
import './playground-view.css'

const { isDark } = useData()
const { host, narrow } = useNarrow()
const canvas = ref<WorkspaceCanvasHandle>()
const image = ref<InstanceType<typeof PlayImage>>()
const design = paymentDesign()
const data = presets[0].data
</script>

<template>
  <section ref="host" class="vp-raw dt-play share-demo" aria-label="定位和导出示例">
    <WorkspaceCanvas ref="canvas" :key="String(narrow)" class="share-stage" locale="zh-CN"
      read-only minimap hide-controls :data="data" :light="!isDark" :layout="{mode:'layered',direction:narrow?'TB':'LR'}"
      :node-styles="design.styles" :edge-styles="design.edgeStyles" :frames="design.frames" />
    <div class="share-actions">
      <button @click="canvas?.focusNode('pay')">定位支付服务</button>
      <button @click="canvas?.fit()"><PlayIcon name="fit" />返回全图</button>
      <button class="pg-btn primary" @click="image?.open(host)"><PlayIcon name="image" />导出图片</button>
    </div>
    <PlayImage ref="image" name="交易流向" embedded />
  </section>
</template>

<style scoped>
.dt-play.share-demo {
  width:100%; margin:20px 0; padding:0; border-radius:14px; overflow:hidden;
  border:1px solid var(--pg-line); container-type:inline-size;
}
.share-demo .share-stage {
  width:100%; height:450px; border:0; border-bottom:1px solid var(--pg-line); border-radius:0;
}
.share-actions { display:flex; align-items:center; gap:18px; flex-wrap:wrap; padding:10px 14px }
.share-actions button { color:var(--pg-muted); font-weight:540; min-height:36px }
.share-actions button:hover,.share-actions button:first-child { color:var(--pg-accent) }
.share-actions .pg-btn { margin-left:auto; min-height:35px; padding:0 12px }
@container (max-width:510px) {
  .share-demo .share-stage { height:380px }
  .share-actions { gap:12px; font-size:13px; padding:8px 10px }
  .share-actions .pg-btn { padding:0 9px; font-size:13px }
  .share-actions button svg { display:none }
}
</style>
