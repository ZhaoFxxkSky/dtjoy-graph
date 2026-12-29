<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { searchNodes } from 'dtjoy-graph/headless'
import { WorkspaceOverview, type WorkspaceOverviewMetrics } from 'dtjoy-graph/vue/overview'
import 'dtjoy-graph/vue/workspace.css'
import { useNarrow } from './sample'
import { serviceNetwork } from './service-network'

const props = defineProps<{ dark?: boolean }>()
const { host, narrow } = useNarrow()
const graph = computed(() => serviceNetwork(narrow.value))
const metrics = shallowRef<WorkspaceOverviewMetrics>()
const selected = ref('d1-0')
const focus = ref<string>()
const sequence = ref(0)
const query = ref('支付中心')
const edges = ref(true)
const labels = ref(true)
const limited = ref(false)
const lod = computed(() => limited.value ? { detailZoom: 0.16, maxEdges: 160, maxLabels: 12 } : undefined)
const missing = ref(false)
const palette = computed(() => props.dark
  ? ['#81afff', '#55d9bd', '#b49bf3', '#f5b359', '#6aceeb', '#f799b4']
  : ['#4778cc', '#00836c', '#9165c9', '#ce812c', '#218bb1', '#c86589'])
const name = computed(() => graph.value.data.nodes.find(n => n.id === selected.value)?.label)

function select(id: string) {
  selected.value = id
  query.value = String(name.value)
  missing.value = false
}
function locate() {
  const { hits } = searchNodes(graph.value.data, { query: query.value, locale: 'zh-CN', limit: 1 })
  if (!hits.length) { missing.value = true; return }
  select(hits[0].id)
  focus.value = hits[0].id
  sequence.value++
}
</script>

<template>
  <section ref="host" class="vp-raw overview-demo" :data-dark="dark" aria-label="服务网络浏览示例">
    <div class="tools">
      <form role="search" @submit.prevent="locate">
        <input v-model.trim="query" aria-label="节点名称或 ID" type="search"
          autocomplete="off" placeholder="节点名称或 ID" @input="missing = false" />
        <button type="submit" :disabled="!query">定位</button>
      </form>
      <div class="toggles">
        <button type="button" :aria-pressed="edges" @click="edges = !edges">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="4" cy="15" r="2.5" /><circle cx="16" cy="5" r="2.5" /><path d="m6 13 8-6" />
          </svg>连线
        </button>
        <button type="button" :aria-pressed="labels" @click="labels = !labels">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 7V4h14v3M10 4v12m-4 0h8" /></svg>标签
        </button>
        <button type="button" :aria-pressed="limited" @click="limited = !limited">精简远景</button>
      </div>
    </div>
    <WorkspaceOverview
      class="stage" locale="zh-CN" :light="!dark" :data="graph.data"
      :positions="graph.positions" :layer-colors="palette" :selected-id="selected" :lod="lod"
      :focus-id="focus" :focus-key="sequence" :show-edges="edges" :show-labels="labels"
      @select="select" @metrics="metrics = $event"
    />
    <div class="stats">
      <span role="status">
        <strong v-if="missing">未找到节点</strong>
        <template v-else><strong>{{ name }}</strong> {{ selected }}</template>
      </span>
      <span>视口节点 <b>{{ metrics?.visibleNodes ?? '–' }}</b> / {{ graph.data.nodes.length }}</span>
      <span>绘制连线 <b>{{ metrics?.drawnEdges ?? '–' }}</b></span>
      <span>{{ metrics?.level === 'detail' ? '近景' : '远景' }}标签 <b>{{ metrics?.drawnLabels ?? '–' }}</b></span>
      <span>本帧 <b>{{ metrics?.drawMs.toFixed(1) ?? '–' }} ms</b></span>
    </div>
  </section>
</template>

<style scoped>
.overview-demo {
  --line: #dce6e8;
  --panel: #fff;
  --accent: #00836c;
  --muted: #546977;
  --ink: #183442;
  --tint: #e9f7f3;
  color: var(--ink);
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  overflow: hidden;
  container-type: inline-size;
  margin-block: 18px;
  font: 13px/1.5 system-ui, "Microsoft YaHei", sans-serif;
}
.overview-demo[data-dark="true"] {
  --line: #314052;
  --panel: #16222e;
  --accent: #54dcc2;
  --muted: #a9bdce;
  --ink: #deebf6;
  --tint: #133d3d;
}
.tools, .tools form, .tools button, .toggles, .stats { display: flex; align-items: center; gap: 7px; }
.tools, .stats { justify-content: space-between; flex-wrap: wrap; padding: 12px 15px; }
.tools form { flex: 1 1 184px; max-width: 300px; margin: 0; }
.tools input, .tools button {
  min-height: 34px; border: 1px solid var(--line); border-radius: 8px;
  background: var(--panel); color: var(--ink); font: inherit; padding: 0 11px;
}
.tools input { flex: 1; width: 0; min-width: 0; }
.tools button { cursor: pointer; justify-content: center; font-weight: 550; }
.tools button:disabled { opacity: .55; cursor: default; }
.tools button[aria-pressed="true"] { color: var(--accent); background: var(--tint); border-color: var(--tint); }
.tools form button { color: white; background: #00836c; border-color: #00836c; }
.tools button:hover { border-color: var(--accent); }
.tools :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.toggles svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; }
.overview-demo .stage { height: 396px; border-block: 1px solid var(--line); }
.stats { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.stats b { font-weight: 600; color: var(--ink); }
.stats strong { font-weight: 600; margin-right: 5px; color: var(--accent); }
@container (max-width: 509px) {
  .overview-demo .stage { height: clamp(420px, 133cqw, 540px); }
  .tools, .stats { padding: 10px; }
  .stats { display: grid; grid-template-columns: auto auto; justify-content: space-between; }
  .tools form { max-width: none; }
  .tools button { padding-inline: 8px; }
}
@container (max-width: 340px) {
  .toggles { flex: 1 1 100%; }
  .toggles button { flex: 1; }
}
</style>
