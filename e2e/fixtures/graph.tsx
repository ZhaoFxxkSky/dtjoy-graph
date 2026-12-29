import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, ref } from 'vue'
import { GraphCanvas as ReactGraph, type GraphMode } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2, layers: [{ id:'app', name:'App' }, { id:'db', name:'DB' }],
  nodes: [{ id:'a', label:'Order', layer:'app' }, { id:'b', label:'Stock', layer:'db' }],
  relations: [{ id:'writes', source:'a', target:'b' }],
}
const query = new URLSearchParams(location.search)
const controlled = query.has('controlled')
const shared = {
  data, readOnly:false, light:true, pathIds:['a', 'b'],
  transition:{ duration: Number(query.get('ms') ?? 1200) },
  style:{ height:'480px', width:'760px' },
}

function Host() {
  const [mode, change] = useState<GraphMode>('2d')
  const [ids, select] = useState<string[]>([])
  return <ReactGraph {...shared} {...controlled && { mode, onModeChange: change, selectedIds: ids, onSelect: select }} />
}
if (query.has('vue')) {
  const mode = ref<GraphMode>('2d'), ids = ref<string[]>([])
  createApp({
    render: () => h(VueGraph, { ...shared, ...controlled && {
      mode: mode.value, 'onUpdate:mode': (next: GraphMode) => { mode.value = next },
      selectedIds: ids.value, onSelectionChange: (next: string[]) => { ids.value = next },
    } }),
  }).mount('#root')
} else createRoot(document.getElementById('root')!).render(<StrictMode><Host /></StrictMode>)
