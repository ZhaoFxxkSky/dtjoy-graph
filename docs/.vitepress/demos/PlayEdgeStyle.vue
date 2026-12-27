<script setup lang="ts">
import { ref } from 'vue'
import type { WorkspaceEdgeStyle } from 'dtjoy-graph/headless'
import PlayColors from './PlayColors.vue'

const props = defineProps<{ appearance?:WorkspaceEdgeStyle }>()
const emit = defineEmits<{ patch:[change:WorkspaceEdgeStyle] }>()
const patterns = [['solid','实线'],['dashed','虚线'],['dotted','点线']] as const
const speeds = [[undefined,'自动'],['off','关闭'],['slow','慢速'],['normal','常速'],['fast','快速']] as const
const preview = ref<number>()
function width(value?:number) {
  preview.value = undefined
  if (value !== props.appearance?.width) emit('patch',{width:value})
}
</script>

<template>
  <div class="pg-attr">
    <h4>连线样式</h4>
    <div class="pg-layouts" role="group" aria-label="连线样式">
      <button v-for="[key,label] in patterns" :key="key" :aria-pressed="(appearance?.pattern ?? 'solid')===key"
        @click="emit('patch',{pattern:key})">
        <i class="pg-pattern" :style="{borderTopStyle:key}" />{{ label }}
      </button>
    </div>
  </div>
  <div class="pg-width">
    <label for="pg-stroke-width">线宽</label>
    <input id="pg-stroke-width" type="range" min="1" max="6" step="0.1" :value="preview ?? appearance?.width ?? 2"
      @input="preview=($event.target as HTMLInputElement).valueAsNumber"
      @change="width(($event.target as HTMLInputElement).valueAsNumber)">
    <button aria-label="恢复自动线宽" title="恢复自动线宽" :disabled="appearance?.width===undefined" @click="width()">
      {{ preview ?? appearance?.width ?? '自动' }}<span v-if="preview || appearance?.width">px</span>
    </button>
  </div>
  <div class="pg-attr">
    <h4>连线颜色</h4>
    <PlayColors label="连线颜色" :value="appearance?.color" inherit="跟随主题" @change="emit('patch',{color:$event})" />
  </div>
  <div class="pg-attr">
    <h4>流动动画</h4>
    <div role="group" aria-label="流动动画" class="pg-segments pg-speeds">
      <button v-for="[key,label] in speeds" :key="key ?? 'auto'" :aria-pressed="appearance?.flow===key"
        @click="emit('patch',{flow:key})">{{ label }}</button>
    </div>
    <span class="pg-motion-hint">
      {{ !appearance?.flow ? '自动模式随选中状态突出连线。' : appearance.flow==='off' ? '这条连线保持静止。' : '粒子沿箭头方向从起点流向终点。' }}
    </span>
    <span v-if="appearance?.flow!=='off'" class="pg-motion-muted">系统已开启减少动态效果，动画暂停。</span>
  </div>
</template>
