---
aside: false
pageClass: dt-cases
title: 多人编辑与冲突合并
description: 使用 dtjoy-graph 的工作区同步与三方合并 API，在浏览器里复现两人编辑同一节点、处理冲突和保存新版本。
---

<script setup>
import SyncDemo from '../.vitepress/demos/SyncDemo.vue'
</script>

# 多人编辑与冲突合并

A 和 B 同时打开订单服务的工作区。两人都改了服务名称和负责团队，A 还调整了超时时间，B 则增加了重试次数。B 抢先保存，A 的版本已经过期。**只需选择有分歧的两个字段，其余修改会自动保留。**

<ClientOnly>
  <SyncDemo />
</ClientOnly>

将相同的流程接入自己的项目时，见[服务端条件保存](/guide/workspace-session.md)或[浏览器多标签页保存](/guide/workspace-session.md#在浏览器中保存)。

## 试一试

先在图上切换原始版本、草稿 A 和共享版本，比较订单服务的名称、负责人和超时设置。切换 **2D / 3D** 不会丢失当前版本和合并选择。

1. 服务名称选 A 的「订单中心」，负责团队选 B 的「平台组」。只选一项时仍无法保存。
2. 查看合并预览，确认超时时间是 3 秒，重试次数是 2 次。可以随时改变上面的选择。
3. 点击「确认合并并保存」，共享版本从 `v2` 更新为 `v3`。点击「重新演示」可以尝试另一组选择。

累计超时上限按「单次超时 ×（1 + 重试次数）」估算，假设每次都超时且没有退避等待。本例把 1 秒改成 3 秒，又新增两次重试，合并后累计上限会升到 9 秒。

示例在浏览器内创建两个独立的 `createWorkspaceSync` 实例，共用一份内存存储。页面打开时会自动执行两次保存，复现真实的版本检查流程。数据仅存在于当前演示中，刷新页面即重置。

## 从版本冲突到字段选择

存储端只知道 A 写入时携带的版本 `v1` 已经过期。要判断究竟哪些修改有分歧，需要把三个版本交给 `mergeGraphWorkspaces`。

| 同步器快照 | 本例中的内容 |
| --- | --- |
| `base.workspace` | 两人打开时的共同版本 `v1`。 |
| `local` | A 尚未提交的完整草稿。 |
| `remote.workspace` | B 已经保存的共享版本 `v2`。 |

第一次调用时省略 `choices` 即可得到冲突清单。用户每次选择都用返回的 `key` 记录 `local` 或 `remote`。下面的函数可以直接用于复核界面。

```ts
import { mergeGraphWorkspaces, type WorkspaceSyncState } from 'dtjoy-graph/headless'

export function preview(state: WorkspaceSyncState, choices = new Map<string, 'local' | 'remote'>()) {
  if (!state.remote) return
  return mergeGraphWorkspaces(state.base.workspace, state.local, state.remote.workspace, choices)
}
```

`conflicts` 会保留已经选过的项目，**请用 `result.workspace` 是否存在判断能否保存**。若返回 `invalid`，合并后的引用或其他数据存在问题，需要调整选择或编辑内容。复核期间如果任何一份快照发生变化，应重新计算冲突并清空旧选择。

## 确认后再保存

`sync.resolve(result.workspace)` 将远端版本设为新基线，把合并结果放进本地草稿。接着调用 `await sync.save()`，从 `sync.snapshot()` 检查结果。状态为 `ready` 且 `dirty` 为假时，本地内容已和存储一致。如果有其他人在此期间提交，版本检查会再次生效。

## 在界面中复核冲突

把上面的 `preview` 函数保存为 `preview.ts`。以下组件接收当前冲突快照，只有所有字段都已选好且合并有效时才能提交。出现新冲突时，在父组件用新的版本号作为 `key` 重建复核表单。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { GraphWorkspace, WorkspaceSyncState } from 'dtjoy-graph/headless'
import { preview } from './preview'

const props = defineProps<{ state: WorkspaceSyncState }>()
const emit = defineEmits<{ confirm: [value: GraphWorkspace] }>()
const choices = shallowRef(new Map<string, 'local' | 'remote'>())
const result = computed(() => preview(props.state, choices.value))
function pick(key: string, side: 'local' | 'remote') {
  choices.value = new Map(choices.value).set(key, side)
}
</script>

<template>
  <div v-for="c in result?.conflicts" :key="c.key">
    {{ c.field }}
    <button :aria-pressed="choices.get(c.key)==='local'"
      @click="pick(c.key, 'local')">{{ c.local }}</button>
    <button :aria-pressed="choices.get(c.key)==='remote'"
      @click="pick(c.key, 'remote')">{{ c.remote }}</button>
  </div>
  <button :disabled="!result?.workspace"
    @click="result?.workspace && emit('confirm', result.workspace)">确认合并</button>
</template>
```

```tsx [React]
import { useState } from 'react'
import type { GraphWorkspace, WorkspaceSyncState } from 'dtjoy-graph/headless'
import { preview } from './preview'

type Props = { state: WorkspaceSyncState; onConfirm: (value: GraphWorkspace) => void }

export function Review({ state, onConfirm }: Props) {
  const [choices, setChoices] = useState(new Map<string, 'local' | 'remote'>())
  const result = preview(state, choices)
  return <>
    {result?.conflicts.map(c => <div key={c.key}>
      {c.field}
      {(['local', 'remote'] as const).map(side =>
        <button key={side} aria-pressed={choices.get(c.key) === side}
          onClick={() => setChoices(new Map(choices).set(c.key, side))}>
          {String(c[side])}
        </button>
      )}
    </div>)}
    <button disabled={!result?.workspace}
      onClick={() => result?.workspace && onConfirm(result.workspace)}>确认合并</button>
  </>
}
```

:::

父组件监听确认事件后调用 `resolve` 和 `save`。本例模拟两个客户端，实际接入后端时可用 `createHttpWorkspaceStorage(url)` 替换内存存储。

## 相关参考

- [保存和恢复工作区](/headless.zh-CN.md#保存和恢复工作区) 说明可保存的数据和样式。
- [工作区版本同步](/workspace-sync.zh-CN.md) 说明保存、刷新、草稿恢复和失败重试。
- [工作区三方合并](/workspace-merge.zh-CN.md) 说明字段、坐标、删除和并发新增的处理规则。
- [通过 HTTP 保存工作区](/workspace-http.zh-CN.md) 说明如何用强 ETag 和 `If-Match` 接入服务端。
