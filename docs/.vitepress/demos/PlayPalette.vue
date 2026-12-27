<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, toRaw } from 'vue'
import {
  createWorkspaceNodeCatalog, pickText, type StrataData, type WorkspaceNodeStyle,
  type WorkspaceNodeTemplate, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import type { EditCommand } from './playground-edit'
import type { TemplateLibrary } from './playground-library'
import { templateDraft } from './playground-palette'
import PlayIcon from './PlayIcon.vue'
import PlayTemplateDialog from './PlayTemplateDialog.vue'
import PlayLibraryDialog from './PlayLibraryDialog.vue'

const props = defineProps<{
  graph: StrataData
  ids: string[]
  styles: ReadonlyMap<string, WorkspaceNodeStyle>
  customTemplates: WorkspaceNodeTemplate[]
  library: TemplateLibrary
  editable: boolean
  edit: (command: EditCommand) => boolean
}>()
const emit = defineEmits<{ 'update:customTemplates': [items: WorkspaceNodeTemplate[]] }>()
const dialog = ref<InstanceType<typeof PlayTemplateDialog>>()
const manager = ref<InstanceType<typeof PlayLibraryDialog>>()
const { enabled, issue } = props.library
const newButton = ref<HTMLButtonElement>()
const selected = computed(() => props.ids.length === 1 ? props.graph.nodes.find(n => n.id === props.ids[0]) : undefined)
const items = computed(() => createWorkspaceNodeCatalog(toRaw(props.customTemplates), 'zh-CN'))
const search = ref('')
const selectedLayer = ref<string>()
const layer = computed(() => {
  if (props.graph.layers.some(l => l.id === selectedLayer.value)) return selectedLayer.value!
  return props.graph.nodes.find(n => n.id === props.ids[0])?.layer ?? props.graph.layers[0].id
})
const disabled = computed(() => !props.editable || props.graph.nodes.length >= 60)
const added = shallowRef<StrataData>()
const notice = computed(() => {
  if (added.value !== props.graph) return ''
  const node = props.graph.nodes.at(-1)!
  return '已添加“' + pickText(node.label, 'zh-CN') + '”，可在节点属性中修改。'
})
const results = computed(() => {
  const query = search.value.trim().toLowerCase()
  const start = items.value.length - props.customTemplates.length
  const matches = ({ type, label, attrs, ports }: WorkspaceNodeTemplate) =>
    !query || [type, label, JSON.stringify(attrs), ...(ports?.inputs ?? []), ...(ports?.outputs ?? [])].join(' ').toLowerCase().includes(query)
  return [
    { custom: true, title: enabled.value && !issue.value ? '自定义 · 本机保存' : '自定义 · 仅本页', rows: items.value.slice(start).filter(matches) },
    { custom: false, title: '内置素材', rows: items.value.slice(0, start).filter(matches) },
  ].filter(group => group.rows.length)
})
function extract() {
  const node = selected.value
  if (!node || !props.editable) return
  dialog.value?.open(templateDraft(node, props.styles.get(node.id)))
}
function updateTemplates(next: WorkspaceNodeTemplate[]) {
  if (!props.editable) return
  const deleted = next.length < props.customTemplates.length
  if (!deleted) search.value = ''
  added.value = undefined
  emit('update:customTemplates', next)
  nextTick(() => {
    if (document.activeElement === document.body) newButton.value?.focus({ preventScroll:true })
  })
}
function insert(template: string, at?: WorkspacePosition) {
  if (disabled.value) return
  added.value = undefined
  if (props.edit({ type:'addTemplate', template, layer:layer.value, at, customTemplates:toRaw(props.customTemplates) })) {
    nextTick(() => { added.value = props.graph })
  }
}

// A drop must originate from this panel. Never deserialize data from another window.
const format = 'application/x-dtjoy-node-template'
const dragging = ref('')
function start(e: DragEvent, type: string) {
  if (disabled.value || !e.dataTransfer) return e.preventDefault()
  e.dataTransfer.effectAllowed = 'copy'
  // WebKit may filter custom MIME types. Only an active local drag can use this fallback.
  e.dataTransfer.setData('text/plain', type)
  e.dataTransfer.setData(format, type)
  dragging.value = type
}
function drag(e: DragEvent) {
  const transfer = e.dataTransfer
  if (!dragging.value || !transfer || disabled.value) return
  if (!transfer.types.includes(format) && !transfer.types.includes('text/plain')) return
  const svg = e.target instanceof Element ? e.target.closest<SVGSVGElement>('svg.ec-canvas') : null
  if (!svg) return
  e.preventDefault()
  e.stopPropagation()
  transfer.dropEffect = 'copy'
  if (e.type !== 'drop') return
  const template = dragging.value
  dragging.value = ''
  if ((transfer.getData(format) || transfer.getData('text/plain')) !== template) return
  const matrix = svg.getScreenCTM()
  if (!matrix) return
  const point = svg.createSVGPoint()
  point.x = e.clientX
  point.y = e.clientY
  const { x, y } = point.matrixTransform(matrix.inverse())
  insert(template, { x, y })
}
defineExpose({ drag, dragging })
</script>

<template>
  <section class="pg-stock" aria-label="节点素材">
    <div class="pg-stock-actions">
      <button ref="newButton" :disabled="!editable" @click="dialog?.open()"><PlayIcon name="plus" />新建模板</button>
      <button :disabled="!editable || !selected" :title="selected ? '复制名称、样式与默认属性' : '请先选中一个节点'" @click="extract">
        <PlayIcon name="copy" />从选中节点创建
      </button>
    </div>
    <div class="pg-stock-search">
      <PlayIcon name="search" />
      <input v-model="search" type="search" aria-label="搜索节点素材" placeholder="搜索素材或属性" @input="added=undefined" />
      <button class="pg-stock-manage" aria-label="管理模板库" title="管理模板库" @click="manager?.open()">
        <PlayIcon name="folder" />模板库
      </button>
    </div>
    <button v-if="issue" class="pg-stock-warning" @click="manager?.open()">本机模板库需要处理，点击查看</button>
    <label class="pg-stock-layer">
      <span>目标图层</span>
      <select :value="layer" :disabled="disabled" @change="selectedLayer=($event.target as HTMLSelectElement).value; added=undefined">
        <option v-for="l in graph.layers" :key="l.id" :value="l.id">{{ pickText(l.name,'zh-CN') || l.id }}</option>
      </select>
    </label>
    <section v-for="group in results" :key="group.title" :aria-label="group.title">
      <h3 v-if="customTemplates.length">{{ group.title }}</h3>
      <div class="pg-stock-list" :class="{ 'pg-stock-custom':group.custom }">
        <div v-for="item in group.rows" :key="item.type" class="pg-stock-row">
          <button type="button" class="pg-stock-item" :data-template="item.type" :aria-label="'添加'+item.label"
            :title="item.label+' · '+(group.custom ? item.type : JSON.stringify(item.attrs))"
            :style="{ '--tone':item.style.color ?? 'var(--pg-accent)' }" :disabled="disabled" :draggable="!disabled"
            @dragstart="start($event, item.type)" @dragend="dragging=''" @click="insert(item.type)">
            <span class="pg-stock-glyph"><PlayIcon :name="item.style.icon==='database' ? 'data' : item.style.icon ?? 'service'" /></span>
            <span><strong>{{ item.label }}</strong><small>{{ item.type }}</small></span>
          </button>
          <template v-if="group.custom && editable">
            <button class="pg-stock-tool" :aria-label="'编辑模板 '+item.label" title="编辑模板" @click="dialog?.edit(item)">
              <PlayIcon name="edit" />
            </button>
            <button class="pg-stock-tool pg-danger" :aria-label="'删除模板 '+item.label" title="删除模板" @click="dialog?.edit(item, true)">
              <PlayIcon name="trash" />
            </button>
          </template>
        </div>
      </div>
    </section>
    <div v-if="!results.length" class="pg-stock-empty">
      未找到匹配的素材
      <button @click="search=''">清空搜索</button>
    </div>
    <div class="pg-stock-foot">
      <span role="status">
        <template v-if="!editable">当前只读。请在画布设置中开启“拖动节点”。</template>
        <template v-else-if="disabled">已达 60 个节点上限，请先删除部分节点。</template>
        <template v-else>{{ notice || '拖到画布指定位置，或点击素材自动放置。' }}</template>
      </span>
      <span>{{ graph.nodes.length }} / 60</span>
    </div>
  </section>
  <PlayTemplateDialog ref="dialog" :editable="editable" :templates="customTemplates" @change="updateTemplates" />
  <PlayLibraryDialog ref="manager" :library="library" :editable="editable" :templates="customTemplates" @change="updateTemplates" />
</template>

<style scoped>
.pg-stock { padding:16px 15px; display:grid; grid-template-columns:minmax(0,1fr); gap:13px; color:var(--pg-ink); font-size:13px }
.pg-stock-actions { display:flex; gap:6px }
.pg-stock-actions button {
  flex:auto; justify-content:center; color:var(--pg-accent); min-height:35px; gap:4px;
  border:1px solid var(--pg-line); border-radius:8px; white-space:nowrap;
}
.pg-stock-actions button:first-child { background:var(--pg-soft); border-color:transparent; font-weight:570 }
.pg-stock-actions button:enabled:hover { border-color:var(--pg-accent) }
.pg-stock-actions svg { width:15px }
.pg-stock h3 { margin-bottom:7px; color:var(--pg-muted); font-size:12px; font-weight:560 }
.pg-stock-search,.pg-stock-layer,.pg-stock-foot { display:flex; gap:10px; align-items:center; color:var(--pg-muted) }
.pg-stock-search { position:relative }
.pg-stock-search > svg { position:absolute; left:11px; pointer-events:none }
.pg-stock-search .pg-stock-manage { flex:none; gap:4px; min-height:36px; color:var(--pg-accent) }
.pg-stock-warning { text-align:left; font-size:12px; color:var(--vp-c-warning-1); text-decoration:underline }
.pg-stock input,.pg-stock select {
  display:block; width:100%; min-width:0; height:37px; padding:0 10px;
  border:1px solid var(--pg-line); border-radius:8px; background:var(--pg-panel); color:var(--pg-ink);
}
.pg-stock input { padding-left:35px; background:var(--pg-shelf) }
.pg-stock select { appearance:auto; text-overflow:ellipsis }
.pg-stock input:focus,.pg-stock select:focus { outline:2px solid var(--pg-accent); outline-offset:1px }
.pg-stock-layer span,.pg-stock-foot span:last-child { flex:none }
.pg-stock-list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:9px }
.pg-stock-list.pg-stock-custom { grid-template-columns:minmax(0,1fr); max-height:205px; overflow:auto; padding:4px; margin:-4px }
.pg-stock-row { display:flex; align-items:center; gap:3px }
.pg-stock-row .pg-stock-tool { width:33px; height:36px; justify-content:center; color:var(--pg-muted); border-radius:7px }
.pg-stock-tool:hover { background:var(--pg-shelf) }
.pg-stock .pg-stock-item {
  flex:1; min-width:0;
  border:1px solid var(--pg-line); border-radius:10px; min-height:64px;
  background:var(--pg-panel); padding:8px; text-align:left; gap:8px; font-weight:570; cursor:grab;
}
.pg-stock-item:enabled:hover,.pg-stock-item:enabled:focus-visible { border-color:var(--pg-accent); background:var(--pg-soft) }
.pg-stock-item:enabled:active { cursor:grabbing }
.pg-stock-item > span { pointer-events:none; min-width:0 }
.pg-stock-item :is(strong,small) { display:block; font-weight:inherit; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.pg-stock-item small { font-size:11px; font-weight:400; color:var(--pg-muted) }
.pg-stock-glyph {
  display:grid; place-items:center; flex:none; width:30px; height:30px; border-radius:8px;
  background:color-mix(in srgb,var(--tone) 18%,var(--pg-panel));
  color:color-mix(in srgb,var(--tone) 50%,var(--pg-ink));
}
.pg-stock-empty { display:grid; justify-items:center; gap:8px; padding:24px 0; color:var(--pg-muted) }
.pg-stock-empty button { color:var(--pg-accent); min-height:32px }
.pg-stock-foot { border-top:1px solid var(--pg-line); padding-top:12px; align-items:start; justify-content:space-between; font-size:12px }
@media (max-width:820px) and (min-width:575px) {
  .pg-stock-list { grid-template-columns:repeat(4,minmax(0,1fr)) }
}
@media (pointer:coarse) { .pg-stock-item:enabled { cursor:pointer } }
</style>
