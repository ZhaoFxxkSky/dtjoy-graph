import { StrictMode, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, onBeforeUnmount, shallowRef } from 'vue'
import { createGraphWorkspace, createHttpWorkspaceStorage } from 'dtjoy-graph/headless'
import { createWorkspaceSession, type WorkspaceSessionState } from 'dtjoy-graph/session'
import { GraphCanvas as ReactGraph } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'

const workspace = createGraphWorkspace({
  version: 2, layers: [{ id: 'app', name: 'Services' }],
  nodes: [{ id: 'a', label: 'Checkout', layer: 'app' }, { id: 'b', label: 'Pay', layer: 'app' }],
  relations: [{ id: 'order', source: 'a', target: 'b', label: 'authorize' }],
}, {
  theme: 'ocean', routing: 'smart',
  canvas: { mode: 'grid', direction: 'TB', light: true, showLabels: true, showEdges: true },
})

const session = createWorkspaceSession({ version: '"v1"', workspace }, createHttpWorkspaceStorage('/workspace/session'))
const { editor, instance, plugins, getSnapshot, subscribe } = session
const query = new URLSearchParams(location.search)
const props = {
  instance, plugins, workspaceEditor: editor, readOnly: false, motion: false, commandPalette: true,
  transition: { duration: 0 }, style: { width: '900px', height: '660px' },
  ...(query.has('override') && {
    light: false, showLabels: false, showEdges: true, routing: 'curve' as const,
    tokens: { background: '#121314' }, layout: { direction: 'LR' as const },
  }),
}
const describe = (s: WorkspaceSessionState) => [s.version, s.status, s.dirty ? 'dirty' : 'clean', s.revision].join(' ')
function ReactSession() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return <><output>{describe(state)}</output><ReactGraph {...props} /></>
}
const root = document.getElementById('root')!
if (query.has('vue')) {
  const app = createApp({
    setup() {
      const state = shallowRef(getSnapshot())
      onBeforeUnmount(subscribe(() => { state.value = getSnapshot() }))
      return () => [h('output', describe(state.value)), h(VueGraph, props)]
    },
  })
  app.mount(root)
} else {
  createRoot(root).render(<StrictMode><ReactSession /></StrictMode>)
}
declare global { interface Window { sessionTest: typeof session } }
window.sessionTest = session
