<script setup lang="ts">
defineProps<{id:string}>()
const clusters=[[122,55],[205,84],[247,46],[168,109],[101,103]]
const nodes=clusters.flatMap(([x,y],g)=>Array.from({length:17},(_,i)=>{
  const d=i===0?0:8+Math.sqrt(i)*7.6, a=i*2.4+g
  return {x:x+Math.cos(a)*d,y:y+Math.sin(a)*d*.78,g,i}
}))
</script>

<template>
  <svg viewBox="0 0 360 150" aria-hidden="true">
    <g v-if="id==='canvas'" stroke-width="1.6">
      <path d="M102 75H140 M220 75H234Q244 75 244 65V46Q244 37 254 37H268M244 59V105Q244 113 252 113H268" fill="none" stroke="#3da996"/>
      <g v-for="([x,y],i) in [[36,56],[140,52],[268,19],[268,95]]" :key="i" :transform="'translate('+x+' '+y+')'">
        <rect v-if="i===1" x="-5" y="-5" width="90" height="56" rx="13" fill="#16b091" opacity=".14"/>
        <rect :width="i===1?80:66" :height="i===1?46:37" rx="8" :stroke="i===1?'#00a383':'#83bfb6'" fill="var(--tile)"/>
        <g :transform="i===1?'translate(13 14)':'translate(9 10)'">
          <rect width="16" height="16" rx="4" fill="#11b298" :opacity="i===1?1:.55"/>
          <path d="M23 5H44M23 12H37" stroke-linecap="round" stroke="#5f968f" stroke-width="3"/>
        </g>
        <circle v-if="i!==0" :cy="i===1?23:18.5" r="3" stroke="#069a81" fill="var(--tile)"/>
        <circle v-if="i<2" :cx="i===1?80:66" :cy="i===1?23:18.5" r="3" stroke="#069a81" fill="var(--tile)"/>
      </g>
      <path d="m203 86 1 24 6-6 6 10 5-3-6-10 8-1Z" fill="#006f60" stroke="white" stroke-linejoin="round"/>
    </g>
    <g v-else-if="id==='graph'" stroke-width="1.7" fill="none" stroke-linejoin="round" stroke-linecap="round">
      <path d="M66 78H84V51H113M84 78V106H113" stroke="#1aab94"/>
      <g v-for="([x,y]) in [[44,78],[125,51],[125,106]]" :key="y" :transform="'translate('+x+' '+y+')'">
        <rect x="-22" y="-13" width="44" height="26" rx="7" fill="var(--tile)" stroke="#1aab94"/>
        <path d="M-10 0H10" stroke="#1aab94" stroke-width="4"/>
      </g>
      <path d="M165 70h28l-7-7m7 22h-28l7 7" stroke="#5889d1" stroke-width="3"/>
      <g v-for="i in [2,1,0]" :key="i" :transform="'translate(270 '+(44+i*34)+')'">
        <path d="M-66 0 0-25 66 0 0 25Z" fill="#816dea" fill-opacity=".13" stroke="#957bee"/>
        <path v-if="i<2" d="M-22 0L22 34" stroke="#547fd3" stroke-dasharray="3 4"/>
        <circle :cx="i===0?-22:22" r="5" fill="#6552cb"/>
        <circle v-if="i===1" cx="-22" r="5" fill="#6552cb"/>
      </g>
    </g>
    <g v-else-if="id==='overview'">
      <path d="M122 55 205 84 247 46 122 55 101 103 168 109 205 84 101 103M122 55 168 109 247 46" stroke="#83a4ea" opacity=".75" fill="none"/>
      <g v-for="(n,i) in nodes" :key="i">
        <path v-if="n.i" :d="'M'+n.x+' '+n.y+' L'+nodes[i-Math.ceil(n.i/2)].x+' '+nodes[i-Math.ceil(n.i/2)].y" stroke="#84a9ef" stroke-width=".85"/>
        <circle :cx="n.x" :cy="n.y" :r="n.i===0?6:n.i%4===0?3.7:2.3" :fill="n.i%3===0?'#4776d8':'#82acef'"/>
      </g>
      <circle cx="205" cy="84" r="16" fill="none" stroke="#4a7bd8" opacity=".7" stroke-dasharray="3 3"/>
    </g>
    <g v-else>
      <g v-for="i in [2,1,0]" :key="i" :transform="'translate(180 '+(43+i*32)+')'">
        <path d="M-95 0 0-37 95 0 0 37Z" fill="var(--tile)"/>
        <path d="M-95 0 0-37 95 0 0 37Z" stroke="#9777dd" stroke-width="1.4" fill="#8860db" :fill-opacity=".1+i*.09"/>
        <path d="M-55 0 -6-16 56 1 8 17Z M-55 0 56 1M-6-16 8 17" fill="none" stroke="#9872db" stroke-width="1.2"/>
        <ellipse v-for="([x,y],j) in [[-55,0],[-6,-16],[56,1],[8,17],[0,0]]" :key="j" :cx="x" :cy="y" :rx="j===4?8:5.5" :ry="j===4?5:3.5" fill="#9366df"/>
        <path v-if="i<2" d="M-55 0v32 M56 1v32M8 17v32" fill="none" stroke="#8658d1" stroke-width="1.4" stroke-dasharray="3 3"/>
      </g>
    </g>
  </svg>
</template>
