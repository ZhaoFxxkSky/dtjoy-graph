import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h } from 'vue'
import { createGraphInstance, type StrataData } from '@dtjoy-graph/interaction'
import { graphExpansionPlugin } from '@dtjoy-graph/interaction/expansion'
import { createGraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import { GraphCanvas as ReactGraph } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'

const root = document.getElementById('root')!
const data: StrataData = {
  version: 2, layers: [{ id: 'app', name: 'App' }],
  nodes: [{ id: 'pay', layer: 'app', label: 'Payments' }, { id: 'stock', layer: 'app', label: 'Stock' }],
  relations: [{ source: 'pay', target: 'stock' }],
}
const instance = createGraphInstance(data, { selectedIds: ['pay'] })
const plugins = createGraphPluginHost(instance)
const expansion = plugins.use(graphExpansionPlugin({
  canExpand: id => id !== 'leaf',
  async load(id, { signal }) {
    signal.addEventListener('abort', () => { root.dataset.aborted = id })
    const response = await fetch('/api/neighbors/' + encodeURIComponent(id), { signal })
    if (!response.ok) throw new Error('Request failed: ' + response.status)
    return response.json()
  },
}))
const shared = {
  instance, plugins, commandPalette: true, transition: { duration: 0 },
  style: { width: 'min(560px, 94vw)', height: '380px' },
}
function viewer(id: string) {
  const el = document.createElement('div')
  el.id = id
  root.append(el)
  return el
}
createRoot(viewer('react')).render(
  <StrictMode><ReactGraph {...shared} onGraphError={error => { root.dataset.react = String(error) }} /></StrictMode>,
)
createApp({ render: () => h(VueGraph, { ...shared, locale: 'zh-CN',
  onGraphError: (error: unknown) => { root.dataset.vue = String(error) },
}) }).mount(viewer('vue'))

const controls = {
  replace: () => { instance.update({ data: { ...data } }) },
  status: expansion.status,
  snapshot: () => ({ revision: instance.getSnapshot().revision, selected: instance.getSnapshot().selectedIds,
    expanded: expansion.expandedIds, loading: expansion.loadingIds }),
}
declare global { interface Window { expansionTest: typeof controls } }
window.expansionTest = controls
