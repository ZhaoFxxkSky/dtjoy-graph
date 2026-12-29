---
title: 嵌套容器与整体移动
description: 用 Vue 和 React 的 GraphCanvas 创建嵌套容器，整体移动子树，收起成员并保留对外连线，撤销或重做结构变更。
---

<script setup>
import GraphContainersDemo from '../.vitepress/demos/GraphContainersDemo.vue'
</script>

# 嵌套容器与整体移动

「支付服务」和「库存服务」已经选中。点 **创建容器**，在「订单履约」里再建一层。拖动新容器的卡片，两项服务会一起移动。点卡片左上角的 **−2** 收起成员，外部连线会接到容器上。

<ClientOnly>
  <GraphContainersDemo />
</ClientOnly>

试着拖动收起的容器，再点 **+2**，成员会在新位置展开。选中内层容器并点 **解散容器**，两项服务会回到「订单履约」。点 **撤销** 可以还原这次结构变更。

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
import type { StrataData } from 'dtjoy-graph/headless'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { createSession } from './containers'

const props = defineProps<{ data: StrataData }>()
const session = shallowRef<ReturnType<typeof createSession>>()
watch(() => props.data, (data, _, onCleanup) => {
  const next = createSession(data)
  session.value = next
  onCleanup(next.plugins.dispose)
}, { immediate: true })
</script>

<template>
  <GraphCanvas v-if="session" :instance="session.graph" :plugins="session.plugins"
    :read-only="false" show-containers move-subtrees incremental :motion="true"
    command-palette locale="zh-CN" style="height: 480px" />
</template>
```

```tsx [React]
import { useEffect, useState } from 'react'
import type { StrataData } from 'dtjoy-graph/headless'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import 'dtjoy-graph/react/workspace.css'
import { createSession } from './containers'

export function ContainerEditor({ data }: { data: StrataData }) {
  const [session, setSession] = useState<ReturnType<typeof createSession>>()
  useEffect(() => {
    const next = createSession(data)
    setSession(next)
    return next.plugins.dispose
  }, [data])
  if (!session) return null
  return <GraphCanvas instance={session.graph} plugins={session.plugins}
    readOnly={false} showContainers moveSubtrees incremental motion
    commandPalette locale="zh-CN" style={{ height: 480 }} />
}
```

:::

- `showContainers` 在二维画布上为展开的容器绘制边界，颜色取自该节点的 `nodeStyles`。开启 `incremental` 后，新容器会在成员四周找空位，优先避开无关节点。边界按位置计算，拖动普通节点进出边界不会改变它的 `parent`。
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
- 一次结构变更只提交一个版本。撤销会恢复因此消失的折叠状态。拖动坐标由 `positions` 事件交给应用保存。需要同时保存图和坐标时，参见[工作区文件](./workspaces.md)。
