# 工作区版本同步

`createWorkspaceSync` 用于保存和刷新一份 `workspace-v1` 文档。它同时保留上次确认的版本、本地编辑稿，以及发生冲突时服务端返回的副本。图数据、节点位置和连线样式一起提交。宿主决定何时保存、刷新、处理冲突和持久化草稿。

使用 `GraphCanvas` 时，可以直接用[工作区会话](./guide/workspace-session.md)接管撤销、自动保存和冲突处理。已有独立编辑器的应用可以沿用下面的同步接口。

## 加载、编辑和保存

下面的例子假设应用已提供工作区 HTTP 接口。首次加载由宿主发起，创建同步器不会发送请求。

```ts
import {
  createGraphWorkspace, createHttpWorkspaceStorage, createWorkspaceSync,
  readGraphWorkspace, type WorkspaceSyncState,
} from 'dtjoy-graph/headless'

const storage = createHttpWorkspaceStorage('/api/workspaces/orders')
const initial = await storage.load()
const sync = createWorkspaceSync(initial, storage)

function show(state: WorkspaceSyncState) {
  console.log(state.status, state.base.version, state.dirty)
}
show(sync.snapshot())
const unsubscribe = sync.subscribe(() => show(sync.snapshot()))

const { data, view } = readGraphWorkspace(sync.snapshot().local)
sync.edit(createGraphWorkspace(data, { ...view, routing: 'orthogonal' }))
await sync.save()
const result = sync.snapshot()
if (result.remote) console.log('远端存在未处理的更改', result.remote.version)
if (result.status === 'error') console.warn(result.error)

// 页面卸载时取消订阅
unsubscribe()
```

每次 `snapshot()` 都返回独立副本，修改它不会更新同步器。调用 `edit(workspace)` 提交一份新的本地工作区。它不会发起网络请求。内容相同的编辑不会触发订阅回调。

`subscribe(listener)` 从下一次变化开始通知。React 组件可以用 `useState` 缓存快照，并在订阅回调里重新取值。直接把 `snapshot` 作为 `useSyncExternalStore` 的读取函数会导致每次读取都获得新引用。

## 状态如何变化

| `status` | 含义和处理方式 |
| --- | --- |
| `ready` | 可以继续编辑、保存或刷新。是否有未保存内容由 `dirty` 判断。 |
| `saving` | 当前请求只提交发出时的本地版本。等待期间仍可编辑，成功回执更新 `base` 后，较新的编辑仍保留在 `local`。 |
| `loading` | 正在刷新。读取完成时如本地没有改动，直接接纳远端。若两端都已修改，保留本地并进入冲突。 |
| `conflict` | `remote` 包含待处理版本。可以继续编辑、刷新或显式解决冲突。 |
| `denied` | 存储拒绝写入。本地稿继续保留，权限恢复后由宿主重新保存。 |
| `error` | 请求失败或返回内容不合法。检查 `error` 后手动重试。若刷新前已有冲突，`remote` 仍在。 |

`dirty` 比较 `local` 与 `base.workspace` 经过工作区编解码后的 JSON 内容，规则与工作区历史一致。即使 `dirty` 为假，也应单独检查 `remote` 和 `status`。例如保存期间用户撤销了刚提交的编辑，回执更新基线后，这次撤销也需要保存。

同一实例只执行一个请求。忙碌时再次调用 `save()` 或 `refresh()` 会直接返回，不排队。无改动或仍有 `remote` 时也会跳过保存。两种方法都返回 `Promise<void>`，完成后从快照读取结果。网络失败和拒绝写入不会自动重试。

## 处理冲突

发生冲突时，先用同一份快照展示三方差异。用户可选择远端、本地，或通过 `mergeGraphWorkspaces` 合并。下面的函数只在合并结果有效时更新工作区。

```ts
import { mergeGraphWorkspaces, type WorkspaceSync } from 'dtjoy-graph/headless'

function applyMerge(sync: WorkspaceSync, choices?: ReadonlyMap<string, 'local' | 'remote'>) {
  const { base, local, remote, status } = sync.snapshot()
  if (!remote || status === 'loading' || status === 'saving') return
  const result = mergeGraphWorkspaces(base.workspace, local, remote.workspace, choices)
  if (result.workspace) sync.resolve(result.workspace)
  return result
}
```

如有待选字段，用 `result.conflicts` 中的 `key` 收集选择。用户确认时应核对基线、编辑稿和远端版本是否仍与预览一致。内容有变化时重新展示差异，避免套用过时选择。若 `result.invalid` 有值，先修复不完整的关系或视图引用。

| 用户选择 | 调用 |
| --- | --- |
| 放弃本地稿，采用远端 | `sync.resolve(remote.workspace)` |
| 保留完整本地稿 | `sync.resolve(local)` |
| 接受有效合并结果 | `sync.resolve(result.workspace)` |

`resolve` 以待处理的 `remote` 作为新基线，使用传入内容作为本地稿，并清除冲突。它只在有待处理冲突且没有请求进行时可用。若解决后仍有本地改动，需要单独调用 `save()`。在这期间远端再次变更，下一次保存仍会检查版本。

## 恢复草稿和重试

需要跨页面恢复时，一起保存来自同一次快照的 `base` 和 `local`。恢复后用原基线发起刷新。

```ts
const restored = createWorkspaceSync(saved.base, storage, saved.local)
await restored.refresh()
```

如果保存已在服务端成功，但响应在途中丢失，重试可能收到版本冲突。同步器会比较实际内容。若远端已等于当前本地稿，则接纳新版本并清除未保存标记。若远端只对应刚发送的版本，等待期间产生的更新仍保留在本地。

## 接入自己的存储

`WorkspaceStorage.load()` 返回 `{ version, workspace }`。版本是存储方提供的字符串，客户端按原值回传。保存接口 `save(workspace, expectedVersion)` 必须在同一次原子操作中核对版本并写入，防止两个客户端同时以旧版本覆盖彼此。

| 保存结果 | 存储适配器返回值 |
| --- | --- |
| 成功写入传入的完整文档 | `{ status: 'saved', version }` |
| 版本已经改变 | `{ status: 'conflict', current: { version, workspace } }` |
| 权限不足 | `{ status: 'denied' }` |
| 网络或存储异常 | 抛出异常或返回拒绝的 Promise |

内置 HTTP 适配器按 GET 读取文档和强 ETag，PUT 携带对应的 `If-Match`。收到 409 或 412 时会重新读取当前文档供用户处理，不会自动覆盖。也可以参考[示例中的 IndexedDB 适配器](../examples/workspace/src/sync-store.ts)，在一个读写事务内比较版本和提交内容。
