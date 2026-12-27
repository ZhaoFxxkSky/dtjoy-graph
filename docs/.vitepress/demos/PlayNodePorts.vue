<script setup lang="ts">
import { computed, ref, toRaw } from 'vue'
import type { NodeSpec } from 'dtjoy-graph/headless'
import { portFields } from './playground-ports'
import type { EditCommand } from './playground-edit'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{node:NodeSpec}>()
const emit = defineEmits<{edit:[command: EditCommand]}>()
const sides = [['inputs','输入'], ['outputs','输出']] as const
const saved = portFields(props.node)
const fields = ref(portFields(props.node))
const dirty = computed(() => JSON.stringify(fields.value) !== JSON.stringify(saved))
const expanded = ref(!!props.node.ports)
function apply() {
  if (dirty.value) emit('edit',{ type:'ports', fields:toRaw(fields.value) })
}
</script>

<template>
  <section class="pg-node-ports" aria-label="连接端口">
    <button class="port-toggle" :aria-expanded="expanded" @click="expanded=!expanded">
      <PlayIcon name="connect" />连接端口
      <span>{{ fields.inputs.length + fields.outputs.length || '默认' }}</span>
      <PlayIcon :name="expanded?'minus':'plus'" />
    </button>
    <template v-if="expanded">
      <div class="port-sides">
        <section v-for="[side, title] in sides" :key="side">
          <div class="port-line">
            <b>{{ title }}</b>
            <button :aria-label="'添加'+title+'端口'" :title="'添加'+title+'端口'" :disabled="fields[side].length>=3"
              @click="fields[side].push({ name:'' })"><PlayIcon name="plus" /></button>
          </div>
          <small v-if="!fields[side].length">默认{{ title }}</small>
          <div v-for="(row,index) in fields[side]" :key="index" class="port-line">
            <input v-model="row.name" @keydown.enter.prevent="!$event.isComposing && apply()" :aria-label="title+'端口 '+(index+1)" :title="row.name" maxlength="24" placeholder="端口名" />
            <button :aria-label="'移除'+title+'端口 '+(index+1)" :title="'移除'+title+'端口'" @click="fields[side].splice(index,1)"><PlayIcon name="minus" /></button>
          </div>
        </section>
      </div>
      <div v-if="dirty" class="port-controls">
        <button @click="fields=portFields(node)">放弃修改</button>
        <button @click="apply">应用端口</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.pg-node-ports { border-radius:9px; border:1px solid var(--pg-line); overflow:hidden }
.port-toggle { width:100%; font-size:13px; padding:10px; background:var(--pg-shelf); font-weight:550 }
.port-toggle span { margin-left:auto; font-size:12px; font-weight:400; color:var(--pg-muted) }
.port-toggle svg { color:var(--pg-accent) }
.port-sides { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; padding:7px 8px 10px }
.port-sides small { font-size:12px; color:var(--pg-muted); line-height:32px }
.port-line,.port-controls { display:flex; gap:2px; align-items:center; justify-content:space-between }
.port-line b { font-size:12px; color:var(--pg-muted); font-weight:550 }
.port-line+.port-line { margin-top:5px }
.pg-node-ports .port-line input { flex:1; width:0; height:30px; padding:4px 6px; font-size:12px; text-overflow:ellipsis }
.port-line button { justify-content:center; width:22px; height:25px; color:var(--pg-muted); border-radius:5px }
.port-line button:enabled:hover { background:var(--pg-soft); color:var(--pg-accent) }
.port-controls { justify-content:flex-end; gap:16px; padding:2px 10px 10px; font-size:12px }
.port-controls button:last-child { background:var(--pg-accent); color:white; border-radius:6px; padding:6px 10px }
</style>
