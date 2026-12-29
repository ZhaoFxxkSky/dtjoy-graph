<script setup lang="ts">
import { computed, ref } from 'vue'
import { createAnalysisIndex, impactPath, pickText } from 'dtjoy-graph/headless'
import { commerce } from './commerce'
import CommerceGraph from './CommerceGraph.vue'

const index = createAnalysisIndex(commerce)
const labels = new Map(commerce.nodes.map(n => [n.id, pickText(n.label,'zh-CN')]))
const label = (id: string) => labels.get(id) ?? id
const source = ref('shop')
const target = ref('items')
const callsOnly = ref(false)
const depth = ref(0)
const picking = ref<'source'|'target'>('source')
const graph = computed(() => callsOnly.value
  ? { ...commerce, relations:commerce.relations.filter(r => r.type === 'call') }
  : commerce)
const types = computed(() => callsOnly.value ? ['call'] : undefined)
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
function reset() {
  source.value = 'shop'
  target.value = 'items'
  callsOnly.value = false
  depth.value = 0
  picking.value = 'source'
}
function pick(id:string) {
  if (picking.value === 'source') source.value = id
  else target.value = id
}
</script>

<template>
  <section class="vp-raw case-board analysis-demo" aria-label="服务依赖分析">
    <div class="case-title">
      <span class="case-symbol"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="6" r="3"/><circle cx="19" cy="18" r="3"/><path d="M8 6h9a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h9"/></svg></span>
      <strong>订单履约链路</strong>
      <span class="case-meta">{{ commerce.nodes.length }} 个节点 · {{ graph.relations.length }} 条依赖</span>
      <button class="case-reset" @click="reset">重置查询</button>
    </div>
    <div class="case-layout">
      <CommerceGraph :data="graph" :selected="picking==='source'?source:target" :path="path?.nodes"
        :edges="path?.relations ?? []" @pick="pick">
        <div class="path-result" role="status">
          <template v-if="path">
            <strong>最短路径 · {{ path.relations.length }} 跳</strong>
            <span>{{ path.nodes.map(label).join(' → ') }}</span>
          </template>
          <template v-else>
            <strong>没有可达路径</strong>
            <span>{{ callsOnly ? '当前只显示服务调用，已排除数据库读取。' : '试试交换起点和终点，依赖关系有方向。' }}</span>
          </template>
        </div>
      </CommerceGraph>
      <div class="case-panel">
        <div class="case-line">
          <strong>查询路径</strong>
          <button class="case-link" aria-label="交换起点和终点" @click="swap">⇄ 交换</button>
        </div>
        <div class="query">
          <label>起点<select v-model="source" @change="picking='source'">
            <option v-for="[id,name] in labels" :key="id" :value="id">{{ name }}</option>
          </select></label>
          <label>终点<select v-model="target" @change="picking='target'">
            <option v-for="[id,name] in labels" :key="id" :value="id">{{ name }}</option>
          </select></label>
        </div>
        <div class="case-line hint">点选图中节点设置
          <div class="case-segment" role="group" aria-label="点选设置">
            <button :aria-pressed="picking==='source'" @click="picking='source'">起点</button>
            <button :aria-pressed="picking==='target'" @click="picking='target'">终点</button>
          </div>
        </div>
        <label class="check"><input v-model="callsOnly" type="checkbox" />仅看服务调用</label>
        <div class="case-line impact-title">
          <strong>受影响的调用方 <em>{{ impact.hits.length }}</em></strong>
          <select v-model="depth" aria-label="影响分析的最大跳数">
            <option :value="0">不限跳数</option>
            <option :value="1">仅 1 跳</option>
            <option :value="2">2 跳以内</option>
          </select>
        </div>
        <div class="hits">
          <button v-for="hit in impact.hits" :key="hit.id" :aria-pressed="source===hit.id"
            :title="impactPath(impact, hit.id).reverse().map(label).join(' → ')"
            @click="picking='source'; source=hit.id">
            {{ label(hit.id) }} <span>{{ hit.distance }} 跳</span>
          </button>
        </div>
        <div class="hint" v-if="!impact.hits.length">当前条件下没有上游调用方。</div>
        <div class="hint" v-else>{{ impact.truncated ? '已按跳数过滤。' : '' }}点击调用方，查看它到{{ label(target) }}的路径。</div>
      </div>
    </div>
  </section>
</template>
