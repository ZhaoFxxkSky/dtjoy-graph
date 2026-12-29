<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useTemplateLibrary } from './playground-library'
import type { LayoutProvider } from 'dtjoy-graph'
import { layoutStrata, type WorkspacePortSelection } from 'dtjoy-graph/headless'
import { connectionRulesFor, type ConnectionMode } from './playground-code'
import { withBase } from 'vitepress'
import { WorkspaceCanvas, workspaceTokens } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { presets } from './playground-data'
import { usePlayground } from './playground-state'
import { useEditorView } from './playground-view'
import SceneSwitch from './SceneSwitch.vue'
import PlayImage from './PlayImage.vue'
import PlayShow from './PlayShow.vue'
import PlayFrames from './PlayFrames.vue'
import PlayPalette from './PlayPalette.vue'
import PlayFiles from './PlayFiles.vue'
import PlayIcon from './PlayIcon.vue'
import PlayDialog from './PlayDialog.vue'
import PlayInspector from './PlayInspector.vue'
import PlayArrange from './PlayArrange.vue'
import PlayOverlap from './PlayOverlap.vue'
import PlayRouting from './PlayRouting.vue'
import PlayCommands from './PlayCommands.vue'
import './playground.css'
import './playground-editor.css'
import './playground-files.css'
import './playground-design.css'
import './playground-view.css'

const { current, options, graph, tokens, edge, panel, selection, message, past, future, canvas, anchor,
  initial, openWorkspace, nameWorkspace, select, configure, changeGraph, showBusiness, edit, reset, travel, setPositions,
  lockedCount, lockSelection } = usePlayground()
const root = ref<HTMLElement>()
const sidebar = ref<HTMLElement>()
watch([panel, () => JSON.stringify([current.value.ids, current.value.edge])], () => {
  if (sidebar.value) sidebar.value.scrollTop = 0
}, { flush:'post' })
const { minimap, expanded, native, toggle } = useEditorView(root)
const image = ref<InstanceType<typeof PlayImage>>()
const show = ref<InstanceType<typeof PlayShow>>()
const groups = ref<InstanceType<typeof PlayFrames>>()
const palette = ref<InstanceType<typeof PlayPalette>>()
const { customTemplates, library } = useTemplateLibrary()
const ruleMode = ref<ConnectionMode>('simple')
const modes = [
  ['free', '自由', '允许自环和同向多条连线。'],
  ['simple', '去重', '禁止自环和同一对端口重复连线。'],
  ['dag', '无环', '禁止重复连线和有向环。'],
] as const
const rules = computed(() => connectionRulesFor(ruleMode.value))
onMounted(() => {
  const panelName = new URLSearchParams(location.search).get('panel')
  if (['ports','connections'].includes(panelName ?? '')) ruleMode.value = 'dag'
  if (panelName === 'diagnostics') dialog.value?.open('data', true)
})
function connect(source:string, target:string, ports?:WorkspacePortSelection) {
  edit({ type:'connect', source, target, label:'调用', rules:rules.value, ports })
}
const files = ref<InstanceType<typeof PlayFiles>>()
const dialog = ref<InstanceType<typeof PlayDialog>>()
const commands = ref<InstanceType<typeof PlayCommands>>()
const inspector = ref<InstanceType<typeof PlayInspector>>()
const arrange = ref<InstanceType<typeof PlayArrange>>()
const overlap = ref<InstanceType<typeof PlayOverlap>>()
const stage = ref<HTMLElement>()
const spatial = ref(false)
const scene = ref<InstanceType<typeof SceneSwitch>>()
// Preserve each layer's ordering in the 2D workspace. A vertical column opens into a horizontal row.
const spatialLayout: LayoutProvider = (data, defaults) => {
  const positions = canvas.value?.getPositions()
  if (!positions?.size) return
  const layout = layoutStrata(data, defaults)
  for (const [layer, radius] of layout.radii.entries()) {
    const row = [...layout.nodes.values()].filter(n => n.layer === layer && positions.has(n.id))
    if (row.length < 2) continue
    const xs = row.map(n => positions.get(n.id)!.x)
    const ys = row.map(n => positions.get(n.id)!.y)
    const left = Math.min(...xs), top = Math.min(...ys)
    const w = Math.max(...xs)-left, h = Math.max(...ys)-top
    if (!w && !h) continue
    const scale = 1.36 * radius / Math.hypot(w,h)
    row.forEach((n,i) => {
      const dx = (xs[i] - left - w/2) * scale
      const dy = (ys[i] - top - h/2) * scale
      n.x = w >= h ? dx : dy
      n.z = (w >= h ? dy : dx) * .65
    })
  }
  return layout
}
function openFlat(tool:'image'|'show') {
  scene.value?.exit()
  nextTick(() => tool==='image' ? image.value?.open(stage.value) : show.value?.open())
}
const emptyPoints = new Map()
const layouts = [['layered','分层'],['radial','环形'],['grid','网格']] as const
const themes = [
  ['default','青绿'],['ocean','海蓝'],['orchid','兰紫'],['sunset','暖橙'],
] as const
const switches = [
  ['editable','拖动节点'],['snap','吸附对齐'],['showEdges','显示连线'],['showLabels','显示标签'],
] as const


onMounted(async () => {
  await nextTick()
  if (new URLSearchParams(location.search).get('mode') === 'present') show.value?.open()
  else if (current.value.id === 'overlap') overlap.value?.open()
})
function inspectPair(ids:string[]) {
  select(ids)
  inspect()
  nextTick(() => canvas.value?.focusNode(ids[0]))
}
function highlightRoute(id:string) {
  select([],current.value.edge===id ? undefined : id)
  panel.value = 'canvas'
  nextTick(() => canvas.value?.fit())
}
function inspect(rename=false) {
  if (!current.value.ids.length && !edge.value) return
  panel.value = 'inspector'
  if (rename) nextTick(() => inspector.value?.focusName())
}
function menu(x:number, y:number, hit:{ node?:string; edge?:string }) {
  if (hit.node !== undefined) {
    if (!current.value.ids.includes(hit.node)) select([hit.node])
  } else select([],hit.edge)
  commands.value?.open('menu',x,y)
}
function createFrame() {
  if (!options.value.editable) return
  panel.value = 'frames'
  if ([...current.value.frames?.values() ?? []].reduce((n,f) => n+f.members.length,0) < graph.value.nodes.length) {
    nextTick(() => groups.value?.open())
  }
}
function selectAll() { select(graph.value.nodes.map(n => n.id)) }
function focusItem() {
  nextTick(() => {
    const items = stage.value?.querySelectorAll<SVGElement>('.ec-node, .ec-edge[role=button]')
    const target = [...(items ?? [])].find(el => el.dataset.nodeId
      ? current.value.ids.includes(el.dataset.nodeId) : el.dataset.edgeId === current.value.edge)
    const item = target ?? stage.value
    item?.focus({preventScroll:true})
  })
}
function shortcut(e: KeyboardEvent) {
  if (e.isComposing || e.defaultPrevented || e.altKey || !(e.target instanceof Element) ||
    e.target.closest('dialog,input,textarea,select,[contenteditable]') ||
    (e.currentTarget as HTMLElement).querySelector('dialog[open]')) return
  if (spatial.value && stage.value?.contains(e.target)) {
    if (e.key==='Escape' && !expanded.value) scene.value?.exit()
    return
  }
  const key = e.key.toLowerCase()
  const mod = e.metaKey || e.ctrlKey
  const item = current.value.ids.length || current.value.edge !== undefined
  if (mod && (key==='z' || key==='y')) travel(key==='z' && !e.shiftKey)
  else if (key==='?') commands.value?.open('help')
  else if (!stage.value?.contains(e.target)) return
  else if (!mod && key==='escape' && expanded.value) return
  else if (!mod && !e.shiftKey && ['m','p','e','f'].includes(key)) {
    if (!e.repeat) {
      if (key==='m') {
        if (minimap.value && e.target.closest('.ec-minimap')) stage.value?.focus({preventScroll:true})
        minimap.value = !minimap.value
      }
      if (key==='f') toggle()
      if (key==='p') show.value?.open()
      if (key==='e') image.value?.open(stage.value)
    }
  }
  else if (mod && key==='a') selectAll()
  else if (!mod && key==='escape') select([])
  else if (!options.value.editable) return
  else if (!mod && !e.shiftKey && key==='o') {
    if (!e.repeat) overlap.value?.open()
  }
  else if (!mod && !e.shiftKey && key==='l' && current.value.ids.length) {
    if (!e.repeat) lockSelection()
  }
  else if (!mod && !e.shiftKey && key==='a' && current.value.ids.length>1) {
    inspect()
    nextTick(() => arrange.value?.focusAnchor())
  }
  else if (mod && key==='g') { if (!e.repeat) createFrame() }
  else if (mod && key==='d' && current.value.ids.length) {
    if (!e.repeat && edit({ type:'duplicate' })) focusItem()
  } else if (key==='f2' && (current.value.ids.length===1 || edge.value)) inspect(true)
  else if (!mod && (key==='delete' || key==='backspace') && item) commands.value?.open('remove')
  else return
  e.preventDefault()
}
</script>

<template>
  <main ref="root" class="dt-play" :class="{'pg-expanded':expanded}" @keydown="shortcut" @dragover="files?.drag($event)" @drop="files?.drag($event)">
    <PlayFiles ref="files" :frame="current" :initial="initial" @open="openWorkspace" @name="nameWorkspace"
      @image="openFlat('image')" @data="dialog?.open('data')" @code="dialog?.open('code')" />

    <div class="pg-workbench">
      <section class="pg-preview" aria-label="画布预览">
        <div class="pg-bar">
          <div role="group" aria-label="示例数据" class="pg-presets">
            <button v-for="example in presets" :key="example.id" :aria-pressed="current.id === example.id"
              @click="changeGraph(example.id,example.data)">{{ example.name }}</button>
            <button :aria-pressed="current.id==='business'" @click="showBusiness">业务监控</button>
            <span v-if="current.id==='custom'">自定义</span>
            <span v-if="current.id==='align'">排列练习</span>
            <span v-if="current.id==='lock'">位置锁定</span>
            <span v-if="current.id==='overlap'">重叠整理</span>
            <span v-if="current.id==='routing'">智能避障</span>
          </div>
          <div class="pg-history">
            <button title="添加节点" aria-label="添加节点" :disabled="!options.editable" @click="commands?.open('addNode')">
              <PlayIcon name="plus" /><span>节点</span>
            </button>
            <button title="添加连线" aria-label="添加连线" :disabled="!options.editable" @click="commands?.open('connect')">
              <PlayIcon name="connect" /><span>连线</span>
            </button>
            <button title="整理重叠节点 (O)" aria-label="整理重叠节点" aria-keyshortcuts="O" :disabled="!options.editable"
              @click="overlap?.open()"><PlayIcon name="separate" /><span>整理</span></button>
            <i />
            <button title="撤销 (Ctrl / ⌘ Z)" aria-label="撤销" :disabled="!past.length" @click="travel(true)"><PlayIcon name="undo" /></button>
            <button title="重做 (Ctrl / ⌘ Shift Z)" aria-label="重做" :disabled="!future.length" @click="travel(false)"><PlayIcon name="redo" /></button>
            <button title="快捷键 (?)" aria-label="快捷键" @click="commands?.open('help')"><PlayIcon name="keyboard" /></button>
          </div>
        </div>
        <div ref="stage" class="pg-stage" tabindex="-1" @pointerdown.self="message=''"
          :class="{ 'pg-receiving': palette?.dragging && !spatial, spatial }" @dragover="!spatial && palette?.drag($event)" @drop="!spatial && palette?.drag($event)">
          <WorkspaceCanvas ref="canvas" :inert="spatial" :minimap="minimap" locale="zh-CN" :data="graph" :positions="current.points ?? emptyPoints" :node-styles="current.styles"
            :on-connect="options.editable && options.showEdges ? connect : undefined" :connection-rules="rules"
            :frames="current.frames" :edge-styles="current.edgeStyles" :locked-ids="current.lockedIds"
            :layout="{ mode:options.mode, direction:options.direction }" :routing="options.routing"
            :tokens="tokens" :light="options.light" :read-only="!options.editable" :snap="options.snap"
            :show-edges="options.showEdges" :show-labels="options.showLabels" :selected-ids="current.ids" :edge-id="current.edge"
            @selection-change="select" @edge="select([], $event)" @positions="setPositions" @menu="menu" />
          <SceneSwitch ref="scene" :data="graph" :layout="spatialLayout" :selected="current.ids[0]" :light="options.light"
            @active="spatial=$event" @select="select([$event])" />
        </div>
        <div v-if="message" class="pg-alert" role="alert">{{ message }}<button aria-label="收起提示" @click="message=''"><PlayIcon name="close" /></button></div>
        <div class="pg-status">
          <span role="status" :title="selection"><i :style="{ background:tokens.accent }" />{{ selection }}</span>
          <span class="pg-counts">{{ graph.nodes.length }} 个节点 <b>·</b> {{ graph.relations.length }} 条关系</span>
          <div class="pg-view-tools" role="group" aria-label="画布视图">
            <button v-if="!spatial" aria-label="小地图" title="切换小地图 (M)" :aria-pressed="minimap" @click="minimap=!minimap">
              <PlayIcon name="map" /><span>小地图</span>
            </button>
            <button class="pg-expand" :aria-label="expanded?'退出全屏':'全屏编辑'" :title="expanded?'退出全屏 (Esc)': '全屏编辑 (F)'"
              :aria-pressed="expanded" @click="toggle">
              <PlayIcon :name="expanded?'shrink':'fullscreen'" /><span>{{ expanded?'退出全屏':'全屏' }}</span>
            </button>
            <button aria-label="开始演示" title="开始演示 (P)" @click="openFlat('show')">
              <PlayIcon name="present" /><span>演示</span>
            </button>
          </div>
        </div>
      </section>

      <aside class="pg-config" ref="sidebar" aria-label="配置参数">
        <div class="pg-config-head">
          <div class="pg-panel-tabs" role="group" aria-label="设置面板">
            <button :aria-pressed="panel==='canvas'" @click="panel='canvas'">画布设置</button>
            <button aria-label="节点素材库" title="节点素材库" :aria-pressed="panel==='palette'" @click="panel='palette'">素材库</button>
            <button :aria-pressed="panel==='inspector'" :disabled="!current.ids.length && !edge" @click="inspect()">{{ edge ? '连线属性' : '节点属性' }}</button>
            <button :aria-pressed="panel==='frames'" @click="panel='frames'">分组框</button>
          </div>
          <button @click="reset" title="恢复默认参数和自动布局，保留图数据"><PlayIcon name="reset" />重置</button>
        </div>
        <PlayPalette v-if="panel==='palette'" ref="palette" :graph="graph" :ids="current.ids" :editable="options.editable" :edit="edit"
          :styles="current.styles" :library="library" v-model:custom-templates="customTemplates" />
        <PlayFrames v-else-if="panel==='frames'" ref="groups" :graph="graph" :ids="current.ids" :frames="current.frames"
          :editable="options.editable" :edit="edit" :message="message" @clear="message=''" @select="select" />
        <PlayInspector v-else-if="panel==='inspector' && (current.ids.length || edge)" ref="inspector"
          :locked-count="lockedCount" @lock="lockSelection"
          :graph="graph" :ids="current.ids" :styles="current.styles" :edge="edge" :edge-style="current.edge!==undefined ? current.edgeStyles?.get(current.edge) : undefined" :editable="options.editable"
          :labels="options.showLabels" @edit="edit" @remove="commands?.open('remove')"
          @connect="commands?.open('connect')" @reconnect="commands?.open('reconnect')">
          <template #arrange>
            <PlayArrange v-if="canvas" ref="arrange" :frame="current" :canvas="canvas" v-model:anchor="anchor" />
          </template>
        </PlayInspector>
        <div v-else class="pg-body">
          <div class="pg-group">
            <h3>布局方式</h3>
            <div class="pg-layouts" role="group" aria-label="布局方式">
              <button v-for="[id,label] in layouts" :key="id" :aria-pressed="options.mode === id" @click="configure({mode:id})">
                <PlayIcon :name="id" />{{ label }}
              </button>
            </div>
            <div class="pg-row">
              <span>排列方向</span>
              <div class="pg-segments" role="group" aria-label="排列方向">
                <button :aria-pressed="options.direction==='LR'" @click="configure({direction:'LR'})"><PlayIcon name="LR" />横向</button>
                <button :aria-pressed="options.direction==='TB'" @click="configure({direction:'TB'})"><PlayIcon name="TB" />纵向</button>
              </div>
            </div>
            <PlayRouting :frame="current" :canvas="canvas" @routing="configure({routing:$event})" @highlight="highlightRoute"
              @positions="setPositions" @tidy="overlap?.open()" />
            <div class="pg-rules">
              <div class="pg-row">
                <span>连线规则</span>
                <div class="pg-segments" role="group" aria-label="连线规则">
                  <button v-for="[id,label,help] in modes" :key="id" :title="help" :aria-pressed="ruleMode===id"
                    @click="ruleMode=id">{{ label }}</button>
                </div>
              </div>
              <p>{{ modes.find(m => m[0]===ruleMode)?.[2] }}<a :href="withBase('/guide/connections.html')" target="_blank" rel="noopener">查看规则</a></p>
            </div>
          </div>
          <div class="pg-group">
            <div class="pg-row">
              <h3>主题</h3>
              <div class="pg-segments" role="group" aria-label="明暗模式">
                <button :aria-pressed="options.light" @click="configure({light:true})"><PlayIcon name="sun" />浅色</button>
                <button :aria-pressed="!options.light" @click="configure({light:false})"><PlayIcon name="moon" />深色</button>
              </div>
            </div>
            <div class="pg-palette" role="group" aria-label="主题色">
              <button v-for="[id,label] in themes" :key="id" :aria-pressed="options.theme === id" @click="configure({theme:id})">
                <span :style="{background:workspaceTokens(id,true).accent}"><PlayIcon v-if="options.theme===id" name="check" /></span>{{ label }}
              </button>
            </div>
          </div>
          <div class="pg-group pg-switches">
            <h3>交互与显示</h3>
            <div>
              <button v-for="[key,label] in switches" :key="key" role="switch"
                :aria-checked="options[key]" :disabled="key==='snap'&&!options.editable"
                @click="configure({[key]: !options[key]})">{{label}}<i /></button>
            </div>
          </div>
        </div>
      </aside>
    </div>
    <footer class="pg-hints" v-if="!expanded">
      <p v-if="spatial">3D 预览与 2D 共用图数据。点选节点查看属性，切回 2D 可继续排版。图片、演示和导出源码使用二维画布。</p>
      <p v-else>{{ options.editable ? (options.showEdges ? '从节点右侧圆点拖到目标节点即可连线。' : '开启显示连线后可从节点拖出连线。') + '按住 Shift 多选，按 ? 查看快捷键。' : '当前画布为只读模式，仍可点选节点和平移画布。' }}按 Ctrl / ⌘ S 下载工作区。</p>
      <a :href="withBase('/guide/installation.html')" target="_blank" rel="noopener">安装组件 <PlayIcon name="arrow" /></a>
    </footer>
    <div v-else class="pg-expanded-info">
      <span>{{ native ? '全屏编辑' : '窗口内全屏' }}</span>
      <button @click="toggle"><PlayIcon name="shrink" />返回文档 <kbd>Esc</kbd></button>
    </div>
    <PlayOverlap ref="overlap" :frame="current" :canvas="canvas" @inspect="inspectPair" />
    <PlayImage ref="image" :name="current.name" />
    <PlayShow ref="show" :frame="current" />
    <PlayDialog ref="dialog" :options="{...options, connectionMode:ruleMode}" :data="graph" :points="current.points" :locked-ids="current.lockedIds" :styles="current.styles" :frames="current.frames" :edge-styles="current.edgeStyles" @apply="changeGraph('custom',$event)" />
    <PlayCommands ref="commands" :graph="graph" :ids="current.ids" :edge="current.edge" :editable="options.editable" :rules="rules"
      :locked="lockedCount===current.ids.length" @lock="lockSelection()"
      :edit="edit" :message="message" @clear="message=''" @inspect="inspect()" @rename="inspect(true)" @select-all="selectAll" @create-frame="createFrame" />
  </main>
</template>

<style scoped>
.dt-play .pg-config-head { padding-inline:14px; gap:6px }
.dt-play .pg-config .pg-panel-tabs { gap:12px }
.dt-play .pg-config-head > button svg { display:none }
.pg-stage { isolation:isolate }
.pg-stage>.ec-surface { transition:opacity .34s ease,transform .44s cubic-bezier(.22,.65,.25,1) }
.pg-stage.spatial>.ec-surface { opacity:0; transform:perspective(900px) rotateX(14deg) scale(.93); pointer-events:none }
@media(prefers-reduced-motion:reduce) { .pg-stage>.ec-surface { transition:none } }
.pg-stage.pg-receiving::after {
  content:''; position:absolute; inset:5px; border-radius:10px;
  border:2px dashed var(--pg-accent); pointer-events:none;
}
@media (max-width:1000px) {
  .dt-play .pg-config-head { padding-inline:10px }
  .dt-play .pg-config .pg-panel-tabs { gap:10px }
  .dt-play .pg-config .pg-panel-tabs button { font-size:13px }
}
</style>
