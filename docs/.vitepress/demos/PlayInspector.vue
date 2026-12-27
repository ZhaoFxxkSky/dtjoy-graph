<script setup lang="ts">
import { computed, ref } from 'vue'
import { pickText, type StrataData, type WorkspaceNodeStyle, type WorkspaceEdgeStyle, type RelationSpec } from 'dtjoy-graph/headless'
import type { EditCommand } from './playground-edit'
import PlayColors from './PlayColors.vue'
import PlayEdgeStyle from './PlayEdgeStyle.vue'
import PlayNodePorts from './PlayNodePorts.vue'
import PlayBusinessCard from './PlayBusinessCard.vue'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{
  graph: StrataData; ids: string[]; edge?: RelationSpec; styles: Map<string, WorkspaceNodeStyle>
  editable: boolean; labels: boolean; edgeStyle?:WorkspaceEdgeStyle
  lockedCount: number
}>()
const emit = defineEmits<{
  edit:[command:EditCommand]; remove:[]; connect:[]; reconnect:[]; lock:[value:boolean]
}>()
const shapes = [['round','圆角'],['rect','方形'],['pill','胶囊']] as const
const templates = [['card','标准'],['compact','紧凑'],['detail','详情'],['business','业务']] as const
const icons = [
  ['auto','自动'],['app','应用'],['service','服务'],['database','数据库'],
  ['people','用户'],['chart','图表'],['cloud','云端'],
] as const
const nodes = computed(() => props.ids.map(id => props.graph.nodes.find(n => n.id === id)!))
const name = computed(() => props.edge
  ? pickText(props.edge.label,'zh-CN') ?? props.edge.type ?? ''
  : pickText(nodes.value[0]?.label,'zh-CN') ?? nodes.value[0]?.id ?? '')
const layer = computed(() => nodes.value.every(n => n.layer === nodes.value[0].layer) ? nodes.value[0]?.layer : '')
const field = ref<HTMLInputElement>()
function common(key:keyof WorkspaceNodeStyle, fallback?:string) {
  const values = new Set(props.ids.map(id => props.styles.get(id)?.[key] ?? fallback))
  return values.size === 1 ? [...values][0] : null
}
function style(change:WorkspaceNodeStyle) {
  emit('edit', {type:'node', style:change})
}
function rename(e:Event) {
  const input = e.target as HTMLInputElement
  const value = input.value.trim()
  if (value !== name.value) emit('edit', props.edge ? { type:'edge', label:value } : { type:'node', name:value })
  if (!value && !props.edge) input.value = name.value
}
function title(id:string) {
  return pickText(props.graph.nodes.find(n => n.id === id)?.label,'zh-CN') || id
}
defineExpose({ focusName() { field.value?.focus(); field.value?.select() } })
</script>

<template>
  <div class="pg-inspector">
    <div class="pg-object">
      <h3>{{ edge ? '连线属性' : ids.length > 1 ? '已选 '+ids.length+' 个节点' : '节点属性' }}</h3>
      <code v-if="ids.length===1" :title="ids[0]">{{ ids[0] }}</code>
      <code v-if="edge?.id" :title="edge.id">{{ edge.id }}</code>
      <button v-if="edge && editable" :disabled="!edgeStyle" @click="emit('edit',{type:'edgeStyle',patch:null})">恢复外观</button>
      <button v-if="!edge && editable" title="清除选中节点的自定义样式" @click="style({})">恢复外观</button>
    </div>
    <p v-if="!editable" class="pg-explain">当前为只读模式。可在画布设置中开启「拖动节点」后编辑。</p>
    <fieldset :disabled="!editable">
      <div v-if="!edge" class="pg-lock" :class="{'pg-locked':lockedCount}" role="group" aria-label="节点位置">
        <PlayIcon :name="lockedCount?'lock':'unlock'" />
        <span>{{ ids.length === 1 ? (lockedCount ? '位置已锁定' : '可移动') : '已锁定 '+lockedCount+' / '+ids.length }}</span>
        <button v-if="lockedCount < ids.length" aria-keyshortcuts="L" @click="emit('lock',true)">{{ lockedCount ? '全部锁定' : '锁定位置' }}</button>
        <button v-if="lockedCount" :aria-keyshortcuts="lockedCount === ids.length ? 'L' : undefined"
          @click="emit('lock',false)">{{ ids.length>1 ? '全部解锁' : '解锁位置' }}</button>
      </div>
      <slot v-if="ids.length > 1" name="arrange" />
      <div v-if="edge" class="pg-endpoints">
        <div>起点 <b>{{ title(edge.source) }}</b><span v-if="edge.sourcePort">{{ edge.sourcePort }}</span></div>
        <div>终点 <b>{{ title(edge.target) }}</b><span v-if="edge.targetPort">{{ edge.targetPort }}</span></div>
        <button v-if="editable" @click="emit('reconnect')"><PlayIcon name="connect" />改接连线</button>
      </div>
      <label v-if="edge || ids.length===1" class="pg-row">
        {{ edge ? '连线名称' : '节点名称' }}
        <input ref="field" :key="JSON.stringify([ids,edge?.id,name])" :value="name" :placeholder="edge?'关联':'节点名称'"
          @change="rename" @keydown.enter.prevent="!$event.isComposing && field?.blur()"
          @keydown.esc.stop="field!.value=name; field?.blur()">
      </label>
      <template v-if="!edge">
        <label class="pg-row">所属图层
          <select :value="layer" @change="emit('edit',{type:'node',layer:($event.target as HTMLSelectElement).value})">
            <option v-if="!layer" value="" disabled>多个图层</option>
            <option v-for="item in graph.layers" :key="item.id" :value="item.id">{{ pickText(item.name,'zh-CN') || item.id }}</option>
          </select>
        </label>
        <div class="pg-row">
          <h4>模板</h4>
          <div class="pg-segments" role="group" aria-label="节点模板">
            <button v-for="[key,text] in templates" :key="key" :aria-pressed="common('template','card')===key"
              @click="style({template:key})">{{ text }}</button>
          </div>
        </div>
        <PlayBusinessCard v-if="nodes.length===1 && common('template')==='business'" :node="nodes[0]"
          :key="JSON.stringify([nodes[0].id,nodes[0].attrs,common('statusKey'),common('metricKey'),common('metricLabel')])"
          :appearance="styles.get(ids[0])" @edit="emit('edit',$event)" />
        <PlayNodePorts v-if="nodes.length===1" :node="nodes[0]" :key="JSON.stringify([nodes[0].id,nodes[0].ports])"
          @edit="emit('edit',$event)" />
        <div class="pg-attr">
          <h4>节点外形</h4>
          <div class="pg-layouts" role="group" aria-label="节点外形">
            <button v-for="[key,text] in shapes" :key="key" :aria-pressed="common('shape','round')===key" @click="style({shape:key})">
              <i class="pg-shape" :data-shape="key" />{{ text }}
            </button>
          </div>
        </div>
        <div class="pg-attr">
          <h4>图标</h4>
          <div class="pg-icon-grid" role="group" aria-label="节点图标">
            <button v-for="[key,text] in icons" :key="key" :title="text" :aria-label="text"
              :aria-pressed="common('icon')===key" @click="style({icon:common('icon')===key ? undefined : key})">
              <PlayIcon :name="key==='database'?'data':key" />
            </button>
          </div>
        </div>
        <div class="pg-attr">
          <h4>节点颜色</h4>
          <PlayColors label="节点颜色" :value="common('color')" inherit="跟随图层" @change="style({color:$event})" />
        </div>
        <p v-if="!labels" class="pg-explain">已关闭标签，画布只显示节点名称。</p>
      </template>
      <PlayEdgeStyle v-else :key="JSON.stringify([edge.id,edge.source,edge.target])" :appearance="edgeStyle"
        @patch="emit('edit',{type:'edgeStyle',patch:$event})" />
      <div class="pg-object-actions">
        <button v-if="!edge" @click="emit('edit',{type:'duplicate'})"><PlayIcon name="copy" />复制</button>
        <button v-if="!edge" @click="emit('connect')"><PlayIcon name="connect" />连线</button>
        <button class="pg-danger" @click="emit('remove')"><PlayIcon name="trash" />删除</button>
      </div>
    </fieldset>
  </div>
</template>
