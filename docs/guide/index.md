---
title: 开发指南
description: 从第一张关系图开始，逐步接入数据、编辑节点和连线、管理布局与交互、保存工作区。
aside: false
pageClass: dt-guide-index
---

<script setup>
import { withBase } from 'vitepress'
import { guide } from '../.vitepress/navigation'
</script>

# 开发指南

用 Vue 或 React 构建关系图。第一次接入可以从订单与支付的例子开始，已有项目可以直接按功能查找。

<div class="dt-start">
  <div>
    <h2>画出第一张图</h2>
    <p>从三个节点、两条连线开始，试试点选和多选。</p>
    <a :href="withBase('/guide/quick-start.html')">快速开始 <span aria-hidden="true">→</span></a>
    <a :href="withBase('/guide/installation.html')">安装组件</a>
  </div>
  <svg viewBox="0 0 244 124" aria-hidden="true" fill="none">
    <g stroke="currentColor" stroke-width="1.6"><path d="M64 62H94Q104 62 104 52V35Q104 25 114 25H150M104 51V90Q104 100 114 100H150"/><path d="m144 20 6 5-6 5m0 65 6 5-6 5"/></g>
    <g stroke="currentColor" stroke-width="1.5" fill="var(--vp-c-bg)">
      <rect x="4" y="39" width="66" height="46" rx="8"/><rect x="154" y="4" width="84" height="42" rx="8"/>
      <rect x="154" y="78" width="84" height="42" rx="8"/>
    </g>
    <g fill="currentColor"><circle cx="71" cy="62" r="4"/><circle cx="104" cy="62" r="3"/><rect x="15" y="50" width="14" height="14" rx="3"/><circle cx="171" cy="20" r="6"/></g>
    <path stroke="currentColor" stroke-width="1.5" d="M165 93q6-5 12 0v9q-6 5-12 0zm0 0q6 5 12 0"/>
    <path stroke="currentColor" opacity=".48" stroke-linecap="round" stroke-width="3" d="M37 57h20M16 73h32M187 20h35M165 34h37M187 96h34M165 110h40"/>
  </svg>
</div>

## 按功能查找

<div class="dt-topic-list">
  <section v-for="group of guide.slice(1)" :key="group.text">
    <h3>{{ group.text }}</h3>
    <div>
      <a v-for="item of group.items" :key="item.link" :href="withBase(item.link + '.html')">{{ item.text }}</a>
    </div>
  </section>
</div>

## 其他入口

- [组件总览](./choosing.md) · 比较四种画布的适用场景，查看 Vue 和 React 的接入代码。
- [API 参考](/reference/index.md) · 按方法、类型和导入路径查询接口。
- [示例中心](/examples/index.md) · 运行路径分析、多人编辑与冲突合并示例。
- [分包安装与迁移](./packages.md) · 为已有项目选择依赖并替换导入路径。
