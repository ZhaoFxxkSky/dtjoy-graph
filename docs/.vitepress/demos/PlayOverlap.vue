<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { pickText, type WorkspaceOverlapResult, type WorkspacePosition } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, workspaceTokens, type WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import type { Frame } from './playground-state'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{ frame:Frame; canvas?:WorkspaceCanvasHandle }>()
const emit = defineEmits<{ inspect:[ids:string[]] }>()
const dialog = ref<HTMLDialogElement>()
const before = shallowRef<Map<string,WorkspacePosition>>()
const plan = shallowRef<WorkspaceOverlapResult>()
const issue = ref('')
const selectedOnly = ref(false)
const gap = ref(12)
const after = ref(true)
const options = computed(() => props.frame.options)
const names = computed(() => new Map(props.frame.data.nodes.map(n => [n.id,pickText(n.label,'zh-CN') || n.id])))
const blocked = computed(() => plan.value?.firstRemaining)
const bothLocked = computed(() => blocked.value?.every(id => props.frame.lockedIds?.includes(id)))
const moves = computed(() => (plan.value?.movedIds ?? []).map(id => {
  const a = before.value!.get(id)!, b = plan.value!.positions.get(id)!
  const dx = b.x-a.x, dy = b.y-a.y
  const arrow = dx ? (dx>0 ? '→' : '←') : (dy>0 ? '↓' : '↑')
  return { id, distance:arrow+' '+Number(Math.hypot(dx,dy).toFixed(1)) }
}))
const request = () => ({ ids:selectedOnly.value ? props.frame.ids : undefined, gap:gap.value })
function preview() {
  if (!props.canvas || !before.value) return
  issue.value = ''
  const result = props.canvas.resolveOverlaps({ ...request(), preview:true })
  if ([...result.positions.values()].some(p => Math.abs(p.x)>=1e12 || Math.abs(p.y)>=1e12)) {
    issue.value = '整理后有节点超出画布坐标范围。请减小留白，或先将该区域移回画布中心。'
  }
  plan.value = result
  after.value = !issue.value
}
function open() {
  if (!props.canvas || !options.value.editable || dialog.value?.open) return
  selectedOnly.value = false
  gap.value = 12
  before.value = props.canvas.getPositions()
  preview()
  dialog.value?.showModal()
}
function apply() {
  if (!props.canvas || !plan.value?.movedIds.length || !options.value.editable || issue.value) return
  props.canvas.resolveOverlaps(request())
  dialog.value?.close()
  nextTick(() => props.canvas?.fit())
}
function inspect() {
  if (!blocked.value) return
  emit('inspect',blocked.value)
  dialog.value?.close()
}
// A draft restore or workspace change invalidates the entire preview.
watch(() => props.frame, () => dialog.value?.close())
watch([selectedOnly,gap],preview)
defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="pg-dialog tidy" aria-labelledby="tidy-title"
    @close="if (!dialog?.open) { plan=undefined; before=undefined }">
    <div class="pg-modal-top">
      <h2 id="tidy-title"><PlayIcon name="separate" />整理重叠节点</h2>
      <button class="pg-close" aria-label="关闭" @click="dialog?.close()"><PlayIcon name="close" /></button>
    </div>
    <template v-if="plan">
      <div class="tidy-body">
        <div class="tidy-view">
          <div class="compare">
            <span role="status">重叠 <b>{{ plan.overlaps }}</b> 对 → <strong>{{ plan.remaining }}</strong> 对</span>
            <div class="pg-segments" role="group" aria-label="对比位置">
              <button :aria-pressed="!after" @click="after=false">整理前</button>
              <button :aria-pressed="after" :disabled="!!issue" @click="after=true">整理后</button>
            </div>
          </div>
          <div class="diagram">
            <WorkspaceCanvas :key="String(after)+gap+selectedOnly" locale="zh-CN" read-only hide-controls
              :data="frame.data" :node-styles="frame.styles" :edge-styles="frame.edgeStyles" :frames="frame.frames"
              :layout="{mode:options.mode,direction:options.direction}" :routing="options.routing"
              :show-edges="options.showEdges" :show-labels="options.showLabels" :light="options.light"
              :tokens="workspaceTokens(options.theme,options.light)" :locked-ids="frame.lockedIds"
              :positions="after ? plan.positions : before" :selected-ids="plan.movedIds" />
          </div>
        </div>
        <div class="settings">
          <div>
            <h3>移动范围</h3>
            <div class="pg-segments" role="group" aria-label="移动范围">
              <button :aria-pressed="!selectedOnly" @click="selectedOnly=false">全图</button>
              <button :aria-pressed="selectedOnly" :disabled="!frame.ids.length" @click="selectedOnly=true">仅选中 ({{ frame.ids.length }})</button>
            </div>
          </div>
          <div>
            <h3 title="按画布坐标计算，与视图缩放无关">移开后留白</h3>
            <div class="pg-segments" role="group" aria-label="移开后留白">
              <button v-for="n in [8,12,24]" :key="n" :aria-pressed="gap===n" @click="gap=n">{{ n }}</button>
            </div>
          </div>
          <div class="changes">
            <h3>将移动 {{ moves.length }} 个节点</h3>
            <ul v-if="moves.length" aria-label="节点位移">
              <li v-for="move in moves" :key="move.id">
                <span :title="move.id">{{ names.get(move.id) }}</span><b>{{ move.distance }}</b>
              </li>
            </ul>
            <p v-else-if="!plan.overlaps">当前没有重叠，无需调整。</p>
          </div>
        </div>
      </div>
      <div v-if="issue" class="remaining" role="alert">{{ issue }}</div>
      <div v-else-if="blocked" class="remaining" role="status">
        <span>「{{ names.get(blocked[0]) }}」和「{{ names.get(blocked[1]) }}」{{ bothLocked ? '均已锁定，解锁其中一个后可整理。' : '仍有重叠，请将移动范围切换为全图。' }}</span>
        <button @click="inspect">选中这两个节点</button>
      </div>
      <div class="pg-modal-bottom">
        <span><PlayIcon name="lock" />锁定节点保持原位</span>
        <button class="pg-btn" @click="dialog?.close()">取消</button>
        <button class="pg-btn primary" :disabled="!moves.length || !!issue" @click="apply">应用整理</button>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
.pg-dialog.tidy { width:min(890px,94vw) }
.tidy h2 svg,.compare strong { color:var(--pg-accent) }
.tidy-body { display:grid; grid-template-columns:minmax(0,1fr) 216px; gap:24px; margin:18px 0 22px }
.tidy-view { display:flex; flex-direction:column; border:1px solid var(--pg-line); border-radius:12px; overflow:hidden }
.compare,.changes li,.remaining,.pg-modal-bottom span { display:flex; align-items:center; gap:8px }
.compare,.changes li,.remaining { justify-content:space-between }
.compare { padding:10px 14px; border-bottom:1px solid var(--pg-line); white-space:nowrap }
.compare b,.compare strong { font-size:18px; font-variant-numeric:tabular-nums }
.diagram { flex:1; position:relative; min-height:248px }
.diagram :deep(.ec-surface) { position:absolute; inset:0; min-height:0 }
.settings { display:grid; gap:16px; align-content:start }
.settings h3 { font-size:14px; font-weight:600; margin:0 0 7px }
.tidy .pg-segments button { flex:1; width:auto; min-height:31px; padding:0 8px; white-space:nowrap }
.changes { padding-top:13px; border-top:1px solid var(--pg-line) }
.changes ul { max-height:116px; overflow:auto; margin:0; padding:0 }
.changes li { min-height:28px }
.changes li span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.changes b,.pg-modal-bottom span,.changes p { font-size:13px; font-weight:450; color:var(--pg-muted) }
.changes b { font-variant-numeric:tabular-nums; white-space:nowrap }
.remaining { flex-wrap:wrap; padding:10px 14px; margin:0 0 16px; border-radius:8px; background:var(--vp-c-warning-soft);
  color:var(--vp-c-warning-1); overflow-wrap:anywhere; font-size:13px }
.remaining button { text-decoration:underline; font-weight:600 }
.pg-modal-bottom { justify-content:flex-end }
.pg-modal-bottom span { margin-right:auto; gap:5px }
@media(max-width:760px) {
  .pg-dialog.tidy { padding:16px }
  .tidy-body { grid-template-columns:minmax(0,1fr); gap:14px; margin:12px 0 16px }
  .settings { grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px }
  .changes { grid-column:1/-1; padding-top:9px }
  .changes ul { max-height:80px }
  .diagram { min-height:clamp(148px,28dvh,220px) }
}
@media(max-width:490px) {
  .pg-dialog.tidy { padding:12px }
  .tidy h2 { font-size:17px }
  .compare { font-size:12px; padding:7px 8px; gap:4px }
  .compare strong,.compare b { font-size:14px }
  .tidy .pg-segments button { padding:0 6px; font-size:12px }
  .settings { grid-template-columns:minmax(0,1fr); gap:9px }
  .settings>div:not(.changes) { display:grid; grid-template-columns:76px minmax(0,1fr); align-items:center }
  .settings h3 { font-size:13px; margin-bottom:0 }
  .pg-modal-bottom span { width:100% }
}
</style>
