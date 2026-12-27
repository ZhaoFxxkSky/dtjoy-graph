<script setup lang="ts">
import { computed, ref, toRaw, useId } from 'vue'
import { workspaceBusinessCard, type NodeSpec, type WorkspaceNodeStyle } from 'dtjoy-graph/headless'
import { businessFields, businessPatch, fieldValue, type BusinessFields } from './playground-business'
import type { EditCommand } from './playground-edit'

const props = defineProps<{ node:NodeSpec; appearance?:WorkspaceNodeStyle }>()
const emit = defineEmits<{ edit:[command:EditCommand] }>()
const saved = businessFields(props.appearance)
const fields = ref<BusinessFields>({ ...saved })
const expanded = ref(false)
const list = useId()
const keys = computed(() => Object.keys(props.node.attrs ?? {}).filter(key => {
  const value = fieldValue(props.node,key)
  return key.trim() === key && key.length > 0 && key.length <= 64 && (value == null || typeof value !== 'object')
}))
const dirty = computed(() => JSON.stringify(saved) !== JSON.stringify(fields.value))
const rows = [
  { key:'statusKey', value:'statusValue', title:'状态' },
  { key:'metricKey', value:'metricValue', title:'指标' },
] as const
function existing(key:string) {
  const value = fieldValue(props.node,key)
  return value && typeof value === 'object' ? undefined : String(value ?? '')
}
function changeKey(row:typeof rows[number], key:string) {
  fields.value[row.key] = key
  delete fields.value[row.value]
}
function changeValue(row:typeof rows[number], text:string) {
  if (text === existing(fields.value[row.key])) delete fields.value[row.value]
  else fields.value[row.value] = text
}
const preview = computed(() => {
  try {
    const { style, attrs } = businessPatch(props.node,fields.value)
    return { card:workspaceBusinessCard(attrs ? { ...props.node, attrs } : props.node, style, 'zh-CN') }
  } catch (e) {
    return { error:e instanceof Error ? e.message : '请检查业务字段。' }
  }
})
function apply() {
  if (dirty.value && !preview.value.error) emit('edit',{type:'business', fields:{...toRaw(fields.value)}})
}
</script>

<template>
  <section class="pg-business" aria-label="业务卡片">
    <div class="business-heading">
      <h4>业务卡片</h4>
      <button :aria-expanded="expanded" @click="expanded=!expanded">{{ expanded ? '收起映射' : '字段映射' }}</button>
    </div>
    <div v-if="expanded" class="business-fields">
      <datalist :id="list"><option v-for="key in keys" :key="key" :value="key" /></datalist>
      <label v-for="row in rows" :key="row.key">{{ row.title }}字段
        <input :list="list" maxlength="64" :value="fields[row.key]" autocomplete="off"
          @input="changeKey(row,($event.target as HTMLInputElement).value)" />
      </label>
    </div>
    <label class="business-caption">指标名称
      <input v-model="fields.metricLabel" maxlength="12" autocomplete="off" @keydown.enter.prevent="!$event.isComposing && apply()" />
    </label>
    <div class="business-fields">
      <label v-for="row in rows" :key="row.key">{{ row.title }}值
        <input :value="fields[row.value] ?? existing(fields[row.key])" :title="fields[row.key]"
          :disabled="existing(fields[row.key])===undefined" autocomplete="off"
          :placeholder="existing(fields[row.key])===undefined ? '复杂属性' : '未设置'"
          @input="changeValue(row,($event.target as HTMLInputElement).value)" @keydown.enter.prevent="!$event.isComposing && apply()" />
      </label>
    </div>
    <div v-if="preview.card" class="business-preview" :data-tone="preview.card.tone" aria-live="polite">
      <span :title="preview.card.status"><i />{{ preview.card.status }}</span>
      <span :title="preview.card.metricLabel+' '+preview.card.metricValue">{{ preview.card.metricLabel }} <b>{{ preview.card.metricValue }}</b></span>
    </div>
    <p v-if="preview.error" class="business-error" role="alert">{{ preview.error }}</p>
    <div v-if="dirty" class="business-actions">
      <button @click="fields={...saved}">放弃修改</button>
      <button :disabled="!!preview.error" @click="apply">应用卡片</button>
    </div>
  </section>
</template>

<style scoped>
.pg-business { border:1px solid var(--pg-line); border-radius:10px; padding:11px; display:grid; gap:10px; grid-template-columns:minmax(0,1fr) }
.business-heading,.business-caption,.business-actions,.business-preview { display:flex; align-items:center; justify-content:space-between; gap:9px }
.business-heading button { color:var(--pg-accent); font-size:12px; font-weight:550 }
.business-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:9px }
.pg-business label { font-size:12px; color:var(--pg-muted) }
.dt-play .pg-business .business-fields input { width:100%; margin-top:4px }
.dt-play .pg-business input { height:31px; font-size:13px; padding:5px 7px }
.business-preview { background:var(--pg-shelf); padding:8px 9px; font-size:12px; border-radius:6px; color:var(--pg-muted) }
.business-preview span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.business-preview b { color:var(--pg-ink); margin-left:4px; font-variant-numeric:tabular-nums }
.business-preview i { display:inline-block; width:7px; height:7px; border-radius:50%; background:var(--business-dot,var(--pg-muted)); margin-right:6px; vertical-align:1px }
.business-preview[data-tone="success"] { --business-dot:#009970 }
.business-preview[data-tone="warning"] { --business-dot:#d48000 }
.business-preview[data-tone="danger"] { --business-dot:#dd3454 }
.business-error { font-size:12px; line-height:1.5; color:var(--vp-c-danger-1) }
.business-actions { justify-content:flex-end; font-size:12px; gap:15px }
.business-actions button:last-child { color:white; background:var(--pg-accent); padding:6px 10px; border-radius:6px }
.business-actions button:disabled { opacity:.55 }
</style>
