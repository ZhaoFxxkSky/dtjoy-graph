<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { withBase } from 'vitepress'
import type { WorkspaceImageResult } from 'dtjoy-graph/workspace-image'
import { cleanName } from './playground-file'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{ name:string; embedded?:boolean }>()
const dialog = ref<HTMLDialogElement>()
const format = ref<'png'|'svg'>('png')
const scale = ref<1|2|3>(2)
const area = ref<'all'|'viewport'>('all')
const transparent = ref(false)
const name = ref('')
const filename = computed(() => cleanName(name.value.replace(/\.(png|svg)$/i,'')))
const busy = ref(false)
const issue = ref('')
const url = ref('')
const result = shallowRef<WorkspaceImageResult>()
const bytes = computed(() => {
  const n = (result.value?.blob.size ?? 0) / 1024
  return n>1024 ? (n/1024).toFixed(2)+' MiB' : Math.max(1,Math.round(n))+' KiB'
})
let source:HTMLElement | undefined
let revision = 0
let timer:number | undefined
function release() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
  result.value = undefined
}
function stop() {
  ++revision
  clearTimeout(timer)
  source = undefined
  busy.value = false
  release()
}
const messages = {
  'too-large':'PNG 尺寸超出限制。请降低倍率、切换到当前视窗，或下载 SVG。',
  'invalid-target':'未找到工作区画布，请关闭弹窗后重试。',
  'empty':'画布为空，添加节点后再导出。',
  'invalid-options':'图片参数无效，请调整导出范围或倍率。',
  'unsupported':'浏览器不支持当前导出方式，请尝试 SVG。',
  'render-failed':'生成图片失败，请尝试更低倍率或切换格式。',
}
async function render(id:number, host:HTMLElement) {
  try {
    const { exportWorkspaceImage } = await import('dtjoy-graph/workspace-image')
    if (id!==revision) return
    const image = await exportWorkspaceImage(host,{
      area:area.value, format:format.value, scale:format.value==='png' ? scale.value : 1,
      background:transparent.value ? 'transparent' : 'canvas',
    })
    if (id!==revision) return
    result.value = image
    url.value = URL.createObjectURL(image.blob)
  } catch (err) {
    if (id===revision) {
      const code = (err as {code?:keyof typeof messages})?.code
      issue.value = code && Object.hasOwn(messages,code) ? messages[code] : messages['render-failed']
    }
  } finally {
    if (id===revision) busy.value = false
  }
}
function refresh() {
  const host = source
  if (!host) return
  clearTimeout(timer)
  release()
  issue.value = ''
  busy.value = true
  const id = ++revision
  timer = window.setTimeout(() => render(id,host),70)
}
watch([format,scale,area,transparent], refresh, {flush:'sync'})
function open(stage?:HTMLElement) {
  if (!stage || dialog.value?.open) return
  const host = stage.querySelector<HTMLElement>('.ec-surface')
  if (!host) return
  source = host
  name.value = props.name
  dialog.value?.showModal()
  refresh()
}
function download() {
  if (!result.value || !filename.value || busy.value) return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(result.value.blob)
  a.download = filename.value+'.'+format.value
  setTimeout(() => URL.revokeObjectURL(a.href),30000)
  a.click()
  dialog.value?.close()
}
onBeforeUnmount(stop)
defineExpose({open})
</script>

<template>
  <dialog ref="dialog" class="pg-dialog pg-image" aria-labelledby="pg-image-heading" @close="!dialog?.open && stop()">
    <div class="pg-modal-top">
      <h2 id="pg-image-heading"><PlayIcon name="image" />导出图片</h2>
      <button class="pg-close" aria-label="关闭" @click="dialog?.close()"><PlayIcon name="close" /></button>
    </div>
    <div class="pg-image-body">
      <div class="pg-image-preview">
        <div :class="{'pg-checker':transparent}" :aria-busy="busy">
          <span v-if="busy">正在生成预览…</span>
          <img v-else-if="url" :src="url" alt="导出效果预览">
          <span v-else-if="issue" class="pg-danger" role="alert">{{ issue }}</span>
        </div>
        <div role="status">
          <span v-if="result">{{ result.width }} × {{ result.height }} px</span>
          <span v-else>图片预览</span>
          <span v-if="result">{{ format.toUpperCase() }} · {{ bytes }}</span>
        </div>
      </div>
      <div class="pg-image-fields">
        <label for="pg-image-name">文件名</label>
        <div class="pg-file-input">
          <input id="pg-image-name" v-model="name" maxlength="72" autocomplete="off">
          <span>.{{ format }}</span>
        </div>
        <small v-if="name!==filename">{{ filename ? '将保存为 '+filename+'.'+format : '请填写有效的文件名' }}</small>
        <h3>文件格式</h3>
        <div class="pg-segments" role="group" aria-label="文件格式">
          <button :aria-pressed="format==='png'" @click="format='png'">PNG</button>
          <button :aria-pressed="format==='svg'" @click="format='svg'">SVG</button>
        </div>
        <h3>导出范围</h3>
        <div class="pg-segments" role="group" aria-label="导出范围">
          <button :aria-pressed="area==='all'" @click="area='all'">完整画布</button>
          <button :aria-pressed="area==='viewport'" @click="area='viewport'">当前视窗</button>
        </div>
        <template v-if="format==='png'">
          <h3>导出倍率</h3>
          <div class="pg-segments" role="group" aria-label="导出倍率">
            <button v-for="n in ([1,2,3] as const)" :key="n" :aria-pressed="scale===n" @click="scale=n">{{ n }}×</button>
          </div>
        </template>
        <p v-else-if="area==='viewport'" class="pg-image-warning" role="alert">SVG 文件仍含视窗外的节点和文字。只分享可见部分时，请选 PNG。</p>
        <p v-else>SVG 是矢量图，放大后仍清晰。</p>
        <div class="pg-switches">
          <button role="switch" :aria-checked="transparent" @click="transparent=!transparent">透明背景<i /></button>
        </div>
      </div>
    </div>
    <p>只导出静态图，不含工具栏、小地图和动画。要继续编辑，请保存工作区。</p>
    <div class="pg-modal-bottom">
      <a v-if="!embedded" :href="withBase('/guide/sharing.html')" target="_blank" rel="noopener">导出说明 <PlayIcon name="arrow" /></a>
      <button class="pg-btn" @click="dialog?.close()">取消</button>
      <button class="pg-btn primary" :disabled="busy || !result || !filename" @click="download">
        <PlayIcon name="download" />下载 {{ format.toUpperCase() }}
      </button>
    </div>
  </dialog>
</template>
