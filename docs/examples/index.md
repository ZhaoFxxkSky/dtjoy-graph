---
title: 示例中心
description: 在文档内试用局部拓扑、全图导航、三维分层、路径分析与并发保存。
---

<script setup>
import { withBase } from 'vitepress'
</script>

# 示例中心

先在文档内操作组件，展开示例下方的源码就能看到对应实现。完整应用使用模拟数据，随文档一同部署。

## 交互示例

| 示例 | 试一试 |
| --- | --- |
| [画布配置器](/playground.md) | 调整布局和主题，导入自己的 JSON，导出 Vue 3 或 React 源码。 |
| [批量排列节点](/playground.md?panel=align) | 以支付服务为基准排齐三张卡片，再让相邻卡片的间距相等。 |
| [节点素材库](/playground.md?panel=palette) | 选择目标图层，搜索并拖入网关、缓存或数据库，生成带样式的节点。 |
| [节点设计面板](/playground.md?panel=node) | 选中支付服务，调整外形、图标和模板，复制选区并编辑连线。 |
| [交易流向与分组](/guide/canvas-design.md) | 试调支付连线速度，创建分组框，导出带流动动画的工作区。 |
| [小地图与图片导出](/playground.md?panel=edge&map=1) | 放大后拖动小地图中的视窗，预览并下载透明背景的 PNG。 |
| [交易流向演示](/playground.md?panel=edge&mode=present) | 用方向键逐个查看节点，或点击播放自动切换。 |
| [局部拓扑画布](/components/canvas.md) | 切换曲线与正交连线，拖动卡片查看吸附参考线。 |
| [全图导航](/components/overview.md) | 输入节点名进行定位，切换标签和连线。 |
| [三维分层图](/components/strata.md) | 在应用、服务和数据层之间切换，重播入场动画。 |
| [最短路径与影响分析](/examples/analysis.md) | 查看业务调用路径，反向查找受影响的服务。 |
| [多人编辑与冲突合并](/examples/sync.md) | 挑选要保留的名称与团队，把两份草稿合并为新版本。 |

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

从[安装页](/guide/installation.md)取得本地包，按[快速开始](/guide/quick-start.md)替换示例数据。接入已有服务时，可参考 [HTTP 条件保存](/workspace-http.zh-CN.md)和[服务端实现](/source/server.mjs.txt)。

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
.dt-showcase { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr)); gap:12px; margin-top:18px }
.dt-showcase a { display:block; border:1px solid var(--vp-c-divider); border-radius:12px; padding:18px; text-decoration:none; color:var(--vp-c-text-1) }
.dt-showcase a:hover { color:var(--vp-c-brand-1); border-color:var(--vp-c-brand-1) }
.dt-showcase small { display:block; margin-top:5px; font-size:13px; color:var(--vp-c-text-2); line-height:1.7 }
.dt-showcase span { float:right; color:var(--vp-c-brand-1) }
</style>
