---
title: 自动与增量布局
description: 选择布局算法，在 Vue 和 React 里配置节点增删、连线与重排动画，保留用户拖动过的位置。
---

<script setup>
import LayoutDemo from '../.vitepress/demos/LayoutDemo.vue'
</script>

# 自动与增量布局

拖动「支付服务」，再点「接入退款服务」。新卡片会在支付服务附近寻找空位，原有五个节点的画布坐标保持不变。切换「树形」和「力导向」观察[布局动画](#控制画布动画)，再点「移除退款服务」查看节点与连线的退出效果。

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

## 控制画布动画

在 `WorkspaceCanvas` 或 `GraphCanvas` 上传入 `motion` 开启动画。切换算法或替换受控坐标时，节点从当前位置移动到目标，端口和连线逐帧跟随。连续更新会从当前画面转向新目标。初次挂载不播放入场动画。

| 设置 | 效果 |
| --- | --- |
| 省略 `motion` | 布局和增删立即生效，保留原有的展开、聚焦、流动和视图切换效果。 |
| `motion=true` | 开启默认布局、入场和退出动画。 |
| `motion=false` | 关闭上述画布动画，含 `GraphCanvas` 的 2D 与 3D 过渡。 |
| `motion.layout` | 重排时长，默认 320 毫秒。设为 0 可让频繁变更的图直接显示最新坐标。 |
| `motion.enter`、`motion.exit` | 节点和连线加入时淡入，默认 180 毫秒。删除后轮廓淡出，默认 160 毫秒，不再能选中或导出。 |
| `motion.flow` | 默认 `true`。设为 `false` 暂停连线粒子和流动虚线，保留保存的连线样式。 |
| `motion.transition` | `GraphCanvas` 单程切换时长，默认 600 毫秒。显式传入的 `transition.duration` 优先。 |

各时长单位均为毫秒，设置为 0 可单独跳过相应动画。系统开启「减少动态效果」时自动跳过动画。鼠标按下、滚轮操作或键盘输入会结束当前布局过渡。拖动与筛选预览期间不补播重排。`getPositions()` 在过渡中返回目标位置，便于保存和下一次增量布局。

## 保留已有位置

持续加载邻居时，在 `WorkspaceCanvas` 或 `GraphCanvas` 上开启 `incremental`。两套组件都以分层布局起步，后续按节点 ID 保留二维中心，为新增节点找空位。默认关闭。直接更新 `data` 或使用[按需加载插件](./graph-expansion.md)都可以。

::: code-group

```vue [Vue]
<WorkspaceCanvas :data="data" incremental :motion="{ layout: 480, enter: 260, exit: 180 }" />
```

```tsx [React]
<WorkspaceCanvas data={data} incremental motion={{ layout: 480, enter: 260, exit: 180 }} />
```

:::

- **位置优先级**　手动坐标（Vue 的 `positions`、React 的 `view.positions`）优先，其次是 `layout.previous`，最后是画布保留的坐标。移除某个 ID 后，画布不再记住它的位置。
- **重新布局**　切换算法、方向、间距或根节点时，画布会重新计算自动坐标。需要从头排布时，也可清空显式坐标并关闭 `incremental`。换到另一张复用相同 ID 的图时，可用不同的 `key` 重新挂载画布。
- **取景和动画**　自动取景随节点增减调整，已平移或缩放的二维视图保持不动。开启 `motion` 后，新节点沿关系或父子连接从最近的已有节点移入，无连接的节点原地淡入。关闭动画仍保留位置。
- **三维视图**　`GraphCanvas` 在 3D 中对满足条件的同层小批量新增尝试局部插入。删除节点、改变层或跨层映射时可能整图重排。开启 `motion` 后采用三维引擎自身的过渡时长，`motion.layout` 设为 0 可跳过这段过渡。自定义 `spatialLayout` 和筛选预览沿用各自的布局。

## 接入新增节点

如果父组件需要自行保存和恢复位置，可以只用 `layout.previous`。把更新后的整张图传给 `data`，把更新**之前**通过画布实例 `getPositions()` 得到的坐标传给 `previous`。首次渲染时可省略 `previous`。下例的入口节点 ID 为 `gateway`。

::: code-group
```vue [Vue]
<script setup lang="ts">
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, type WorkspaceMotionOptions } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

defineProps<{
  data: StrataData
  previous?: ReadonlyMap<string, WorkspacePosition>
}>()
const motion: WorkspaceMotionOptions = { layout: 360, enter: 180, exit: 140, flow: true }
</script>

<template>
  <WorkspaceCanvas :data="data" :motion="motion" locale="zh-CN" style="height: 380px"
    :layout="{ mode: 'tree', direction: 'LR', root: 'gateway', previous }" />
</template>
```

```tsx [React]
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, type WorkspaceMotionOptions } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

const motion: WorkspaceMotionOptions = { layout: 360, enter: 180, exit: 140, flow: true }

export function ServiceMap({ data, previous }: {
  data: StrataData
  previous?: ReadonlyMap<string, WorkspacePosition>
}) {
  return <WorkspaceCanvas data={data} motion={motion} locale="zh-CN" light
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
