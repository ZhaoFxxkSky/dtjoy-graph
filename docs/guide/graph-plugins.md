---
title: 插件命令与浏览历史
description: 用 Vue 和 React 共享图插件，为 GraphCanvas 添加后退、前进、下游筛选和自定义异步操作。
---

<script setup>
import GraphPluginsDemo from '../.vitepress/demos/GraphPluginsDemo.vue'
</script>

# 插件命令与浏览历史

用户在排查交易链路时，经常需要回到上一次选区或筛选。给 [GraphCanvas](/components/graph.md) 安装浏览历史插件，就可以用画布底部的「后退」「前进」切换浏览状态。数据编辑有自己独立的[撤销历史](./graph-instance.md#批量编辑与撤销)。

示例默认选中支付服务。点「只看下游」保留支付服务和它直接调用的两个节点，再点「后退」恢复全图。取消勾选「下游筛选插件」，对应的两个按钮会移除，浏览历史仍然可用。

<ClientOnly>
  <GraphPluginsDemo />
</ClientOnly>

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
  <GraphCanvas :instance="graph" :plugins="plugins" locale="zh-CN"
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

  return <GraphCanvas instance={graph} locale="zh-CN" style={{ height: 420 }}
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

下面是示例里的下游筛选插件。将其保存为 `downstream-plugin.ts`，在上面的 `createPlugins` 中导入并调用 `plugins.use(downstreamPlugin)`。

<<< ../.vitepress/demos/downstream-plugin.ts

`install(ctx)` 在安装时同步调用，可以返回业务 API。`ctx.command`、`ctx.onChange` 和 `ctx.onDispose` 都在安装期间注册。按钮名称可以是字符串，也可以按 `en` 和 `zh-CN` 分别提供。

| 上下文 | 用法 |
| --- | --- |
| `ctx.getSnapshot()` | 读取最新状态，图数据按不可变对象使用。 |
| `ctx.update(patch)` | 安装完成后提交一次状态变更，来源为 `api`。 |
| `ctx.onChange(fn)` | 收到已提交的 `GraphChange`，自动退订。监听期间不能再次同步提交。 |
| `ctx.command(command)` | 注册命令。`enabled` 是纯判断函数，点击执行前会再检查一次。 |
| `ctx.refresh()` | 插件内部权限或业务状态变化时，刷新所有画布的按钮可用性。 |
| `ctx.signal` / `ctx.onDispose(fn)` | 卸载时先取消信号，再按注册逆序清理定时器、订阅等资源。 |

### 异步命令

`run` 返回 Promise 时，同一宿主下的所有画布都会禁用这条命令，直到请求结束。按钮触发的异常通过 `graphError` 或 `onGraphError` 交给发起操作的画布。示例把请求交给业务方提供，并在结果返回后检查用户是否已切换选区。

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
- `plugins.commands()` 读取命令列表。自定义工具栏可用 `plugins.subscribe(refresh)` 订阅变化，并调用返回的函数退订。
- `await plugins.run(id)` 运行一条命令。成功返回 `true`，缺失、禁用、执行中或等待期间已卸载时返回 `false`。直接调用时由调用方捕获异常。
- `plugins.dispose()` 逆序卸载全部插件并释放订阅。图实例仍可继续使用，旧插件上下文不能再提交更新。

仅安装可信业务代码。画布的只读模式控制内置编辑交互，业务命令的权限由应用自行校验。自定义节点与连线外观请使用 [extensions](./node-actions.md#按类型扩展节点与连线)。[StrataCanvas 引擎插件](/plugins.zh-CN.md) 使用独立的三维绘制接口。
