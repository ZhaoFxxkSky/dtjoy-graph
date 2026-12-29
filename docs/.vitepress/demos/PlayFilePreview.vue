<script setup lang="ts">
import { computed } from 'vue'
import { layoutWorkspace, relationId } from 'dtjoy-graph/headless'
import { workspaceTokens } from 'dtjoy-graph/vue/workspace'
import type { WorkspaceDocument } from './playground-file'

const props = defineProps<{ doc:WorkspaceDocument }>()
const themes = { default:'青绿', ocean:'海蓝', sunset:'暖橙', orchid:'兰紫' }
const modes = { layered:'分层', grid:'网格', radial:'环形', tree:'树形', force:'力导向' }
const directions = { LR:'从左到右', RL:'从右到左', TB:'从上到下', BT:'从下到上' }
const routes = { curve:'曲线', orthogonal:'正交', smart:'智能避障' }
const map = computed(() => {
  const { data, options, points, styles } = props.doc
  const coords = layoutWorkspace(data, { mode:options.mode, direction:options.direction })
  points?.forEach((point,id) => coords.set(id,point))
  const all = [...coords.values()]
  const xs = all.map(p => p.x), ys = all.map(p => p.y)
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2
  const scale = Math.min(0.32, 132 / (Math.max(...xs)-Math.min(...xs)), 72 / (Math.max(...ys)-Math.min(...ys)))
  const nodes = data.nodes.map(({id}) => {
    const p = coords.get(id)!
    return { id, x:80+(p.x-cx)*scale, y:48+(p.y-cy)*scale, color:styles.get(id)?.color }
  })
  const byId = new Map(nodes.map(n => [n.id,n]))
  const frames = Array.from(props.doc.frames?.values() ?? [], frame => {
    const x = frame.members.map(id => byId.get(id)!.x)
    const y = frame.members.map(id => byId.get(id)!.y)
    return { color:frame.color, x:Math.min(...x)-11, y:Math.min(...y)-8,
      w:Math.max(...x)-Math.min(...x)+22, h:Math.max(...y)-Math.min(...y)+16 }
  })
  const lines = data.relations.map(r => {
    const style = props.doc.edgeStyles?.get(relationId(r))
    return { start:byId.get(r.source)!, end:byId.get(r.target)!, color:style?.color, width:style?.width,
      dash:style?.pattern==='dashed' ? '5 3' : style?.pattern==='dotted' ? '1 3' : undefined,
      animated:style?.flow && style.flow!=='off' }
  })
  const moving = lines.filter(line => line.animated).length
  return { nodes, lines, frames, moving, accent:workspaceTokens(options.theme,options.light).accent }
})
</script>

<template>
  <div class="pg-file-preview">
    <svg viewBox="0 0 160 96" aria-hidden="true" :style="{ color:map.accent }">
      <g v-for="(frame,i) in map.frames" :key="i" :fill="frame.color" :stroke="frame.color" fill-opacity=".08" stroke-opacity=".65">
        <rect :x="frame.x" :y="frame.y" :width="frame.w" :height="frame.h" rx="4" stroke-dasharray="3 2" />
      </g>
      <g stroke="currentColor" opacity=".7" stroke-width="1.5">
        <line v-for="(line,i) in map.lines" :key="i" :x1="line.start.x" :x2="line.end.x" :y1="line.start.y" :y2="line.end.y"
          :stroke="line.color" :stroke-dasharray="line.dash" :stroke-width="line.width && 1+line.width/3" />
      </g>
      <rect v-for="node in map.nodes" :key="node.id" :x="node.x-7" :y="node.y-4" width="14" height="8" rx="2.5"
        :fill="node.color ?? 'currentColor'" stroke="var(--pg-shelf)" />
    </svg>
    <div>
      <strong>{{ doc.data.nodes.length }} 个节点 · {{ doc.data.relations.length }} 条关系</strong>
      <span>{{ modes[doc.options.mode] }}布局 · {{ directions[doc.options.direction] }}</span>
      <span>{{ themes[doc.options.theme] }} · {{ doc.options.light ? '浅色' : '深色' }} · {{ routes[doc.options.routing] }}</span>
      <span v-if="map.frames.length || map.moving">{{ map.frames.length }} 个分组框 · {{ map.moving }} 条流动连线</span>
    </div>
  </div>
</template>
