import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, shallowRef } from 'vue'
import { bindGraphEditor } from '@dtjoy-graph/editor'
import { graphContainerPlugin } from '@dtjoy-graph/editor/containers'
import { createGraphInstance, type StrataData } from '@dtjoy-graph/interaction'
import { createGraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import { GraphCanvas as ReactGraph, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'

const query = new URLSearchParams(location.search)
const data: StrataData = {
  version: 2, layers: [{ id: 'app', name: 'App' }],
  nodes: ['api', 'pay', 'stock', 'note'].map(id => ({ id, label: id, layer: 'app' })),
  relations: [{ source: 'api', target: 'pay' }, { source: 'pay', target: 'stock' }, { source: 'api', target: 'note' }],
}
const instance = createGraphInstance(data, { selectedIds: ['pay', 'stock'] })
const plugins = createGraphPluginHost(instance)
let denied = false
const containers = plugins.use(graphContainerPlugin(bindGraphEditor(instance), { history: true, canEdit: () => !denied }))
const lockedIds = query.has('locked') ? ['inner'] : []
if (query.has('nested')) {
  containers.apply({ action: 'group', ids: ['pay','stock'], id: 'inner' })
  containers.apply({ action: 'group', ids: ['inner', 'note'], id: 'outer' })
}
denied = query.has('deny')
const root = document.getElementById('root')!
const initial = new Map([
  ['api', { x: -280, y: 0 }], ['pay', { x: 200, y: -62 }], ['stock', { x: 200, y: 62 }],
  ['inner', { x: 0, y: -62 }], ['outer', { x: -80, y: -200 }], ['note', { x: 0, y: 190 }],
])
let latest = initial, moves = 0
let canvas: Pick<GraphCanvasHandle, 'arrangeContainer' | 'fit'> | null = null
const shared = {
  instance, plugins, lockedIds, readOnly: false, incremental: true, motion: false, commandPalette: true,
  showContainers: true, moveSubtrees: !query.has('single'), showLabels: false,
  containerDrop: query.has('drop') ? { containers, layout: query.has('manual') ? false as const : { columns: 2 } } : undefined,
  style: { width: '900px', height: '660px' }, transition: { duration: 0 },
  onGraphError: (cause: unknown) => { root.dataset.error = String(cause) },
}
function moved(points: typeof initial | null) {
  moves++
  latest = points ?? new Map()
  return latest
}
function ReactApp() {
  const [positions, set] = useState(initial)
  return <ReactGraph {...shared} handleRef={handle => { canvas = handle }}
    view={{ positions, nodeStyles: new Map() }} onPositions={points => set(moved(points))} />
}
if (query.has('vue')) {
  const positions = shallowRef(initial)
  createApp({ render: () => h(VueGraph, { ...shared, ref: handle => { canvas = handle as typeof canvas }, positions: positions.value,
    onPositions: (points: typeof initial | null) => { positions.value = moved(points) },
  }) }).mount(root)
} else createRoot(root).render(<StrictMode><ReactApp /></StrictMode>)

const inspect = () => ({ ...instance.getSnapshot(), moves, points: Object.fromEntries(latest) })
const arrange = (id: string, preview = false) => canvas?.arrangeContainer(id, { columns: 1, preview })?.movedIds
declare global { interface Window { containerState: typeof inspect; arrange: typeof arrange } }
window.containerState = inspect
window.arrange = arrange
