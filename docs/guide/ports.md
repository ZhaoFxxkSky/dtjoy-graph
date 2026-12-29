# 命名端口与连线改接

支付服务把扣款和退款都写入支付流水。给每条连线指定**输出端口**和**输入端口**，就能区分「入账 → 新增」和「退回 → 冲正」两条业务路径。两条线共用起点和终点，也可以分别设置颜色、标签和流动效果。

## 在支付接口示例中试一遍

想在组件里直接改接端口、拖动控制点或批量调整连线外观，可以试用[连线编辑面板](/guide/edge-editing.md)。

[打开支付接口示例](/playground.md?panel=ports)。初始选中「支付服务」，已开启「无环」规则。画布有 6 个节点、5 条关系。桌面端可把指针悬停在圆点上查看名称，手机端可以用「添加连线」弹窗选择端口。

### 给已使用的端口改名

1. 在「节点属性」的「连接端口」中，找到右侧的输出列表。将第一行「入账」改成「记账」，点击「应用端口」。
2. 点击支付服务通向支付流水的「写入」连线。在「连线属性」中可以看到起点端口变成了「记账」，终点仍是「新增」。
3. 点击一次「撤销」，节点和关联连线会一起恢复。点击「重做」，继续下一步。

改名时请直接编辑原行。配置器会同步修改所有引用该端口的关系。用减号删除仍有连线的端口时，提交会被拒绝。先把连线改接到其他端口或删除连线，再移除端口。尚未提交的编辑可以点「放弃修改」。

### 改接一条关系

1. 选中「写入」，在「连线属性」中点「改接连线」。也可以右击连线打开同名菜单。
2. 保留起点「支付服务」和终点「支付流水」，将「输出端口」改为「退回」，将「输入端口」改为「冲正」。
3. 点击「改接连线」确认。原关系 ID 仍为 `record`，原有名称、属性和样式都保留。关系总数仍为 5。

弹窗也可以更换起点或终点。切换到另一个节点时，对应的下拉框会选中该节点的第一个命名端口。没有实际改动或当前选择违反规则时，提交按钮不可用。

### 在同一对节点之间再连一条线

从支付服务右侧第一个圆点「记账」拖到支付流水左侧第一个圆点「新增」。也可以先点输出，再点输入。此时共有 **6 条关系**，其中两条从支付服务指向支付流水。

再连一次「记账 → 新增」，画布会提示重复连接。若尝试从支付服务连回商城收银台，已有的「发起支付」会和新关系形成有向环，画布也会拒绝提交。[连线规则](./connections.md)中可查看每种拒绝原因。

::: tip 没有显示端口
在配置器的「画布设置」中开启「拖动节点」和「显示连线」。只选择一个节点才能编辑它的端口。使用键盘时，用 Tab 聚焦输出圆点，按 Enter 或空格开始，再用 Tab 移动到指定输入并确认。按 Esc 可取消。
:::

## 图数据怎样保存端口

节点的 `ports.outputs` 按从上到下的顺序显示在右侧，`ports.inputs` 显示在左侧。关系的 `sourcePort` 和 `targetPort` 分别保存这两侧的名称。

下面把支付示例缩减为两个节点，给支付服务加上 `type: 'payment.service'`，后面的自定义渲染器会用到它。按[分包安装指南](./packages.md)安装依赖后，把这段代码保存到 `payment.ts`。

```ts
import {
  relationId, type StrataData, type WorkspaceConnectionRules, type WorkspacePortSelection,
} from '@dtjoy-graph/core/headless'

export const payment: StrataData = {
  version: 2,
  layers: [{ id: 'trade', name: '交易' }],
  nodes: [
    {
      id: 'pay', layer: 'trade', label: '支付服务', type: 'payment.service',
      ports: { inputs: ['查询', '收款'], outputs: ['入账', '退回'] },
    },
    {
      id: 'payments', layer: 'trade', label: '支付流水',
      ports: { inputs: ['新增', '冲正'] },
    },
  ],
  relations: [{
    id: 'record', source: 'pay', sourcePort: '入账',
    target: 'payments', targetPort: '新增', label: '写入',
  }],
}

export const rules: WorkspaceConnectionRules = {
  locale: 'zh-CN', allowSelf: false, allowParallel: false, acyclic: true, maxRelations: 200,
}

export function append(
  graph: StrataData, source: string, target: string, ports?: WorkspacePortSelection,
): StrataData {
  const ids = new Set(graph.relations.map(relationId))
  let n = 1
  while (ids.has('edge-' + n)) n++
  const edge = { id: 'edge-' + n, source, target, ...ports, label: '写入' }
  return { ...graph, relations: [...graph.relations, edge] }
}
```

**为每条关系指定唯一 ID。** 自动生成的 ID 只包含起点、关系类型和终点。相同类型的多条边即使使用不同端口，也可能得到相同的自动 ID。

### 命名和默认行为

| 情况 | 行为 |
| --- | --- |
| 节点省略 `ports` | 编辑时提供一个未命名的右侧输出口，整张卡片可接收连线。 |
| 只配置某一侧 | 另一侧沿用未命名行为。请省略未使用的字段，空数组无法通过校验。 |
| 点击或拖到目标卡片主体 | 有命名输入时使用第一项。要选择其他输入，请直接命中相应圆点。 |
| 旧关系没有记录端口名 | 每个已命名的方向使用第一项。可用 `workspaceConnectionPorts(sourceNode, targetNode, edge)` 取得实际端口。 |
| 关系显式指定了不存在的端口 | 校验返回 `source-port` 或 `target-port`，需要修复名称或重新选择端口。 |

每侧可定义 1 至 3 个名称，长度为 1 至 24 个字符，区分大小写，同侧不能重名。配置器会去掉首尾空白。直接构造数据时，请去掉首尾空白和控制字符，未使用的方向省略字段。可以用 `validWorkspacePorts(value)` 检查端口定义。

## 用 Vue 和 React 自定义节点内容

给 `WorkspaceCanvas` 的 `nodeRenderers` 传入一个以 `node.type` 为键的 Map。命中的渲染器优先于 Vue 的 `#node` 插槽或 React 的 `renderNode`。同时使用[按类型扩展](/guide/node-actions.md#按类型扩展节点与连线)时，`extensions.nodes` 中的 `render` 优先级最高。都未提供时使用内置样式。

渲染器返回 SVG 子元素，局部坐标原点在卡片中心。背景、边框、端口和手势仍由画布处理。下面只为支付服务绘制名称和接口数量，支付流水保留内置卡片。

::: code-group

```vue [Vue 3]
<script setup lang="ts">
import { h, shallowRef } from 'vue'
import {
  WorkspaceCanvas, type WorkspaceNodeRenderer, type WorkspacePortSelection,
} from '@dtjoy-graph/vue/workspace'
import '@dtjoy-graph/vue/workspace.css'
import { payment, append, rules } from './payment'

const graph = shallowRef(payment)
const renderers = new Map<string, WorkspaceNodeRenderer>([
  ['payment.service', ({ node, name }) => [
    h('text', { 'text-anchor': 'middle', y: -3, 'font-weight': 600 }, name),
    h('text', { 'text-anchor': 'middle', y: 15, 'font-size': 11 },
      '输出接口 ' + (node.ports?.outputs?.length ?? 0)),
  ]],
])
function connect(from: string, to: string, ports?: WorkspacePortSelection) {
  graph.value = append(graph.value, from, to, ports)
}
</script>

<template>
  <WorkspaceCanvas :data="graph" :read-only="false" locale="zh-CN"
    :node-renderers="renderers" :connection-rules="rules"
    @connect="connect" style="height: 420px" />
</template>
```

```tsx [React]
import { useState } from 'react'
import { WorkspaceCanvas, type WorkspaceNodeRenderer } from '@dtjoy-graph/react/workspace'
import '@dtjoy-graph/react/workspace.css'
import { payment, append, rules } from './payment'

const renderers = new Map<string, WorkspaceNodeRenderer>([
  ['payment.service', ({ node, name }) => (
    <g textAnchor="middle">
      <text y={-3} fontWeight={600}>{name}</text>
      <text y={15} fontSize={11}>输出接口 {node.ports?.outputs?.length ?? 0}</text>
    </g>
  )],
])

export default function App() {
  const [graph, setGraph] = useState(payment)
  return (
    <WorkspaceCanvas data={graph} readOnly={false} locale="zh-CN"
      nodeRenderers={renderers} connectionRules={rules} style={{ height: 420 }}
      onConnect={(from, to, ports) => setGraph(g => append(g, from, to, ports))} />
  )
}
```

:::

画布通过校验后调用 `onConnect(from, to, ports?)`。任一端有名称时，第三个参数只包含已命名侧的字段。两端都未命名时仍只传两个参数。应用负责把新关系写入图。提交被拒绝时，可用 Vue 的 `@connect-rejected` 或 React 的 `onConnectRejected` 接收原因。

## 在应用或服务端校验改接

新建连线可调用 `validateWorkspaceConnection`。修改已有关系时，使用 `reconnectWorkspaceRelation`。它会先从校验数据中排除原关系，避免把这条关系本身算作重复连接，或重复占用入度、出度和总数配额。

```ts
import { reconnectWorkspaceRelation } from '@dtjoy-graph/core/headless'
import { payment, rules } from './payment'

const result = reconnectWorkspaceRelation(
  payment, 'record', 'pay', 'payments', rules,
  { sourcePort: '退回', targetPort: '冲正' },
)

if (result.ok) {
  console.log(result.data.relations[0]) // ID 仍为 record
} else {
  console.warn(result.issue.code, result.issue.message)
}
```

成功时用 `result.data` 更新应用，输入图保持原样。第二个参数是原关系 ID，可通过 `relationId(edge)` 获取。找不到关系时返回 `missing-relation`。改接时省略某一侧的端口名，如果该侧节点没变，就沿用原端口。如果换了节点，就用新节点该侧的第一个命名端口。

要复用同一组输入和输出，可以把节点保存到[自定义模板库](./node-palette.md#给模板添加输入和输出端口)。模板保存节点类型和端口数据。渲染函数留在应用代码里，载入模板后通过相同的类型名匹配。
