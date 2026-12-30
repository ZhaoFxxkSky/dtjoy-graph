---
title: 保存与版本冲突
description: 用 Vue 或 React 的 GraphCanvas 保存工作区，在写入中继续编辑，并预览和合并其他人的修改。
---

<script setup>
import WorkspaceSessionDemo from '../.vitepress/demos/WorkspaceSessionDemo.vue'
</script>

# 保存与版本冲突

先点 **调整位置**，再点 **同事改名**。画布保留你的位置修改，收到同事的新版本后暂停保存。点 **合并修改**，确认节点名称和位置都正确，再点画布下方的 **保存**。

<ClientOnly>
  <WorkspaceSessionDemo />
</ClientOnly>

这两个编辑会话共用一份内存文档，刷新页面就会重置。想试试放弃本地修改，可以再做一次调整和改名，然后选 **使用远端**。

## 打开一份文档

`createWorkspaceSession` 把图实例、撤销历史和版本存储连接起来。需要将图保存为本地文件时，见[保存和打开工作区](./workspaces.md)。已有自己的编辑器，只想接入版本检查时，见[版本同步](/workspace-sync.zh-CN.md)。

将下面的代码放入 `session.ts`，在路由加载文档时调用 `await openDocument(url)`。服务端需要支持[基于 ETag 的条件保存](/workspace-http.zh-CN.md)。只在本机使用时，可以改为[在浏览器中保存](#在浏览器中保存)。使用 pnpm 分包时，把 `dtjoy-graph/session` 和 `dtjoy-graph/headless` 换成 `@dtjoy-graph/core/session` 和 `@dtjoy-graph/core/headless`。

```ts [session.ts]
import { createHttpWorkspaceStorage } from 'dtjoy-graph/headless'
import { createWorkspaceSession, type WorkspaceSession } from 'dtjoy-graph/session'

export async function openDocument(url: string) {
  const storage = createHttpWorkspaceStorage(url)
  const initial = await storage.load()
  return createWorkspaceSession(initial, storage, {
    historyLimit: 40,
    autosave: { delayMs: 800, maxWaitMs: 5000 },
  })
}

export async function canLeave(session: WorkspaceSession) {
  const state = await session.flush()
  return state.status === 'ready' && !state.dirty
}
```

默认只在用户点 **保存**、按 `Ctrl / ⌘ + S` 或应用调用 `save()` 时写入。上例主动开启了自动保存。最后一次修改后等待 800 毫秒，持续编辑时最多等 5 秒。打开文档、选中节点和切换 2D / 3D 都不会触发保存。

## 接入画布

将上一步返回的同一个 `session` 传给视图。应用拥有会话，多个视图可以共享它。Vue 中用 `shallowRef` 保存会话对象，避免深层代理改变冲突快照的身份。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { onMounted, shallowRef, watch } from 'vue'
import type { WorkspaceSession } from 'dtjoy-graph/session'
import { GraphCanvas } from 'dtjoy-graph/vue/graph'
import 'dtjoy-graph/vue/workspace.css'

const props = defineProps<{ session: WorkspaceSession }>()
const state = shallowRef(props.session.getSnapshot())
onMounted(() => {
  watch(() => props.session, (session, _, cleanup) => {
    const sync = () => { state.value = session.getSnapshot() }
    cleanup(session.subscribe(sync))
    sync()
  }, { immediate: true })
})
</script>

<template>
  <output>{{ state.version }} · {{ state.status }}{{ state.dirty ? ' · 未保存' : '' }}</output>
  <GraphCanvas :instance="session.instance" :plugins="session.plugins"
    :workspace-editor="session.editor" :read-only="false"
    locale="zh-CN" style="height: 480px" />
</template>
```

```tsx [React]
import { useSyncExternalStore } from 'react'
import type { WorkspaceSession } from 'dtjoy-graph/session'
import { GraphCanvas } from 'dtjoy-graph/react/graph'
import 'dtjoy-graph/react/workspace.css'

export default function DocumentView({ session }: { session: WorkspaceSession }) {
  const { subscribe, getSnapshot, instance, plugins, editor } = session
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  return <>
    <output>{state.version} · {state.status}{state.dirty ? ' · 未保存' : ''}</output>
    <GraphCanvas instance={instance} plugins={plugins} workspaceEditor={editor}
      readOnly={false} locale="zh-CN" style={{ height: 480 }} />
  </>
}
```

:::

两个框架都会恢复位置、锁定、分组框、节点和连线样式，以及工作区里的主题、路由、布局方向、明暗、吸附和显示设置。显式传入的画布属性优先，包括 `false`。覆盖显示不会改写工作区文件。将 `showLabels` 设为 `false` 会保留节点名称，隐藏二维画布的次要文本和连线标签。

## 保存时继续编辑

| 发生的事 | 会话如何处理 |
| --- | --- |
| 保存还在进行，又拖动或撤销 | 只确认提交时的内容。当前内容与已写入的版本不同，`dirty` 就保持为真。 |
| 正在读取或保存，又调用 `save()` 或 `refresh()` | 返回同一个进行中的请求。若需要补存最新修改，用 `flush()`。 |
| 拖动时收到新的节点位置 | 尚未松手的预览会取消，避免旧坐标覆盖刚收到的布局。只变更版本号时，拖动继续。 |
| 收到其他人的更新通知 | 由应用调用 `refresh()`。本地没有修改时采用新内容，有分歧时保留两边并进入冲突状态。 |
| 写入超时 | 暂停自动保存。调用 `refresh()` 核对服务器内容。若服务器已经写入，保存期间的撤销仍会保留。 |
| 无写权限 | 状态变为 `denied`。修复权限后主动调用 `save()`。应用可用 `canEdit` 限制编辑和保存，存储端仍需校验权限。 |

`getSnapshot()` 只提供状态，适合界面订阅。`revision` 是本地编辑序号，`version` 是最近确认的存储版本，`scheduled` 表示正在等待自动保存。需要完整数据时用 `session.snapshot()` 取得独立的 `base`、`local` 和待处理的 `remote`。

## 处理冲突

当 `state.remoteVersion !== undefined` 时，用**同一份状态对象**预览和确认。下例在没有字段冲突时准备好合并文件。存在冲突时，让用户逐项选择一方，再次预览。字段含义见[三方合并](/workspace-merge.zh-CN.md)。

```ts [review.ts]
import type { WorkspaceSession } from 'dtjoy-graph/session'

export function review(session: WorkspaceSession) {
  const expected = session.getSnapshot()
  const plan = session.previewMerge(expected)
  return {
    conflicts: plan.conflicts,
    confirm(choices: ReadonlyMap<string, 'local' | 'remote'>) {
      const next = session.previewMerge(expected, choices)
      if (!next.workspace) return next.invalid ?? '还有字段需要选择'
      session.resolve(expected, next.workspace)
    },
  }
}
```

- `resolve(expected, 'remote')` 放弃本地修改。`'local'` 保留整份本地文件，会舍弃对方独有的修改。优先检查合并结果。
- 确认后以远端版本为新基准，清空旧的撤销栈。合并本身不会发起写入。确认内容后调用 `save()`。
- 预览期间再次编辑、撤销或刷新，旧选择会抛出 `WorkspaceHistoryError`，错误码为 `stale`。重新获取状态并让用户检查最新差异。
- 即使刷新失败，已知的远端副本也会保留。存在冲突或错误时不要自动离开页面。

## 离开页面

路由离开前等待 `canLeave(session)`。`flush()` 先等当前请求完成。如果其间收到更新通知，会合并通知并读取一次新版本，再决定是否补存。补存时又收到通知，会再核对一次。若更新持续到达，会话可能仍在读取。仅在状态为 `ready` 且 `dirty` 为 `false` 时离开。路由确认离开且所有视图卸载后调用 `session.dispose()`，它会取消定时器并忽略迟到的响应，已发送的请求仍可能在存储端完成。

如需支持意外刷新，使用下方的[草稿恢复接口](#恢复未确认的修改)。

::: tip 已在使用工作区编辑器
会话已创建 `instance`、`plugins` 和 `editor`。继续用 `session.plugins.use(graphContainerPlugin(session.editor))` 安装[容器命令](./graph-containers.md)。会话负责确认写入，手动调用 `session.editor.markSaved(revision)` 会被拒绝。隐藏保存按钮可传 `showSave: false`，关闭内置保存与撤销快捷键可传 `shortcuts: false`。
:::

## 在浏览器中保存

同一浏览器、同一站点的多个标签页可以用 `openIndexedDBWorkspaceStorage` 共用文档。跨设备共享时使用上面的 HTTP 方式。两种方式都把 `session` 传给[同一套 Vue 和 React 视图](#接入画布)。

下面的 `local.ts` 把已确认的版本存到 IndexedDB，把尚未确认的修改存到当前标签页的 `sessionStorage`。应用明确调用它才会写入浏览器存储。`key` 应同时区分账号和文档，例如 `JSON.stringify([accountId, documentId])`。

```ts [local.ts]
import type { GraphWorkspace } from 'dtjoy-graph/headless'
import { openIndexedDBWorkspaceStorage } from 'dtjoy-graph/indexeddb'
import { createWorkspaceSession, restoreWorkspaceSession } from 'dtjoy-graph/session'

export async function openLocalDocument(
  key: string, initial: GraphWorkspace, onDraftError: (cause: unknown) => void,
) {
  const slot = 'my-app:workspace:' + key
  const raw = sessionStorage.getItem(slot)
  const store = await openIndexedDBWorkspaceStorage(key, { initial })
  try {
    const options = { watch: store.subscribe }
    const session = raw === null
      ? createWorkspaceSession(await store.load(), store, options)
      : restoreWorkspaceSession(key, JSON.parse(raw), store, options)

    function remember() {
      try {
        const draft = session.exportDraft(key)
        if (draft) sessionStorage.setItem(slot, JSON.stringify(draft))
        else sessionStorage.removeItem(slot)
      } catch (cause) { onDraftError(cause) }
    }
    const stop = session.subscribe(remember)
    // 建立监听后再核对一次，覆盖页面打开期间发生的修改。
    await session.refresh()
    return {
      session,
      close() {
        stop()
        session.dispose()
        store.close()
      },
    }
  } catch (cause) {
    store.close()
    throw cause
  }
}
```

- `initial` 只在键不存在时写入。下次打开同一份文档可以省略它。默认数据库名为 `dtjoy-graph-workspaces-v1`，要自定义时请传入专用的 `database` 名称。分包入口是 `@dtjoy-graph/core/indexeddb`。
- 每次保存都在同一个读写事务中比较版本和更新内容。两个标签页用同一版本写入时，只会有一个成功。另一个收到当前版本，进入[冲突处理](#处理冲突)。
- `watch: store.subscribe` 监听其他连接提交的变更。通知只用于触发读取。读写期间收到多次通知会合并为一次后续刷新。`store.notifications` 为 `false` 时，应用可在窗口重新获得焦点时调用 `session.refresh()`，条件写入仍然生效。
- 先调用 `canLeave(session)`，确认离开后调用上例返回的 `close()`。`store.closed` 为 `true` 时需重新打开连接。

::: details 浏览器存储不可用时如何处理
从同一入口导入 `IndexedDBWorkspaceError`，检查 `error.code`。

| 错误码 | 推荐处理 |
| --- | --- |
| `unavailable` | 提示浏览器存储不可用，允许用户改用服务端或导出文件。 |
| `missing` | 文档不存在，请检查键。确认要新建后再传入初始文件。 |
| `blocked`、`schema` | 检查其他标签页和数据库版本，不要清空现有数据。 |
| `invalid-record` | 记录无法读取。保留原文档，提示用户检查或恢复备份。 |
| `transaction` | 本次事务失败。保留草稿并提示用户重试。 |
| `closed` | 连接已经关闭。重新打开数据库并读取最新版本。 |

直接调用存储方法时会收到错误对象。会话发起读写时，`getSnapshot()` 的 `status` 和 `error` 用于显示失败状态。草稿缓存的写入错误由上例的 `onDraftError` 处理。
:::

已经成功保存，后来才发现修改有误时，见[历史版本与还原](./workspace-versions.md)。归档默认关闭，需要在保存前选择保留数量。

## 恢复未确认的修改

即使 `dirty` 为 `false`，保存中的一次撤销仍可能需要恢复。例如，服务器已经写入新坐标，但用户在收到回执前撤销并刷新页面。`session.exportDraft(key)` 会同时保留原始基准、本地撤销结果和刚才提交的内容。只有返回 `null` 时才可删除缓存。

`restoreWorkspaceSession(key, draft, storage, options)` 会检查 `dtjoy-graph/session-draft-v1` 格式、文档标识和每一份工作区。恢复结果没有旧的撤销栈，也不会沿用上一次的权限。待确认的写入会先显示为 `error`，调用 `refresh()` 后，如果已提交的内容和远端一致，会话将其设为新基准，同时保留本地撤销结果。已有的冲突副本在离线时仍可查看。

草稿含完整图数据。按应用的数据保留要求决定是否启用，退出账号时清理相应缓存。当前标签页的 `sessionStorage` 适合刷新后恢复，关闭标签页后不保证保留。缓存解析失败时保留原值并向用户说明，避免用空图覆盖草稿。
