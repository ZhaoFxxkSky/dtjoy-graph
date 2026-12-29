<script setup lang="ts">
import { withBase } from 'vitepress'
import LayerDiagram from './LayerDiagram.vue'
import ComponentArt from './ComponentArt.vue'
import { version } from '../../../package.json'
const items=[
  ['graph','GraphCanvas','二维与三维','在二维排版和三维分层间切换，沿同一条路径查看依赖。'],
  ['canvas','WorkspaceCanvas','局部画布','拖动、对齐和锁定节点，让连线自动绕开卡片。'],
  ['overview','WorkspaceOverview','全图总览','在大规模关系网络中搜索、定位并查看邻域。'],
  ['strata','StrataCanvas','三维分层','把应用、服务和数据表分层展示，追踪跨层依赖。'],
]
const resources=[
  ['examples/analysis.html','路径与影响分析','沿调用链定位变更影响'],
  ['examples/sync.html','多人编辑与合并','比较版本并处理保存冲突'],
  ['reference/','API 参考','按模块查找属性、事件和方法'],
]
</script>

<template>
  <main class="dt-wrap">
    <section class="dt-hero">
      <div class="dt-lead">
        <div class="dt-kicker"><span/> v{{ version }} <i/> MIT 开源</div>
        <h1>多层<span>关系图</span>组件</h1>
        <p>从服务拓扑到数据血缘，用同一份图数据完成<br class="wide-only"/>可视化编辑、依赖分析与版本比较。</p>
        <div class="dt-ctas">
          <a :href="withBase('/guide/installation.html')">开始使用 <svg viewBox="0 0 20 20"><path d="M3 10h14m-6-6 6 6-6 6"/></svg></a>
          <a :href="withBase('/playground.html')"><svg viewBox="0 0 20 20"><path d="M7 5l-5 5 5 5m6-10 5 5-5 5"/></svg> 在线配置</a>
        </div>
        <div class="dt-stack">
          <span><svg viewBox="0 0 24 22"><path fill="#41b883" d="M0 1h5l7 12 7-12h5L12 22Z"/><path fill="#3e566b" d="M5 1h4l3 5 3-5h4l-7 12Z"/></svg>Vue 3</span>
          <span><svg viewBox="-13 -12 26 24" fill="none" stroke="#159fcb" stroke-width="1.3"><circle r="1.7" fill="#159fcb"/><ellipse v-for="a in [0,60,120]" :key="a" rx="12" ry="4.6" :transform="'rotate('+a+')'"/></svg>React</span>
          <span><svg viewBox="0 0 24 24"><rect width="24" height="24" rx="4" fill="#3278bf"/><text x="4" y="20" fill="white" font-size="14" font-family="Arial" font-weight="bold">TS</text></svg>TypeScript</span>
        </div>
      </div>
      <div class="dt-art"><LayerDiagram /></div>
    </section>
    <section class="dt-section">
      <div class="dt-head"><h2>核心组件</h2><a :href="withBase('/guide/choosing.html')">如何选择组件 <span>→</span></a></div>
      <div class="dt-cards dt-components">
        <a v-for="[id,name,title,description] in items" :key="id" :href="withBase('/components/'+id+'.html')">
          <div class="dt-sample" :class="id"><ComponentArt :id="id"/><small>{{title}}</small></div>
          <div class="dt-info"><h3>{{name}} <span aria-hidden="true">↗</span></h3><p>{{description}}</p></div>
        </a>
      </div>
    </section>
    <section class="dt-section dt-resources">
      <div class="dt-head"><h2>接入与实践</h2><a :href="withBase('/examples/')">查看全部示例 <span>→</span></a></div>
      <div class="dt-cards">
        <a v-for="[to,title,text] in resources" :key="to" :href="withBase('/'+to)"><div class="dt-info"><h3>{{title}} <span>→</span></h3><p>{{text}}</p></div></a>
      </div>
    </section>
  </main>
</template>

<style scoped>
.dt-wrap { --line:var(--vp-c-divider); width:min(1160px,90%); margin:auto; padding-bottom:84px }
.dt-hero { display:grid; grid-template-columns:1fr 1fr; align-items:center; min-height:465px; padding:26px 0 20px; position:relative }
.dt-art { position:relative; max-width:550px; justify-self:end; width:100% }
.dt-art::before { content:''; position:absolute; inset:0; z-index:-1; background:radial-gradient(ellipse at 48% 32%, #09b89a12,transparent 70%) }
.dt-lead { padding-bottom:6px }
.dt-kicker,.dt-stack,.dt-stack span,.dt-ctas,.dt-ctas a,.dt-head,.dt-head a { display:flex; align-items:center }
.dt-kicker { font:500 13px/1.65 var(--vp-font-family-base); gap:9px; color:var(--vp-c-text-2); letter-spacing:.22px }
.dt-kicker i { height:12px; width:1px; background:var(--line); margin-inline:3px }
.dt-kicker span { width:8px; height:8px; border-radius:50%; background:#0eb693; box-shadow:0 0 0 4px #0cb48817; margin-left:3px }
.dt-hero h1 { font-size:clamp(43px,4.55vw,63px); font-weight:760; margin:20px 0; line-height:1.22; letter-spacing:-.04em; color:var(--vp-c-text-1) }
.dt-hero h1 span { color:var(--vp-c-brand-1) }
.dt-lead p { font-size:clamp(16px,1.35vw,19px); line-height:1.86; color:var(--vp-c-text-2); max-width:480px; letter-spacing:.015em }
.dt-ctas { margin:28px 0; gap:14px }
.dt-ctas a { padding:0 22px; gap:11px; height:46px; border:1px solid var(--line); border-radius:9px; font-weight:600; font-size:15px; transition:.2s ease }
.dt-ctas svg { width:18px; height:18px; stroke:currentColor; fill:none; stroke-width:1.75; stroke-linejoin:round; stroke-linecap:round }
.dt-ctas a:hover { color:var(--vp-c-brand-1); background:var(--vp-c-brand-soft); border-color:transparent; transform:translateY(-1px) }
.dt-ctas a:first-child { color:white; background:#00836c; border-color:transparent; box-shadow:0 4px 10px #087f6717 }
.dt-ctas a:first-child:hover { background:#006e5a }
.dt-stack { color:var(--vp-c-text-2); gap:25px; font-size:14px; font-weight:500 }
.dt-stack span { gap:8px }
.dt-stack svg { width:19px; height:19px }
.dt-section { margin-top:22px }
.dt-head { justify-content:space-between; align-items:baseline }
.dt-head a { gap:7px; font-size:14px; color:var(--vp-c-brand-1); font-weight:530 }
.dt-head a:hover { text-decoration:underline }
.dt-section h2 { font-size:23px; font-weight:665; letter-spacing:-.025em; line-height:1.5; margin:0 0 19px }
.dt-cards { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:20px }
@media(min-width:1001px) { .dt-components { grid-template-columns:repeat(4,minmax(0,1fr)) } }
@media(min-width:861px) and (max-width:1000px) { .dt-components { grid-template-columns:repeat(2,minmax(0,1fr)) } }
.dt-cards a { display:block; border:1px solid var(--line); border-radius:16px; overflow:hidden; transition:.22s ease; background:var(--vp-c-bg) }
.dt-cards a:hover { transform:translateY(-3px); border-color:var(--vp-c-brand-2); box-shadow:0 12px 30px #102c4510 }
.dt-info { padding:18px 22px 21px }
.dt-info h3 { font-size:18px; font-weight:650; letter-spacing:-.02em; line-height:1.45; overflow-wrap:anywhere }
.dt-info h3 span { float:right; color:var(--vp-c-text-3); font-weight:400 }
.dt-cards a:hover h3 { color:var(--vp-c-brand-1) }
.dt-info p { color:var(--vp-c-text-2); font-size:14px; line-height:1.7; margin:6px 0 0 }
.dt-sample { position:relative; display:grid; place-items:center; --tile:#fff; background:var(--art); height:146px; border-bottom:1px solid var(--line) }
.dt-sample.canvas { --art:#eef9f6; --accent:#007f6b }
.dt-sample.graph { --art:#f1f7ff; --accent:#245994 }
.dt-sample.overview { --art:#f1f6ff; --accent:#3165bd }
.dt-sample.strata { --art:#f7f4ff; --accent:#7449b4 }
.dt-sample svg { width:100%; max-height:100%; height:146px; transition:transform .25s }
.dt-cards a:hover .dt-sample svg { transform:scale(1.04) }
.dt-sample small { position:absolute; top:12px; left:14px; font-size:12px; line-height:1.5; font-weight:570; color:var(--accent) }
.dt-resources { margin-top:44px }
.dt-resources h3 { font-size:16px }
:global(.dark .dt-sample) { --tile:#243c4b }
:global(.dark .dt-sample.canvas) { --art:#102b2d; --accent:#54daba }
:global(.dark .dt-sample.graph) { --art:#152b43; --accent:#94c9ff }
:global(.dark .dt-sample.overview) { --art:#14243d; --accent:#9fbdff }
:global(.dark .dt-sample.strata) { --art:#241f39; --accent:#cfafff }
@media(max-width:1000px) {
  .dt-hero { min-height:410px; padding-block:38px }
  .dt-cards { gap:14px }
  .dt-info { padding:16px }
  .dt-info h3 { font-size:16px }
  .dt-sample, .dt-sample svg { height:126px }
}
@media(max-width:860px) {
  .dt-cards { grid-template-columns:repeat(2,minmax(0,1fr)) }
  .dt-stack { font-size:13px; gap:16px }
  .dt-hero h1 { font-size:clamp(34px,5vw,42px) }
  .dt-lead p { font-size:15px }
  .dt-ctas a { padding-inline:18px }
  .wide-only { display:none }
}
@media(max-width:735px) {
  .dt-hero { grid-template-columns:1fr; padding:42px 0 0; text-align:center; gap:18px }
  .dt-art { justify-self:center; width:min(94%,395px) }
  .dt-hero h1 { font-size:clamp(34px,9.7vw,50px); margin:14px 0 }
  .dt-lead p { margin:auto; max-width:360px; text-wrap:balance }
  .dt-ctas,.dt-stack,.dt-kicker { justify-content:center }
  .dt-ctas { margin:22px 0 }
  .dt-ctas a { height:42px; font-size:14px; padding-inline:16px; gap:7px }
  .dt-stack { gap:19px }
  .dt-section h2 { font-size:20px; margin-bottom:14px }
  .dt-head a { font-size:13px }
}
@media(max-width:600px) {
  .dt-wrap { padding-bottom:48px }
  .dt-cards { grid-template-columns:1fr }
  .dt-sample, .dt-sample svg { height:138px }
}
@media(prefers-reduced-motion:reduce) {
  .dt-cards a,.dt-sample svg,.dt-ctas a { transition:none }
}
</style>
