<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { useData } from 'vitepress'
import { createGraphWorkspace } from 'dtjoy-graph/headless'
import { createWorkspaceSession, type WorkspaceStorage, type WorkspaceVersion } from 'dtjoy-graph/session'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { useNarrow } from './sample'

const props = defineProps<{ versions?: boolean }>()
const { isDark } = useData()
const { host, narrow } = useNarrow()
const canvas = shallowRef<GraphCanvasHandle>()
// Measure the host before the first layout to avoid a horizontal flash on phones.
const ready = shallowRef(false)
onMounted(() => { ready.value = true })
const archive = shallowRef<WorkspaceVersion[]>([])
const selected = shallowRef('v1')
let version = 1
let shared = {
  version: 'v1',
  workspace: createGraphWorkspace({
    version: 2,
    layers: [{ id: 'api', name: '接入层' }, { id: 'app', name: '服务层' }, { id: 'db', name: '数据层' }],
    nodes: [
      { id: 'order', layer: 'api', label: '订单网关' },
      { id: 'pay', layer: 'app', label: '支付服务' },
      { id: 'ledger', layer: 'db', label: '交易账本' },
    ],
    relations: [
      { id: 'submit', source: 'order', target: 'pay', label: '下单' },
      { id: 'write', source: 'pay', target: 'ledger', label: '记账' },
    ],
  }, {
    theme: 'ocean', routing: 'smart', canvas: { mode: 'layered', snap: true },
    nodeStyles: new Map([['pay', { color: '#087f73' }], ['ledger', { icon: 'database' }]]),
  }),
}
function remember() {
  archive.value = [shared, ...archive.value].slice(0, 5)
  selected.value = shared.version
}

if (props.versions) {
  remember()
  shared = { version: 'v' + ++version, workspace: structuredClone(shared.workspace) }
  shared.workspace.data.nodes.find(node => node.id === 'pay')!.label = '支付中心'
}

// This page owns a short-lived document. Both sessions perform conditional writes.
const storage: WorkspaceStorage = {
  async load() { return structuredClone(shared) },
  async save(workspace, expected) {
    if (expected !== shared.version) return { status: 'conflict', current: structuredClone(shared) }
    if (props.versions) remember()
    shared = { version: 'v' + ++version, workspace }
    return { status: 'saved', version: shared.version }
  },
}
const session = createWorkspaceSession(shared, storage)
const { instance, plugins, editor, getSnapshot } = session
const state = shallowRef(getSnapshot())
const graph = shallowRef(instance.getSnapshot())
const stop = session.subscribe(() => { state.value = getSnapshot() })
const stopGraph = instance.subscribe(event => { graph.value = event.current })
const merge = computed(() => state.value.remoteVersion ? session.previewMerge(state.value).workspace : undefined)
const busy = computed(() => ['saving', 'loading'].includes(state.value.status))
const archived = computed(() => archive.value.find(item => item.version === selected.value))
const previousName = computed(() => archived.value?.workspace.data.nodes.find(n => n.id === 'pay')?.label)
const currentName = computed(() => graph.value.data.nodes.find(n => n.id === 'pay')?.label)
const sameContent = computed(() => {
  const entry = archived.value
  return entry && !state.value.dirty && JSON.stringify(entry.workspace) === JSON.stringify(shared.workspace)
})
const label = computed(() => {
  if (busy.value) return '正在同步'
  if (state.value.remoteVersion) return '版本冲突'
  if (state.value.error) return '保存失败'
  return state.value.dirty ? '有未保存的修改' : '已保存'
})

function move() {
  const point = canvas.value?.getPositions().get('pay')
  if (!point) return
  const positions = new Map(editor.getSnapshot().positions)
  if (positions.has('pay')) positions.delete('pay')
  else positions.set('pay', narrow.value ? { x: point.x + 78, y: point.y } : { x: point.x, y: point.y + 90 })
  editor.onPositions(positions)
}

async function rename() {
  const peer = createWorkspaceSession(shared, storage)
  try {
    const name = shared.workspace.data.nodes.find(node => node.id === 'pay')?.label
    peer.editor.apply({ type: 'updateNode', id: 'pay', changes: { label: name === '支付服务' ? '支付中心' : '支付服务' } })
    await peer.save()
    await session.refresh()
  } finally { peer.dispose() }
}

onBeforeUnmount(() => {
  stop()
  stopGraph()
  session.dispose()
})
</script>

<template>
  <section ref="host" class="vp-raw session-demo" aria-label="工作区版本保存示例">
    <header>
      <div class="doc">
        <strong>支付链路</strong>
        <code>{{ state.version }}</code>
        <span role="status" :data-changed="state.dirty || !!state.remoteVersion">{{ label }}</span>
      </div>
      <div v-if="!versions" class="actions">
        <button type="button" :disabled="graph.mode !== '2d' || busy" @click="move">调整位置</button>
        <button type="button" :disabled="busy || !!state.remoteVersion" @click="rename">同事改名</button>
      </div>
    </header>
    <div v-if="versions && archived" class="archive">
      <label>历史版本
        <select v-model="selected">
          <option v-for="entry in archive" :key="entry.version" :value="entry.version">{{ entry.version }}</option>
        </select>
      </label>
      <span v-if="state.dirty" class="compare">可撤销，保存后生成新版本</span>
      <span v-else-if="sameContent" class="compare">所选版本与当前内容相同</span>
      <span v-else-if="currentName === previousName" class="compare">还原画布设置与位置</span>
      <span v-else class="compare">{{ currentName }} <span aria-hidden="true">→</span> {{ previousName }}</span>
      <div class="actions">
        <button type="button" class="primary"
          :disabled="busy || state.dirty || graph.mode !== '2d' || sameContent"
          @click="session.restore(state, archived.workspace)">还原 {{ selected }}</button>
      </div>
    </div>
    <div v-if="state.remoteVersion" class="conflict" role="alert">
      <span>同事已将节点改名，远端版本为 <b>{{ state.remoteVersion }}</b>。合并可以保留你调整的位置。</span>
      <div class="actions">
        <button v-if="merge" type="button" class="primary" @click="session.resolve(state, merge)">合并修改</button>
        <button type="button" @click="session.resolve(state, 'remote')">使用远端</button>
      </div>
    </div>
    <GraphCanvas v-if="ready" ref="canvas" :instance="instance" :plugins="plugins" :workspace-editor="editor"
      :read-only="false" :light="!isDark" :layout="{ direction: narrow ? 'TB' : 'LR', gapX: 215, gapY: 124 }"
      :style="{ height: narrow ? '472px' : '340px' }" :motion="{ layout: 300 }" locale="zh-CN" />
  </section>
</template>

<style scoped>
.session-demo {
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
  margin: 20px 0 12px;
  font-size: 14px;
}
header, .doc, .actions, .conflict, .archive { display: flex; align-items: center; flex-wrap: wrap; gap: 8px }
header, .conflict { padding: 12px 14px; justify-content: space-between; border-bottom: 1px solid var(--vp-c-divider) }
code { background: var(--vp-c-default-soft); border-radius: 4px; padding: 0 5px; font-size: 12px }
.doc span { font-size: 13px; color: var(--vp-c-brand-1) }
.doc span::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: currentColor; margin: 0 5px 2px 0 }
.doc [data-changed=true] { color: var(--vp-c-warning-1) }
.actions button {
  padding: 4px 12px;
  min-height: 34px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 13px;
  font-weight: 500;
  border-radius: 6px;
}
.actions button:enabled:hover { border-color: var(--vp-c-brand-1); color: var(--vp-c-brand-1) }
.actions .primary { background: var(--vp-c-brand-3); color: var(--vp-c-white); border-color: transparent }
.actions .primary:enabled:hover { background: var(--vp-c-brand-2); color: var(--vp-c-white) }
.actions button:disabled { opacity: .5; cursor: default }
.conflict { font-size: 13px; line-height: 1.6; background: var(--vp-c-warning-soft) }
.conflict span { flex: 1 1 270px }
.archive {
  padding: 10px 14px;
  background: var(--vp-c-default-soft);
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 13px;
}
.archive label { display: flex; gap: 8px; align-items: center; color: var(--vp-c-text-2) }
.archive select {
  appearance: auto;
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  padding: 5px 8px;
  color: var(--vp-c-text-1);
}
.compare { flex: 1 0 auto; text-align: center }
@media (max-width: 640px) {
  .archive { justify-content: space-between }
  .compare { order: 1; width: 100%; text-align: left }
}
</style>
