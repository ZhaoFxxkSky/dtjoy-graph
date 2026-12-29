import { createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, shallowRef } from 'vue'
import { GraphCanvas as ReactGraph, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import type { WorkspaceExtensions as ReactExtensions, WorkspaceSpatialNodeProps, WorkspaceSpatialEdgeProps } from 'dtjoy-graph/react/workspace'
import type { WorkspaceExtensions as VueExtensions } from 'dtjoy-graph/vue/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const query = new URLSearchParams(location.search)
const root = document.getElementById('root')!
const data: StrataData = {
  version: 2, layers: [{ id: 'api', name: 'API' }],
  nodes: [{ id: 'a', label: 'Order', layer: 'api', type: 'service' }, { id: 'b', label: 'Stock', layer: 'api' }],
  relations: [{ id: 'call', source: 'a', target: 'b', type: 'calls', label: 'GET' }],
}
const props = {
  data, readOnly: query.has('readonly'), transition: { duration: 0 }, light: true,
  style: { height: '480px', width: '740px' },
}
const positions = new Map([['a', {x:-180, y:-85}], ['b', {x:180, y:85}]])
const nodeStyles = new Map([['a', {color:'#93420f'}]])
const react = createRef<GraphCanvasHandle>()
const vue = shallowRef<GraphCanvasHandle>()
function nodeStyle({name, color, selected, highlighted}: WorkspaceSpatialNodeProps) {
  root.dataset.glyph = [name, color, selected, highlighted].join('/')
  return { label: 'API ' + name, badge: 'live', scale: 1.6 }
}
function edgeStyle({id, selected, highlighted}: WorkspaceSpatialEdgeProps) {
  root.dataset.arc = [id, selected, highlighted].join('/')
  return { arc: 2, pattern:'dotted', flow:'fast' } as const
}
if (query.has('spatial')) {
  for (const command of ['a', 'b', 'missing', 'snapshot']) {
    const button = document.createElement('button')
    button.textContent = 'Run ' + command
    button.onclick = () => {
      const graph = (react.current ?? vue.value)!
      if (command === 'snapshot') root.dataset.view = JSON.stringify(graph.captureView())
      else root.dataset.focused = String(graph.focusNode(command, {duration:0}))
    }
    document.body.prepend(button)
  }
}
const edgeStyles = new Map([['call', {width:4, waypoints:[{x:-60,y:100}]}]])
const style = { color:'#126859', pattern:'dashed', width:2 } as const
function onActivate({id, selected, readOnly}: {id:string, selected:boolean, readOnly:boolean}) {
  root.dataset.events = (root.dataset.events ?? '') + [id, selected, readOnly].join('/') + ' '
  return !readOnly && root.dataset.allow === 'yes'
}

if (query.has('vue')) {
  const extensions: VueExtensions = {
    nodes: new Map([['service', { onActivate, spatial:nodeStyle, render: p => h('text', 'API ' + p.name) }]]),
    edges: new Map([['calls', {
      style, onActivate, spatial:edgeStyle,
      overlay: p => h('path', {d:p.path, fill:'none', stroke:'#834491', 'stroke-width':p.strokeWidth / 2}),
      label: p => h('text', {fill:'#964312'}, p.label + (p.selected ? ' open' : ' info')),
    }]]),
  }
  createApp({render: () => h(VueGraph, {...props, ref:vue, positions, nodeStyles, edgeStyles, extensions})}).mount(root)
} else {
  const extensions: ReactExtensions = {
    nodes: new Map([['service', { onActivate, spatial:nodeStyle, render: p => <text>API {p.name}</text> }]]),
    edges: new Map([['calls', {
      style, onActivate, spatial:edgeStyle,
      overlay: p => <path d={p.path} fill="none" stroke="#834491" strokeWidth={p.strokeWidth / 2}/>,
      label: p => <text fill="#964312">{p.label + (p.selected ? ' open' : ' info')}</text>,
    }]]),
  }
  createRoot(root).render(<ReactGraph {...props} handleRef={react} view={{positions, edgeStyles, nodeStyles}} extensions={extensions}/>)
}
