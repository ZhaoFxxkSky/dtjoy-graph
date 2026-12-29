import { createRef, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, shallowRef } from 'vue'
import { GraphCanvas as ReactGraph, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import type { WorkspaceMotion } from 'dtjoy-graph/react/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const root = document.getElementById('root')!
const query = new URLSearchParams(location.search)
const data: StrataData = {
  version: 2, layers: [{ id:'api', name:'API' }],
  nodes: [{id:'a', label:'Order', layer:'api'}, {id:'b', label:'Stock', layer:'api'}],
  relations: [{id:'call', source:'a', target:'b'}],
}
const extended: StrataData = {
  ...data, nodes:[...data.nodes, {id:'c', label:'Product', layer:'api'}],
  relations:[...data.relations, {id:'new', source:'c', target:'b'}],
}
const positions = (x: number) => new Map([['a',{x,y:-80}], ['b',{x:180,y:90}], ['c',{x:0,y:180}]])
const edgeStyles = new Map([['call', {flow:'slow' as const}]])
const speed = {layout:1600, enter:1400, exit:1400, transition:0}
const state = shallowRef({ data, positions:positions(-200), motion:(query.has('legacy') ? undefined : speed) as WorkspaceMotion | undefined })
const common = {light:true, readOnly:false, style:{height:'480px',width:'740px'}}
const vue = shallowRef<GraphCanvasHandle>()
const react = createRef<GraphCanvasHandle>()
const renderer = query.has('vue') ? null : createRoot(root)
function renderReact() {
  const {data, positions, motion} = state.value
  renderer?.render(<StrictMode><ReactGraph {...common} data={data} handleRef={react}
    motion={motion} view={{positions, edgeStyles, nodeStyles:new Map()}} /></StrictMode>)
}
if (renderer) renderReact()
else createApp({render: () => h(VueGraph, {...common, ...state.value, ref:vue, edgeStyles})}).mount(root)

const actions = {
  move: () => ({positions: positions(80)}),
  reverse: () => ({positions: positions(-320)}),
  insert: () => ({data:extended}),
  remove: () => ({data}),
  disable: () => ({motion:false}),
  instant: () => ({motion:{layout:0, enter:0, exit:0, flow:false}}),
  read: () => {
    root.dataset.saved = String((react.current ?? vue.value)?.getPositions().get('a')?.x)
    return {}
  },
}
for (const [name, action] of Object.entries(actions)) {
  const button = document.createElement('button')
  button.textContent = name
  button.onclick = () => {
    state.value = {...state.value, ...action()}
    renderReact()
  }
  document.body.prepend(button)
}
