<script setup lang="ts">
import { computed, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { paymentDesign, presets } from './playground-data'
import { encodeDocument } from './playground-file'
import { useNarrow } from './sample'
import PlayIcon from './PlayIcon.vue'

const { isDark } = useData()
const { host, narrow } = useNarrow()
const speeds = [['off','关闭'],['slow','慢速'],['normal','常速'],['fast','快速']] as const
const speed = ref<typeof speeds[number][0]>('normal')
const visible = ref(true)
const data = presets[0].data
const layout = computed(() => ({ mode:'layered' as const, direction:narrow.value ? 'TB' as const : 'LR' as const }))
const design = computed(() => paymentDesign(speed.value))
function download() {
  const { styles, edgeStyles, frames } = design.value
  const text = encodeDocument({
    data, styles, edgeStyles, frames:visible.value ? frames : undefined,
    options:{ ...layout.value, theme:'default', light:!isDark.value, routing:'curve',
      showLabels:true, showEdges:true, editable:true, snap:true },
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text],{type:'application/json'}))
  link.download = '交易流向.dtjoy.json'
  setTimeout(() => URL.revokeObjectURL(link.href),30000)
  link.click()
}
</script>

<template>
  <section ref="host" class="vp-raw flow-demo" aria-label="交易流向示例">
    <div class="flow-toolbar">
      <div class="flow-options">
        支付流速
        <div role="group" aria-label="支付流速">
          <button v-for="[key,label] in speeds" :key="key" :aria-pressed="speed===key" @click="speed=key">{{label}}</button>
        </div>
      </div>
      <button role="switch" :aria-checked="visible" @click="visible=!visible"><i />分组框</button>
    </div>
    <WorkspaceCanvas :key="String(narrow)" class="flow-stage" locale="zh-CN" :data="data" :layout="layout"
      :light="!isDark" :node-styles="design.styles" :edge-styles="design.edgeStyles"
      :frames="visible ? design.frames : undefined" />
    <div class="flow-toolbar">
      <button @click="download"><PlayIcon name="download" />下载当前工作区</button>
      <a :href="withBase('/playground.html?panel=edge')">打开配置器 <PlayIcon name="arrow" /></a>
    </div>
    <div class="flow-notice">系统已开启减少动态效果。当前会保留流速设置，暂停播放动画。</div>
  </section>
</template>

<style scoped>
.flow-demo {
  margin:20px 0; border-radius:14px; overflow:hidden; border:1px solid var(--vp-c-divider);
  font-size:13px; line-height:1.5; font-weight:500; container-type:inline-size;
}
.flow-toolbar,.flow-toolbar :where(button,a,div) { display:flex; align-items:center; gap:6px }
.flow-toolbar { padding:10px 14px; justify-content:space-between; flex-wrap:wrap }
.flow-toolbar :where(button,a) { min-height:32px; border-radius:6px; cursor:pointer; color:var(--vp-c-text-2) }
.flow-toolbar a,.flow-toolbar button:hover,.flow-toolbar [aria-pressed=true] { color:var(--vp-c-brand-1) }
.flow-toolbar :focus-visible { outline:2px solid var(--vp-c-brand-1); outline-offset:1px }
.flow-options [role=group] { border-radius:8px; padding:3px; gap:2px; background:var(--vp-c-bg-soft) }
.flow-options button { padding:0 10px }
.flow-toolbar [aria-pressed=true] { box-shadow:0 1px 5px #11223318; background:var(--vp-c-bg) }
.flow-toolbar i { width:28px; border-radius:12px; padding:2px; background:#93a7af }
.flow-toolbar i::before { content:''; display:block; width:12px; height:12px; background:white; border-radius:50% }
.flow-toolbar [aria-checked=true] i { background:#00816a }
.flow-toolbar [aria-checked=true] i::before { transform:translateX(12px) }
.flow-demo .flow-stage { width:100%; height:340px; border-radius:0; border-inline:none }
.flow-notice { display:none; padding:0 14px 10px; color:var(--vp-c-text-2) }
@container (max-width:510px) {
  .flow-demo .flow-stage { height:410px }
  .flow-toolbar { padding:9px 10px }
  .flow-options button { padding:0 7px }
}
@media (prefers-reduced-motion:reduce) {
  .flow-notice { display:block }
}
</style>
