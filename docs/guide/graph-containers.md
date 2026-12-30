---
title: 嵌套容器与整体移动
description: 在 Vue 和 React 的 GraphCanvas 中拖入、移出或排列容器成员，整体移动子树，收起成员并保留对外连线。
---

<script setup>
import GraphContainersDemo from '../.vitepress/demos/GraphContainersDemo.vue'
</script>

# 嵌套容器与整体移动

点 **排列成员**，再点 **撤销**，两张卡片会回到原位，顶部的「已修改」也会消失。单击「支付服务」只选中它，拖出边框，看到橙色虚线后松手，再拖回绿色实线框内。此时点一次 **撤销**，成员归属和自动排列前的坐标会一起恢复。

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

把下面的公共代码保存为 `containers.ts`。容器插件和画布使用同一个工作区编辑器，拖放、排列和其他编辑按发生顺序撤销。

```ts
import { createGraphInstance, workspaceEditorPlugin, type StrataData, type WorkspaceView } from 'dtjoy-graph/headless'
import { createGraphPluginHost } from 'dtjoy-graph/plugins'
import { graphContainerPlugin } from 'dtjoy-graph/containers'

export function createSession(data: StrataData, view: Partial<WorkspaceView> = {}) {
  const graph = createGraphInstance(data)
  const plugins = createGraphPluginHost(graph)
  const editor = plugins.use(workspaceEditorPlugin(graph, { view, historyLimit: 20 }))
  const containers = plugins.use(graphContainerPlugin(editor))
  return { graph, editor, plugins, containers }
}
```

使用独立分包时，从 `@dtjoy-graph/core/headless` 导入图实例和工作区编辑器，从 `@dtjoy-graph/interaction/plugins` 导入插件宿主，从 `@dtjoy-graph/editor/containers` 导入容器插件。

## Vue 与 React 接入

下面的组件在传入新图对象时重建编辑会话。编辑过程中请使用 `editor.apply` 或 `containers.apply` 更新数据，保留同一个会话。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { shallowRef, watch } from 'vue'
import type { StrataData } from 'dtjoy-graph/headless'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { createSession } from './containers'

const props = defineProps<{ data: StrataData; containerId: string }>()
const session = shallowRef<ReturnType<typeof createSession>>()
const canvas = shallowRef<GraphCanvasHandle>()
function arrange() {
  canvas.value?.arrangeContainer(props.containerId, { columns: 2 })
}
watch(() => props.data, (data, _, onCleanup) => {
  const next = createSession(data)
  session.value = next
  onCleanup(next.plugins.dispose)
}, { immediate: true })
</script>

<template>
  <button type="button" @click="arrange">排列成员</button>
  <GraphCanvas v-if="session" ref="canvas" :instance="session.graph" :plugins="session.plugins"
    :workspace-editor="session.editor" selection-tools edge-tools
    :container-drop="{ containers: session.containers, layout: { columns: 2 } }"
    :read-only="false" show-containers move-subtrees incremental :motion="true"
    command-palette locale="zh-CN" style="height: 480px" />
</template>
```

```tsx [React]
import { useEffect, useRef, useState } from 'react'
import type { StrataData } from 'dtjoy-graph/headless'
import { GraphCanvas, type GraphCanvasHandle } from 'dtjoy-graph/react/graph'
import 'dtjoy-graph/react/workspace.css'
import { createSession } from './containers'

export function ContainerEditor({ data, containerId }: { data: StrataData; containerId: string }) {
  const [session, setSession] = useState<ReturnType<typeof createSession>>()
  const canvas = useRef<GraphCanvasHandle>(null)
  useEffect(() => {
    const next = createSession(data)
    setSession(next)
    return next.plugins.dispose
  }, [data])
  if (!session) return null
  function arrange() {
    canvas.current?.arrangeContainer(containerId, { columns: 2 })
  }
  return <>
    <button type="button" onClick={arrange}>排列成员</button>
    <GraphCanvas handleRef={canvas} instance={session.graph} plugins={session.plugins}
      workspaceEditor={session.editor} selectionTools edgeTools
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

## 统一撤销与重做

安装 `workspaceEditorPlugin` 后，将返回的编辑器传给 `GraphCanvas` 的 `workspaceEditor`。画布从它读取位置、样式、位置锁和分组框。已有坐标或样式请通过 `createSession(data, view)` 初始化，避免再向画布传入第二份受控数据。

| 操作 | 撤销时恢复的内容 |
| --- | --- |
| 拖入容器并自动排列 | 父子关系、相关选区、因结构变化而丢失的折叠状态、整组坐标 |
| 移动、排列、对齐、整理重叠 | 工作区的坐标设置，保留当前选区和视角 |
| 批量编辑、调整连线 | 节点样式、位置锁、分组框，以及连线的端点、控制点和外观 |
| 切换视角、选中、手动折叠、预览或取消 | 不增加编辑记录 |

画布内按 Ctrl / ⌘ + Z 撤销，按 Ctrl / ⌘ + Shift + Z 重做。也可以调用 `editor.undo()` 和 `editor.redo()`。默认保留 20 步，`historyLimit: 0` 关闭记录。新编辑会清除原来的重做分支。`shortcuts: false` 关闭该插件的快捷键。

业务代码可用 `editor.commit(viewPatch, edits, selection)` 同时修改图和布局，例如新增节点并给它一个初始位置。`editor.apply(edits)` 只修改图。应用直接调用 `graph.update({ data })` 换图时，编辑器清空旧历史，仅保留新图中仍有效的视图设置。

需要保存时，调用 `editor.snapshot()` 获取独立的[工作区文件](./workspaces.md)。文件不含历史栈。用 `editor.subscribe(listener)` 监听编辑和回放，返回值用于取消订阅。画布的坐标、选区编辑和连线编辑回调只报告用户操作，撤销与重做不会重复触发它们。

### 避免把新修改标记为已保存

如果写入时允许继续编辑、撤销，或同一份文档会被其他用户修改，建议接入[工作区会话](./workspace-session.md)。下面的手动确认适用于保存期间暂停编辑的独立编辑器。

`editor.dirty` 表示当前文件内容与最近一次确认保存的内容不同。撤销到已保存的内容时会自动变回 `false`。保存前记录 `editor.revision`，等写入成功后用同一个版本号确认。保存过程中若又有编辑，旧确认会抛出 `WorkspaceHistoryError('stale')`，新修改仍可继续保存。

```ts
import type { GraphWorkspace, WorkspaceEditor } from 'dtjoy-graph/headless'

export async function saveWorkspace(editor: WorkspaceEditor, write: (file: GraphWorkspace) => Promise<void>) {
  if (!editor.dirty) return
  const revision = editor.revision
  await write(editor.snapshot())
  editor.markSaved(revision)
}
```

Vue 和 React 都可以调用上面的函数。版本号只在当前编辑会话中有效。若多个客户端同时写入，还需要服务端检查文件版本。

## 权限与兼容

- 插件根据图实例的模式和筛选状态决定是否允许编辑。在 3D 或筛选预览中禁用命令。`readOnly` 控制画布手势，应用权限由 `canEdit(state)` 判断。只读场景可直接省略编辑插件。
- `graphContainerPlugin` 的 `maxNodes` 默认 60，包含容器本身。给容器和画布传入同一个编辑器，工具栏中只会出现一组撤销、重做按钮。
- 如果应用已经自行管理坐标，可以保留 `bindGraphEditor(graph)` 和 `graphContainerPlugin(editor, { history: true })` 的接法，省略 `workspaceEditor`。这种接法只撤销图结构与相关选区，坐标仍由应用保存。
