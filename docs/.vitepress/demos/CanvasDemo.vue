<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { relationId, type WorkspacePosition, type WorkspaceRouting } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, workspaceTokens } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { orderPositions, orders, useNarrow } from './sample'

const props = defineProps<{ dark?: boolean }>()
const { host, narrow } = useNarrow()
const routing = ref<WorkspaceRouting>('curve')
const snap = ref(true)
const editable = ref(true)
const ids = ref(['pay'])
const edge = ref<string>()
const desktop = shallowRef(orderPositions(false))
const mobile = shallowRef(orderPositions(true))
const tokens = computed(() => workspaceTokens('default', !props.dark, props.dark
  ? { accent: '#54dcc2', layerColors: ['#54dcc2', '#89b8ff', '#c4a5ff'] }
  : { background: '#f8fbfc', card: '#fff', border: '#c9d9de', edge: '#88a4ad',
      active: '#e6faf4', accent: '#00836c', layerColors: ['#00836c', '#406bc1', '#8153bb'] }))

const paths: Record<string, string> = {
  api: 'M3 5h18v14H3zM3 10h18M9 10v9',
  service: 'M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  table: 'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
}
const names = new Map(orders.nodes.map(n => [n.id, n.label]))
const description = computed(() => {
  const link = orders.relations.find(r => relationId(r) === edge.value)
  if (link) return [names.get(link.source), link.type, names.get(link.target)].join(' → ')
  if (ids.value.length === 1) return names.get(ids.value[0]) + ' · ' + ids.value[0]
  return ids.value.length ? '已选中 ' + ids.value.length + ' 个节点' : '请选择节点或连线'
})
function select(next: string[]) {
  ids.value = next
  edge.value = undefined
}
function save(points: Map<string, WorkspacePosition> | null) {
  const target = narrow.value ? mobile : desktop
  target.value = points ?? orderPositions(narrow.value)
}
</script>

<template>
  <section ref="host" class="vp-raw canvas-demo" :data-dark="dark" aria-label="订单链路编辑示例">
    <div class="bar">
      <div class="routes" role="group" aria-label="连线方式">
        <button type="button" :aria-pressed="routing === 'curve'" @click="routing = 'curve'">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 15C12 15 8 5 18 5" /></svg>曲线
        </button>
        <button type="button" :aria-pressed="routing === 'orthogonal'" @click="routing = 'orthogonal'">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 15h8V5h8" /></svg>正交
        </button>
        <button type="button" :aria-pressed="routing === 'smart'" @click="routing = 'smart'">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 15h1q3 0 3-3V8q0-3 3-3h2q3 0 3 3v4q0 3 3 3h1" /></svg>智能
        </button>
      </div>
      <div class="options">
        <button type="button" role="switch" :aria-checked="snap" :disabled="!editable" @click="snap = !snap">
          <i />吸附
        </button>
        <button type="button" role="switch" :aria-checked="editable" @click="editable = !editable">
          <i />编辑
        </button>
      </div>
    </div>
    <WorkspaceCanvas
      :key="String(narrow)" class="stage" locale="zh-CN" :data="orders"
      :tokens="tokens" :light="!dark" :read-only="!editable" :snap="snap" :routing="routing"
      :positions="narrow ? mobile : desktop" :selected-ids="ids" :edge-id="edge"
      @selection-change="select" @edge="edge = $event" @positions="save"
    >
      <template #node="{ node, name, layerName, color }">
        <rect x="-62" y="-16" width="32" height="32" rx="9" :fill="color" opacity=".11" />
        <path :d="paths[node.layer]" transform="translate(-56 -10) scale(.83)"
          :stroke="color" stroke-width="1.8" stroke-linejoin="round" fill="none" />
        <text x="-20" y="-2" font-size="14" font-weight="600">{{ name }}</text>
        <text x="-20" y="16" font-size="12" :fill="color">{{ layerName }}</text>
      </template>
    </WorkspaceCanvas>
    <div class="bar summary">
      <span role="status">{{ description }}</span>
      <span>{{ orders.nodes.length }} 个节点 · {{ orders.relations.length }} 条关系</span>
    </div>
  </section>
</template>

<style scoped>
.canvas-demo {
  --line: #dce6e8;
  --muted: #546977;
  --accent: #00836c;
  --soft: #edf5f5;
  --panel: #fff;
  color: #183442;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  margin-block: 18px;
  overflow: hidden;
  container-type: inline-size;
  font: 13px/1.5 system-ui, "Microsoft YaHei", sans-serif;
}
.canvas-demo[data-dark="true"] {
  --line: #314052;
  --muted: #a9bdce;
  --accent: #54dcc2;
  --soft: #233445;
  --panel: #16222e;
  color: #e1edf6;
}
.bar, .routes, .options, .bar button { display: flex; align-items: center; gap: 6px; }
.bar { justify-content: space-between; padding: 11px 14px; flex-wrap: wrap; }
.routes { border-radius: 9px; background: var(--soft); padding: 3px; gap: 2px; }
.bar button {
  border: none; padding: 0 10px; min-height: 32px; font: inherit; font-weight: 550;
  border-radius: 7px; color: var(--muted); background: transparent; cursor: pointer;
}
.bar button:hover { color: var(--accent); }
.bar button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.bar button:disabled { opacity: .48; cursor: default; }
.routes button[aria-pressed="true"] { color: var(--accent); background: var(--panel); box-shadow: 0 1px 4px #102b3814; }
.routes svg { width: 17px; height: 17px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; }
.options i { width: 26px; padding: 2px; border-radius: 10px; background: #93a7af; box-sizing: border-box; }
.options i::after { content: ''; display: block; width: 12px; height: 12px; border-radius: 50%; background: white; }
.options [aria-checked="true"] i { background: #00836c; }
.options [aria-checked="true"] i::after { transform: translateX(10px); }
.canvas-demo .stage { height: 360px; border-block: 1px solid var(--line); }
.summary { color: var(--muted); font-size: 12px; }
.summary [role="status"] { font-weight: 600; color: var(--accent); }
@container (max-width: 509px) {
  .canvas-demo .stage { height: clamp(380px, 125cqw, 490px); }
  .canvas-demo :deep(.ec-canvas) { height: calc(100% - 36px); }
  .bar { padding: 9px; }
  .bar button { padding-inline: 5px; min-height: 34px; font-size: 12px; }
  .options { gap: 2px; }
}
@container (max-width: 327px) {
  .routes svg { display: none; }
  .summary span + span { display: none; }
}
</style>
