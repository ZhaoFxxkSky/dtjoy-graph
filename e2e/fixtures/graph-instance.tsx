import { createRoot } from 'react-dom/client'
import { StrictMode } from 'react'
import { createApp, h, shallowRef } from 'vue'
import { GraphCanvas as ReactGraph, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import {
  createGraphInstance, type GraphInstance, type GraphChange, type GraphUpdate, type StrataData,
} from '@dtjoy-graph/interaction'
import { bindGraphEditor } from '@dtjoy-graph/editor'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version:2, layers:[{id:'app',name:'App'},{id:'db',name:'Data'}],
  nodes:[
    {id:'a',label:'Order',layer:'app'}, {id:'b',label:'Ledger',layer:'db'},
    {id:'refund',label:'Refund',layer:'app',parent:'a'},
  ],
  relations:[{id:'writes',source:'a',target:'b'}],
}
const commits: Pick<GraphChange,'source'|'changed'>[] = []
let subscriptions = 0
const graph = createGraphInstance(data,{collapsedIds:['a']})
graph.subscribe(({source,changed}) => commits.push({source,changed}))
const tracked: GraphInstance = Object.freeze({
  ...graph,
  subscribe(listener: (event: GraphChange) => void) {
    subscriptions++
    const stop = graph.subscribe(listener)
    return () => { subscriptions--; stop() }
  },
})
const controlled = new URLSearchParams(location.search).has('controlled')
const shared = {search:true,transition:{duration:80},style:{height:'410px',width:'610px'}}
const host = document.querySelector('#root')!
function container(id: string) {
  const el = document.createElement('div')
  el.id = id
  host.append(el)
  return el
}
let handle: GraphCanvasHandle | null
const react = createRoot(container('react'))
react.render(<StrictMode>
  <ReactGraph {...shared} instance={tracked} handleRef={ref => { handle = ref }} />
</StrictMode>)
const model = shallowRef(tracked)
const vue = createApp({render:() => h(VueGraph,{
  ...shared,instance:model.value,...(controlled && {mode:'2d' as const,selectedIds:['a']}),
})})
vue.mount(container('vue'))

const editor = bindGraphEditor(tracked)
const controls = {
  add: () => editor.apply([
    { type: 'addNode', node: { id:'log', label:'Log', layer:'db' } },
    { type: 'addRelation', relation: { id:'track', source:'b', target:'log' } },
  ], { selectedIds:['log'] }),
  undo: editor.undo,
  redo: editor.redo,
  snapshot: graph.getSnapshot,
  update: (patch: GraphUpdate) => graph.update(patch),
  log: () => ({commits,subscriptions}),
  restore: () => handle!.restoreView({
    ...handle!.captureView()!,selectedIds:['b'],edgeId:null,filter:{query:'Ledger'},collapsedIds:[],
  }),
  swap: () => { model.value = createGraphInstance(data,{selectedIds:['refund']}) },
  unmount: () => { react.unmount(); vue.unmount() },
}
declare global { interface Window { graphTest: typeof controls } }
window.graphTest = controls
