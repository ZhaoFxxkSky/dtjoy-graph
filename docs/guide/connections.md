# 端口与连线规则

[打开无环连线示例](/playground.md?panel=connections)后，试着把「支付服务」右侧的圆点拖回「商城收银台」。这两个节点之间已经有一条反向的路径，新增连线会形成环。画布会用虚线标记目标，并说明拒绝原因。再从「商城收银台」拖到「库存服务」，即可看到新建的「调用」关系。

## 用鼠标或键盘建图

- 从卡片右侧的输出端口拖到目标卡片。也可以先点圆点，再点目标卡片。有多个输入时，点目标左侧的具体端口。直接点卡片主体会使用第一个输入。
- 用 Tab 聚焦端口，按 Enter 或空格开始连线。用方向键聚焦目标卡片，或用 Tab 聚焦具体输入端口，再按 Enter 提交。按 Esc 取消。
- 在「添加连线」弹窗中指定起点、终点和名称。节点已配置命名端口时，弹窗还会列出对应的输出和输入。选中已有关系后可在「连线属性」中[改接连线](./ports.md)。

| 配置器模式 | 允许自环 | 允许同一对端口重复连接 | 允许形成有向环 |
| --- | --- | --- | --- |
| 自由 | 是 | 是 | 是 |
| 去重，默认 | 否 | 否 | 是 |
| 无环 | 否 | 否 | 否 |

规则适用于之后新增和改接的关系。未配置命名端口时，去重只比较有向的起点和终点。配置后，同一对节点可以通过不同端口传递不同业务数据。

切换规则会保留图中已有的环和重复边。拒绝和取消都不会改变选区，也不会占用撤销步骤。打开工作区文件时沿用当前页面的规则。可编辑且显示连线时，「导出源码」会把规则和更新图数据的函数一起写进 Vue 或 React 代码。

## 在应用中接入

按[分包安装指南](./packages.md)安装核心包和所用框架的组件包。画布默认只读。设置 `readOnly` 为 `false` 并提供 `onConnect` 后，未命名的节点默认显示一个右侧输出，整张卡片都可以接收连线。可通过 `node.ports` 为每侧配置一至三个[命名端口](./ports.md)。

两端都没命名时，回调仍为 `onConnect(from, to)`。任一端有名称时，第三个参数会包含实际选中的 `sourcePort` 或 `targetPort`。应用保存关系时应一起写入这些字段。

### 共用业务规则

将下列代码保存到 `connections.ts`。例子中每个节点最多连入 4 条关系，禁止同一对端口重复连接和形成有向环。自定义检查还会阻止数据看板主动发起连接。

```ts
import {
  relationId, type StrataData, type WorkspaceConnectionRules, type WorkspacePortSelection,
} from '@dtjoy-graph/core/headless'

export const rules: WorkspaceConnectionRules = {
  locale: 'zh-CN',
  allowSelf: false,
  allowParallel: false,
  acyclic: true,
  maxIncoming: 4,
  maxRelations: 200,
  checks: [
    ({ source }) => source.type === 'dashboard' ? '看板只能接收数据。' : undefined,
  ],
}

export function addEdge(
  data: StrataData, source: string, target: string, ports?: WorkspacePortSelection,
): StrataData {
  const ids = new Set(data.relations.map(relationId))
  let index = 1
  while (ids.has('edge-' + index)) index++
  const edge = { id: 'edge-' + index, source, target, ...ports, label: '调用' }
  return { ...data, relations: [...data.relations, edge] }
}
```

### 挂载组件

把上面的规则与下面任一组件放在同一目录，传入一份初始图。画布只发出连接请求，宿主负责更新数据。下面的示例在本地保存新图。

::: code-group
```vue [Vue 3]
<script setup lang="ts">
import { shallowRef } from 'vue'
import type { StrataData, WorkspacePortSelection } from '@dtjoy-graph/core/headless'
import { WorkspaceCanvas } from '@dtjoy-graph/vue/workspace'
import '@dtjoy-graph/vue/workspace.css'
import { rules, addEdge } from './connections'

const props = defineProps<{ initial: StrataData }>()
const graph = shallowRef(props.initial)
function connect(from: string, to: string, ports?: WorkspacePortSelection) {
  graph.value = addEdge(graph.value, from, to, ports)
}
</script>

<template>
  <WorkspaceCanvas :data="graph" :read-only="false" locale="zh-CN"
    :connection-rules="rules" @connect="connect" style="height: 440px" />
</template>
```

```tsx [React]
import { useState } from 'react'
import type { StrataData } from '@dtjoy-graph/core/headless'
import { WorkspaceCanvas } from '@dtjoy-graph/react/workspace'
import '@dtjoy-graph/react/workspace.css'
import { rules, addEdge } from './connections'

export function Editor({ initial }: { initial: StrataData }) {
  const [graph, setGraph] = useState(initial)
  return (
    <WorkspaceCanvas data={graph} readOnly={false} locale="zh-CN"
      connectionRules={rules} style={{ height: 440 }}
      onConnect={(from, to, ports) => setGraph(current => addEdge(current, from, to, ports))} />
  )
}
```
:::

## 校验 API

`validateWorkspaceConnection(data, from, to, rules?, ports?)` 不依赖浏览器。第五个参数为 `WorkspacePortSelection`，省略时按每侧的第一个命名端口解析。通过时返回 `undefined`，拒绝时返回 `{ code, from, to, message }`。使用全量包时从 `dtjoy-graph/headless` 引入。表单或服务端可以在写入前用最新数据重复校验。

| 规则字段 | 默认值与含义 |
| --- | --- |
| `allowSelf` | 未设置时可通过点选或键盘连接自己，拖回起点则取消。显式设为 `true` 后也可拖出自环。设为 `false` 返回 `self`。 |
| `allowParallel` | 默认允许。设为 `false` 时，如果起点、终点、实际输出和实际输入全部相同，返回 `parallel`。关系名称和类型不参与判断。 |
| `acyclic` | 默认关闭。开启后，若终点已能沿有向边到达起点，返回 `cycle`。自环也会被拒绝。 |
| `maxIncoming`、`maxOutgoing` | 未设置时不限制。同一节点的所有端口合计，按原始关系逐条计数，达到上限时返回 `incoming-limit` 或 `outgoing-limit`。 |
| `maxRelations` | 限制整张图的关系总数，达到上限返回 `relation-limit`。数量上限都必须为非负安全整数，否则返回 `invalid-limit`。 |
| `locale` | 组件默认沿用画布语言，独立函数默认 `en`，也可选 `zh-CN`。 |
| `checks` | 有序数组。函数接收 `{ source, target, ports, data, locale }`，其中两端为节点对象，`ports` 已解析默认端口。返回 `undefined` 继续，返回非空原因字符串则以 `custom` 拒绝。 |

找不到端点时先返回 `missing-source` 或 `missing-target`。指定了不存在的输出或输入时，返回 `source-port` 或 `target-port`。内置规则全部通过后执行自定义检查，遇到第一个问题便停止。抛异常或返回无效结果会得到 `check-failed`。检查会在预览和提交时运行，因此请保持同步、无副作用，把网络请求交给提交逻辑。

拖动中预览拒绝原因，提交失败时通过 `onConnectRejected(issue)` 通知宿主。Vue 模板使用 `@connect-rejected`。取消连线不触发提交或拒绝回调。需要更复杂的业务卡片时，可从[自定义节点模板](./node-palette.md)开始。
