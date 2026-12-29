import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h } from 'vue'
import { GraphCanvas as ReactGraph } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import type { WorkspaceNodeRenderProps as Card } from 'dtjoy-graph/vue/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const query = new URLSearchParams(location.search)
const data: StrataData = {
  version:2,layers:[{ id:'api',name:'API' }],
  nodes:[{id:'a',label:'Order',type:'api',layer:'api'},{id:'b',label:'Stock',layer:'api'},
    {id:'detail',label:'Line item',layer:'api',parent:'a'}],
  relations:[{id:'writes',source:'a',target:'b'}],
}
const root = document.getElementById('root')!
const shared = {
  data, readOnly:query.has('readonly'), filterable:true, lockedIds:['b'], collapsedIds:['a'],
  transition:{duration:0}, light:true, style:{height:'480px',width:'740px'},
}
const positions = new Map([['a',{x:-180,y:-85}],['b',{x:180,y:85}]])
const nodeStyles = new Map([['a',{color:'#126859'}]])
const label = (p:Card) => p.name + (p.collapsed ? ' branch' : '') + (p.locked ? ' locked' : '')
function inspect(id:string) {
  root.dataset.open = id
  root.dataset.clicks = String(Number(root.dataset.clicks ?? 0)+1)
}
if (query.has('vue')) {
  const nodeRenderers = new Map([['api', (p:Card) => h('text',{fill:p.color},label(p))]])
  createApp({render:() => h(VueGraph, { ...shared,positions,nodeStyles,nodeRenderers }, {
    node:(p:Card) => h('text',label(p)),
    badge:(p:Card) => h('text',{fill:p.color},p.selected ? 'LIVE' : 'IDLE'),
    'node-actions':(p:Card) => [
      h('button',{type:'button',onClick:() => inspect(p.node.id)},'Inspect ' + p.name),
      h('button',{type:'button',disabled:p.readOnly || p.locked},'Move'),
      h('input',{'aria-label':'Notes',size:5}),
    ],
  })}).mount(root)
} else {
  const nodeRenderers = new Map([['api', (p:Card) => <text fill={p.color}>{label(p)}</text>]])
  createRoot(root).render(<StrictMode>
    <ReactGraph {...shared} view={{positions,nodeStyles}} nodeRenderers={nodeRenderers}
      renderNode={p => <text>{label(p)}</text>}
      renderBadge={p => <text fill={p.color}>{p.selected ? 'LIVE' : 'IDLE'}</text>}
      renderNodeActions={p => <>
        <button type="button" onClick={() => inspect(p.node.id)}>Inspect {p.name}</button>
        <button type="button" disabled={p.readOnly || p.locked}>Move</button>
        <input aria-label="Notes" size={5}/>
      </>} />
  </StrictMode>)
}
