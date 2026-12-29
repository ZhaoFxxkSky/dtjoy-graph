---
title: 自动与增量布局
description: 为依赖图选择树形、分层或力导向布局。接入新节点时保留用户拖动过的位置。
---

<script setup>
import LayoutDemo from '../.vitepress/demos/LayoutDemo.vue'
</script>

# 自动与增量布局

拖动「支付服务」，再点「接入退款服务」。新卡片会在支付服务附近寻找空位，原有五个节点的画布坐标保持不变。点「重新排布」可以比较全图重排的结果。

<ClientOnly>
  <LayoutDemo />
</ClientOnly>

切换算法、方向或根节点会重新排布整张图。画布会自动缩放以容纳全部节点，所以卡片在屏幕上的位置可能变化。要试用锁定、撤销和导出源码，可以[打开配置器](/playground.md?panel=layout)。

## 选择算法

| 场景 | `mode` | 排布方式 |
| --- | --- | --- |
| 服务依赖、数据血缘 | `layered` | 默认模式。沿有向依赖分层，环中的节点排成紧凑的小块。 |
| 组织架构、调用链 | `tree` | 从根节点按最短跳数分支，父节点居中。多父节点或环只选一个排版父节点，所有原始连线都保留。 |
| 网状关系 | `force` | 用弹簧与排斥力计算静态坐标。相同输入可复现，密集区域会额外寻找空位。 |
| 以某个节点为中心探索 | `radial` | 按忽略方向后的跳数分圈。 |
| 快速浏览清单 | `grid` | 按节点输入顺序排列，与连线无关。 |

`direction` 可选向右 `LR`、向下 `TB`、向左 `RL` 和向上 `BT`。它控制主轴，放射布局据此确定第一条半径，力导向布局据此翻转或交换坐标轴。连线的业务方向始终不变。

`root` 可指定树根、放射中心或力导向锚点。传入时必须是当前图中存在的 ID。树形布局默认优先选择没有入边的节点，再按邻居数从多到少、ID 从小到大挑选。断开的子图会单独排布。

## 接入新增节点

让父组件把更新后的整张图传给 `data`，把更新**之前**通过画布实例 `getPositions()` 得到的坐标传给 `previous`。首次渲染时可省略 `previous`。下例的入口节点 ID 为 `gateway`。

::: code-group
```vue [Vue]
<script setup lang="ts">
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{
  data: StrataData
  previous?: ReadonlyMap<string, WorkspacePosition>
}>()
</script>

<template>
  <WorkspaceCanvas :data="data" locale="zh-CN" style="height: 380px"
    :layout="{ mode: 'tree', direction: 'LR', root: 'gateway', previous }" />
</template>
```

```tsx [React]
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

export function ServiceMap({ data, previous }: {
  data: StrataData
  previous?: ReadonlyMap<string, WorkspacePosition>
}) {
  return <WorkspaceCanvas data={data} locale="zh-CN" light
    layout={{ mode: 'tree', direction: 'LR', root: 'gateway', previous }} />
}
```
:::

- 每次更新传入新的图对象和坐标 Map。只想固定几个节点时，在 Map 中只放这些 ID。已经删除的 ID 会被忽略。
- `previous` 只参与本次计算。画布上的手动坐标仍然优先。要完全重排，清空受控坐标并移除 `previous`。要禁止用户拖动某张卡片，使用 [lockedIds](/components/canvas.md#锁定节点位置)。
- 已有点即使互相重叠也会原样保留。自定义宽卡片可增大 `gapX` 和 `gapY`，或在排版后[整理重叠节点](./arrange.md#整理重叠节点)。中心间距默认是 232 和 120，最小是 166 和 86。

## 在画布外计算

无渲染入口和 [Worker](/workspace-worker.zh-CN.md) 接受相同参数。下面的函数只排布新出现的节点，并按新图的节点顺序返回坐标。大图可以交给 Worker 计算，在 [WorkspaceOverview](/components/overview.md) 中浏览结果。

```ts
import { layoutWorkspace, type StrataData, type WorkspacePosition } from 'dtjoy-graph/headless'

export function appendServices(data: StrataData, previous: ReadonlyMap<string, WorkspacePosition>) {
  return layoutWorkspace(data, { mode: 'layered', direction: 'LR', previous })
}
```

保存工作区时写入计算后的坐标和画布偏好。若文件必须交给 0.31 的客户端读取，请在保存前选用 `layered`、`grid` 或 `radial`，方向使用 `LR` 或 `TB`。
