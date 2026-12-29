import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, shallowRef } from 'vue'
import { createGraphInstance, type StrataData } from '@dtjoy-graph/interaction'
import { createGraphPluginHost, navigationHistoryPlugin, type GraphPlugin } from '@dtjoy-graph/interaction/plugins'
import { GraphCanvas as ReactGraph } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2, layers: [{ id: 'app', name: 'App' }],
  nodes: [{ id: 'a', layer: 'app', label: 'Order' }, { id: 'b', layer: 'app', label: 'Ledger' }],
  relations: [{ id: 'writes', source: 'a', target: 'b' }],
}
const instance = createGraphInstance(data)
const plugins = createGraphPluginHost(instance)
const navigation = navigationHistoryPlugin()
const history = plugins.use(navigation)
let releases = 0
let complete: (id: string) => void
const lookup: GraphPlugin = {
  name: 'lookup',
  install(ctx) {
    ctx.command({ id: 'lookup', label: 'Lookup', async run() {
      const id = await new Promise<string>(resolve => { complete = resolve })
      if (!id) throw new Error('Lookup failed')
      ctx.update({ selectedIds: [id] })
    } })
  },
}
const isolate: GraphPlugin = {
  name: 'isolate',
  install(ctx) {
    ctx.command({
      id: 'isolate.selected', label: { en: 'Isolate', 'zh-CN': '隔离节点' },
      enabled: state => !!state.selectedIds.length && !state.filter,
      run: state => ctx.update({ filter: { roots: state.selectedIds, maxHops: 0 } }),
    })
    ctx.onDispose(() => releases++)
  },
}
const root = document.getElementById('root')!
function element(id: string) {
  const div = document.createElement('div')
  div.id = id
  root.append(div)
  return div
}
const shared = { instance, bookmarks: true, transition: { duration: 0 }, style: { width: 'min(540px, 94vw)', height: '362px' },
  onGraphError: (cause: unknown) => { root.dataset.message = String(cause) } }
const react = createRoot(element('react'))
react.render(<StrictMode><ReactGraph {...shared} plugins={plugins} /></StrictMode>)
const active = shallowRef(plugins)
const locale = shallowRef<'zh-CN' | 'en'>('zh-CN')
const vue = createApp({ render: () => h(VueGraph, { ...shared, plugins: active.value, locale: locale.value }) })
vue.mount(element('vue'))
const controls = {
  lookup: () => plugins.use(lookup),
  complete: (id: string) => complete(id),
  install: () => plugins.use(isolate),
  remove: () => plugins.remove(isolate),
  clear: history.clear,
  snapshot: () => ({ revision: instance.getSnapshot().revision, length: history.length, releases }),
  english: () => { locale.value = 'en' },
  swap() { active.value = createGraphPluginHost(instance) },
  dispose: plugins.dispose,
  detach: () => react.unmount(),
}
declare global { interface Window { pluginTest: typeof controls } }
window.pluginTest = controls
