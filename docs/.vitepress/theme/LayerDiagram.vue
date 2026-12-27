<script setup lang="ts">
import { ref } from 'vue'

const focus=ref<number|null>(null)
const layers=[
  { name:'应用层',color:'#00a786', nodes:[[-124,8],[-62,-36],[-54,39],[13,0],[56,-39],[92,28],[133,-9]],links:[[0,1],[0,2],[0,3],[1,3],[1,4],[2,3],[3,4],[3,5],[4,6],[5,6]] },
  { name:'服务层',color:'#367ee8', nodes:[[-124,8],[-71,-29],[-54,39],[13,0],[58,43],[82,-29],[133,-9]],links:[[0,1],[0,2],[1,3],[2,3],[2,4],[3,4],[3,5],[4,6],[5,6]] },
  { name:'数据层',color:'#8760dc', nodes:[[-124,8],[-54,39],[-45,-38],[13,0],[42,48],[102,12],[133,-9]],links:[[0,1],[0,2],[1,3],[2,3],[2,6],[3,4],[3,5],[4,5],[5,6]] },
]
const diamond='M-197 6 Q-209 0 -197 -6 L-12 -88 Q0 -93 12 -88 L197 -6 Q209 0 197 6 L12 88 Q0 93 -12 88Z'
const x=249,y=111,gap=105
function route(index:number) {
  const layer=layers[index]
  return [0,1,3,5,6].map((n,i)=>(i?' L':'M')+layer.nodes[n].join(' ')).join('')
}
</script>

<template>
  <svg class="layers" viewBox="0 0 554 440" role="group" aria-label="三层关系结构，选择图层可以高亮对应网络" @mouseleave="focus=null">
    <defs>
      <pattern id="dt-grid" width="19" height="19" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="1" fill="var(--grid)"/>
      </pattern>
      <radialGradient id="dt-fade"><stop offset=".36" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></radialGradient>
      <mask id="dt-mask"><ellipse cx="270" cy="214" rx="295" ry="223" fill="url(#dt-fade)"/></mask>
      <linearGradient v-for="(layer,i) in layers" :key="i" :id="'dt-layer'+i" x1="0" y1="0" x2=".7" y2=".9">
        <stop :stop-color="layer.color" stop-opacity=".22"/><stop offset=".5" :stop-color="layer.color" stop-opacity=".06"/>
        <stop offset="1" :stop-color="layer.color" stop-opacity=".24"/>
      </linearGradient>
      <filter id="dt-shadow" x="-40%" width="180%" y="-50%" height="220%"><feGaussianBlur stdDeviation="16"/></filter>
    </defs>
    <path d="M0 0h554v440H0Z" fill="url(#dt-grid)" mask="url(#dt-mask)"/>
    <g :transform="'translate('+x+' '+(y+2*gap+17)+')'" opacity=".18" filter="url(#dt-shadow)">
      <path :d="diamond" fill="#7760cf"/>
    </g>
    <g v-for="i in [2,1,0]" :key="i" class="plane" :class="{dim:focus!==null && focus!==i,chosen:focus===i}"
      :style="{color:layers[i].color}" :transform="'translate('+x+' '+(y+i*gap)+')'">
      <g v-if="i<2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 5" opacity=".68">
        <path v-for="n in [0,3,6]" :key="n" :d="'M'+layers[i].nodes[n].join(' ')+' v'+gap" class="flow"/>
        <path d="M-54 39v105"/>
      </g>
      <path :d="diamond" transform="translate(0 7)" fill="currentColor" opacity=".15" stroke="currentColor" stroke-width="2"/>
      <path :d="diamond" fill="var(--plate)" opacity=".76"/>
      <path :d="diamond" :fill="'url(#dt-layer'+i+')'" stroke="currentColor" stroke-width="1.3" stroke-opacity=".67"/>
      <path :d="diamond" transform="scale(.95 .92)" stroke="currentColor" stroke-width="1" stroke-opacity=".17" fill="none"/>
      <path v-for="([a,b],index) in layers[i].links" :key="index" :d="'M'+layers[i].nodes[a].join(' ')+' L'+layers[i].nodes[b].join(' ')"
        stroke="currentColor" fill="none" stroke-width="1.7" stroke-opacity=".82"/>
      <circle class="signal" r="3.4" fill="white" stroke="currentColor" stroke-width="1.5">
        <animateMotion :dur="(5+i)+'s'" repeatCount="indefinite" :path="route(i)"/>
      </circle>
      <g v-for="([nx,ny],n) in layers[i].nodes" :key="n" :transform="'translate('+nx+' '+ny+')'">
        <ellipse :rx="n===3?35:15" :ry="n===3?16:7" fill="currentColor" opacity=".17"/>
        <g v-if="n===3">
          <ellipse rx="33" ry="15" fill="none" stroke="currentColor" opacity=".45"/>
          <path fill="currentColor" d="M-19 -17 0 -26 19 -17 19 0 0 10-19 0Z"/>
          <path fill="white" opacity=".46" d="M-19 -17 0 -26 19 -17 0 -7Z"/>
          <path fill="#091942" opacity=".18" d="M0 -7 19 -17V0L0 10Z"/>
          <path stroke="white" fill="none" opacity=".8" stroke-width="1.4" d="M-19 -17 0 -7 19 -17M0 -7V10"/>
        </g>
        <g v-else>
          <path d="M-9-6h18v6a9 4 0 1 1-18 0Z" fill="currentColor"/>
          <ellipse cy="-6" rx="9" ry="4.7" fill="currentColor" stroke="var(--plate)" stroke-width="1.6"/>
          <ellipse cy="-6" rx="7" ry="3.7" fill="white" opacity=".32"/>
        </g>
      </g>
      <g transform="translate(215 -22)">
        <path d="M-37 7 0 -10h15" stroke="currentColor" stroke-width="1.1" opacity=".76" fill="none"/>
        <circle r="3.3" cx="-37" cy="7" fill="currentColor"/>
        <text x="23" y="-5" fill="var(--ink)" font-size="14" font-weight="600">{{layers[i].name}}</text>
      </g>
    </g>
    <g v-for="(layer,i) in layers" :key="layer.name" role="button" tabindex="0" :aria-label="'高亮'+layer.name"
      :aria-pressed="focus===i" @focus="focus=i" @blur="focus=null" @mouseenter="focus=i" @click="focus=i"
      @keydown.enter.prevent="focus=i" @keydown.space.prevent="focus=i" @keydown.esc="focus=null">
      <rect :x="45" :y="y+i*gap-52" width="500" :height="gap" fill="transparent" rx="16"/>
    </g>
  </svg>
</template>

<style scoped>
.layers { --plate:#fff; --ink:#485c70; --grid:#b2cdd2; width:100%; height:auto; overflow:visible; user-select:none }
:global(.dark .dt-art .layers) { --plate:#122638; --ink:#d1def0; --grid:#47657b }
.plane { transition:opacity .25s,filter .24s }
.plane.dim { opacity:.27 }
.plane.chosen { filter:saturate(1.25) }
.flow { animation:dt-flow 2.5s linear infinite }
[role=button]{cursor:pointer;outline:none}
[role=button]:focus-visible rect { stroke:var(--vp-c-brand-1); stroke-dasharray:4 5 }
@keyframes dt-flow { to{stroke-dashoffset:-36} }
@media(prefers-reduced-motion:reduce){ .flow {animation:none} .signal{display:none} .plane {transition:none} }
</style>
