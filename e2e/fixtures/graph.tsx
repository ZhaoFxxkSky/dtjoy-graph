import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, ref, shallowRef } from 'vue'
import { GraphCanvas as ReactGraph, type GraphMode } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import type { StrataData, WorkspaceFilter, WorkspaceView, WorkspaceSelectionResult } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2, layers: [{ id:'app', name:'App' }, { id:'db', name:'DB' }],
  nodes: [{ id:'a', label:'Order', layer:'app' }, { id:'b', label:'Stock', layer:'db' }],
  relations: [{ id:'writes', source:'a', target:'b' }],
}
const query = new URLSearchParams(location.search)
const controlled = query.has('controlled')
const fold = query.has('fold')
const search = query.has('search')
const filterable = query.has('filters')
const selectionTools = query.has('batch')
const initialView: WorkspaceView = { positions: new Map(), nodeStyles: new Map() }
let commits = 0
function recordEdit(view: WorkspaceView, result: WorkspaceSelectionResult) {
  document.getElementById('root')!.dataset.commits = String(++commits)
  return { ...view, ...result.changes }
}
const initial = search ? ['a','c'] : []
if (fold) {
  data.nodes.push({id:'c',label:'Payment',layer:'app',parent:'a'},
    {id:'d',label:'Refund',layer:'app',parent:'c',ports:{outputs:['write']}})
  data.relations.push({id:'debit',source:'d',sourcePort:'write',target:'b',label:'Debit'},
    {id:'charge',source:'a',target:'c'}, {id:'refund',source:'c',target:'d'})
  if (search) {
    data.relations.push({id:'retry',source:'c',target:'d',type:'retry'})
    data.nodes.push({id:'orphan',layer:'db',label:'Archive'})
  }
}
if (filterable) {
  for (const node of data.nodes) node.type = node.layer === 'app' ? 'service' : 'table'
  for (const edge of data.relations) edge.type ??= 'call'
}
const shared = {
  bookmarks: query.has('persist') ? { storageKey: 'fixture' } : query.has('bookmarks'),
  data, filterable, selectionTools, readOnly:query.has('readonly'), light:true, pathIds:['a', 'b'],
  ...(search && {search:{from:'a'}}),
  ...(fold && {layout:{mode:'tree' as const, root:'a'},routing:'smart' as const}),
  transition:{ duration: Number(query.get('ms') ?? 1200) },
  style:{ height:'480px', width:'760px' },
}

function Host() {
  const [mode, change] = useState<GraphMode>('2d')
  const [closed, setClosed] = useState<string[]>(initial)
  const [ids, select] = useState<string[]>(query.has('hidden') ? ['a','c','d'] : [])
  const [view, setView] = useState(initialView)
  const [filter, setFilter] = useState<WorkspaceFilter | null>(null)
  return <ReactGraph {...shared} {...fold && {collapsedIds:closed, onCollapsedChange:setClosed}}
    {...selectionTools && {view, onSelectionEdit:(result: WorkspaceSelectionResult) => setView(recordEdit(view, result))}}
    {...filterable && controlled && {filter,onFilterChange:setFilter}}
    {...controlled && { mode, onModeChange: change, selectedIds: ids, onSelect: select }} />
}
if (query.has('vue')) {
  const mode = ref<GraphMode>('2d'), ids = ref<string[]>(query.has('hidden') ? ['a','c','d'] : [])
  const view = shallowRef(initialView)
  const closed = ref<string[]>(initial)
  const filter = ref<WorkspaceFilter | null>(null)
  createApp({
    render: () => h(VueGraph, { ...shared,
      ...selectionTools && { ...view.value, onSelectionEdit:(result: WorkspaceSelectionResult) => {
        view.value = recordEdit(view.value, result)
      } },
      ...filterable && controlled && {filter:filter.value, 'onUpdate:filter':(next:WorkspaceFilter|null) => { filter.value = next }},
      ...fold && {
      collapsedIds:closed.value, 'onUpdate:collapsedIds':(next: string[]) => { closed.value = next },
    }, ...controlled && {
      mode: mode.value, 'onUpdate:mode': (next: GraphMode) => { mode.value = next },
      selectedIds: ids.value, onSelectionChange: (next: string[]) => { ids.value = next },
    } }),
  }).mount('#root')
} else createRoot(document.getElementById('root')!).render(<StrictMode><Host /></StrictMode>)
