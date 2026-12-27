<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { pickText } from 'dtjoy-graph/headless'
import type { WorkspaceAlignment, WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import type { Frame } from './playground-state'
import { checkArrangement } from './playground-arrange'

const props = defineProps<{ frame:Frame; canvas:WorkspaceCanvasHandle }>()
const anchor = defineModel<string>('anchor')
const field = ref<HTMLSelectElement>()
const warning = ref<HTMLDialogElement>()
const note = ref('')
const pending = ref<{ command:WorkspaceAlignment; detail:string }>()
const names = computed(() => new Map(props.frame.data.nodes.map(n => [n.id, pickText(n.label, 'zh-CN') || n.id])))
const movable = computed(() => props.frame.ids.filter(id => !props.frame.lockedIds?.includes(id)))
const targets = computed(() => props.frame.ids.filter(id => id === anchor.value || !props.frame.lockedIds?.includes(id)))
const actions = [
  ['left','左对齐','M3 3v18M7 5h14v5H7zM7 14h9v5H7z'],
  ['center','水平居中','M12 2v3m0 5v4m0 5v3M3 5h18v5H3zM7 14h10v5H7z'],
  ['right','右对齐','M21 3v18M3 5h14v5H3zM8 14h9v5H8z'],
  ['top','顶对齐','M3 3h18M5 7h5v14H5zM14 7h5v9h-5z'],
  ['middle','垂直居中','M2 12h3m5 0h4m5 0h3M5 3h5v18H5zM14 7h5v10h-5z'],
  ['bottom','底对齐','M3 21h18M5 3h5v14H5zM14 8h5v9h-5z'],
  ['distributeX','水平等距','M2 3v18M22 3v18M5 7h4v10H5zM15 7h4v10h-4z'],
  ['distributeY','垂直等距','M3 2h18M3 22h18M7 5h10v4H7zM7 15h10v4H7z'],
] as const
const hint = computed(() => {
  if (!movable.value.length) return '所选节点均已锁定。解锁后可以移动。'
  if (movable.value.length < props.frame.ids.length) {
    if (targets.value.length < 2) return '请选择已锁定的节点作为对齐基准。'
    if (props.frame.id === 'lock' && props.frame.lockedIds?.includes('pay') && movable.value.includes('cashier')) {
      return '拖动收银台，或按方向键。支付服务留在原位。'
    }
    return '只移动未锁定节点。等距分布至少需要 3 个可移动节点。'
  }
  if (props.frame.ids.length < 3) return '至少选中 3 个节点才能等距分布。'
  const { id, ids, points } = props.frame
  if (id === 'align' && anchor.value === 'pay' && ids.length === 3 && ids.includes('cashier') && ids.includes('payments')) {
    const a = points?.get('cashier'), b = points?.get('pay'), c = points?.get('payments')
    if (a && b && c && a.y === b.y && c.y === b.y && a.x < b.x && b.x < c.x) {
      return b.x - a.x === c.x - b.x ? '三张卡片已排成一行，间距相等。' : '已排成一行。点击「水平等距」均分间距。'
    }
    return '试试「垂直居中」，再点「水平等距」。'
  }
  return '等距分布固定两端，忽略对齐基准。'
})
watch([() => props.frame, anchor], () => {
  note.value = ''
  pending.value = undefined
  warning.value?.close()
})
function closed() {
  if (!warning.value?.open) pending.value = undefined
}
function apply(command:WorkspaceAlignment) {
  if (!props.frame.options.editable) return
  if (!props.canvas.align(command, anchor.value)) {
    note.value = command.startsWith('distribute') ? '位置未变。已等距或两端之间空间不足。' : '位置未变。选中节点已对齐。'
  }
}
function arrange(command:WorkspaceAlignment) {
  const ids = command.startsWith('distribute') ? movable.value : targets.value
  const { count, first } = checkArrangement(props.canvas.getPositions(), ids, command, anchor.value)
  if (!first) return apply(command)
  const pair = first.map(id => '「' + names.value.get(id) + '」').join('和')
  pending.value = { command, detail:pair + '会重叠' + (count > 1 ? '，共新增 ' + count + ' 对重叠节点。' : '。') }
  nextTick(() => { if (pending.value) warning.value?.showModal() })
}
defineExpose({ focusAnchor:() => field.value?.focus() })
</script>

<template>
  <section class="pg-arrange" aria-label="排列选区">
    <label class="pg-row">对齐基准
      <select v-model="anchor" ref="field" aria-label="对齐基准" aria-keyshortcuts="A">
        <option :value="undefined">选区边界</option>
        <option v-for="id in frame.ids" :key="id" :value="id">{{ names.get(id) }} · {{ id }}</option>
      </select>
    </label>
    <div class="pg-align">
      <button v-for="[command,label,path] in actions" :key="command" type="button"
        :disabled="command.startsWith('distribute') ? movable.length < 3 : targets.length < 2" @click="arrange(command)">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="path" /></svg>
        {{ label }}
      </button>
    </div>
    <p role="status">{{ note || hint }}</p>
    <dialog ref="warning" class="pg-dialog pg-command" aria-labelledby="pg-align-title"
      aria-describedby="pg-align-warning" @close="closed">
      <h2 id="pg-align-title">排列后有节点重叠</h2>
      <form v-if="pending" method="dialog">
        <p id="pg-align-warning">{{ pending.detail }}取消可保留当前布局。继续排列后也可以一步撤销。</p>
        <div class="pg-modal-bottom">
          <button class="pg-btn" autofocus>取消</button>
          <button class="pg-btn primary" @click="apply(pending.command)">继续排列</button>
        </div>
      </form>
    </dialog>
  </section>
</template>

<style scoped>
.pg-arrange { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; border-bottom:1px solid var(--pg-line); padding-bottom:13px }
.pg-align { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:6px }
.dt-play .pg-align button { grid-column:span 2; font-size:12px; gap:4px; height:36px; color:var(--pg-ink) }
.dt-play .pg-align button:nth-last-child(-n+2) { grid-column:span 3 }
.pg-align svg { color:var(--pg-accent); flex-shrink:0 }
.pg-arrange > p { font-size:12px; color:var(--pg-muted) }
.pg-arrange h2 { font-size:18px; font-weight:600 }
@media (max-width:360px) {
  .dt-play .pg-align button { gap:2px }
  .pg-align svg { width:14px }
}
</style>
