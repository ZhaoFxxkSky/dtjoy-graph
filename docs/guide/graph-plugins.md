---
title: 插件命令与浏览历史
description: 为 Vue 和 React 的 GraphCanvas 添加右键菜单、命令面板、快捷键和浏览历史，复用同一套业务命令。
---

<script setup>
import GraphPluginsDemo from '../.vitepress/demos/GraphPluginsDemo.vue'
</script>

# 插件命令与浏览历史

在 [GraphCanvas](/components/graph.md) 中注册一次业务命令，就能从按钮、右键菜单、快捷键和命令面板执行。多张画布可以共享同一份浏览历史。数据编辑使用独立的[撤销历史](./graph-instance.md#批量编辑与撤销)。

示例默认选中支付服务。点「命令」搜索「下游」，按回车后只显示支付服务和它直接调用的两个节点。点「后退」恢复全图，再右键点库存服务，试试从另一个起点看下游。

<ClientOnly>
  <GraphPluginsDemo />
</ClientOnly>

## 命令入口

| 操作 | 作用对象 |
| --- | --- |
| 点击「只看下游」或按 `Alt+J` | 当前选中的节点。焦点要在画布内。 |
| 右键点击节点 | 以点中的节点为起点，不改变原选区。2D 和 3D 都支持。 |
| 右键点击 2D 连线 | 选择「选中连线两端」，一次选中起点和终点。 |
| 右键点击画布空白处 | 筛选生效时可以清除筛选。 |
| 点击「命令」或按 `Ctrl+K`（macOS 用 `⌘K`） | 按名称、命令 ID 或插件名查找，使用 ↑ ↓、回车和 Esc 操作。 |

键盘聚焦 2D 节点或连线后，按 `Shift+F10` 可打开对应菜单。已经传入 `onMenu` 时，应用自行处理右键操作。取消勾选「下游筛选插件」会移除它的菜单、快捷键和命令，浏览历史仍然可用。

## 接入画布

所有插件都绑定到一个[图实例](./graph-instance.md)。一个业务页面可以创建一套插件，供多张 Vue 或 React 画布共用。只传 `instance` 的画布也会同步浏览状态，但不会显示插件按钮。

先在 `plugins.ts` 中安装浏览历史。示例使用 `dtjoy-graph/plugins`。使用[独立分包](./packages.md)时，从 `@dtjoy-graph/interaction/plugins` 导入插件接口，从 `@dtjoy-graph/interaction` 导入图实例。

```ts
import type { GraphInstance } from 'dtjoy-graph/headless'
import { createGraphPluginHost, navigationHistoryPlugin } from 'dtjoy-graph/plugins'

export function createPlugins(graph: GraphInstance) {
  const plugins = createGraphPluginHost(graph)
  plugins.use(navigationHistoryPlugin({ limit: 50 }))
  return plugins
}
```

下方示例接收外部创建的 `graph`。更换实例或卸载页面时释放旧宿主。若多张画布共用同一个宿主，把创建和释放逻辑放在它们共同的父组件中。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { onMounted, shallowRef, watch } from 'vue'
import type { GraphInstance } from 'dtjoy-graph/headless'
import type { GraphPluginHost } from 'dtjoy-graph/plugins'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'
import { createPlugins } from './plugins'

const props = defineProps<{ graph: GraphInstance }>()
const plugins = shallowRef<GraphPluginHost>()
onMounted(() => {
  watch(() => props.graph, (graph, _, onCleanup) => {
    const next = createPlugins(graph)
    plugins.value = next
    onCleanup(next.dispose)
  }, { immediate: true, flush: 'sync' })
})
</script>

<template>
  <GraphCanvas :instance="graph" :plugins="plugins" command-palette locale="zh-CN"
    style="height: 420px" @graph-error="console.error" />
</template>
```

```tsx [React]
import { useEffect, useState } from 'react'
import type { GraphInstance } from 'dtjoy-graph/headless'
import type { GraphPluginHost } from 'dtjoy-graph/plugins'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import 'dtjoy-graph/react/workspace.css'
import { createPlugins } from './plugins'

export function Diagram({ graph }: { graph: GraphInstance }) {
  const [plugins, setPlugins] = useState<GraphPluginHost>()
  useEffect(() => {
    const next = createPlugins(graph)
    setPlugins(next)
    return next.dispose
  }, [graph])

  return <GraphCanvas instance={graph} commandPalette locale="zh-CN" style={{ height: 420 }}
    plugins={plugins?.instance === graph ? plugins : undefined}
    onGraphError={console.error} />
}
```

:::

`plugins.instance` 必须与画布的 `instance` 相同。单独传 `data` 的画布无法接入共享插件。受控的 `mode`、`selectedIds` 等属性优先于图实例中的对应字段。

## 后退和前进

`plugins.use(navigationHistoryPlugin())` 返回 `NavigationHistory`。每次图实例提交一次变化就记录一个位置，同时还原选中节点或连线、折叠、筛选和 2D/3D 模式。平移和缩放仍由各自的画布管理。

| 接口 | 行为 |
| --- | --- |
| `limit` | 最多保留多少步后退记录。默认 50，必须为正整数。 |
| `back()` / `forward()` | 移动一个位置，成功返回 `true`。到达边界后返回 `false`。 |
| `canBack` / `canForward` | 当前能否移动。内置按钮会自动更新。 |
| `length` / `clear()` | 位置数含当前位置。清空时保留当前位置，不提交图变更。 |

后退后再选择新节点，会丢弃之前的前进记录。替换 `data` 时历史从新数据重新开始，避免恢复已经删除的节点和连线。需要长期保存相机位置时，使用[视图收藏](./bookmarks.md)。

## 编写业务命令

需要从服务端请求邻居、取消加载和收起分支时，可直接使用[按需加载子图](./graph-expansion.md)插件。

下面是示例里的下游筛选插件。将其保存为 `downstream-plugin.ts`，在上面的 `createPlugins` 中导入并调用 `plugins.use(downstreamPlugin)`。

<<< ../.vitepress/demos/downstream-plugin.ts

### 控制命令入口

`menu` 决定命令出现在哪些右键菜单里。通过菜单调用时，`enabled(state, target)` 和 `run(state, target)` 会收到同一个目标。节点和连线目标提供 `kind` 与 `id`，空白处只提供 `kind: 'canvas'`。其他入口的 `target` 为 `undefined`，可用 `state.selectedIds` 或 `state.edgeId` 读取选区。

`toolbar: false` 隐藏底部按钮，命令仍能通过面板搜索到。面板默认关闭，Vue 用 `command-palette`，React 用 `commandPalette`。只用按钮时，组件不会请求面板代码。

`shortcut` 支持 `Mod` 或 `Alt` 加一个英文字母或数字，可再加 `Shift`。`Mod` 对应 Ctrl 或 ⌘。`Mod+K` 留给面板。同一宿主内快捷键不能重复，冲突会取消整个插件的安装。输入框、可编辑内容、输入法组字和长按重复事件不会执行快捷键。为业务命令选键时请避开系统和浏览器保留键。

### 插件生命周期

`install(ctx)` 在安装时同步调用，可以返回业务 API。`ctx.command`、`ctx.onChange` 和 `ctx.onDispose` 都在安装期间注册。按钮名称可以是字符串，也可以按 `en` 和 `zh-CN` 分别提供。

| 上下文 | 用法 |
| --- | --- |
| `ctx.getSnapshot()` | 读取最新状态，图数据按不可变对象使用。 |
| `ctx.has(kind, id)` | 判断当前原始数据中是否有对应节点或连线。 |
| `ctx.update(patch)` | 安装完成后提交一次状态变更，来源为 `api`。 |
| `ctx.onChange(fn)` | 收到已提交的 `GraphChange`，自动退订。监听期间不能再次同步提交。 |
| `ctx.command(command)` | 注册命令。`enabled` 是纯判断函数，点击执行前会再检查一次。 |
| `ctx.refresh()` | 插件内部权限或业务状态变化时，刷新所有画布的按钮可用性。 |
| `ctx.signal` / `ctx.onDispose(fn)` | 卸载时先取消信号，再按注册逆序清理定时器、订阅等资源。 |

### 异步命令

默认情况下，一条命令在执行期间只能运行一次。若不同节点的任务可以并行，可提供 `pendingKey(state, target)`，返回节点 ID 等字符串。宿主只阻止同一命令、同一键的重复请求。

`run` 返回 Promise 时，同一宿主下的所有画布都会同步执行状态。按钮触发的异常通过 `graphError` 或 `onGraphError` 交给发起操作的画布。示例把请求交给业务方提供，并在结果返回后检查用户是否已切换选区。

```ts
import type { GraphPlugin } from 'dtjoy-graph/plugins'

export function lookupPlugin(
  lookup: (id: string, signal: AbortSignal) => Promise<string | undefined>,
): GraphPlugin {
  return {
    name: 'owner',
    install(ctx) {
      ctx.command({
        id: 'owner.find',
        label: '查找负责人',
        enabled: state => state.selectedIds.length === 1,
        async run(state) {
          const id = await lookup(state.selectedIds[0], ctx.signal)
          if (ctx.signal.aborted || ctx.getSnapshot().revision !== state.revision) return
          if (id) ctx.update({ selectedIds: [id] })
        },
      })
    },
  }
}
```

## 管理插件

- `plugins.use(plugin)` 返回安装结果。重复传入同一个插件对象复用已有 API。不同对象重名或命令 ID 重复会导致安装失败，已注册的清理函数仍会执行。
- `plugins.get(plugin)` 按原对象取回 API。`plugins.remove(plugin)` 只移除这一项，已提交到图实例的变更会保留。
- `plugins.hasToolbar?.(commandPalette)` 可在渲染前判断是否需要为按钮或命令面板预留空间。它只检查命令声明，不会执行 `enabled` 回调。
- `plugins.commands()` 读取命令列表。自定义工具栏可用 `plugins.subscribe(refresh)` 订阅变化，并调用返回的函数退订。
- `plugins.menu(target)` 获取目标支持的命令。自定义菜单可调用 `plugins.run(id, target)`。节点或连线已从数据中移除时，列表为空，执行返回 `false`。
- `await plugins.run(id)` 运行一条命令。成功返回 `true`，缺失、禁用、执行中或等待期间已卸载时返回 `false`。直接调用时由调用方捕获异常。
- `plugins.dispose()` 逆序卸载全部插件并释放订阅。图实例仍可继续使用，旧插件上下文不能再提交更新。

仅安装可信业务代码。画布的只读模式控制内置编辑交互，业务命令的权限由应用自行校验。自定义节点与连线外观请使用 [extensions](./node-actions.md#按类型扩展节点与连线)。[StrataCanvas 引擎插件](/plugins.zh-CN.md) 使用独立的三维绘制接口。
