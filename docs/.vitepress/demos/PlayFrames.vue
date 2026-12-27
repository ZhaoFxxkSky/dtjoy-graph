<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { pickText, type StrataData, type WorkspaceFrame } from 'dtjoy-graph/headless'
import type { EditCommand } from './playground-edit'
import PlayColors from './PlayColors.vue'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{
  graph:StrataData; ids:string[]; frames?:ReadonlyMap<string,WorkspaceFrame>; editable:boolean
  edit:(change:EditCommand)=>boolean; message:string
}>()
const emit = defineEmits<{ select:[ids:string[]]; clear:[] }>()
const entries = computed(() => Array.from(props.frames ?? []))
const owners = computed(() => {
  const result = new Map<string,string>()
  for (const [id,frame] of entries.value) for (const member of frame.members) result.set(member,id)
  return result
})
const items = computed(() => props.graph.nodes.map(n => ({
  id:n.id, label:pickText(n.label,'zh-CN') || n.id, owner:owners.value.get(n.id),
})))
const free = computed(() => props.ids.filter(id => !owners.value.has(id)))
const dialog = ref<HTMLDialogElement>()
const field = ref<HTMLInputElement>()
const target = ref<string>()
const title = ref('')
const color = ref('#00816a')
const members = ref<string[]>([])
const search = ref('')
const filtered = computed(() => {
  const q = search.value.trim().toLocaleLowerCase()
  return items.value.filter(n => !q || (n.label+' '+n.id).toLocaleLowerCase().includes(q))
})
function matches(frame:WorkspaceFrame) {
  return props.ids.length === frame.members.length && props.ids.every(id => frame.members.includes(id))
}
function eligible(owner?:string) { return owner === undefined || owner === target.value }
function canRemove(frame:WorkspaceFrame) {
  return props.ids.length > 0 && props.ids.length < frame.members.length && props.ids.every(id => frame.members.includes(id))
}
async function open(id?:string) {
  if (!props.editable) return
  emit('clear')
  const frame = id === undefined ? undefined : props.frames?.get(id)
  target.value = id
  title.value = frame?.title ?? '分组 ' + (entries.value.length + 1)
  color.value = frame?.color ?? ['#00816a','#2875dd','#8052c5','#d27722','#d34c71'][entries.value.length % 5]
  members.value = [...(frame?.members ?? free.value)]
  search.value = ''
  await nextTick()
  dialog.value?.showModal()
  field.value?.select()
}
function save() {
  if (!props.editable || !members.value.length || !title.value.trim()) return
  if (props.edit({ type:'frame', id:target.value, title:title.value.trim(), color:color.value, members:[...members.value] })) {
    dialog.value?.close()
  }
}
defineExpose({open})
</script>

<template>
  <div class="pg-frames">
    <div class="pg-row">
      <h3>分组框 <span>{{ entries.length }}</span></h3>
      <button class="pg-frame-add" :disabled="!editable || owners.size>=graph.nodes.length" @click="open()">
        <PlayIcon name="plus" />新建分组框
      </button>
    </div>
    <p v-if="!editable">当前为只读模式，可选择分组查看成员。</p>
    <p v-else-if="owners.size>=graph.nodes.length">所有节点都已分组。编辑已有分组可移出成员。</p>
    <p v-else>新建时会勾选选区中尚未分组的节点。每个节点只能属于一个分组框。</p>
    <div v-if="!entries.length" class="pg-frame-blank">
      <svg viewBox="0 0 140 80" width="140" height="80" fill="none" aria-hidden="true">
        <rect x="11" y="12" width="118" height="62" rx="8" stroke="currentColor" stroke-dasharray="4 3" fill="var(--pg-soft)" />
        <rect x="20" y="7" width="39" height="10" rx="4" fill="currentColor" />
        <path d="M60 44h19m-5-4 5 4-5 4" stroke="currentColor" stroke-width="1.5" />
        <g v-for="x in [23,82]" :key="x" :transform="'translate('+x+' 31)'">
          <rect width="35" height="26" rx="5" fill="var(--pg-panel)" stroke="currentColor" />
          <path d="M7 10h20M7 16h12" stroke="currentColor" stroke-width="2" opacity=".6" />
        </g>
      </svg>
      <strong>把相关节点放在一起</strong>
      <span>点击框标题可选中整组</span>
    </div>
    <div v-else class="pg-frame-list">
      <section v-for="[id,frame] in entries" :key="id" class="pg-frame-card" :class="{ active:matches(frame) }">
        <button class="pg-frame-pick" :aria-pressed="matches(frame)" :aria-label="'选择分组框 '+frame.title"
          :title="frame.title" @click="emit('select',[...frame.members])">
          <i :style="{background:frame.color}" /><strong>{{ frame.title }}</strong><span>{{ frame.members.length }} 个节点</span>
        </button>
        <div v-if="editable" class="pg-frame-tools">
          <button @click="open(id)"><PlayIcon name="edit" />编辑</button>
          <button v-if="free.length && free.length===ids.length" @click="edit({type:'frameMembers',action:'add',id})">加入所选</button>
          <button v-if="canRemove(frame)" @click="edit({type:'frameMembers',action:'remove',id})">移出所选</button>
          <button class="pg-danger" title="仅移除分组框，保留节点和连线" @click="edit({type:'unframe',id})">解散</button>
        </div>
      </section>
    </div>
    <p v-if="entries.length">点击标题选中整组。解散只移除分组框，保留节点和连线。</p>
    <dialog ref="dialog" class="pg-dialog pg-frame-dialog" aria-labelledby="pg-frame-heading" @close="emit('clear')">
      <form @submit.prevent="save">
        <div class="pg-modal-top">
          <h2 id="pg-frame-heading"><PlayIcon name="frame" />{{ target===undefined ? '新建分组框' : '编辑分组框' }}</h2>
          <button type="button" class="pg-close" aria-label="关闭" @click="dialog?.close()"><PlayIcon name="close" /></button>
        </div>
        <label class="pg-frame-field">分组名称
          <input ref="field" v-model="title" autocomplete="off" required placeholder="例如 交易服务">
        </label>
        <div class="pg-frame-field">分组颜色
          <PlayColors label="分组颜色" :value="color" @change="color=$event ?? '#00816a'" />
        </div>
        <div class="pg-row">
          <label for="pg-member-search">成员节点 · 已选 {{ members.length }}</label>
          <button type="button" @click="members=[]">清空选择</button>
        </div>
        <input id="pg-member-search" v-model="search" type="search" aria-label="搜索节点" placeholder="搜索名称或 ID" @keydown.enter.prevent>
        <div class="pg-members" role="group" aria-label="分组成员">
          <label v-for="node in filtered" :key="node.id">
            <input v-model="members" :disabled="!eligible(node.owner)" type="checkbox" :value="node.id">
            <span :title="node.label">{{ node.label }}</span>
            <small v-if="!eligible(node.owner)">已在 {{ frames?.get(node.owner!)?.title }}</small>
            <code v-else>{{ node.id }}</code>
          </label>
          <p v-if="!filtered.length">没有匹配的节点。</p>
        </div>
        <p v-if="message" class="pg-danger" role="alert">{{ message }}</p>
        <div class="pg-modal-bottom">
          <button class="pg-btn" type="button" @click="dialog?.close()">取消</button>
          <button class="pg-btn primary" :disabled="!members.length || !title.trim() || !editable">
            {{ target===undefined ? '创建分组框' : '保存分组框' }}
          </button>
        </div>
      </form>
    </dialog>
  </div>
</template>
