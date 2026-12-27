<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { pickText, reconnectWorkspaceRelation, relationId, validateWorkspaceConnection, workspaceConnectionPorts,
  type WorkspaceConnectionRules, type StrataData } from 'dtjoy-graph/headless'
import type { EditCommand } from './playground-edit'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{
  graph:StrataData; ids:string[]; edge?:string; editable:boolean; locked:boolean
  rules:WorkspaceConnectionRules
  edit:(change:EditCommand)=>boolean; message:string
}>()
const emit = defineEmits<{ inspect:[]; rename:[]; selectAll:[]; createFrame:[]; clear:[]; lock:[] }>()
const commands = {
  addNode:'添加节点', connect:'添加连线', reconnect:'改接连线', remove:'确认删除', help:'画布快捷键', menu:'画布菜单',
}
type Mode = keyof typeof commands
const dialog = ref<HTMLDialogElement>()
const mode = ref<Mode>('help')
const start = ref(''), end = ref(''), layer = ref(''), name = ref('')
const output = ref<string>(), input = ref<string>()
const edge = computed(() => props.graph.relations.find(r=>relationId(r)===props.edge))
const source = computed(() => props.graph.nodes.find(n=>n.id===start.value))
const target = computed(() => props.graph.nodes.find(n=>n.id===end.value))
const selection = computed(() => ({ sourcePort:output.value, targetPort:input.value }))
const unchanged = computed(() => {
  const r = edge.value
  if (mode.value!=='reconnect' || !r || !source.value || !target.value ||
    r.source!==start.value || r.target!==end.value) return false
  const original = workspaceConnectionPorts(source.value,target.value,r)
  return original.sourcePort === output.value && original.targetPort === input.value
})
const rejection = computed(() => {
  if (mode.value==='connect') return validateWorkspaceConnection(props.graph, start.value, end.value, props.rules, selection.value)?.message
  if (mode.value==='reconnect' && props.edge!==undefined && !unchanged.value) {
    const result = reconnectWorkspaceRelation(props.graph, props.edge, start.value, end.value, props.rules, selection.value)
    if (!result.ok) return result.issue.message
  }
})
function selectPort(side:'in'|'out') {
  const old = mode.value==='reconnect' ? edge.value : undefined
  if (side==='out') output.value = (old?.source===start.value ? old?.sourcePort : undefined) ?? source.value?.ports?.outputs?.[0]
  else input.value = (old?.target===end.value ? old?.targetPort : undefined) ?? target.value?.ports?.inputs?.[0]
  emit('clear')
}
const placement = ref<{left:string;top:string}>()
const totalEdges = computed(() => props.graph.relations.filter(r => props.ids.includes(r.source) || props.ids.includes(r.target)).length)
const hasEdge = computed(() => props.edge !== undefined)
const hasItem = computed(() => !!props.ids.length || hasEdge.value)
const keys = [
  ['导出图片','E'],['切换小地图','M'],['全屏编辑','F'],['开始演示','P'],
  ['打开工作区','Ctrl / ⌘ + O'],['保存工作区','Ctrl / ⌘ + S'],
  ['新建分组框','Ctrl / ⌘ + G'],['多选节点','Shift + 点击'],['选择全部节点','Ctrl / ⌘ + A'],['定位到名称','F2'],
  ['锁定或解锁所选位置','L'],['多选后设置对齐基准','A'],['整理重叠节点','O'],
  ['复制选区','Ctrl / ⌘ + D'],['删除选区','Delete'],['撤销','Ctrl / ⌘ + Z'],['重做','Ctrl / ⌘ + Shift + Z'],
  ['平移选中节点','方向键'],['大步移动','Shift + 方向键'],['打开菜单','Shift + F10'],['快捷键帮助','?'],
]
async function open(value:Mode, x=0, y=0) {
  emit('clear')
  mode.value = value
  placement.value = undefined
  if (value === 'addNode' || value === 'connect') {
    const root = props.graph.nodes.find(n => n.id===props.ids[0]) ?? props.graph.nodes[0]
    layer.value = root.layer
    start.value = root.id
    end.value = props.ids[1] ?? props.graph.nodes.find(n => n.id !== root.id)?.id ?? root.id
    name.value = value === 'connect' ? '调用' : '新节点'
  }
  if (value==='reconnect') {
    if (!edge.value) return
    start.value = edge.value.source
    end.value = edge.value.target
  }
  if (value==='reconnect' || value==='connect') {
    selectPort('in')
    selectPort('out')
  }
  await nextTick()
  const el = dialog.value!
  if (!el.open) el.showModal()
  if (value === 'menu') {
    const left = Math.max(8,Math.min(x,innerWidth-el.offsetWidth-12))
    const top = Math.max(8,Math.min(y,innerHeight-el.offsetHeight-12))
    placement.value = {left:left+'px',top:top+'px'}
    el.querySelector<HTMLButtonElement>('button:enabled')?.focus()
  } else if (value === 'addNode' || value === 'connect') {
    const input = el.querySelector('input')
    input?.focus()
    input?.select()
  } else if (value==='reconnect') el.querySelector('select')?.focus()
  else el.querySelector<HTMLButtonElement>('button')?.focus()
}
defineExpose({ open })
function submit() {
  if (!props.editable || mode.value==='help' || mode.value==='menu' || unchanged.value || rejection.value) return
  const endpoints = {source:start.value,target:end.value,rules:props.rules,ports:selection.value}
  const ok = props.edit(mode.value === 'remove' ? {type:'remove'} : mode.value === 'addNode'
    ? {type:'addNode',name:name.value,layer:layer.value}
    : mode.value === 'reconnect' ? {type:'reconnect', ...endpoints}
    : {type:'connect',label:name.value,...endpoints})
  if (ok) dialog.value?.close()
}
function action(command:'rename'|'selectAll'|'duplicate'|'inspect'|'createFrame'|'lock') {
  dialog.value?.close()
  if (command==='duplicate') props.edit({type:'duplicate'})
  else if (command==='lock') emit('lock')
  else if (command==='rename') emit('rename')
  else if (command==='inspect') emit('inspect')
  else if (command==='createFrame') emit('createFrame')
  else emit('selectAll')
}
function navigate(e:KeyboardEvent) {
  if (mode.value !== 'menu' || !['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return
  e.preventDefault()
  const buttons = [...dialog.value!.querySelectorAll<HTMLButtonElement>('button:enabled')]
  const idx = buttons.indexOf(document.activeElement as HTMLButtonElement)
  buttons[e.key==='Home' ? 0 : e.key==='End' ? buttons.length-1 :
    (idx + (e.key==='ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
}
function outside(e:MouseEvent) {
  const el = dialog.value!
  if (e.target !== el) return
  const box = el.getBoundingClientRect()
  if (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) el.close()
}
</script>

<template>
  <dialog ref="dialog" class="pg-dialog pg-command" :class="{'pg-menu':mode==='menu'}" :aria-label="commands[mode]"
    :style="placement" @click="outside" @keydown="navigate" @contextmenu.prevent>
    <div v-if="mode==='menu'" role="menu" aria-label="画布操作">
      <button v-if="hasItem" role="menuitem" @click="action('inspect')"><PlayIcon name="inspect" />查看属性</button>
      <button v-if="editable && (ids.length===1 || hasEdge)" role="menuitem" @click="action('rename')"><PlayIcon name="edit" />重命名<kbd>F2</kbd></button>
      <button v-if="editable && ids.length" role="menuitem" @click="action('duplicate')"><PlayIcon name="copy" />复制选区<kbd>⌘ / Ctrl D</kbd></button>
      <button v-if="editable && ids.length" role="menuitem" @click="action('lock')"><PlayIcon :name="locked?'unlock':'lock'" />{{ locked ? '解锁位置' : '锁定位置' }}<kbd>L</kbd></button>
      <button v-if="editable" role="menuitem" @click="open('addNode')"><PlayIcon name="plus" />添加节点</button>
      <button v-if="editable" role="menuitem" @click="open('connect')"><PlayIcon name="connect" />添加连线</button>
      <button v-if="editable && hasEdge" role="menuitem" @click="open('reconnect')"><PlayIcon name="connect" />改接连线</button>
      <button v-if="editable" role="menuitem" @click="action('createFrame')"><PlayIcon name="frame" />新建分组框<kbd>⌘ / Ctrl G</kbd></button>
      <button role="menuitem" @click="action('selectAll')"><PlayIcon name="grid" />全选节点<kbd>⌘ / Ctrl A</kbd></button>
      <button v-if="editable && hasItem" role="menuitem" class="pg-danger" @click="open('remove')"><PlayIcon name="trash" />删除<kbd>Del</kbd></button>
    </div>
    <template v-else>
      <div class="pg-modal-top">
        <h2>{{ commands[mode] }}</h2>
        <button aria-label="关闭" class="pg-close" @click="dialog?.close()"><PlayIcon name="close" /></button>
      </div>
      <template v-if="mode==='help'">
        <p>先点击画布或用 Tab 聚焦节点。输入文字时保留系统编辑快捷键。</p>
        <div v-for="[actionName,shortcut] in keys" :key="actionName" class="pg-hotkey">
          {{ actionName }}<kbd>{{ shortcut }}</kbd>
        </div>
      </template>
      <form v-else @submit.prevent="submit">
        <p v-if="mode==='remove'">{{ hasEdge ? '删除选中的这条连线？' : '删除 '+ids.length+' 个已选节点及其关联的 '+totalEdges+' 条连线？' }}可通过撤销恢复。</p>
        <template v-if="mode==='connect' || mode==='reconnect'">
          <p v-if="mode==='reconnect' && edge">改接「{{ pickText(edge.label,'zh-CN') || edge.type || '关联' }}」后保留原 ID、样式和属性。</p>
          <div class="pg-route-fields">
            <label>起点<select v-model="start" @change="selectPort('out')"><option v-for="n in graph.nodes" :key="n.id" :value="n.id">{{ pickText(n.label,'zh-CN') || n.id }} · {{ n.id }}</option></select></label>
            <label v-if="source?.ports?.outputs">输出端口<select v-model="output"><option v-for="v in source.ports.outputs" :key="v">{{ v }}</option></select></label>
          </div>
          <div class="pg-route-fields">
            <label>终点<select v-model="end" @change="selectPort('in')"><option v-for="n in graph.nodes" :key="n.id" :value="n.id">{{ pickText(n.label,'zh-CN') || n.id }} · {{ n.id }}</option></select></label>
            <label v-if="target?.ports?.inputs">输入端口<select v-model="input"><option v-for="v in target.ports.inputs" :key="v">{{ v }}</option></select></label>
          </div>
        </template>
        <label v-if="mode === 'connect' || mode==='addNode'">{{ mode === 'connect' ? '连线名称' : '节点名称' }}<input v-model="name" :required="mode==='addNode'" /></label>
        <label v-if="mode === 'addNode'">所属图层<select v-model="layer">
          <option v-for="n in graph.layers" :key="n.id" :value="n.id">{{ pickText(n.name,'zh-CN') || n.id }}</option>
        </select></label>
        <p v-if="rejection || message" class="pg-danger" role="alert">{{ rejection || message }}</p>
        <div class="pg-modal-bottom">
          <button type="button" class="pg-btn" @click="dialog?.close()">取消</button>
          <button class="pg-btn primary" :disabled="!!rejection || unchanged" :class="{'pg-remove':mode==='remove'}" type="submit">{{ commands[mode] }}</button>
        </div>
      </form>
    </template>
  </dialog>
</template>
