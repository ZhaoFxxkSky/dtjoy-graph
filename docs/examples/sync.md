---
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

## 试一试

1. 服务名称选 A 的「订单中心」，负责团队选 B 的「平台组」。只选一项时仍无法保存。
2. 查看合并预览，确认超时时间是 3 秒，重试次数是 2 次。可以随时改变上面的选择。
3. 点击「确认合并并保存」，共享版本从 `v2` 更新为 `v3`。点击「重新演示」可以尝试另一组选择。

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

## 完整 Vue 源码

下面的单文件组件包含演示数据、内存存储、两个客户端和冲突选择界面。接入后端时，可将内存存储替换为 `createHttpWorkspaceStorage(url)`。服务端需在同一次原子操作中检查版本并保存内容。

::: details 查看 SyncDemo.vue
<<< @/.vitepress/demos/SyncDemo.vue
:::

## 相关参考

- [保存和恢复工作区](/headless.zh-CN.md#保存和恢复工作区) 说明可保存的数据和样式。
- [工作区版本同步](/workspace-sync.zh-CN.md) 说明保存、刷新、草稿恢复和失败重试。
- [工作区三方合并](/workspace-merge.zh-CN.md) 说明字段、坐标、删除和并发新增的处理规则。
- [通过 HTTP 保存工作区](/workspace-http.zh-CN.md) 说明如何用强 ETag 和 `If-Match` 接入服务端。
