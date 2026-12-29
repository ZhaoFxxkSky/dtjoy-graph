import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, ref } from 'vue'
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceOverview as ReactOverview, type WorkspaceOverviewMetrics } from 'dtjoy-graph/react/overview'
import { WorkspaceOverview as VueOverview } from 'dtjoy-graph/vue/overview'
import 'dtjoy-graph/vue/workspace.css'

const root = document.getElementById('root')!
const nodes = Array.from({ length: 2500 }, (_, i) => ({ id: String(i), layer: 'l', label: 'Host ' + i }))
const positions = new Map(nodes.map(({ id }, i) => [id, { x: i % 50 * 160, y: Math.floor(i / 50) * 160 }]))
const data: StrataData = {
  version: 2, layers: [{ id: 'l', name: 'Hosts' }], nodes,
  relations: nodes.slice(1).map((n, i) => ({ source: String(i), target: n.id })),
}
function options(limited: boolean, focused: boolean) {
  return {
    data, positions, selectedId: '1275', focusId: focused ? '1275' : undefined,
    lod: { detailZoom: 0.16, maxEdges: limited ? 10 : undefined, maxLabels: limited ? 3 : 100 },
    onMetrics: (value: WorkspaceOverviewMetrics) => { root.dataset.frame = JSON.stringify(value) },
    onSelect: (id: string) => { root.dataset.selected = id },
  }
}

function ReactFixture() {
  const [limited, limit] = useState(false)
  const [focused, focus] = useState(false)
  return <>
    <button onClick={() => limit(!limited)}>Budget</button>
    <button onClick={() => focus(true)}>Focus</button>
    <ReactOverview {...options(limited, focused)} />
  </>
}

if (new URLSearchParams(location.search).has('vue')) {
  const limited = ref(false), focused = ref(false)
  createApp({ render: () => [
    h('button', { onClick: () => { limited.value = !limited.value } }, 'Budget'),
    h('button', { onClick: () => { focused.value = true } }, 'Focus'),
    h(VueOverview, options(limited.value, focused.value)),
  ] }).mount(root)
} else createRoot(root).render(<ReactFixture />)
