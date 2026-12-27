<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, toRaw } from 'vue'
import type { WorkspaceNodeTemplate } from 'dtjoy-graph/headless'
import type { TemplateLibrary } from './playground-library'
import { decodeTemplates, encodeTemplates, mergeTemplates, templateFileLimit } from './playground-palette'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{ library: TemplateLibrary; templates: WorkspaceNodeTemplate[]; editable: boolean }>()
const emit = defineEmits<{ change: [templates: WorkspaceNodeTemplate[]] }>()
const { enabled, damaged, conflict, issue } = props.library
const dialog = ref<HTMLDialogElement>()
const input = ref<HTMLInputElement>()
const clearing = ref(false)
const pending = shallowRef<WorkspaceNodeTemplate[]>()
const reading = ref(false)
const error = ref('')
const notice = ref('')
let request = 0

function reset() {
  request++
  reading.value = clearing.value = false
  error.value = notice.value = ''
  pending.value = undefined
}
function open() {
  reset()
  dialog.value?.showModal()
  dialog.value?.scrollTo(0, 0)
}
function toggle() {
  reset()
  if (enabled.value || damaged.value) clearing.value = true
  else props.library.save()
}
function clear() {
  reset()
  props.library.clear()
  if (!issue.value) notice.value = '已清除本机副本，当前页模板仍可使用。'
}
async function load() {
  const file = input.value?.files?.[0]
  if (!file || !input.value || !props.editable) return
  input.value.value = ''
  reset()
  const token = request
  reading.value = true
  try {
    if (file.size > templateFileLimit) throw new Error('模板库文件不能超过 1 MiB。')
    const text = await file.text()
    if (token !== request) return
    const incoming = decodeTemplates(text)
    if (!incoming.length) throw new Error('文件中没有自定义模板。')
    mergeTemplates(toRaw(props.templates), incoming)
    pending.value = incoming
  } catch (e) {
    if (token === request) error.value = (e instanceof Error ? e.message : '读取失败。') + ' 当前模板未更改。'
  } finally {
    if (token === request) reading.value = false
  }
}
function merge() {
  if (!pending.value || !props.editable) return
  try {
    const next = mergeTemplates(toRaw(props.templates), pending.value)
    emit('change', next)
    notice.value = '已导入 ' + pending.value.length + ' 个模板。'
    pending.value = undefined
  } catch (e) {
    error.value = e instanceof Error ? e.message : '无法合并模板。'
  }
}
function download(backup = false) {
  try {
    const text = backup ? props.library.backup() : encodeTemplates(toRaw(props.templates))
    if (text === null) return
    const url = URL.createObjectURL(new Blob([text], { type:'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.download = backup ? 'templates-backup.json' : 'templates.dtjoy.json'
    link.href = url
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 5000)
  } catch (e) { error.value = e instanceof Error ? e.message : '无法导出模板库。' }
}
onBeforeUnmount(reset)
defineExpose({ open })
</script>

<template>
  <dialog ref="dialog" class="pg-dialog pg-library-dialog" aria-labelledby="pg-library-title" @close="reset">
    <div class="pg-modal-top">
      <h2 id="pg-library-title"><PlayIcon name="folder" />管理模板库</h2>
      <button type="button" class="pg-close" aria-label="关闭" @click="dialog?.close()"><PlayIcon name="close" /></button>
    </div>
    <p>本页有 {{ templates.length }} 个自定义模板。模板库含端口、样式和默认属性，请先检查敏感信息。</p>
    <div class="pg-switches">
      <button role="switch" :aria-checked="enabled" :disabled="damaged || conflict || clearing || reading"
        @click="toggle">在本机保存<i /></button>
    </div>
    <p>开启后自动保存到当前浏览器，刷新时恢复。关闭时可清除本机副本，当前页模板仍保留。</p>
    <div v-if="issue" class="pg-feedback error" role="alert">{{ issue }}</div>
    <div v-if="damaged && !conflict && !clearing" class="pg-library-actions">
      <button class="pg-btn" @click="download(true)">备份原文件</button>
      <button class="pg-btn pg-danger" @click="toggle">清除损坏副本</button>
    </div>
    <button v-else-if="issue && enabled && !conflict && !clearing" class="pg-btn" @click="library.save()">重试保存</button>
    <div v-if="clearing" class="pg-library-confirm">
      <strong>关闭并清除本机模板库副本？</strong>
      <p>当前页的模板不会被删除。刷新后需要重新导入。</p>
      <div class="pg-library-actions">
        <button class="pg-btn" @click="reset">取消</button>
        <button class="pg-btn pg-danger" @click="clear">关闭并清除</button>
      </div>
    </div>
    <div v-else class="pg-library-file">
      <strong>模板库文件</strong>
      <p>JSON 文件不超过 1 MiB。导入会合并新模板，遇到相同类型时整批取消。</p>
      <input ref="input" hidden type="file" accept=".json,application/json" @change="load">
      <div class="pg-library-actions">
        <button class="pg-btn" :disabled="!editable || reading" @click="input?.click()">
          <PlayIcon name="upload" />导入模板库
        </button>
        <button class="pg-btn" :disabled="!templates.length" @click="download()">
          <PlayIcon name="download" />导出模板库
        </button>
      </div>
      <div v-if="pending" class="pg-library-confirm">
        <strong>准备添加 {{ pending.length }} 个模板</strong>
        <p>{{ pending.slice(0, 4).map(t => t.label).join('、') }}{{ pending.length > 4 ? '…' : '' }}</p>
        <div class="pg-library-actions">
          <button class="pg-btn" @click="reset">取消</button>
          <button class="pg-btn primary" :disabled="!editable" @click="merge">确认合并</button>
        </div>
      </div>
    </div>
    <div v-if="error" role="alert" class="pg-feedback error">{{ error }}</div>
    <div v-else-if="reading || notice" role="status" class="pg-feedback">{{ reading ? '正在读取文件…' : notice }}</div>
  </dialog>
</template>

<style scoped>
.pg-dialog.pg-library-dialog { width:min(440px,94vw); font-size:13px }
.pg-library-dialog .pg-switches button { width:100%; font-weight:580; color:var(--pg-ink) }
.pg-library-dialog .pg-feedback { margin:12px 0 0; line-height:1.7 }
.pg-library-actions { display:flex; gap:8px; flex-wrap:wrap }
.pg-library-actions button { flex:1; font-size:13px; padding-inline:7px }
.pg-library-confirm,.pg-library-file {
  border-top:1px solid var(--pg-line); margin-top:16px; padding-top:16px; overflow-wrap:anywhere;
}
.pg-library-dialog .pg-feedback + :is(.pg-library-actions,button) { margin-top:10px }
</style>
