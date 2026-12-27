<script setup lang="ts">
import { nextTick, ref, toRaw } from 'vue'
import type { WorkspaceNodeTemplate } from 'dtjoy-graph/headless'
import { formPorts, saveTemplate, templateDraft, type TemplateDraft } from './playground-palette'
import PlayColors from './PlayColors.vue'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{ templates: WorkspaceNodeTemplate[]; editable: boolean }>()
const emit = defineEmits<{ change: [templates: WorkspaceNodeTemplate[]] }>()
const dialog = ref<HTMLDialogElement>()
const name = ref<HTMLInputElement>()
const draft = ref<TemplateDraft>(templateDraft())
const original = ref<string>()
const removing = ref(false)
const error = ref('')
const sides = [['inputs','输入端口'], ['outputs','输出端口']] as const
const ports = ref({ inputs: [''], outputs: [''] })
const bindings = [['statusKey','状态字段','status'],['metricKey','指标字段','metric'],['metricLabel','指标名称','指标']] as const
const icons = [
  ['auto', '自动'], ['app', '应用'], ['service', '服务'], ['database', '数据库'],
  ['people', '用户'], ['chart', '图表'], ['cloud', '云端'],
]

async function open(seed = templateDraft(), previousType?: string, remove = false) {
  if (!props.editable) return
  draft.value = seed
  ports.value = { inputs: [...(seed.ports?.inputs ?? [''])], outputs: [...(seed.ports?.outputs ?? [''])] }
  original.value = previousType
  removing.value = remove
  error.value = ''
  await nextTick()
  dialog.value?.showModal()
  dialog.value?.scrollTo(0, 0)
  name.value?.select()
}
function edit(item: WorkspaceNodeTemplate, remove = false) {
  open({ ...item, style: { ...item.style }, attrs: JSON.stringify(item.attrs, null, 2) }, item.type, remove)
}
function submit() {
  if (!props.editable) return
  try {
    const existing = toRaw(props.templates)
    const next = removing.value
      ? existing.filter(item => item.type !== original.value)
      : saveTemplate(existing, {
        ...toRaw(draft.value), ports: formPorts(ports.value.inputs, ports.value.outputs),
      }, original.value)
    emit('change', next)
    dialog.value?.close()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '请检查模板信息。'
  }
}
defineExpose({ open, edit })
</script>

<template>
  <dialog ref="dialog" class="pg-dialog pg-template-dialog" aria-labelledby="pg-template-heading">
    <form @submit.prevent="submit" @input="error=''">
      <div class="pg-modal-top">
        <h2 id="pg-template-heading">{{ removing ? '删除模板' : original ? '编辑模板' : '新建模板' }}</h2>
        <button type="button" class="pg-close" aria-label="关闭" @click="dialog?.close()"><PlayIcon name="close" /></button>
      </div>
      <p v-if="removing">确定删除模板「{{ draft.label }}」（{{ draft.type }}）？已经添加的节点将保留。</p>
      <template v-else>
        <div class="pg-template-fields">
          <label>模板名称
            <input ref="name" v-model="draft.label" autocomplete="off" placeholder="例如 支付网关" />
          </label>
          <label>节点类型
            <input v-model="draft.type" autocomplete="off" placeholder="例如 payment.gateway" />
          </label>
        </div>
        <div class="pg-template-fields pg-template-look">
          <label>图标
            <select v-model="draft.style.icon">
              <option :value="undefined">无</option>
              <option v-for="[key,text] in icons" :key="key" :value="key">{{ text }}</option>
            </select>
          </label>
          <label>外形
            <select v-model="draft.style.shape">
              <option :value="undefined">默认</option>
              <option value="round">圆角</option><option value="rect">方形</option><option value="pill">胶囊</option>
            </select>
          </label>
          <label>卡片
            <select v-model="draft.style.template">
              <option :value="undefined">默认</option>
              <option value="card">标准</option><option value="compact">紧凑</option><option value="detail">详情</option>
              <option value="business">业务</option>
            </select>
          </label>
        </div>
        <template v-if="draft.style.template==='business'">
          <div class="pg-template-fields pg-template-look">
            <label v-for="[key,text,placeholder] in bindings" :key="key">{{ text }}
              <input :value="draft.style[key]" :placeholder="placeholder" :maxlength="key==='metricLabel' ? 12 : 64"
                @input="draft.style[key]=($event.target as HTMLInputElement).value || undefined" />
            </label>
          </div>
          <p>请在默认属性中填写对应的值。未设置字段名时读取 status 和 metric。</p>
        </template>
        <div class="pg-template-color">节点颜色
          <PlayColors label="模板颜色" :value="draft.style.color" inherit="跟随图层" @change="draft.style.color=$event" />
        </div>
        <div class="pg-template-fields pg-template-ports">
          <div v-for="[side, label] in sides" :key="side">
            <div class="pg-port-line">
              <span>{{ label }}</span>
              <button type="button" :aria-label="'添加'+label" :title="'添加'+label+'，最多 3 个'"
                :disabled="ports[side].length >= 3" @click="ports[side].push(''); error=''">
                <PlayIcon name="plus" />
              </button>
            </div>
            <div v-for="(_,index) in ports[side]" :key="index" class="pg-port-line">
              <input v-model="ports[side][index]" :aria-label="index ? label+' '+(index+1) : label"
                :placeholder="ports[side].length===1 ? '可选' : '端口名称'" autocomplete="off" />
              <button v-if="ports[side].length > 1" type="button" :aria-label="'移除'+label+' '+(index+1)"
                @click="ports[side].splice(index,1); error=''"><PlayIcon name="minus" /></button>
            </div>
          </div>
        </div>
        <label class="pg-template-attrs">默认属性 JSON
          <textarea v-model="draft.attrs" spellcheck="false" rows="4" aria-label="默认属性 JSON" />
        </label>
        <p>类型不能重复或含空白。每侧最多 3 个端口，名称不超过 24 个字符。保存前请移除敏感信息。</p>
      </template>
      <div v-if="error" class="pg-feedback error" role="alert">{{ error }}</div>
      <div class="pg-modal-bottom">
        <button type="button" class="pg-btn" @click="dialog?.close()">取消</button>
        <button type="submit" class="pg-btn primary" :class="{ 'pg-template-danger': removing }" :disabled="!editable">
          {{ removing ? '确认删除' : '保存模板' }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.pg-dialog.pg-template-dialog { width:min(480px,94vw); font-size:13px }
.pg-template-dialog form { display:grid; grid-template-columns:minmax(0,1fr); gap:15px }
.pg-template-dialog p { margin:0; overflow-wrap:anywhere }
.pg-template-dialog .pg-modal-bottom { justify-content:flex-end }
.pg-template-dialog label,.pg-template-color { display:grid; min-width:0; gap:6px; font-weight:540 }
.pg-template-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px }
.pg-port-line { display:flex; gap:3px; align-items:center; justify-content:space-between; font-weight:540 }
.pg-port-line + .pg-port-line { margin-top:4px }
.pg-port-line button { justify-content:center; color:var(--pg-accent); flex:none; width:29px; height:28px; border-radius:6px }
.pg-port-line button:enabled:hover { background:var(--pg-soft) }
.pg-template-look { grid-template-columns:repeat(3,minmax(0,1fr)) }
.pg-template-dialog :is(input,select,textarea) {
  box-sizing:border-box; min-width:0; width:100%; padding:7px 9px; background:var(--pg-panel);
  border:1px solid var(--pg-line); border-radius:8px; color:var(--pg-ink); font-weight:400;
}
.pg-template-dialog select { appearance:auto }
.pg-template-dialog :is(input,select,textarea):focus { outline:2px solid var(--pg-accent); outline-offset:1px }
.pg-template-dialog textarea { resize:vertical; font:13px/1.55 var(--vp-font-family-mono) }
.pg-template-color .pg-colors { width:min(100%,248px); justify-content:space-between; gap:4px }
.pg-template-dialog .pg-template-danger:enabled { background:#bb334a }
@media (max-width:440px) {
  .pg-template-fields { gap:8px }
  .pg-template-fields:not(.pg-template-look,.pg-template-ports) { grid-template-columns:minmax(0,1fr) }
  .pg-template-dialog select { padding-inline:5px }
}
</style>
