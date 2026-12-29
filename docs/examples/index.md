---
title: 示例中心
description: 在文档内试用局部拓扑、全图导航、三维分层、路径分析与并发保存。
---

<script setup>
import { withBase } from 'vitepress'
</script>

# 示例中心

想看组件源码，先打开[局部画布](/components/canvas.md)、[全图总览](/components/overview.md)或[三维分层](/components/strata.md)。想直接动手，选择下方任务，配置器会打开对应的示例数据和面板。

## 交互示例

### 数据与节点

| 打开示例 | 操作 | 接入说明 |
| --- | --- | --- |
| [导入校验](/playground.md?panel=diagnostics) | 点击错误路径，修复两处 JSON 字段 | [定位问题](/guide/import-checks.md) |
| [节点素材库](/playground.md?panel=palette) | 选择图层，添加网关或缓存 | [节点模板](/guide/node-palette.md) |
| [节点设计](/playground.md?panel=node) | 修改支付服务的外形和图标 | [节点插槽](/components/canvas.md#节点插槽) |
| [业务卡片](/playground.md?panel=business) | 把告警改为正常，调整延迟指标 | [字段映射](/guide/business-cards.md) |

### 排列与布局

| 打开示例 | 操作 | 接入说明 |
| --- | --- | --- |
| [基准对齐](/playground.md?panel=align) | 保持支付服务不动，排齐三张卡片 | [对齐与分布](/guide/arrange.md) |
| [位置锁定](/playground.md?panel=lock) | 拖动选区，观察哪些节点留在原位 | [位置锁](/components/canvas.md#锁定节点位置) |
| [整理重叠](/playground.md?panel=overlap) | 比较全图和仅选中节点的整理结果 | [预览与应用](/guide/arrange.md#整理重叠节点) |

### 连线与分组

| 打开示例 | 操作 | 接入说明 |
| --- | --- | --- |
| [无环连线](/playground.md?panel=connections) | 尝试让支付服务连回收银台 | [校验规则](/guide/connections.md) |
| [多端口改接](/playground.md?panel=ports) | 区分支付和退款路径，修改端口 | [命名端口](/guide/ports.md) |
| [智能避障](/playground.md?panel=routing) | 模拟端口遮挡，恢复受阻路线 | [路线报告](/components/canvas.md#智能避障) |
| [流动动画](/playground.md?panel=edge) | 改变支付连线的方向提示和流速 | [连线样式](/guide/canvas-design.md) |
| [分组框](/playground.md?panel=frames) | 拖动框标题，一起移动组内节点 | [分组与复制](/guide/canvas-design.md#把交易入口放进一个框) |

### 导出与演示

| 打开示例 | 操作 | 接入说明 |
| --- | --- | --- |
| [小地图与导出](/playground.md?panel=edge&map=1) | 拖动视窗，下载透明背景的 PNG | [图片导出](/guide/sharing.md#下载-png-或-svg) |
| [交易演示](/playground.md?panel=edge&mode=present) | 用方向键切换节点，或自动播放 | [演示模式](/guide/sharing.md#逐个节点演示) |

## 分析与协作

- [最短路径与影响分析](/examples/analysis.md)　沿路径查看调用链，反向查找受影响的服务。
- [多人编辑与冲突合并](/examples/sync.md)　选择要保留的名称与团队，把两份草稿合并为新版本。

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
.dt-showcase { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr)); gap:12px; margin-top:18px }
.dt-showcase a { display:block; border:1px solid var(--vp-c-divider); border-radius:12px; padding:18px; text-decoration:none; color:var(--vp-c-text-1) }
.dt-showcase a:hover { color:var(--vp-c-brand-1); border-color:var(--vp-c-brand-1) }
.dt-showcase small { display:block; margin-top:5px; font-size:13px; color:var(--vp-c-text-2); line-height:1.7 }
.dt-showcase span { float:right; color:var(--vp-c-brand-1) }
</style>
