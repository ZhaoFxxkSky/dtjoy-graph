<script setup lang="ts">
import PlayIcon from './PlayIcon.vue'

defineProps<{
  label:string
  value?:string | null
  inherit?:string
}>()
const emit = defineEmits<{ change:[value?:string] }>()
const colors = [
  ['#00816a','青绿'],['#2875dd','蓝色'],['#8052c5','紫色'],
  ['#d27722','橙色'],['#d34c71','玫红'],
] as const
</script>

<template>
  <div class="pg-colors" role="group" :aria-label="label">
    <button v-if="inherit" type="button" :aria-label="inherit" :title="inherit" :aria-pressed="value===undefined"
      @click="emit('change',undefined)"><PlayIcon name="empty" /></button>
    <button v-for="[color,text] in colors" :key="color" type="button" :title="text" :aria-label="text"
      :style="{background:color}" :aria-pressed="value?.toLowerCase()===color" @click="emit('change',color)">
      <PlayIcon v-if="value?.toLowerCase()===color" name="check" />
    </button>
    <label class="pg-custom-color" title="自定义颜色"
      :class="{ 'pg-custom-active':value && !colors.some(([hex])=>hex===value?.toLowerCase()) }"
      :style="{ '--pg-custom':value || '#00816a' }">
      <PlayIcon name="plus" />
      <input type="color" aria-label="自定义颜色" :value="value || '#00816a'"
        @change="emit('change',($event.target as HTMLInputElement).value)">
    </label>
  </div>
</template>
