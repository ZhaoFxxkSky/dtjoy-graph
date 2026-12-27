<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import {
  createGraphWorkspace, createWorkspaceSync, mergeGraphWorkspaces,
  type WorkspaceStorage, type WorkspaceSync, type WorkspaceSyncState, type WorkspaceVersion,
} from 'dtjoy-graph/headless'

// 两个客户端共享同一份内存数据。检查版本和写入之间没有异步操作。
function memoryStorage(): WorkspaceStorage {
  let version = 1
  let current: WorkspaceVersion = {
    version: 'v1',
    workspace: createGraphWorkspace({
      version: 2,
      layers: [{ id: 'api', name: '应用服务' }],
      nodes: [{
        id: 'orders', layer: 'api', label: '订单服务',
        attrs: { owner: '交易组', timeout: 1, retries: 0 },
      }],
      relations: [],
    }),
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
const node = computed(() => (saved.value?.workspace ?? result.value?.workspace)?.data.nodes[0])

async function run() {
  busy.value = true
  error.value = ''
  saved.value = review.value = undefined
  choices.value = new Map()
  try {
    const store = memoryStorage()
    const base = await store.load()
    client = createWorkspaceSync(base, store)
    const other = createWorkspaceSync(base, store)
    for (const sync of [client, other]) {
      const draft = sync.snapshot().local
      const order = draft.data.nodes[0]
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
  choices.value = new Map(choices.value).set(key, side)
}

async function confirm() {
  const merged = result.value?.workspace
  if (!merged || saved.value || busy.value) return
  busy.value = true
  try {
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
  <section class="vp-raw sync-demo" aria-label="两个客户端的版本冲突演示">
    <div class="bar">
      <strong>{{ saved ? '已保存合并结果' : '订单服务 · 修改复核' }}</strong>
      <button class="reset" type="button" :disabled="busy" @click="run">重新演示</button>
    </div>
    <div v-if="review?.remote && result" class="workflow">
      <div class="versions">
        <span>A 的草稿基于 <b>{{ review.base.version }}</b></span>
        <span>B 已保存至 <b>{{ review.remote.version }}</b></span>
      </div>

      <div v-for="item in result.conflicts" :key="item.key" role="group"
           :aria-label="fields[item.field ?? '']" class="field">
        <div class="caption">
          <strong>{{ fields[item.field ?? ''] }}</strong>
          <span>原值 {{ item.base }}</span>
        </div>
        <div class="options">
          <button v-for="side in sides" :key="side" type="button" class="option"
                  :aria-pressed="choices.get(item.key) === side"
                  :disabled="busy || !!saved || !!error" @click="select(item.key, side)">
            <span class="author">{{ names[side] }}</span>
            {{ item[side] }}
            <span class="mark" aria-hidden="true">{{ choices.get(item.key) === side ? '✓' : '' }}</span>
          </button>
        </div>
      </div>

      <div class="summary" aria-live="polite">
        <strong v-if="node">{{ saved ? saved.version + ' 已保存' : '合并预览' }} · {{ node.label }} · {{ node.attrs?.owner }}</strong>
        <strong v-else>自动保留两项独立修改</strong>
        <div>A 的超时设置 {{ node?.attrs?.timeout ?? review.local.data.nodes[0].attrs?.timeout }} 秒
          · B 的重试设置 {{ node?.attrs?.retries ?? review.remote.workspace.data.nodes[0].attrs?.retries }} 次</div>
      </div>
      <div v-if="!saved" class="bar actions">
        <span role="status">{{ remaining ? '还需选择 ' + remaining + ' 项' : '已完成选择' }}</span>
        <button type="button" class="save" :disabled="!result.workspace || busy || !!error" @click="confirm">
          确认合并并保存
        </button>
      </div>
    </div>
    <div v-if="error || result?.invalid" role="alert">{{ error || result?.invalid }}</div>
  </section>
</template>

<style scoped>
.sync-demo {
  --brand: #00836c;
  --ink: var(--vp-c-text-1, #1a302c);
  --muted: var(--vp-c-text-2, #536861);
  --line: var(--vp-c-divider, #dce6e3);
  --soft: var(--vp-c-bg-soft, #f4f7f6);
  --tint: color-mix(in srgb, var(--brand) 9%, var(--vp-c-bg, white));
  --accent: color-mix(in srgb, var(--brand) 68%, var(--ink));
  padding: clamp(14px, 3vw, 24px);
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--vp-c-bg, white);
  color: var(--ink);
  font-size: 14px;
  line-height: 1.6;
  margin-block: 18px;
  container-type: inline-size;
}
.sync-demo, .sync-demo * { box-sizing: border-box; }
.sync-demo button {
  font: inherit;
  cursor: pointer;
  border: none;
  background: transparent;
  color: inherit;
}
.sync-demo button:focus-visible { outline: 3px solid var(--brand); outline-offset: 3px; }
.sync-demo button:disabled { cursor: default; }
.bar, .versions, .caption, .option { display: flex; align-items: center; gap: 10px; }
.bar { justify-content: space-between; flex-wrap: wrap; }
.bar strong { font-size: 17px; }
.sync-demo .reset { padding: 5px 0; color: var(--accent); }
.sync-demo .reset:hover { text-decoration: underline; }
.workflow { display: grid; gap: 18px; margin-top: 10px; }
.versions, .caption span, .actions span { font-size: 13px; color: var(--muted); }
.versions { flex-wrap: wrap; gap: 5px 16px; }
.versions b { font-weight: 600; color: var(--ink); }
.caption { margin-bottom: 7px; }
.options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.sync-demo .option {
  text-align: left;
  border: 1px solid var(--line);
  padding: 10px 12px;
  border-radius: 10px;
  font-weight: 550;
}
.option:hover:not(:disabled), .option[aria-pressed="true"] { border-color: var(--brand); }
.option[aria-pressed="true"] { background: var(--tint); }
.author, .mark {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: var(--soft);
  font-size: 12px;
  color: var(--muted);
}
.mark { margin-left: auto; border-radius: 50%; width: 18px; height: 18px; border: 1px solid var(--line); }
.option[aria-pressed="true"] .mark { background: var(--brand); color: white; border-color: var(--brand); }
.summary { padding: 12px 14px; background: var(--soft); border-radius: 10px; }
.summary div { font-size: 13px; color: var(--muted); margin-top: 3px; }
.sync-demo .save { background: var(--brand); padding: 9px 16px; border-radius: 9px; color: white; }
.sync-demo .save:disabled { color: var(--muted); background: var(--soft); }
.sync-demo .save:hover:enabled { background: #006c59; }
[role="alert"] { color: var(--vp-c-danger-1, #b33326); margin-top: 10px; }
@container (max-width: 360px) {
  .options { grid-template-columns: 1fr; gap: 6px; }
  .actions .save { width: 100%; }
}
</style>
