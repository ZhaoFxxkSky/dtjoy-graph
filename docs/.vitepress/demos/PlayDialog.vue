<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { withBase } from 'vitepress'
import type { StrataData, WorkspacePosition, WorkspaceNodeStyle, WorkspaceEdgeStyle, WorkspaceFrame } from 'dtjoy-graph/headless'
import { parseGraph } from './playground-data'
import { generateSource, type PlayOptions } from './playground-code'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{
  data: StrataData
  options: PlayOptions
  points?: ReadonlyMap<string, WorkspacePosition>
  styles: ReadonlyMap<string, WorkspaceNodeStyle>
  edgeStyles?: ReadonlyMap<string, WorkspaceEdgeStyle>
  frames?: ReadonlyMap<string, WorkspaceFrame>
}>()
const emit = defineEmits<{ apply: [data: StrataData] }>()
const popup = ref<HTMLDialogElement>()
const editor = ref<HTMLTextAreaElement>()
const fileInput = ref<HTMLInputElement>()
const view = ref<'code' | 'data'>('data')
const framework = ref<'vue' | 'react'>('vue')
const packageMode = ref<'full' | 'split'>('full')
const filename = computed(() => framework.value === 'vue' ? 'App.vue' : 'App.tsx')
const code = computed(() => generateSource(
  framework.value, props.data, props.options, props.points, props.styles, props.edgeStyles, props.frames, packageMode.value,
))
const draft = ref('')
const fileError = ref('')
const notice = ref('')
const reading = ref(false)
let operation = 0
const checked = computed(() => {
  try {
    return { ok: true as const, ...parseGraph(draft.value) }
  } catch (err) {
    return { ok: false as const, reason: err instanceof Error ? err.message : '无法读取图数据。' }
  }
})
function pretty(value: unknown) {
  const text = JSON.stringify(value, null, 2)
  return new TextEncoder().encode(text).length <= 262144 ? text : JSON.stringify(value)
}
async function open(next: 'data' | 'code') {
  operation++
  fileError.value = notice.value = ''
  reading.value = false
  view.value = next
  if (next === 'data') draft.value = pretty(props.data)
  await nextTick()
  popup.value?.showModal()
  popup.value?.scrollTo(0,0)
  if (next === 'data') editor.value?.focus()
}
defineExpose({ open })

async function readFile() {
  const file = fileInput.value?.files?.[0]
  if (!file || !fileInput.value) return
  fileInput.value.value = ''
  const token = ++operation
  fileError.value = ''
  reading.value = true
  try {
    if (file.size > 256 * 1024) {
      fileError.value = '文件超过 256 KiB，原有内容已保留。请选择更小的 JSON 文件。'
      return
    }
    const text = await file.text()
    if (token === operation) draft.value = text
  } catch {
    if (token === operation) fileError.value = '无法读取文件，请检查文件权限后再试。'
  } finally {
    if (token === operation) reading.value = false
  }
}
const valid = computed(() => checked.value.ok && !reading.value && !fileError.value)
function apply() {
  if (!valid.value || !checked.value.ok) return
  emit('apply', checked.value.data)
  popup.value?.close()
}
function format() {
  if (checked.value.ok) draft.value = pretty(checked.value.data)
}
function download(name: string, text: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([text], { type:'text/plain;charset=utf-8' }))
  link.download = name
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
async function copy() {
  const token = ++operation
  const text = code.value
  try {
    await navigator.clipboard.writeText(text)
    if (operation === token) notice.value = '已复制 ' + filename.value
  } catch {
    if (operation !== token) return
    editor.value?.select()
    notice.value = '代码已选中，请按 Ctrl / ⌘ + C 复制。'
  }
}
function switchSource(next: 'vue' | 'react' | 'full' | 'split') {
  operation++
  notice.value = ''
  if (next === 'vue' || next === 'react') framework.value = next
  else packageMode.value = next
}
</script>

<template>
  <dialog ref="popup" class="pg-dialog" aria-labelledby="pg-dialog-title" @close="operation++">
    <div class="pg-modal-top">
      <h2 id="pg-dialog-title">{{ view === 'data' ? '编辑图数据' : '导出组件源码' }}</h2>
      <button aria-label="关闭" class="pg-close" @click="popup?.close()"><PlayIcon name="close" /></button>
    </div>
    <template v-if="view === 'data'">
      <p>支持 v2 图数据，最多 60 个节点、200 条关系、256 KiB。应用后按节点和关系 ID 保留位置、样式及仍在图内的分组成员，移除空框。下载的 JSON 仅含图数据。</p>
      <div class="pg-tools">
        <input ref="fileInput" hidden type="file" accept=".json,application/json" @change="readFile">
        <button :disabled="reading" @click="fileInput?.click()"><PlayIcon name="upload" />导入 JSON</button>
        <button :disabled="!valid" @click="format">格式化</button>
        <button :disabled="!valid" @click="download('graph.json', draft)"><PlayIcon name="download" />下载数据</button>
      </div>
      <textarea ref="editor" v-model="draft" class="pg-text" spellcheck="false" aria-label="图数据 JSON"
        :aria-invalid="!checked.ok" aria-describedby="pg-check" :readonly="reading" @input="fileError = ''" />
      <div id="pg-check" role="status" class="pg-feedback" :class="{error: !valid && !reading}">
        <template v-if="reading">正在读取文件…</template>
        <template v-else-if="fileError">{{ fileError }}</template>
        <template v-else-if="!checked.ok">{{ checked.reason }}</template>
        <template v-else>
          校验通过 · {{ checked.data.nodes.length }} 个节点 · {{ checked.data.relations.length }} 条关系
          <div v-if="checked.warnings.length" class="pg-warning">{{ checked.warnings[0] }}{{ checked.warnings.length>1 ? '（共 '+checked.warnings.length+' 条提示）':'' }}</div>
        </template>
      </div>
      <div class="pg-modal-bottom">
        <a :href="withBase('/data.zh-CN.html')" target="_blank" rel="noopener">查看数据格式 <PlayIcon name="arrow" /></a>
        <button class="pg-btn" @click="popup?.close()">取消</button>
        <button class="pg-btn primary" :disabled="!valid" @click="apply">应用数据</button>
      </div>
    </template>
    <template v-else>
      <p>安装组件后，用下面的文件替换项目中的 <code>src/{{ filename }}</code>。源码包含图数据、节点和连线样式、分组框、画布配置及手动坐标，分享前请检查业务信息。</p>
      <div class="pg-tools pg-code-tools">
        <div class="pg-segments" role="group" aria-label="选择框架">
          <button :aria-pressed="framework==='vue'" @click="switchSource('vue')">Vue 3</button>
          <button :aria-pressed="framework==='react'" @click="switchSource('react')">React</button>
        </div>
        <div class="pg-segments" role="group" aria-label="选择安装方式">
          <button :aria-pressed="packageMode==='full'" @click="switchSource('full')">全量包</button>
          <button :aria-pressed="packageMode==='split'" @click="switchSource('split')">分包</button>
        </div>
        <code>{{ filename }}</code>
      </div>
      <textarea :key="framework+packageMode" ref="editor" class="pg-text pg-source" readonly spellcheck="false" wrap="off"
        :aria-label="filename+' 源码'" :value="code" />
      <div class="pg-feedback" role="status">{{ notice || '导出时默认选中第一个节点，不保存当前镜头或选区。' }}</div>
      <div class="pg-modal-bottom">
        <a :href="withBase(packageMode==='split' ? '/guide/packages.html' : '/guide/installation.html')" target="_blank" rel="noopener">
          {{ packageMode==='split' ? '分包安装指南' : '安装指南' }} <PlayIcon name="arrow" />
        </a>
        <button class="pg-btn" @click="copy"><PlayIcon name="copy" />复制代码</button>
        <button class="pg-btn primary" @click="download(filename, code)"><PlayIcon name="download" />下载源码</button>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
@media (max-width: 500px) {
  .dt-play .pg-code-tools { gap:8px }
  .pg-code-tools .pg-segments { flex:1; min-width:0 }
  .pg-code-tools .pg-segments button { flex:1; width:auto; white-space:nowrap }
  .pg-code-tools code { display:none }
}
</style>
