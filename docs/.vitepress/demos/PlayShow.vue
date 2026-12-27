<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { pickText, relationId } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, workspaceTokens, type WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import type { Frame } from './playground-state'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{ frame:Frame }>()
const modal = ref<HTMLDialogElement>()
const previousButton = ref<HTMLButtonElement>()
const nextButton = ref<HTMLButtonElement>()
const canvas = ref<WorkspaceCanvasHandle>()
const index = ref(-1)
const ids = ref<string[]>([])
const edge = ref<string>()
const playing = ref(false)
const minimap = ref(false)
const visible = ref(false)
const options = computed(() => props.frame.options)
const tokens = computed(() => workspaceTokens(options.value.theme,options.value.light))
const nodes = computed(() => props.frame.data.nodes.map(node => ({
  id:node.id, name:pickText(node.label,'zh-CN') || node.id,
  layer:pickText(props.frame.data.layers.find(l => l.id===node.layer)?.name,'zh-CN') || node.layer,
})))
const caption = computed(() => {
  const link = props.frame.data.relations.find(r => relationId(r)===edge.value)
  if (link) {
    const name = (id:string) => nodes.value.find(n => n.id===id)?.name || id
    return name(link.source)+' → '+name(link.target)
  }
  if (ids.value.length>1) return '已选中 '+ids.value.length+' 个节点'
  const current = nodes.value[index.value]
  if (current) return current.layer+' · '+current.name
  return nodes.value.length+' 个节点 · '+props.frame.data.relations.length+' 条关系'
})
let timer:number | undefined
function pause() {
  playing.value = false
  window.clearTimeout(timer)
}
function step(i:number, manual=true) {
  if (manual) pause()
  index.value = Math.max(-1,Math.min(i,nodes.value.length-1))
  // A disabled step button loses focus, which would strand keyboard navigation on the page.
  if ((index.value < 0 && document.activeElement === previousButton.value) ||
      (index.value === nodes.value.length-1 && document.activeElement === nextButton.value)) {
    modal.value?.focus({preventScroll:true})
  }
  const node = nodes.value[index.value]
  ids.value = node ? [node.id] : []
  edge.value = undefined
  const view = canvas.value
  if (!view) return
  view.fit()
  if (!node) return
  // Small diagrams stay in context. Zoom into a neighborhood only when the overview is dense.
  const points = [...view.getPositions().values()]
  const x = points.map(p=>p.x), y = points.map(p=>p.y)
  if (points.length > 9 || Math.max(...x)-Math.min(...x)>850 || Math.max(...y)-Math.min(...y)>520) {
    if (view.focusNode(node.id)) view.zoom(0.75)
  }
}
function tick() {
  if (!playing.value) return
  step(index.value + 1,false)
  if (index.value === nodes.value.length-1) pause()
  else timer = window.setTimeout(tick,4000)
}
function play() {
  if (playing.value) return pause()
  if (index.value === nodes.value.length-1) index.value = -1
  playing.value = true
  tick()
}
function choose(next:string[]) {
  pause()
  if (next.length === 1) return step(nodes.value.findIndex(n => n.id===next[0]))
  ids.value = next
  edge.value = undefined
  index.value = -1
  if (next.length) canvas.value?.fit()
}
function selectEdge(id:string) {
  pause()
  index.value = -1
  ids.value = []
  edge.value = id
}
function zoom(factor:number) {
  pause()
  canvas.value?.zoom(factor)
}
function keyboard(e:KeyboardEvent) {
  if (e.isComposing || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey ||
    !(e.target instanceof Element) || e.target.closest('select,.ec-minimap')) return
  if (e.key==='ArrowRight') step(index.value+1)
  else if (e.key==='ArrowLeft') step(index.value-1)
  else if (e.key==='Home') step(-1)
  else if (e.key==='End') step(nodes.value.length-1)
  else if (e.key===' ' && !e.target.closest('button,[role="button"]')) {
    if (!e.repeat) play()
  } else return
  e.preventDefault()
}
function onVisibility() { if (document.hidden) pause() }
function cleanup() {
  pause()
  visible.value = false
  document.removeEventListener('visibilitychange',onVisibility)
}
async function open() {
  if (modal.value?.open) return
  pause()
  visible.value = true
  minimap.value = false
  step(-1)
  await nextTick()
  modal.value?.showModal()
  modal.value?.focus({preventScroll:true})
  document.addEventListener('visibilitychange',onVisibility)
}
onBeforeUnmount(cleanup)
defineExpose({open})
</script>

<template>
  <dialog ref="modal" class="pg-show" aria-label="演示模式" :class="{'pg-show-dark':!options.light}"
    @keydown.stop="keyboard" @close="!modal?.open && cleanup()">
    <template v-if="visible">
      <header>
        <div class="pg-show-title"><PlayIcon name="present" /><strong>{{ frame.name }}</strong></div>
        <div class="pg-show-tools">
          <button aria-label="演示小地图" :aria-pressed="minimap" title="小地图" @click="minimap=!minimap"><PlayIcon name="map" /></button>
          <button title="缩小" aria-label="缩小" @click="zoom(1/1.5)"><PlayIcon name="minus" /></button>
          <button title="放大" aria-label="放大" @click="zoom(1.5)"><PlayIcon name="plus" /></button>
          <button aria-label="返回全图" title="返回全图 (Home)" @click="step(-1)"><PlayIcon name="fit" /></button>
          <button class="pg-show-exit" aria-label="退出演示" title="退出演示 (Esc)" @click="modal?.close()">
            <PlayIcon name="close" /><span>退出演示</span>
          </button>
        </div>
      </header>
      <div class="pg-show-stage" :data-focus="Boolean(ids.length || edge!==undefined)" @pointerdown.capture="pause" @wheel="pause">
        <WorkspaceCanvas ref="canvas" locale="zh-CN" read-only hide-controls :minimap="minimap"
          :data="frame.data" :node-styles="frame.styles" :positions="frame.points" :edge-styles="frame.edgeStyles" :frames="frame.frames"
          :layout="{mode:options.mode,direction:options.direction}" :routing="options.routing" :light="options.light" :tokens="tokens"
          :show-edges="options.showEdges" :show-labels="options.showLabels" :selected-ids="ids" :edge-id="edge"
          @selection-change="choose" @edge="selectEdge" />
      </div>
      <footer>
        <div class="pg-show-progress"><i :style="{width:(index+1)*100/nodes.length+'%'}" /></div>
        <div class="pg-show-caption" role="status" :title="caption">{{ caption }}</div>
        <div class="pg-show-steps">
          <button ref="previousButton" aria-label="上一个节点" title="上一个节点 (←)" :disabled="index<0" @click="step(index-1)"><PlayIcon name="prev" /></button>
          <button class="pg-show-play" :aria-label="playing?'暂停演示':'自动演示'" :title="playing?'暂停演示':'每 4 秒切换一个节点'"
            @click="play"><PlayIcon :name="playing?'pause':'play'" /></button>
          <button ref="nextButton" aria-label="下一个节点" title="下一个节点 (→)" :disabled="index>=nodes.length-1" @click="step(index+1)"><PlayIcon name="next" /></button>
        </div>
        <label>
          <span>{{ index < 0 ? '全图' : (index+1)+' / '+nodes.length }}</span>
          <select aria-label="跳转到节点" :value="index" @change="step(Number(($event.target as HTMLSelectElement).value))">
            <option value="-1">全图</option>
            <option v-for="(node,i) in nodes" :key="node.id" :value="i">{{ i+1 }} · {{ node.name }}</option>
          </select>
        </label>
      </footer>
    </template>
  </dialog>
</template>
