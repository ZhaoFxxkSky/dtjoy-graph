---
title: 折叠与展开节点
description: 按 parent 收起嵌套子图，保留外部连线、节点位置和每一级的展开状态。提供 Vue 和 React 接入代码。
---

<script setup>
import FoldDemo from '../.vitepress/demos/FoldDemo.vue'
</script>

# 折叠与展开节点

点击「清结算」左上角的 **−1**，再点击「支付服务」的 **−3**。留意画布下方的冲正路径，它会从退款处理移到清结算，最后移到支付服务。再展开支付服务，清结算仍然保持收起。

<ClientOnly>
  <FoldDemo />
</ClientOnly>

也可以先拖动「退款处理」，收起支付服务，移动收银台，再点「全部展开」。退款处理会回到拖动后的位置。切换到 3D 可以查看同一批可见节点，回到 2D 继续编辑。

## 定义包含关系

要在画布里创建父节点、移动整棵子树或解散父节点，参见[嵌套容器与整体移动](./graph-containers.md)。

子节点的 `parent` 指向**同一图层**的父节点。比如退款处理归清结算管理，清结算归支付服务管理。服务调用、共享数据库和分组框成员都不会自动成为子节点。跨层包含、缺失父节点或循环包含会触发数据校验错误。

左上角的数字统计全部后代，包含内层已收起的节点。**−** 表示可以收起，**+** 表示可以展开。键盘聚焦到按钮后，按 Enter 或空格即可操作。系统开启减少动态效果时，节点直接显示在目标位置。

## Vue 与 React 接入

`WorkspaceCanvas` 和 `GraphCanvas` 使用相同的折叠参数。以下示例打开时只显示支付服务和交易流水。展开后，入账连线会回到清结算。把组件替换成对应框架的 [GraphCanvas](/components/graph.md) 即可增加 2D 和 3D 切换。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { ref } from 'vue'
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

const collapsed = ref(['pay'])
const data: StrataData = {
  version: 2,
  layers: [{ id: 'api', name: '支付域' }, { id: 'db', name: '存储层' }],
  nodes: [
    { id: 'pay', layer: 'api', label: '支付服务' },
    { id: 'settle', layer: 'api', parent: 'pay', label: '清结算' },
    { id: 'ledger', layer: 'db', label: '交易流水' },
  ],
  relations: [
    { source: 'pay', target: 'settle', type: '清算' },
    { source: 'settle', target: 'ledger', type: '入账' },
  ],
}
</script>

<template>
  <WorkspaceCanvas v-model:collapsed-ids="collapsed" :data="data"
    :layout="{ mode: 'tree' }" locale="zh-CN" style="height: 350px" />
</template>
```

```tsx [React]
import { useState } from 'react'
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'api', name: '支付域' }, { id: 'db', name: '存储层' }],
  nodes: [
    { id: 'pay', layer: 'api', label: '支付服务' },
    { id: 'settle', layer: 'api', parent: 'pay', label: '清结算' },
    { id: 'ledger', layer: 'db', label: '交易流水' },
  ],
  relations: [
    { source: 'pay', target: 'settle', type: '清算' },
    { source: 'settle', target: 'ledger', type: '入账' },
  ],
}

export function Payments() {
  const [collapsed, setCollapsed] = useState(['pay'])
  return <WorkspaceCanvas data={data} light locale="zh-CN" style={{ height: 350 }}
    layout={{ mode: 'tree' }} collapsedIds={collapsed} onCollapsedChange={setCollapsed} />
}
```
:::

| 参数 | 行为 |
| --- | --- |
| 省略 `collapsedIds` | 保留原有行为，二维画布不显示折叠按钮。 |
| `collapsedIds={[]}` | 全部展开。传入父节点 ID 列表可收起指定分支。 |
| Vue 的 `v-model:collapsed-ids`、React 的 `onCollapsedChange` | 点击按钮会返回下一组收起的父节点 ID，由宿主更新。只传列表时显示静态计数。 |
| `readOnly` | 控制位置编辑和连线。只读模式也可以切换分支。 |

## 获取当前可见图

页面上需要同步展示节点数、明细或当前关系时，调用 `foldWorkspace`。每次传入完整图和最新的折叠列表。

```ts
import { foldWorkspace, type StrataData } from 'dtjoy-graph/headless'

export function visiblePayments(data: StrataData) {
  const view = foldWorkspace(data, ['pay'])
  return {
    visible: view.data,
    descendants: view.counts.get('pay') ?? 0,
    host: view.hiddenBy.get('settle'),
    collapsed: view.collapsedIds,
  }
}
```

- 内部连线随分支隐藏。跨分支连线转到最近的可见祖先，保留原关系 ID、方向和属性。只有被替换端点的端口会移除。二维画布保留不同 ID 的平行线，三维引擎按自己的规则合并同类型连线。
- 布局使用完整图的坐标。折叠本身不会发出位置修改事件。手动编辑时，位置事件也会带回隐藏节点的坐标。`getPositions()` 只读取当前可见位置。展开后若其他节点占用了原位置，可再[整理重叠](./arrange.md#整理重叠节点)。
- 保存时用原始数据，应用单独保存 `collapsedIds`。工作区 v1 文件格式未改变。读取过期列表时，已删除节点和没有子节点的 ID 会被忽略。
- [导出图片](./sharing.md#下载-png-或-svg)会保留当前可见节点和对外连线，隐藏折叠按钮。
- 局部画布按原始图检查 60 个节点、200 条关系的上限。大图可先用 [WorkspaceOverview](/components/overview.md) 浏览，选定范围后再提取局部图。
