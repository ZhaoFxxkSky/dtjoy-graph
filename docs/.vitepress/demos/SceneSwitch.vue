<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
import type { LayoutProvider, SelectInfo, Strata, StrataPlugin, StrataView } from 'dtjoy-graph'
import { LIGHT, DARK, type StrataData } from 'dtjoy-graph/headless'

const props = defineProps<{
  data: StrataData
  selected?: string
  path?: readonly string[]
  light: boolean
  layout?: LayoutProvider
}>()
const emit = defineEmits<{ active: [value: boolean]; select: [id: string] }>()
const Canvas = shallowRef<typeof import('dtjoy-graph/vue')['StrataCanvas']>()
const engine = shallowRef<Strata>()
const wanted = ref(false)
const active = ref(false)
const issue = ref('')
const colors = computed(() => props.light ? ['#447bda','#00886f','#8960d6'] : ['#84acff','#4edabf','#b59cff'])
const theme = computed(() => props.light ? LIGHT : DARK)
let snapshot: { graph: StrataData; view: StrataView } | undefined
let revision = 0
let frame = 0

// Keep the same node ids in both renderers, even when layout changes their drawing order.
const highlight: StrataPlugin<void> = {
  name:'example-path',
  install(ctx) {
    const ranks = computed(() => {
      const path = props.path
      return path?.length ? new Map(path.map((id, i) => [id, i+1])) : null
    })
    let previous: typeof ctx.model | undefined
    let previousRanks: typeof ranks.value | undefined
    let rank: number[] = []
    ctx.overlay({
      spotlight() {
        const model = ctx.model, order = ranks.value
        if (!model || !order) return null
        if (previous !== model || previousRanks !== order) {
          rank = model.base.nodes.map(node => order.get(node.id) ?? 0)
          previous = model
          previousRanks = order
        }
        return { rank }
      },
      paint(looks) {
        const model = ctx.model
        if (!model) return
        const palette = colors.value
        const hasPath = !!props.path?.length
        const small = looks.nodes.length <= 16
        const selected = props.selected
        looks.ground = .6
        for (const [i,node] of looks.nodes.entries()) {
          const focus = model.base.nodes[i].id === selected
          const marked = focus || (hasPath && rank[i] > 0)
          const color = palette[node.layer % palette.length]
          node.color = color
          node.alpha = 1
          node.scale = (small ? 2.3 : 1.45) * (focus ? 1.45 : 1)
          if (marked) node.ring = {color,alpha:1}
          if (node.label && (small || marked)) {
            node.label.alpha = 1
            node.label.size = marked ? 14 : 12
            node.label.color = marked ? color : theme.value.label.primary
          }
        }
        for (const [i,edge] of looks.edges.entries()) {
          const { s,t } = model.base.edges[i]
          const marked = hasPath ? rank[s] > 0 && rank[t] === rank[s]+1
            : model.base.nodes[s].id === selected || model.base.nodes[t].id === selected
          edge.colorA = edge.colorB = marked ? palette[1] : (props.light ? '#859ab6' : '#91abc8')
          edge.width = marked ? 2.6 : 1.4
          edge.alpha = marked ? 1 : (small ? .65 : .35)
          edge.flow = marked && !ctx.reducedMotion ? 1 : 0
        }
      },
    })
  },
}

function exit() {
  if (active.value && engine.value) snapshot = { graph:props.data, view:engine.value.view }
  ++revision
  cancelAnimationFrame(frame)
  active.value = wanted.value = false
  engine.value = undefined
  emit('active',false)
}
function fail() {
  if (!wanted.value) return
  active.value = false
  exit()
  issue.value = '三维视图未能启动。请检查 WebGL 2 和图形加速，仍可使用二维视图。'
}
async function open() {
  if (wanted.value || !props.data.nodes.length) return
  issue.value = ''
  wanted.value = true
  try {
    Canvas.value ??= (await import('dtjoy-graph/vue')).StrataCanvas
  } catch {
    if (wanted.value) {
      exit()
      issue.value = '三维模块加载失败，请检查网络后重试。'
    }
  }
}
function syncSelection() {
  const id = props.selected ?? null
  if (engine.value && engine.value.selected !== id) engine.value.select(id)
}
async function ready(strata: Strata) {
  engine.value = strata
  const ticket = ++revision
  try {
    await strata.ready()
    if (!wanted.value || ticket !== revision) return
    if (strata.layoutInfo?.error) return fail()
    if (snapshot?.graph === props.data) strata.setView({ ...snapshot.view, selected:props.selected ?? null })
    strata.setMotion(true)
    syncSelection()
    // Keep the flat view visible until the first 3D frame has been painted.
    frame = requestAnimationFrame(() => {
      if (ticket !== revision) return
      frame = requestAnimationFrame(() => {
        if (ticket !== revision) return
        active.value = true
        emit('active',true)
      })
    })
  } catch {
    if (ticket === revision) fail()
  }
}
function pick(info: SelectInfo) {
  if (active.value && info.source === 'pointer') {
    const id = info.node?.id ?? info.pointer?.hit
    if (id) emit('select',id)
    if (!info.node) syncSelection()
  }
}
defineExpose({ exit })
function resetCamera() {
  engine.value?.shot('overview')
}
watch(() => props.selected, syncSelection, { flush:'post' })
watch(theme, next => engine.value?.setTheme(next))
watch(() => props.data, data => {
  snapshot = undefined
  if (!data.nodes.length) exit()
  else if (engine.value) void ready(engine.value)
}, { flush:'post' })
onDeactivated(exit)
onBeforeUnmount(() => { ++revision; cancelAnimationFrame(frame) })
</script>

<template>
  <div class="scene-switch" :class="{ 'is-spatial':active }" :aria-busy="wanted && !active">
    <Transition name="depth">
      <div v-if="Canvas && wanted" class="scene-space" :class="{ shown:active }" :inert="!active">
        <component :is="Canvas" :data="data" :plugins="[highlight]"
          :options="{locale:'zh-CN', theme, layout, navigation:'story', secondaryScale:0.95, labels:{mode:'always'}, motion:false}"
          style="height:100%; min-height:0" @ready="ready" @error="fail" @context-lost="fail" @select="pick" />
      </div>
    </Transition>
    <div class="scene-modes" role="group" aria-label="图谱维度">
      <button type="button" aria-label="2D 拓扑" :aria-pressed="!wanted" @click="exit">
        <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="7" width="5" height="6" rx="1"/><rect x="13" y="2" width="5" height="5" rx="1"/><rect x="13" y="13" width="5" height="5" rx="1"/><path d="M7 10h3V4.5h3M10 10v5.5h3"/></svg>2D
      </button>
      <button type="button" aria-label="3D 分层" :disabled="!data.nodes.length" :aria-pressed="wanted" @click="open">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 6l8-4 8 4-8 4zM2 10l8 4 8-4M2 14l8 4 8-4"/></svg>3D
      </button>
    </div>
    <div v-if="wanted && !active" class="scene-note" aria-live="polite">加载三维视图…</div>
    <div v-if="issue" class="scene-note" role="alert">
      {{ issue }} <button type="button" aria-label="关闭三维提示" @click="issue=''">×</button>
    </div>
    <div v-if="active" class="scene-orbit">
      <button type="button" @click="resetCamera">重置视角</button>
      <span>拖动旋转 · 滚轮缩放</span>
    </div>
  </div>
</template>

<style scoped>
.scene-switch { position:absolute; inset:0; z-index:2; pointer-events:none; isolation:isolate; overflow:hidden; font-size:13px; line-height:1.4 }
.scene-switch button { cursor:pointer; color:inherit; padding:0; font:inherit }
.scene-switch button:focus-visible { outline:2px solid var(--vp-c-brand-1); outline-offset:1px }
.scene-space { position:absolute; inset:0; opacity:0; transform:scale(1.07); transition:opacity .36s ease, transform .48s cubic-bezier(.18,.75,.22,1) }
.scene-space.shown { pointer-events:auto; opacity:1; transform:none }
.scene-space.depth-leave-active { pointer-events:none }
.scene-space.depth-leave-to { opacity:0; transform:scale(1.07) }
.scene-modes,.scene-orbit,.scene-note { position:absolute; display:flex; align-items:center; pointer-events:auto; color:var(--vp-c-text-2); background:var(--vp-c-bg); border:1px solid var(--vp-c-divider); border-radius:9px; box-shadow:0 2px 6px #182c420c }
.scene-modes { top:12px; left:12px; padding:3px; gap:2px }
.scene-modes button { display:flex; gap:6px; align-items:center; padding:6px 11px; border-radius:6px; font-weight:600; font-size:13px }
.scene-modes svg { width:16px; height:16px; stroke:currentColor; fill:none; stroke-linejoin:round; stroke-linecap:round; stroke-width:1.55 }
.scene-modes button[aria-pressed=true] { background:var(--vp-c-brand-3); color:white }
.scene-modes button[aria-pressed=false]:hover { background:var(--vp-c-bg-soft) }
.scene-note { top:60px; left:12px; right:12px; padding:10px 14px; width:fit-content; max-width:calc(100% - 24px); gap:10px }
.scene-note button { padding:0 4px; font-size:20px }
.scene-orbit { left:12px; bottom:12px; padding:3px; gap:9px }
.scene-orbit button { font-size:12px; padding:6px 9px; background:var(--vp-c-bg-soft); color:var(--vp-c-brand-1); border-radius:6px }
.scene-orbit span { padding-right:10px; font-size:12px }
@media(prefers-reduced-motion:reduce) { .scene-space { transition:none; transform:none } }
</style>
