<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { withBase } from 'vitepress'
import { cleanName, decodeDocument, encodeDocument, fileLimit, type WorkspaceDocument } from './playground-file'
import { useWorkspaceSession } from './playground-session'
import type { Frame } from './playground-state'
import type { PlayOptions } from './playground-code'
import PlayIcon from './PlayIcon.vue'
import PlayFilePreview from './PlayFilePreview.vue'

const props = defineProps<{ frame:Frame; initial:()=>PlayOptions }>()
const emit = defineEmits<{
  open:[doc:WorkspaceDocument,name:string]; name:[name:string]; data:[]; code:[]; image:[]
}>()
const { snapshot, enabled, issue, damaged, clearFailed, time, dirty, status, mark, saveDraft, clearDraft } =
  useWorkspaceSession(props, (doc,name) => emit('open',doc,name))
const titles = { save:'保存工作区', open:'打开工作区', clear:'清除本标签页草稿' }
const modal = ref<HTMLDialogElement>()
const picker = ref<HTMLInputElement>()
const filename = ref<HTMLInputElement>()
const mode = ref<keyof typeof titles>('open')
const name = ref('')
const preview = shallowRef<ReturnType<typeof decodeDocument>>()
const busy = ref(false)
const error = ref('')
let request = 0

const downloadName = computed(() => cleanName(name.value))
function open(type:keyof typeof titles) {
  request++
  mode.value = type
  name.value = type === 'save' ? props.frame.name : ''
  preview.value = undefined
  busy.value = false
  error.value = type === 'save' ? snapshot.value.error : ''
  nextTick(() => {
    if (!modal.value?.open) modal.value?.showModal()
    if (type === 'save') filename.value?.select()
  })
}
async function readFile(file?:File) {
  if (!file) return
  const id = ++request
  preview.value = undefined
  name.value = cleanName(file.name) || '工作区'
  busy.value = true
  error.value = ''
  try {
    if (file.size > fileLimit) throw new Error('工作区文件不能超过 1 MiB。')
    const text = await file.text()
    if (id === request) preview.value = decodeDocument(text,props.initial())
  } catch (err) {
    if (id === request) error.value = err instanceof Error ? err.message : '文件读取失败，请重新选择。'
  } finally {
    if (id === request) busy.value = false
  }
}
function choose() {
  const input = picker.value!
  void readFile(input.files?.[0])
  input.value = ''
}
function drag(e:DragEvent) {
  if (!e.dataTransfer?.types.includes('Files')) return
  e.preventDefault()
  if (e.type !== 'drop' || document.querySelector('dialog[open]') && !modal.value?.open) return
  if (modal.value?.open && mode.value !== 'open') return
  if (!modal.value?.open) open('open')
  if (e.dataTransfer.files.length !== 1) {
    request++
    busy.value = false
    preview.value = undefined
    name.value = ''
    error.value = '请一次选择一个工作区文件。'
  } else void readFile(e.dataTransfer.files[0])
}
function confirmOpen() {
  if (!preview.value) return
  const doc = preview.value.document
  mark(encodeDocument(doc),name.value,'已打开')
  emit('open',doc,name.value)
  modal.value?.close()
}
function download() {
  if (!downloadName.value || !snapshot.value.text) return
  try {
    const a = document.createElement('a')
    a.download = downloadName.value + '.dtjoy.json'
    a.href = URL.createObjectURL(new Blob([snapshot.value.text], { type:'application/json' }))
    setTimeout(() => URL.revokeObjectURL(a.href),30000)
    a.click()
    mark(snapshot.value.text,downloadName.value,'已导出')
    emit('name',downloadName.value)
    modal.value?.close()
  } catch {
    error.value = '下载失败，请检查浏览器的下载权限后重试。'
  }
}
function closed() {
  // The native close event can run after another dialog has already opened.
  if (modal.value?.open) return
  request++
  preview.value = undefined
}
function shortcut(e:KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.isComposing || e.defaultPrevented ||
    document.querySelector('dialog[open],[aria-modal="true"]')) return
  // A disabled trigger (e.g. Redo) can leave focus in a closed dialog for a frame.
  if (e.target instanceof Element && !e.target.closest('dialog:not([open])') &&
    e.target.closest('input,textarea,select,[contenteditable]')) return
  const key = e.key.toLowerCase()
  if (key !== 's' && key !== 'o') return
  e.preventDefault()
  if (!e.repeat) open(key === 's' ? 'save' : 'open')
}
onMounted(() => window.addEventListener('keydown',shortcut))
onBeforeUnmount(() => {
  request++
  window.removeEventListener('keydown',shortcut)
})
defineExpose({ drag })
</script>

<template>
  <header class="pg-heading">
    <div class="pg-file-title">
      <div class="pg-title">
        <h1>画布配置器</h1>
        <a :href="withBase('/components/canvas.html')" target="_blank" rel="noopener">WorkspaceCanvas <PlayIcon name="arrow" /></a>
      </div>
      <div class="pg-file-status">
        <span :title="frame.name">{{ frame.name }}</span>
        <small aria-live="polite" :class="{ changed:dirty }">{{ status }}</small>
        <button role="switch" :aria-checked="enabled" title="仅在本标签页暂存一份草稿，刷新后自动恢复"
          @click="enabled || damaged ? open('clear') : saveDraft()"><i />自动暂存</button>
        <time v-if="enabled && !issue" title="最近暂存时间">{{ time }}</time>
      </div>
    </div>
    <div class="pg-actions">
      <button class="pg-btn" aria-label="打开工作区" title="打开工作区 (Ctrl / ⌘ O)" @click="open('open')"><PlayIcon name="folder" />打开</button>
      <button class="pg-btn" aria-label="保存工作区" title="保存工作区 (Ctrl / ⌘ S)" @click="open('save')"><PlayIcon name="save" />保存</button>
      <button class="pg-btn" aria-label="编辑数据" @click="emit('data')"><PlayIcon name="data" /><span><b>编辑</b>数据</span></button>
      <button class="pg-btn" aria-label="导出图片" @click="emit('image')"><PlayIcon name="image" /><span><b>导出</b>图片</span></button>
      <button class="pg-btn primary" aria-label="导出源码" @click="emit('code')"><PlayIcon name="code" /><span><b>导出</b>源码</span></button>
    </div>
  </header>
  <div v-if="issue" class="pg-draft-issue" role="alert">
    {{ issue }}
    <button v-if="clearFailed" @click="clearDraft()">重试清除</button>
    <button v-else-if="damaged" @click="open('clear')">清除草稿</button>
    <button v-else @click="saveDraft()">重试暂存</button>
  </div>
  <dialog ref="modal" class="pg-dialog pg-file-dialog" aria-labelledby="pg-file-heading"
    @close="closed">
    <div class="pg-modal-top">
      <h2 id="pg-file-heading"><PlayIcon :name="mode==='open' ? 'folder' : mode==='save' ? 'save' : 'history'" />{{ titles[mode] }}</h2>
      <button aria-label="关闭" class="pg-close" @click="modal?.close()"><PlayIcon name="close" /></button>
    </div>
    <template v-if="mode==='open'">
      <p>打开后会替换当前画布，可通过撤销返回。{{ enabled ? '新内容会同步替换本标签页的草稿。' : '' }}</p>
      <input ref="picker" hidden type="file" aria-label="工作区文件" accept=".json,application/json" @change="choose">
      <button class="pg-file-drop" @click="picker?.click()">
        <PlayIcon :name="name ? 'file' : 'upload'" />
        <strong>{{ busy ? '正在读取…' : name || '选择或拖入工作区文件' }}</strong>
        <span>{{ name ? '重新选择' : 'JSON · 最大 1 MiB' }}</span>
      </button>
      <template v-if="preview">
        <PlayFilePreview :doc="preview.document" />
        <p v-for="warning in preview.warnings" :key="warning" class="pg-file-warning">{{ warning }}</p>
      </template>
    </template>
    <template v-else-if="mode==='save'">
      <p>保存图数据、位置、样式和画布设置，方便下次继续编辑。</p>
      <label for="pg-filename">文件名</label>
      <div class="pg-file-input">
        <input ref="filename" id="pg-filename" v-model="name" maxlength="72" autocomplete="off" @keydown.enter.prevent="!$event.isComposing && download()">
        <span>.dtjoy.json</span>
      </div>
      <p v-if="downloadName !== name" class="pg-file-warning">{{ downloadName ? '将保存为 '+downloadName+'.dtjoy.json' : '请填写有效的文件名。' }}</p>
      <PlayFilePreview v-if="!error" :doc="frame" />
    </template>
    <p v-else>关闭自动暂存并删除本标签页的草稿。当前画布会保留，刷新前请下载需要保存的修改。</p>
    <p v-if="error" class="pg-file-error" role="alert">{{ error }}</p>
    <div class="pg-modal-bottom">
      <a v-if="mode!=='clear'" :href="withBase('/guide/workspaces.html')" target="_blank" rel="noopener noreferrer">文件说明 <PlayIcon name="arrow" /></a>
      <button class="pg-btn" @click="modal?.close()">取消</button>
      <button v-if="mode==='open'" class="pg-btn primary" :disabled="!preview || busy" @click="confirmOpen">确认打开</button>
      <button v-else-if="mode==='save'" class="pg-btn primary" :disabled="!downloadName || !snapshot.text" @click="download"><PlayIcon name="download" />下载工作区</button>
      <button v-else class="pg-btn primary" @click="clearDraft(); modal?.close()">关闭并清除</button>
    </div>
  </dialog>
</template>
