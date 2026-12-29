import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h } from 'vue'
import { createGraphInstance, workspaceEditorPlugin } from 'dtjoy-graph/headless'
import { createGraphPluginHost } from 'dtjoy-graph/plugins'
import { graphContainerPlugin } from 'dtjoy-graph/containers'
import { GraphCanvas as ReactGraph, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'

const instance = createGraphInstance({
  version: 2, layers: [{id:'app', name:'App'}],
  nodes: [
    {id:'a', label:'API', layer:'app'}, {id:'box', label:'Orders', type:'container', layer:'app'},
    {id:'b', parent:'box', label:'Pay', layer:'app'}, {id:'c', parent:'box', label:'Stock', layer:'app'},
  ],
  relations: [{id:'pay',source:'a',target:'b'}, {id:'stock',source:'a',target:'c'}],
})
const plugins = createGraphPluginHost(instance)
const editor = plugins.use(workspaceEditorPlugin(instance, { view: { positions: new Map([
  ['a',{x:-300,y:0}], ['box',{x:30,y:-175}], ['b',{x:180,y:-25}], ['c',{x:200,y:130}],
]) } }))
const containers = plugins.use(graphContainerPlugin(editor))
let canvas: Pick<GraphCanvasHandle, 'arrangeContainer' | 'editSelection'> | null = null
let positions = 0, selection = 0, edges = 0
const options = {
  instance, plugins, workspaceEditor: editor, containerDrop: { containers, layout: { columns: 2 } },
  showContainers: true, moveSubtrees: true, incremental: true, readOnly: false, motion: false,
  style: {width:'900px',height:'680px'}, transition: {duration:0},
  onPositions: () => { positions++ }, onSelectionEdit: () => { selection++ }, onEdgeEdit: () => { edges++ },
}
const root = document.getElementById('root')!
if (new URLSearchParams(location.search).has('vue')) {
  createApp({ render: () => h(VueGraph, { ...options, ref: value => { canvas = value as typeof canvas } }) }).mount(root)
} else {
  createRoot(root).render(<StrictMode><ReactGraph {...options} handleRef={value => { canvas = value }} /></StrictMode>)
}
const workspaceTest = {
  state: () => ({ file: editor.snapshot(), revision: editor.revision, graphRevision: instance.getSnapshot().revision,
    canUndo: editor.canUndo, canRedo: editor.canRedo, positions, selection, edges }),
  arrange: () => canvas?.arrangeContainer('box', { columns: 1 })?.movedIds,
  lock: () => canvas?.editSelection({ locked: true, style: { color: '#ff5566' } })?.changedIds,
}
declare global { interface Window { workspaceTest: typeof workspaceTest } }
window.workspaceTest = workspaceTest
