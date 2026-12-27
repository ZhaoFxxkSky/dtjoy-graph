<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { withBase } from 'vitepress'
import type { StrataData, WorkspacePosition, WorkspaceNodeStyle, WorkspaceEdgeStyle, WorkspaceFrame } from 'dtjoy-graph/headless'
import { graphByteLimit, inspectGraph, type GraphDiagnostic } from './playground-validation'
import { locateJson } from './json-location'
import PlayDiagnostics from './PlayDiagnostics.vue'
import { generateSource, type PlayOptions } from './playground-code'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{
  data: StrataData
  options: PlayOptions
  points?: ReadonlyMap<string, WorkspacePosition>
  styles: ReadonlyMap<string, WorkspaceNodeStyle>
  edgeStyles?: ReadonlyMap<string, WorkspaceEdgeStyle>
  frames?: ReadonlyMap<string, WorkspaceFrame>
  lockedIds?: string[]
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
  framework.value, props.data, props.options, props.points, props.styles, props.edgeStyles, props.frames, packageMode.value, props.lockedIds,
))
const draft = ref('')
const fileError = ref('')
const notice = ref('')
const reading = ref(false)
let operation = 0
const checked = computed(() => inspectGraph(draft.value))
const errorCount = computed(() => checked.value.issues.filter(issue => issue.level === 'error').length)
const warningCount = computed(() => checked.value.issues.length - errorCount.value)
const canLocate = (issue: GraphDiagnostic) => !!issue.path || issue.offset !== undefined
const showIssues = computed(() => !fileError.value && !reading.value && checked.value.issues.some(canLocate))
const position = ref('')
const practice = ref(false)
watch(draft, () => { position.value = '' })

function jump(issue: GraphDiagnostic) {
  const el = editor.value
  if (!el) return
  // Textarea normalizes CRLF. Resolve the range against its actual value.
  const text = el.value
  let start: number, end: number
  if (issue.path) {
    const range = locateJson(text, issue.path)
    if (!range) return
    start = range.start
    end = range.end
  } else {
    if (issue.offset === undefined) return
    start = draft.value.slice(0, issue.offset).replace(/\r\n?/g, '\n').length
    end = Math.min(start + 1, text.length)
  }
  const lines = text.slice(0, start).split('\n')
  const prefix = lines.at(-1)!
  position.value = `${lines.length} 行 ${prefix.length + 1} 列`
  el.focus({ preventScroll: true })
  el.setSelectionRange(start, end)
  const css = getComputedStyle(el)
  el.scrollTop = Math.max(0, (lines.length - 1) * parseFloat(css.lineHeight) - el.clientHeight / 3)
  const context = document.createElement('canvas').getContext('2d')
  if (context) {
    context.font = css.fontSize + ' ' + css.fontFamily
    el.scrollLeft = Math.max(0, context.measureText(prefix.replace(/\t/g, '  ')).width - el.clientWidth / 3)
  }
  el.scrollIntoView({ block: 'nearest' })
}
function pretty(value: unknown) {
  const text = JSON.stringify(value, null, 2)
  return new TextEncoder().encode(text).length <= graphByteLimit ? text : JSON.stringify(value)
}
async function open(next: 'data' | 'code', example = false) {
  operation++
  fileError.value = notice.value = ''
  reading.value = false
  view.value = next
  practice.value = example
  position.value = ''
  if (next === 'data') draft.value = pretty(example ? {
    version: 2,
    layers: [{ id: 'api', name: '服务' }],
    nodes: [
      { id: 'order', label: '订单服务', layer: 'api' },
      { id: 'pay', label: '支付服务', layer: 'api', importance: 1.4 },
    ],
    relations: [
      { id: 'charge', source: 'order', target: 'payments' },
      { id: 'retry', source: 'pay', target: 'pay' },
    ],
  } : props.data)
  await nextTick()
  popup.value?.showModal()
  popup.value?.scrollTo(0,0)
  if (next === 'data' && editor.value) {
    if (example && checked.value.issues.length) jump(checked.value.issues[0])
    else {
      editor.value.focus({ preventScroll: true })
      editor.value.setSelectionRange(0, 0)
      editor.value.scrollTo(0, 0)
    }
  }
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
    if (file.size > graphByteLimit) {
      fileError.value = '文件超过 256 KiB，原有内容已保留。请选择更小的 JSON 文件。'
      return
    }
    const text = await file.text()
    if (token === operation) {
      practice.value = false
      draft.value = text
    }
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
      <p v-if="practice">定位练习 · 点击问题选中对应值。将 <code>"payments"</code> 改为 <code>"pay"</code>，将 <code>1.4</code> 改为 <code>0.8</code>。自环提示可保留，取消即可回到原图。</p>
      <p v-else>支持 v2 图数据，最多 60 个节点、200 条关系、256 KiB。应用后按 ID 保留位置、样式及分组成员，移除空框。下载的 JSON 仅含图数据。</p>
      <div class="pg-tools">
        <input ref="fileInput" hidden type="file" accept=".json,application/json" @change="readFile">
        <button :disabled="reading" @click="fileInput?.click()"><PlayIcon name="upload" />导入 JSON</button>
        <button :disabled="!valid" @click="format">格式化</button>
        <button :disabled="!valid" @click="download('graph.json', draft)"><PlayIcon name="download" />下载数据</button>
      </div>
      <textarea ref="editor" v-model="draft" class="pg-text" spellcheck="false" aria-label="图数据 JSON"
        :class="{ 'has-issues': showIssues }" wrap="off" :aria-invalid="!checked.ok" aria-describedby="pg-check"
        :readonly="reading" @input="fileError = ''" @click="position = ''" @keydown="position = ''" />
      <div id="pg-check" role="status" class="pg-feedback" :class="{error: !valid && !reading, 'with-list':showIssues}">
        <template v-if="reading">正在读取文件…</template>
        <template v-else-if="fileError">{{ fileError }}</template>
        <template v-else-if="!checked.ok && !showIssues">{{ checked.issues[0].message }}</template>
        <template v-else>
          <template v-if="checked.ok">校验通过 · {{ checked.data.nodes.length }} 个节点 · {{ checked.data.relations.length }} 条关系</template>
          <template v-else>JSON 校验 · {{ errorCount }} 个错误</template>
          <span v-if="warningCount" class="pg-warning"> · {{ warningCount }} 条提示</span>
          <span v-if="showIssues" class="pg-issue-hint"> · {{ position || '点击定位' }}</span>
        </template>
      </div>
      <PlayDiagnostics v-if="showIssues" :issues="checked.issues" @locate="jump" />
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
.pg-text.has-issues { height:clamp(160px,30dvh,345px) }
.pg-text.has-issues::selection { background:var(--vp-c-brand-2); color:white }
.pg-feedback.with-list { margin-bottom:7px }
.pg-issue-hint { color:var(--pg-muted); font-variant-numeric:tabular-nums }
@media (max-height:660px) {
  .pg-dialog p { line-height:1.45; margin:6px 0 }
  .pg-text.has-issues { height:clamp(140px,25dvh,165px) }
}
@media (max-width: 500px) {
  .dt-play .pg-code-tools { gap:8px }
  .pg-code-tools .pg-segments { flex:1; min-width:0 }
  .pg-code-tools .pg-segments button { flex:1; width:auto; white-space:nowrap }
  .pg-code-tools code { display:none }
}
</style>
