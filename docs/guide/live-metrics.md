---
title: 实时指标与告警
description: 给 Vue 和 React 的 2D 节点和 3D 标签推送读数，模拟告警、处理乱序消息，并保留选区和镜头。
---

<script setup>
import LiveMetricsDemo from '../.vitepress/demos/LiveMetricsDemo.vue'
</script>

# 实时指标与告警

点击 **模拟异常**，支付服务的 P95 延迟会越过 300 ms 告警线。再点 **发送旧消息**，观察一条迟到的 999 ms 读数能否覆盖当前值。切换到 3D 后点 **恢复正常**，再回到 2D 查看同一个节点。

<ClientOnly>
  <LiveMetricsDemo />
</ClientOnly>

示例每两秒生成一批模拟数据，折线保留最近 20 次采样。暂停后仍能手动触发异常和恢复。系统开启「减少动态效果」时，示例初始暂停。

## Vue 与 React 接入

创建一次 `createWorkspaceMetricStore(data)`，把它传给 `GraphCanvas` 或 `WorkspaceCanvas` 的 `metrics`。以下组件可单独运行。接入推送服务时，将定时器替换为订阅回调，按批调用 `metrics.apply(rows)`，在卸载时取消订阅。

::: code-group
```vue [Vue]
<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import { createWorkspaceMetricStore, type StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2, layers: [{ id: 'app', name: '服务' }],
  nodes: [{ id: 'pay', layer: 'app', label: '支付服务' }],
  relations: [],
}
const metrics = createWorkspaceMetricStore(data)
const samples = [86, 104, 236, 412, 378, 92]
let seq = 0
function tick() {
  const ms = samples[seq % samples.length]
  metrics.apply([{
    id: 'pay', seq: ++seq, label: 'P95', value: ms + ' ms',
    tone: ms > 300 ? 'danger' : ms > 200 ? 'warning' : 'success',
  }])
}
let timer: number
onMounted(() => {
  tick()
  timer = window.setInterval(tick, 2000)
})
onBeforeUnmount(() => window.clearInterval(timer))
</script>

<template>
  <GraphCanvas :data="data" :metrics="metrics" locale="zh-CN" style="height: 360px" />
</template>
```
```tsx [React]
import { useEffect, useMemo } from 'react'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import { createWorkspaceMetricStore, type StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

const data: StrataData = {
  version: 2, layers: [{ id: 'app', name: '服务' }],
  nodes: [{ id: 'pay', layer: 'app', label: '支付服务' }],
  relations: [],
}
const samples = [86, 104, 236, 412, 378, 92]

export default function Monitor() {
  const metrics = useMemo(() => createWorkspaceMetricStore(data), [])
  useEffect(() => {
    let seq = metrics.getSnapshot().get('pay')?.seq ?? 0
    function tick() {
      const ms = samples[seq % samples.length]
      metrics.apply([{
        id: 'pay', seq: ++seq, label: 'P95', value: ms + ' ms',
        tone: ms > 300 ? 'danger' : ms > 200 ? 'warning' : 'success',
      }])
    }
    tick()
    const timer = window.setInterval(tick, 2000)
    return () => window.clearInterval(timer)
  }, [metrics])

  return <GraphCanvas data={data} metrics={metrics} locale="zh-CN" style={{height: 360}} />
}
```
:::

## 更新规则

每个节点保留一条最新读数。`apply` 接收只读的 `WorkspaceMetricUpdate[]`，每一行完整替换该节点的读数。

| 字段 | 含义 |
| --- | --- |
| `id` | 创建指标源时图中已有的节点 ID。 |
| `seq` | 每个节点独立递增的非负安全整数。同一批取最大序号，同号保留第一条。用数据源的序号才能识别乱序。 |
| `value` | 有限数值或去掉首尾空白后 1 至 64 位的文本。传 `null` 清除读数，恢复原卡片，同时保留已接收的序号。 |
| `label` | 可选的指标名，去掉首尾空白后 1 至 12 位，如 `P95`。指标名和值均不接受控制字符。 |
| `tone` | 可选的状态，由业务判断。`neutral`（默认）、`success`、`warning`、`danger` 分别表示监测、正常、预警和异常。 |

未知节点或非法字段会使整批失败，之前的快照仍可用。全是旧消息时返回原快照。序号前进时，`revision` 增加一次，`changedIds` 给出本批更新的节点，`get(id)` 读取最新值。`subscribe(listener)` 每批通知一次，返回取消订阅函数。监听器内不能再次调用 `apply`。如果监听器抛错，其余监听器仍会收到通知，最后以 `AggregateError` 报告，已发布的快照保留。

## 展示与保存

- 2D 默认卡片显示状态和读数。紧凑模板保留原有尺寸，可从节点提示读取指标。[自定义卡片、角标和操作栏](/guide/node-actions.md#渲染参数)均可读取 `metric`。需要内置文案时可调用 `workspaceMetricCard(metric, 'zh-CN')`。
- 3D 标签追加读数。进入预警或异常时，节点短暂闪动三次，随后保留状态色。连续收到同级告警不会反复闪动。系统开启「减少动态效果」时保留静态提示。
- 更新读数不会改变节点位置、选区或镜头。指标源仅保留当前值和序号，趋势历史由宿主保存。工作区文件不包含实时读数。
- 增删节点、修改依赖关系或需要保存业务字段时，使用[修订与增量更新](/workspace-patch.zh-CN.md)。节点 ID 集合变化或数据源重置序号后，创建新的指标源并重新订阅。
