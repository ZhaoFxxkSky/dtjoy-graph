<script setup lang="ts">
import { commerce } from './commerce'
import CommerceGraph from './CommerceGraph.vue'
import { computed, onMounted, ref, shallowRef } from 'vue'
import {
  createGraphWorkspace, createWorkspaceSync, mergeGraphWorkspaces,
  type StrataData, type WorkspaceStorage, type WorkspaceSync, type WorkspaceSyncState, type WorkspaceVersion,
} from 'dtjoy-graph/headless'

// 两个客户端共享同一份内存数据。检查版本和写入之间没有异步操作。
function memoryStorage(): WorkspaceStorage {
  let version = 1
  let current: WorkspaceVersion = {
    version: 'v1',
    workspace: createGraphWorkspace(commerce),
  }
  return {
    async load() { return structuredClone(current) },
    async save(workspace, expected) {
      if (expected !== current.version) return { status: 'conflict', current: structuredClone(current) }
      current = { version: 'v' + ++version, workspace: structuredClone(workspace) }
      return { status: 'saved', version: current.version }
    },
  }
}

type Choice = 'local' | 'remote'
const sides = ['local', 'remote'] as const
const names = { local: 'A', remote: 'B' }
const fields: Record<string, string> = { label: '服务名称', 'attrs.owner': '负责团队' }
const choices = shallowRef(new Map<string, Choice>())
const review = shallowRef<WorkspaceSyncState>()
const saved = shallowRef<WorkspaceVersion>()
const busy = ref(false)
const error = ref('')
let client: WorkspaceSync

// 保存后仍用原来那组三份快照展示选择记录。
const result = computed(() => {
  const draft = review.value
  if (draft?.remote) {
    return mergeGraphWorkspaces(draft.base.workspace, draft.local, draft.remote.workspace, choices.value)
  }
})
const remaining = computed(() => result.value?.conflicts.filter(c => !choices.value.has(c.key)).length ?? 0)
const selected = ref('orders')
const version = ref<'base'|'local'|'remote'|'preview'>('preview')
const orderOf = (data: StrataData) => data.nodes.find(n => n.id === 'orders')!
const versions = [
  ['base','原始 v1'], ['local','草稿 A'], ['remote','共享 v2'], ['preview','合并结果'],
] as const

// Undecided fields keep their base value for display only. Only a real merge result may be saved.
const preview = computed(() => {
  const state = review.value
  const resultData = saved.value?.workspace.data ?? result.value?.workspace?.data
  if (resultData || !state?.remote) return resultData ?? commerce
  const data = structuredClone(state.base.workspace.data)
  const node = orderOf(data)
  const local = orderOf(state.local.data)
  const remote = orderOf(state.remote.workspace.data)
  node.attrs = { ...node.attrs, timeout:local.attrs!.timeout, retries:remote.attrs!.retries }
  for (const conflict of result.value?.conflicts ?? []) {
    const side = choices.value.get(conflict.key)
    if (!side) continue
    const value = side === 'local' ? local : remote
    if (conflict.field === 'label') node.label = value.label
    if (conflict.field === 'attrs.owner') node.attrs = { ...node.attrs, owner:value.attrs!.owner }
  }
  return data
})
const graph = computed(() => {
  const state = review.value
  if (!state?.remote) return commerce
  if (version.value === 'base') return state.base.workspace.data
  if (version.value === 'local') return state.local.data
  if (version.value === 'remote') return state.remote.workspace.data
  return preview.value
})
const order = computed(() => orderOf(graph.value))
const merged = computed(() => orderOf(preview.value))
const duration = computed(() => Number(order.value.attrs?.timeout) * (1 + Number(order.value.attrs?.retries)))

async function run() {
  busy.value = true
  error.value = ''
  saved.value = review.value = undefined
  choices.value = new Map()
  version.value = 'preview'
  selected.value = 'orders'
  try {
    const store = memoryStorage()
    const base = await store.load()
    client = createWorkspaceSync(base, store)
    const other = createWorkspaceSync(base, store)
    for (const sync of [client, other]) {
      const draft = sync.snapshot().local
      const order = orderOf(draft.data)
      order.label = sync === client ? '订单中心' : '订单管理'
      order.attrs = sync === client
        ? { ...order.attrs, owner: '履约组', timeout: 3 }
        : { ...order.attrs, owner: '平台组', retries: 2 }
      sync.edit(draft)
    }
    await other.save()
    await client.save()
    review.value = client.snapshot()
    if (!review.value.remote) error.value = '未收到冲突版本，请重新演示。'
  } finally {
    busy.value = false
  }
}

function select(key: string, side: Choice) {
  version.value = 'preview'
  selected.value = 'orders'
  choices.value = new Map(choices.value).set(key, side)
}

async function confirm() {
  const merged = result.value?.workspace
  if (!merged || saved.value || busy.value) return
  busy.value = true
  try {
    version.value = 'preview'
    selected.value = 'orders'
    client.resolve(merged)
    await client.save()
    const state = client.snapshot()
    if (state.status === 'ready' && !state.dirty) saved.value = state.base
    else error.value = state.error ?? '保存未完成，请重新演示。'
  } finally {
    busy.value = false
  }
}

onMounted(run)
</script>

<template>
  <section class="vp-raw case-board sync-demo" aria-label="订单服务版本冲突复核">
    <div class="case-title">
      <span class="case-symbol"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M6 8v8m12-8c0 6-12 2-12 8"/></svg></span>
      <strong>订单服务变更</strong>
      <span class="case-meta">共享版本 {{ saved?.version ?? review?.remote?.version }}</span>
      <button class="case-reset" type="button" :disabled="busy" @click="run">重新演示</button>
    </div>
    <div v-if="review?.remote && result" class="case-layout">
      <div class="case-compare">
        <div class="case-segment versions" role="group" aria-label="对比版本">
          <button v-for="[id,title] in versions" :key="id" :aria-pressed="version===id"
            @click="version=id; selected='orders'">{{ id==='preview' && saved ? '已保存 '+saved.version : title }}</button>
        </div>
        <CommerceGraph :data="graph" :selected="selected" @pick="selected=$event">
          <div class="case-stats">
            <span>订单服务负责人<b>{{ order.attrs?.owner }}</b></span>
            <span>超时<b>{{ order.attrs?.timeout }} 秒</b></span>
            <span>重试<b>{{ order.attrs?.retries }} 次</b></span>
            <span>累计超时上限<b>{{ duration }} 秒</b></span>
          </div>
        </CommerceGraph>
      </div>
      <div class="case-panel">
        <div class="case-line">
          <strong>{{ saved ? '合并已完成' : '处理字段冲突' }}</strong>
          <span role="status" :class="remaining ? 'pending':'done'">{{ remaining ? '还需选择 ' + remaining + ' 项' : (saved ? '已保存' : '已完成选择') }}</span>
        </div>
        <div class="hint">A 的草稿基于 {{ review.base.version }}，B 已先保存到 {{ review.remote.version }}。逐项选择要保留的值。</div>
        <div class="field" v-for="item in result.conflicts" :key="item.key" role="group" :aria-label="fields[item.field ?? '']">
          <div class="case-line">
            <strong>{{ fields[item.field ?? ''] }}</strong>
            <span class="hint">原值 {{ item.base }}</span>
          </div>
          <div class="options">
            <button v-for="side in sides" :key="side" class="option" type="button"
              :aria-pressed="choices.get(item.key)===side" :disabled="busy || !!saved || !!error"
              @click="select(item.key,side)">
              <span>{{ names[side] }}</span>{{ item[side] }}
              <b aria-hidden="true">{{ choices.get(item.key)===side ? '✓' : '' }}</b>
            </button>
          </div>
        </div>
        <div class="summary" aria-live="polite">
          <strong>{{ saved ? saved.version+' 已保存' : '合并预览' }} · {{ merged.label }} · {{ merged.attrs?.owner }}</strong>
          <div>A 的超时设置 {{ merged.attrs?.timeout }} 秒 · B 的重试设置 {{ merged.attrs?.retries }} 次</div>
          <small v-if="remaining">未决定的字段暂时显示原值。</small>
        </div>
        <button v-if="!saved" class="save" type="button" :disabled="!result.workspace || busy || !!error"
          @click="confirm">确认合并并保存</button>
        <div class="done" v-else>两个客户端的修改已合并到 {{ saved.version }}。可切换版本检查差异。</div>
      </div>
    </div>
    <div v-if="error || result?.invalid" role="alert">{{ error || result?.invalid }}</div>
  </section>
</template>
