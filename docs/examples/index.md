---
title: 示例中心
aside: false
pageClass: dt-cases
description: 在同一张订单履约图上切换二维拓扑与三维分层，验证数据表变更影响和多人编辑，再试用节点编辑、连线和导出示例。
---

<script setup>
import { ref } from 'vue'
import { withBase } from 'vitepress'
import AnalysisDemo from '../.vitepress/demos/AnalysisDemo.vue'
import SyncDemo from '../.vitepress/demos/SyncDemo.vue'

const scenario = ref('analysis')
const filter = ref('全部')
const groups = [
  { name:'数据与节点', items:[
    ['筛选与隔离','/guide/filtering.html','隔离支付上游，再追踪下游写入的数据表','组合条件','/guide/filtering.html#组合条件'],
    ['搜索与定位','/guide/search.html','输入 rfnd，展开退款节点并追踪调用路径','搜索参数','/components/graph.html#参数与事件'],
    ['子图折叠','/guide/folding.html','收起支付服务，追踪退款连线的变化','Vue 与 React','/guide/folding.html#vue-与-react-接入'],
    ['导入校验','panel=diagnostics','点击错误路径，修复两处 JSON 字段','定位问题','/guide/import-checks.html'],
    ['节点素材库','panel=palette','选择图层，添加网关或缓存','节点模板','/guide/node-palette.html'],
    ['节点设计','panel=node','修改支付服务的外形和图标','节点插槽','/components/canvas.html#节点插槽'],
    ['业务卡片','panel=business','把告警改为正常，调整延迟指标','字段映射','/guide/business-cards.html'],
    ['节点操作栏','/guide/node-actions.html','查看支付服务延迟，确认告警并更新角标','渲染参数','/guide/node-actions.html#渲染参数'],
    ['实时指标与告警','/guide/live-metrics.html','模拟支付超时，切到 3D 并发送旧消息','更新规则','/guide/live-metrics.html#更新规则'],
  ] },
  { name:'排列与布局', items:[
    ['自动布局','panel=layout','切换树形和力导向，比较不同方向','增量布局','/guide/layout.html'],
    ['基准对齐','panel=align','保持支付服务不动，排齐三张卡片','对齐与分布','/guide/arrange.html'],
    ['位置锁定','panel=lock','拖动选区，观察哪些节点留在原位','位置锁','/components/canvas.html#锁定节点位置'],
    ['整理重叠','panel=overlap','比较全图和仅选中节点的整理结果','预览与应用','/guide/arrange.html#整理重叠节点'],
  ] },
  { name:'连线与分组', items:[
    ['批量编辑','/guide/selection.html','将两个服务归组并锁定，再一步撤销','自定义工具栏','/guide/selection.html#自定义工具栏'],
    ['无环连线','panel=connections','尝试让支付服务连回收银台','校验规则','/guide/connections.html'],
    ['多端口改接','panel=ports','区分支付和退款路径，修改端口','命名端口','/guide/ports.html'],
    ['连线编辑','/guide/edge-editing.html','拖动控制点，改接端口，批量调整线型','路径与保存','/guide/edge-editing.html#自定义路径与保存'],
    ['智能避障','panel=routing','模拟端口遮挡，恢复受阻路线','路线报告','/components/canvas.html#智能避障'],
    ['流动动画','panel=edge','改变支付连线的方向提示和流速','连线样式','/guide/canvas-design.html'],
    ['分组框','panel=frames','拖动框标题，一起移动组内节点','分组与复制','/guide/canvas-design.html#把交易入口放进一个框'],
  ] },
  { name:'导出与演示', items:[
    ['视图收藏','/guide/bookmarks.html','收藏退款链路，切回全图后恢复选区和镜头','快照接口','/guide/bookmarks.html#快照接口'],
    ['小地图与导出','panel=edge&map=1','拖动视窗，下载透明背景的 PNG','图片导出','/guide/sharing.html#下载-png-或-svg'],
    ['交易演示','panel=edge&mode=present','用方向键切换节点，或自动播放','演示模式','/guide/sharing.html#逐个节点演示'],
  ] },
]
</script>

# 示例中心

<div class="examples-lead">
  <div class="example-filters" role="group" aria-label="业务场景">
    <button :aria-pressed="scenario==='analysis'" @click="scenario='analysis'">变更影响分析</button>
    <button :aria-pressed="scenario==='sync'" @click="scenario='sync'">多人冲突合并</button>
  </div>
  <a :href="withBase('/examples/'+scenario+'.html')">查看接入说明 →</a>
</div>

<p>{{ scenario==='analysis' ? '库存表要改字段，哪些业务会受影响？点选图中的调用方，切换 2D 和 3D 追踪同一条路径。' : '两人同时修改了订单服务。对比版本，逐项选择名称和团队，核对合并后的超时上限。' }}</p>

<ClientOnly>
  <KeepAlive>
    <component :is="scenario==='analysis' ? AnalysisDemo : SyncDemo" />
  </KeepAlive>
</ClientOnly>

## 交互示例

<div class="example-filters" role="group" aria-label="按功能筛选">
  <button v-for="category in ['全部',...groups.map(g=>g.name)]" :key="category"
    :aria-pressed="filter===category" @click="filter=category">{{ category }}</button>
</div>
<div class="example-tasks">
  <template v-for="group in groups" :key="group.name">
    <article v-for="[title,query,action,doc,href] in group.items" :key="query"
      v-show="filter==='全部'||filter===group.name">
      <a :href="withBase(query.startsWith('/') ? query : '/playground.html?'+query)"><strong>{{ title }} <span aria-hidden="true">→</span></strong>{{ action }}</a>
      <a :href="withBase(href)">{{ doc }}</a>
    </article>
  </template>
</div>

## 分析与协作

[最短路径与影响分析](/examples/analysis.md) · [多人编辑与冲突合并](/examples/sync.md) · [局部画布](/components/canvas.md) · [全图总览](/components/overview.md) · [三维分层](/components/strata.md)

## 完整应用

<div class="dt-showcase">
  <a v-for="demo in [
    ['支付链路编辑器','节点库、框选、吸附和分组复制','index.html?view=explore&analysis=edit&lang=zh&studio=1'],
    ['万点全景','用 Canvas 浏览全图，再进入局部编辑','index.html?view=components&panel=scale'],
    ['Vue 订单履约','模拟延迟回放和增量数据更新','live.html'],
    ['工作区版本同步','跨标签页保存、离线草稿和冲突处理','index.html?view=components&panel=sync'],
    ['图谱分析','导入 JSON 并导出路径证据','index.html?view=explore&analysis=path&lang=zh'],
    ['三维图谱','切换布局、分层浏览和搜索节点','index.html?lang=zh']
  ]" :key="demo[0]" :href="withBase('/previews/'+demo[2])" target="_blank" rel="noopener">
    <strong>{{ demo[0] }} <span aria-hidden="true">↗</span></strong>
    <small>{{ demo[1] }}</small>
  </a>
</div>

各示例在新标签页打开。编辑器中的工作区文件可在二维示例间传递。导出时请确认业务属性可以分享。版本同步示例使用当前浏览器的存储，同一来源的标签页共享保存后的版本。

## 接到自己的应用

先看[安装说明](/guide/installation.md)，再按[第一张图](/guide/quick-start.md#换成业务数据)替换示例数据。接入已有服务时，可参考 [HTTP 条件保存](/workspace-http.zh-CN.md)和[服务端实现](/source/server.mjs.txt)。

### 运行本地 HTTP 服务

独立示例通过文件保存工作区，用强 ETag 检查版本。服务依赖仓库中的 `examples/workspace/src/sample.ts` 和前端构建产物。使用 Node.js 24，在源码仓库根目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm -C examples/workspace build
pnpm -C examples/workspace server
```

在两个标签页中打开终端打印的地址，选择版本同步示例。先在一个标签页保存，再在另一个标签页提交不同的修改，查看冲突处理流程。服务默认使用本机 5274 端口，仅供本地演示。

<style scoped>
.examples-lead,.example-filters { display:flex; flex-wrap:wrap; align-items:center; gap:8px }
.examples-lead { justify-content:space-between; margin-top:20px; font-size:14px }
.example-filters button { border-radius:8px; padding:6px 13px; font-size:14px; font-weight:550; color:var(--vp-c-text-2); background:var(--vp-c-bg-soft) }
.example-filters button:hover { color:var(--vp-c-brand-1) }
.example-filters button[aria-pressed=true] { background:var(--vp-c-brand-3); color:white }
.example-tasks,.dt-showcase { display:grid; grid-template-columns:repeat(auto-fill,minmax(min(270px,100%),1fr)); gap:12px; margin-top:18px }
.example-tasks article { border:1px solid var(--vp-c-divider); border-radius:12px; display:grid; gap:12px; padding:16px 18px }
.example-tasks article:hover { border-color:var(--vp-c-brand-1) }
.example-tasks a:first-child { text-decoration:none; color:var(--vp-c-text-2); font-size:14px; line-height:1.65 }
.example-tasks strong { display:block; margin-bottom:4px; font-size:16px; color:var(--vp-c-text-1) }
.example-tasks span { float:right; color:var(--vp-c-brand-1) }
.example-tasks a:last-child { font-size:13px; width:fit-content; align-self:end }
@media(max-width:600px) { .example-filters button { font-size:13px; padding:6px 9px } }
.dt-showcase a { display:block; border:1px solid var(--vp-c-divider); border-radius:12px; padding:18px; text-decoration:none; color:var(--vp-c-text-1) }
.dt-showcase a:hover { color:var(--vp-c-brand-1); border-color:var(--vp-c-brand-1) }
.dt-showcase small { display:block; margin-top:5px; font-size:13px; color:var(--vp-c-text-2); line-height:1.7 }
.dt-showcase span { float:right; color:var(--vp-c-brand-1) }
</style>
