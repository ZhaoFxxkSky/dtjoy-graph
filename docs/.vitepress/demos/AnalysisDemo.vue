<script setup lang="ts">
import { computed, ref } from 'vue'
import { createAnalysisIndex, impactPath, relationId, type StrataData } from 'dtjoy-graph/headless'

// rank、row 只控制示意图的位置，不参与分析。
const cards = [
  { id: 'shop', label: '商城前台', rank: 0, row: -1 },
  { id: 'admin', label: '商家后台', rank: 0, row: 1 },
  { id: 'orders', label: '订单服务', rank: 1, row: 0 },
  { id: 'stock', label: '库存服务', rank: 2, row: -1 },
  { id: 'price', label: '计价服务', rank: 2, row: 1 },
  { id: 'items', label: '库存表', rank: 3, row: -1 },
  { id: 'rates', label: '价格表', rank: 3, row: 1 },
]
const data: StrataData = {
  version: 2,
  layers: [{ id: 'app', name: '应用依赖' }],
  nodes: cards.map(({ id, label }) => ({ id, label, layer: 'app' })),
  relations: [
    { source: 'shop', target: 'orders', type: 'call' },
    { source: 'admin', target: 'orders', type: 'call' },
    { source: 'orders', target: 'stock', type: 'call' },
    { source: 'orders', target: 'price', type: 'call' },
    { source: 'stock', target: 'items', type: 'read' },
    { source: 'price', target: 'rates', type: 'read' },
  ],
}
const index = createAnalysisIndex(data)
const labels = new Map(cards.map(card => [card.id, card.label]))
const label = (id: string) => labels.get(id) ?? id
const source = ref('shop')
const target = ref('items')
const callsOnly = ref(false)
const depth = ref(0)
const types = computed(() => callsOnly.value ? ['call'] : undefined)

// 向依赖项查路径，反过来从依赖项查调用方。
const path = computed(() => index.shortestPath({
  source: source.value, target: target.value, direction: 'outgoing', types: types.value,
}))
const impact = computed(() => index.impact({
  root: target.value, direction: 'incoming', types: types.value, maxHops: depth.value || undefined,
}))

function swap() {
  const previous = source.value
  source.value = target.value
  target.value = previous
}

// 宽屏从左到右，窄屏从上到下。两种布局共用原始节点和关系 ID。
function diagram(vertical: boolean) {
  const nodes = cards.map(card => ({
    ...card,
    x: vertical ? 152 + 74 * card.row : 56 + 148 * card.rank,
    y: vertical ? 32 + 80 * card.rank : 88 + 46 * card.row,
  }))
  const byId = new Map(nodes.map(node => [node.id, node]))
  const edges = data.relations.map(edge => {
    const a = byId.get(edge.source)!, b = byId.get(edge.target)!
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    const d = vertical
      ? ['M', a.x, a.y + 21, 'C', a.x, my, b.x, my, b.x, b.y - 30, 'v 8 m -4 -6 l 4 6 4 -6']
      : ['M', a.x + 53, a.y, 'C', mx, a.y, mx, b.y, b.x - 62, b.y, 'h 8 m -6 -4 l 6 4 -6 4']
    return { id: relationId(edge), type: edge.type, d: d.join(' ') }
  })
  return { nodes, edges, vertical, viewBox: vertical ? '0 0 304 304' : '0 0 556 176' }
}
const layouts = [diagram(false), diagram(true)]
// 最后画高亮边，让共享终点的箭头保留高亮颜色。
const diagrams = computed(() => layouts.map(graph => ({
  ...graph,
  edges: graph.edges.map(edge => ({ ...edge, active: !!path.value?.relations.includes(edge.id) }))
    .sort((a, b) => Number(a.active) - Number(b.active)),
})))
</script>

<template>
  <section class="vp-raw analysis-demo" aria-label="服务依赖分析">
    <div class="query">
      <label>起点
        <select v-model="source">
          <option v-for="card in cards" :key="card.id" :value="card.id">{{ card.label }}</option>
        </select>
      </label>
      <button class="swap" type="button" aria-label="交换起点和终点" title="交换起点和终点" @click="swap">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M4 8h16l-4-4m4 12H4l4 4" fill="none" stroke="currentColor"
                stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <label>终点
        <select v-model="target">
          <option v-for="card in cards" :key="card.id" :value="card.id">{{ card.label }}</option>
        </select>
      </label>
    </div>
    <label class="check">
      <input v-model="callsOnly" type="checkbox" />
      仅看服务调用，排除数据库读取
    </label>

    <div class="board">
      <svg v-for="graph in diagrams" :key="graph.viewBox" :viewBox="graph.viewBox"
           :class="graph.vertical ? 'vertical' : 'horizontal'" role="img"
           aria-label="依赖图，箭头从调用方指向依赖项，绿色线条标出最短路径">
        <path v-for="edge in graph.edges" :key="edge.id" :d="edge.d" class="edge"
              :class="{ active: edge.active, muted: callsOnly && edge.type === 'read' }" />
        <g v-for="card in graph.nodes" :key="card.id"
           :class="{ active: path?.nodes.includes(card.id), endpoint: source === card.id || target === card.id }">
          <rect :x="card.x - 53" :y="card.y - 21" width="106" height="42" rx="10" />
          <text :x="card.x" :y="card.y" text-anchor="middle" dominant-baseline="central">{{ card.label }}</text>
        </g>
      </svg>
    </div>

    <div class="path-result" role="status">
      <template v-if="path">
        <strong>最短路径 · {{ path.relations.length }} 跳</strong>
        <span>{{ path.nodes.map(label).join(' → ') }}</span>
      </template>
      <template v-else>
        <strong>没有可达路径</strong>
        <span>请检查箭头方向和关系类型。</span>
      </template>
    </div>
    <div class="impact">
      <div class="heading">
        <strong>{{ label(target) }}变更会影响谁？</strong>
        <select v-model="depth" aria-label="影响分析的最大跳数">
          <option :value="0">不限跳数</option>
          <option :value="1">仅 1 跳</option>
          <option :value="2">2 跳以内</option>
        </select>
      </div>
      <div class="note" aria-live="polite">
        {{ impact.hits.length }} 个调用方<span v-if="impact.truncated">，还有更远的节点未列出</span>
        <span v-if="impact.hits.length"> · 点击节点查看依赖路径</span>
      </div>
      <div v-if="impact.hits.length" class="hits">
        <button v-for="hit in impact.hits" :key="hit.id" type="button" :aria-pressed="source === hit.id"
                :title="impactPath(impact, hit.id).reverse().map(label).join(' → ')" @click="source = hit.id">
          {{ label(hit.id) }} <span>{{ hit.distance }} 跳</span>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.analysis-demo {
  --brand: #00836c;
  --ink: var(--vp-c-text-1, #1a302c);
  --muted: var(--vp-c-text-2, #536861);
  --line: var(--vp-c-divider, #dce6e3);
  --surface: var(--vp-c-bg, white);
  --soft: var(--vp-c-bg-soft, #f4f7f6);
  --tint: color-mix(in srgb, var(--brand) 10%, var(--surface));
  --accent: color-mix(in srgb, var(--brand) 68%, var(--ink));
  background: var(--surface);
  container-type: inline-size;
  color: var(--ink);
  font-size: 14px;
  line-height: 1.6;
  margin-block: 18px;
  padding: clamp(14px, 3vw, 24px);
  border: 1px solid var(--line);
  border-radius: 16px;
}
.analysis-demo, .analysis-demo * { box-sizing: border-box; }
.analysis-demo select, .analysis-demo button {
  font: inherit;
  color: inherit;
  border: 1px solid var(--line);
  border-radius: 9px;
  background: var(--surface);
  padding: 6px 10px;
  cursor: pointer;
}
.analysis-demo select { appearance: auto; }
.analysis-demo :is(select, button, input):focus-visible { outline: 3px solid var(--brand); outline-offset: 3px; }
.query { display: grid; align-items: end; grid-template-columns: 1fr auto 1fr; gap: 10px; }
.query label, .check, .note { color: var(--muted); font-size: 13px; }
.query label { min-width: 0; }
.query select { width: 100%; display: block; margin-top: 4px; color: var(--ink); height: 40px; font-size: 14px; }
.analysis-demo .swap { display: grid; place-items: center; width: 40px; height: 40px; padding: 0; }
.analysis-demo button:hover { border-color: var(--brand); }
.check { display: inline-flex; align-items: center; gap: 7px; margin: 12px 0; cursor: pointer; }
.check input { appearance: auto; accent-color: var(--brand); width: 15px; height: 15px; }
.board {
  background-color: var(--soft);
  background-image: radial-gradient(var(--line) 1px, transparent 1px);
  background-size: 14px 14px;
  padding: 10px;
  border-radius: 12px;
}
.board svg { width: 100%; display: block; margin: auto; }
.board .vertical { display: none; max-width: 340px; }
.board rect { fill: var(--surface); stroke: var(--line); stroke-width: 1.5; }
.board text { fill: var(--ink); font-size: 16px; font-weight: 550; }
.edge { fill: none; stroke: var(--muted); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.edge.muted { opacity: 0.2; }
.active rect, .edge.active { stroke: var(--accent); stroke-width: 2.5; }
.active rect { fill: var(--tint); }
.endpoint rect { fill: var(--brand); stroke: var(--brand); }
.endpoint text { fill: white; }
.path-result, .heading, .hits { display: flex; align-items: center; gap: 6px 12px; flex-wrap: wrap; }
.path-result { margin: 14px 0 18px; }
.path-result strong { color: var(--accent); }
.impact { border-top: 1px solid var(--line); padding-top: 16px; }
.heading { justify-content: space-between; }
.heading strong { font-size: 16px; }
.note { margin-top: 5px; }
.hits { margin-top: 12px; gap: 8px; }
.hits span { color: var(--muted); font-size: 12px; padding-left: 5px; }
.hits button[aria-pressed="true"] { border-color: var(--brand); background: var(--tint); }
@container (max-width: 450px) {
  .board .horizontal { display: none; }
  .board .vertical { display: block; }
  .query { gap: 6px; }
  .query select { padding: 4px; }
}
</style>
