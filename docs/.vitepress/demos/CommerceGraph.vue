<script setup lang="ts">
import { computed, ref } from 'vue'
import { useData } from 'vitepress'
import { relationId, type StrataData, type WorkspaceEdgeStyle } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, workspaceTokens } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { positions, serviceLayout } from './commerce'
import { useNarrow } from './sample'
import SceneSwitch from './SceneSwitch.vue'
import './cases.css'

const props = defineProps<{
  data: StrataData
  selected: string
  path?: readonly string[]
  edges?: readonly string[]
}>()
defineEmits<{ pick:[id:string] }>()
const { host, narrow } = useNarrow()
const { isDark } = useData()
const spatial = ref(false)
const layout = computed(() => positions(narrow.value))
const colors = computed(() => isDark.value ? ['#84acff','#4edabf','#b59cff'] : ['#447bda','#00886f','#8960d6'])
const tokens = computed(() => workspaceTokens('default',!isDark.value,{
  layerColors:colors.value, accent:colors.value[1],
  ...(isDark.value ? {background:'#111e2b'} : {
    background:'#f7fafa', grid:'#dce7e8', border:'#c4d3dc', card:'#ffffff', text:'#1b3245', active:'#e3f7ef',
  }),
}))
const edgeStyles = computed(() => {
  const map = new Map<string,WorkspaceEdgeStyle>()
  for (const edge of props.data.relations) {
    const id = relationId(edge)
    const active = props.edges?.includes(id) ?? (props.selected === edge.source || props.selected === edge.target)
    map.set(id, active
      ? { color:colors.value[1], width:2.8, flow:'normal' }
      : { color:isDark.value ? '#495c73' : '#acbccb', width:1.6, flow:'off' })
  }
  return map
})
const selectedNode = computed(() => props.data.nodes.find(n => n.id === props.selected))
const icons: Record<string,string> = {
  app:'M3 5h18v14H3zM3 10h18M6 7.5h1M9 7.5h1',
  api:'M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  db:'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
}
</script>

<template>
  <div class="case-graph">
    <div ref="host" class="case-stage" :class="{ spatial }">
      <WorkspaceCanvas :key="String(narrow)" :inert="spatial" :data="data" :positions="layout"
        :show-labels="false" :light="!isDark" :tokens="tokens" locale="zh-CN" :edge-styles="edgeStyles"
        :selected-id="selected" @select="$emit('pick',$event)">
        <template #node="{node,name,layerName,color}">
          <rect x="-61" y="-16" width="32" height="32" rx="9" :fill="color" opacity=".11" />
          <path :d="icons[node.layer]" transform="translate(-55 -10) scale(.83)" fill="none" :stroke="color"
            stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
          <text x="-19" y="-3" font-size="15" font-weight="600">{{ name }}</text>
          <text x="-19" y="15" font-size="12" :fill="color">{{ node.attrs?.owner || layerName }}</text>
          <circle v-if="path?.includes(node.id)" cx="60" cy="-17" r="4" :fill="colors[1]" />
        </template>
      </WorkspaceCanvas>
      <SceneSwitch :data="data" :layout="serviceLayout" :selected="selected" :light="!isDark" :path="path"
        @active="spatial=$event" @select="$emit('pick',$event)" />
      <div class="case-key">
        <span v-for="(layer,i) in data.layers" :key="layer.id"><i :style="{background:colors[i]}" />{{ layer.name }}</span>
      </div>
    </div>
    <div class="case-readout">
      <span class="case-focus">当前节点 <b>{{ selectedNode?.label }}</b></span>
      <slot />
    </div>
  </div>
</template>
