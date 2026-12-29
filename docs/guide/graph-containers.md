---
title: 嵌套容器与整体移动
description: 在 Vue 和 React 的 GraphCanvas 中拖入、移出或排列容器成员，整体移动子树，收起成员并保留对外连线。
---

<script setup>
import GraphContainersDemo from '../.vitepress/demos/GraphContainersDemo.vue'
</script>

# 嵌套容器与整体移动

先点 **排列成员**，看看「支付服务」和「库存服务」如何排到「订单履约」下方。单击「支付服务」只选中它，再把它拖到边框外的空白处。看到橙色虚线后松手，就能将它移出。拖回绿色实线框内，两项服务会自动排好。

<ClientOnly>
  <GraphContainersDemo />
</ClientOnly>

想试试嵌套，可以按住 Shift 选中两项服务，点 **创建容器**。拖动新容器时两项服务会一起移动。点卡片左上角的 **−2** 收起成员，对外连线会接到容器上。移动后点 **+2** 展开。选中内层容器并点 **解散容器**，再点 **撤销** 还原结构。

## 拖拽归组

在可编辑的二维画布上传入 `containerDrop: { containers }` 即可启用。这里的 `containers` 来自当前图实例的容器插件。不传时，拖动只更新坐标。建议同时启用 `showContainers` 和 `moveSubtrees`。

| 拖动时的提示 | 松手后的结果 |
| --- | --- |
| 绿色实线 | 移入目标容器并排列其中的成员。拖到已收起的容器卡片上时，容器保持收起并被选中。 |
| 橙色虚线 | 离开所有容器，成员回到根层。只离开内层、仍在外层里时，绿色实线会标出接收成员的外层。 |
| 红色点线 | 目标跨层、选区不是同级成员或应用禁止此次变更。归属和坐标都保持原状。 |
| 无提示 | 保持当前归属，直接调整位置。拖动过程中按 Esc 可以取消。 |

命中测试使用被拖卡片的中心和按下时的边界。容器嵌套时，优先进入最深的一层。挂在普通业务节点下的成员仍按原方式移动。多选同级成员时，一次拖放只产生一次结构编辑。

## 排列成员

`containerDrop.layout` 指定拖入后的布局，传 `false` 保留落点。单独调用 `arrangeContainer(id, options)` 可以随时整理一个容器，包括已收起的成员。方法返回包含全部节点中心的 `positions` 和实际移动的 `movedIds`。目标不可见、不是容器、处于筛选预览或三维视图时返回 `null`。

| 选项 | 作用 |
| --- | --- |
| `columns` | 每行最多放几个直属成员，默认把可移动成员数的平方根向上取整。 |
| `gap` | 卡片之间的最小间距，默认 24 个画布单位，可设为 0。 |
| `lockedIds` | 手动排列时追加的锁定范围。子树包含锁定节点时整块保留原位。 |
| `preview` | 手动排列时传 `true` 只计算位置。只读画布也只返回预览。 |

容器卡片保持原位。直属成员按 `data.nodes` 顺序排在下方，每个成员及其后代作为一整块移动，避开其他固定卡片。需要在画布外计算时，从 `@dtjoy-graph/layout/workspace` 或 `dtjoy-graph/headless` 导入 `layoutWorkspaceContainer(data, boxes, id, options)`。`boxes` 要包含每个节点的中心 `x、y` 和宽高 `w、h`，包括收起的成员。

## 容器和分组框怎么选

| 用途 | 容器 | [分组框](./selection.md) |
| --- | --- | --- |
| 数据归属 | 图数据中的父节点，成员通过 `parent` 引用它 | 工作区 `view.frames` 里的显示设置 |
| 成员 | 同层、同一直属父节点下的一项或多项 | 可以跨层，每个节点至多加入一个框 |
| 嵌套和收起 | 支持多层，收起后汇集对外连线 | 单层，始终显示成员 |
| 整体移动 | 开启 `moveSubtrees` 后拖动父节点卡片 | 拖动分组框标题 |

容器会增加一个 `type: 'container'` 节点，参与节点计数、搜索和导出。建议在应用中保留这个类型名。只需要给一片区域加标题和颜色时，选分组框更合适。

## 安装编辑命令

把下面的公共代码保存为 `containers.ts`。同一个图实例使用一个编辑器，容器操作可以和普通节点编辑共用撤销栈。若已创建编辑器，直接把它传给 `graphContainerPlugin`。

```ts
import { bindGraphEditor, createGraphInstance, type StrataData } from 'dtjoy-graph/headless'
import { createGraphPluginHost } from 'dtjoy-graph/plugins'
import { graphContainerPlugin } from 'dtjoy-graph/containers'

export function createSession(data: StrataData) {
  const graph = createGraphInstance(data)
  const editor = bindGraphEditor(graph)
  const plugins = createGraphPluginHost(graph)
  const containers = plugins.use(graphContainerPlugin(editor, { history: true }))
  return { graph, editor, plugins, containers }
}
```

使用独立分包时，从 `@dtjoy-graph/interaction` 导入图实例，从 `@dtjoy-graph/interaction/plugins` 导入插件宿主，从 `@dtjoy-graph/editor` 和 `@dtjoy-graph/editor/containers` 分别导入编辑器和容器插件。

## Vue 与 React 接入

下面的组件在传入新图对象时重建编辑会话。编辑过程中请使用 `editor.apply` 或 `containers.apply` 更新数据，保留同一个会话。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { createSession } from './containers'

const props = defineProps<{ data: StrataData; containerId: string }>()
const session = shallowRef<ReturnType<typeof createSession>>()
const canvas = shallowRef<GraphCanvasHandle>()
const positions = shallowRef<Map<string, WorkspacePosition>>()
function arrange() {
  const plan = canvas.value?.arrangeContainer(props.containerId, { columns: 2, preview: true })
  if (plan?.movedIds.length) canvas.value?.arrangeContainer(props.containerId, { columns: 2 })
}
function save(next: Map<string, WorkspacePosition> | null) {
  positions.value = next ?? undefined
}
watch(() => props.data, (data, _, onCleanup) => {
  positions.value = undefined
  const next = createSession(data)
  session.value = next
  onCleanup(next.plugins.dispose)
}, { immediate: true })
</script>

<template>
  <button type="button" @click="arrange">排列成员</button>
  <GraphCanvas v-if="session" ref="canvas" :instance="session.graph" :plugins="session.plugins"
    :positions="positions" @positions="save"
    :container-drop="{ containers: session.containers, layout: { columns: 2 } }"
    :read-only="false" show-containers move-subtrees incremental :motion="true"
    command-palette locale="zh-CN" style="height: 480px" />
</template>
```

```tsx [React]
import { useEffect, useRef, useState } from 'react'
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import 'dtjoy-graph/react/workspace.css'
import { createSession } from './containers'

export function ContainerEditor({ data, containerId }: { data: StrataData; containerId: string }) {
  const [session, setSession] = useState<ReturnType<typeof createSession>>()
  const canvas = useRef<GraphCanvasHandle>(null)
  const [positions, save] = useState(new Map<string, WorkspacePosition>())
  useEffect(() => {
    save(new Map())
    const next = createSession(data)
    setSession(next)
    return next.plugins.dispose
  }, [data])
  if (!session) return null
  function arrange() {
    const plan = canvas.current?.arrangeContainer(containerId, { columns: 2, preview: true })
    if (plan?.movedIds.length) canvas.current?.arrangeContainer(containerId, { columns: 2 })
  }
  return <>
    <button type="button" onClick={arrange}>排列成员</button>
    <GraphCanvas handleRef={canvas} instance={session.graph} plugins={session.plugins}
      view={{ positions, nodeStyles: new Map() }} onPositions={next => save(next ?? new Map())}
      containerDrop={{ containers: session.containers, layout: { columns: 2 } }}
      readOnly={false} showContainers moveSubtrees incremental motion
      commandPalette locale="zh-CN" style={{ height: 480 }} />
  </>
}
```

:::

- `showContainers` 在二维画布上为展开的容器绘制边界，颜色取自该节点的 `nodeStyles`。开启 `incremental` 后，新容器会在成员四周找空位，优先避开无关节点。
- `moveSubtrees` 对所有带子节点的父节点生效。拖动、方向键移动时，父子同时被选中也只会移动一次。锁定的分支留在原位。两个开关默认关闭，`WorkspaceCanvas` 也支持它们。
- 三维视图使用同一份父子关系和[折叠状态](./folding.md)。独立控制 `collapsedIds` 时，应用需要接收折叠事件并更新它。

## 编辑成员

按住 Shift 选择多个同级节点，按 Ctrl / ⌘ + G 创建容器。单选容器后按 Ctrl / ⌘ + Shift + G 解散。要改归属，先选成员，再右键点击目标容器并选 **移入此容器**。右键点击成员可将它移出一层。触屏或自定义工具栏可直接调用 `containers.apply`。

```ts
import type { GraphContainers } from 'dtjoy-graph/containers'

export function groupServices(containers: GraphContainers) {
  const edit = {
    action: 'group', ids: ['pay', 'stock'], id: 'fulfilment', label: '履约服务',
  } as const
  if (containers.canApply(edit)) return containers.apply(edit)
}
```

| `action` | 参数和结果 |
| --- | --- |
| `group` | `ids` 指定同级成员，`id` 和 `label` 可省略。创建父节点并选中新容器。 |
| `move` | `ids` 指定同级成员，`parent` 是目标容器 ID，传 `null` 移到根层。移入已收起的容器后选中目标容器。 |
| `lift` | `ids` 指定同级成员，向外移一层，保留各自的子树。 |
| `ungroup` | `id` 指定容器，只删除这一级并选中直属成员。直接连到容器本身的关系会阻止解散，请先改接或删除这些关系。 |

`containers.apply` 返回新的 `GraphState`。跨层、循环嵌套、目标不存在、选中隐藏成员等情况会抛出 `GraphContainerError`，可通过 `error.code` 判断原因。使用独立编辑器时，`planGraphContainer(data, edit)` 返回 `edits` 和 `selectedIds`，可将 `edits` 交给 `createGraphEditor(data).apply`。

## 权限、历史和保存

- 插件根据图实例的模式和筛选状态决定是否允许编辑。在 3D 或筛选预览中禁用命令。`readOnly` 控制画布手势，应用权限由 `canEdit(state)` 判断。只读场景可直接省略编辑插件。
- `history: true` 显示共享编辑器的撤销、重做，并注册 Ctrl / ⌘ + Z 和 Ctrl / ⌘ + Shift + Z。`shortcuts: false` 关闭容器插件注册的快捷键。`maxNodes` 默认 60，包含容器本身。
- 编辑器撤销会恢复成员归属和因此消失的折叠状态。拖放和排列后的坐标通过 Vue 的 `positions` 事件或 React 的 `onPositions` 交给应用，编辑器撤销不会回滚坐标。需要同时保存图和坐标时，参见[工作区文件](./workspaces.md)。
