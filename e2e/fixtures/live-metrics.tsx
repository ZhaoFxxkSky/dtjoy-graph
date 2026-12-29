import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, shallowRef } from 'vue'
import { GraphCanvas as ReactGraph, type GraphCanvasHandle as ReactHandle } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph, type GraphCanvasHandle as VueHandle } from 'dtjoy-graph/vue/graph'
import type { WorkspaceNodeRenderProps as Slot } from 'dtjoy-graph/vue/workspace'
import { createWorkspaceMetricStore, type StrataData, type WorkspaceMetricUpdate } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const query = new URLSearchParams(location.search)
const data: StrataData = {
  version:2,layers:[{id:'app',name:'App'},{id:'db',name:'DB'}],
  nodes:[{id:'a',label:'Order',layer:'app'}, {id:'b',label:'Stock',layer:'db'}],
  relations:[{id:'writes',source:'a',target:'b'}],
}
const metrics = createWorkspaceMetricStore(data)
const positions = new Map([['a',{x:-158,y:-25}],['b',{x:158,y:25}]])
const shared = {data,metrics,readOnly:false,light:true,filterable:true,transition:{duration:150},style:{height:'480px',width:'740px'}}
const api = shallowRef<ReactHandle | VueHandle>()
let layouts = 0
const spatialLayout = () => { layouts++; return undefined }
const live = {
  update: (rows:WorkspaceMetricUpdate[]) => metrics.apply(rows).revision,
  state: () => ({ view:api.value!.captureView(), positions:[...api.value!.getPositions()], layouts }),
}
declare global {
  interface Window {
    live: typeof live
    labels: string[]
  }
}
window.live = live
const root = document.getElementById('root')!
if (query.has('vue')) {
  createApp({render:() => h(VueGraph, {...shared,positions,spatialLayout,ref:api}, {
    badge:(p:Slot) => p.metric ? h('text','v' + p.metric.seq) : null,
    'node-actions':(p:Slot) => h('input',{'aria-label':'Note',placeholder:String(p.metric?.value ?? '')}),
  })}).mount(root)
} else {
  createRoot(root).render(<StrictMode>
    <ReactGraph {...shared} view={{positions,nodeStyles:new Map()}} spatialLayout={spatialLayout}
      handleRef={value => { api.value = value ?? undefined }}
      renderBadge={p => p.metric && <text>{'v' + p.metric.seq}</text>}
      renderNodeActions={p => <input aria-label="Note" placeholder={String(p.metric?.value ?? '')}/>} />
  </StrictMode>)
}
