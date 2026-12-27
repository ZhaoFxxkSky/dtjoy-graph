# 用业务卡片显示状态和指标

打开[业务监控示例](/playground.md?panel=business)。选中的「支付服务」显示「告警」和「延迟 382ms」。示例使用一份静态数据，接入项目后可由应用更新节点属性。

## 把支付服务改为正常

1. 在「节点属性」的「业务卡片」中，把「状态值」改为 `正常`，「指标值」改为 `68ms`。预览中的状态点会变绿。
2. 点击「应用卡片」，画布会同步更新。点一次「撤销」即可恢复这两个值。
3. 展开「字段映射」，把「指标字段」从 `p95` 切到 `owner`，将「指标名称」改为「负责」，再点「应用卡片」。卡片会显示「负责 平台组」，原来的 `p95` 仍保留在节点上。

在自己的图里，单选一个节点，将「模板」切到「业务」。如果画布只显示名称，请在「画布设置」中开启「显示标签」。

## 字段怎样对应

卡片从节点的 `attrs` 读取值。字段映射和指标名称保存在按节点 ID 索引的 `nodeStyles` 中。

| 配置项 | 样式字段 | 中文默认值 | 支付服务示例 |
| --- | --- | --- | --- |
| 状态字段 | `statusKey` | `status` | `health` → 告警 |
| 指标字段 | `metricKey` | `metric` | `p95` → 382ms |
| 指标名称 | `metricLabel` | 指标 | 延迟 |

字段名最多 64 个字符，指标名称最多 12 个字符。字段名按顶层键精确匹配，`api.p95` 只读取同名键。空白、缺失、对象或数组显示为 `—`。已有数字和布尔值会保留类型，布尔值只接受 `true` 或 `false`。需要调整嵌套数据时请用「编辑数据」。

「正常」和 `true` 显示绿色，「告警」「维护中」显示橙色，「异常」「离线」和 `false` 显示红色。其他未识别的状态保留原文并使用中性色。

## 保存、复用与导出

- 想**继续编辑这张图**，点击「保存」→「下载工作区」。[工作区文件](./workspaces.md)会同时保留属性值和字段映射。单独复制「编辑数据」中的 JSON 只会带走图数据。
- 想**复用这种卡片**，在[素材库](./node-palette.md)点「从选中节点创建」，将「节点类型」改为未占用的 `payment.monitor`。确认「卡片」为「业务」，核对字段映射和「默认属性 JSON」后点「保存模板」。模板库需单独保存或导出。
- 想**接入项目**，点击「导出源码」，选择 Vue 或 React，下载带有当前数据和样式的 `App.vue` 或 `App.tsx`。

## Vue 和 React 共用一份样式

按[分包指南](./packages.md)安装依赖，将下面的代码保存为 `business.ts`。在没有画布的环境中，也可以直接调用 headless 的 `workspaceBusinessCard` 取得完整文本和状态色类型。

```ts
import { workspaceBusinessCard, type StrataData, type WorkspaceNodeStyle } from '@dtjoy-graph/core/headless'

const pay = {
  id: 'pay', layer: 'service', label: '支付服务',
  attrs: { health: '告警', p95: '382ms', owner: '平台组' },
}
export const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: '业务服务' }],
  nodes: [pay],
  relations: [],
}
const style: WorkspaceNodeStyle = {
  template: 'business', icon: 'service',
  statusKey: 'health', metricKey: 'p95', metricLabel: '延迟',
}
export const nodeStyles = new Map([[pay.id, style]])

export const card = workspaceBusinessCard(pay, style, 'zh-CN')
// { status: '告警', tone: 'warning', metricLabel: '延迟', metricValue: '382ms' }
```

在同一目录下使用对应的组件。Vue 直接接收 `nodeStyles`，React 通过 `view.nodeStyles` 接收同一个 Map。

::: code-group

```vue [App.vue]
<script setup lang="ts">
import { WorkspaceCanvas } from '@dtjoy-graph/vue/workspace'
import '@dtjoy-graph/vue/workspace.css'
import { data, nodeStyles } from './business'
</script>

<template>
  <WorkspaceCanvas :data="data" :node-styles="nodeStyles" locale="zh-CN" style="height: 320px" />
</template>
```

```tsx [App.tsx]
import { WorkspaceCanvas } from '@dtjoy-graph/react/workspace'
import '@dtjoy-graph/react/workspace.css'
import { data, nodeStyles } from './business'

const view = { positions: new Map(), nodeStyles }

export default function App() {
  return <WorkspaceCanvas data={data} view={view} locale="zh-CN" style={{ height: 320 }} />
}
```

:::
