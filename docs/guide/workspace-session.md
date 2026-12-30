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

将下面的代码放入 `session.ts`，在路由加载文档时调用 `await openDocument(url)`。服务端需要支持[基于 ETag 的条件保存](/workspace-http.zh-CN.md)。使用 pnpm 分包时，把 `dtjoy-graph/session` 和 `dtjoy-graph/headless` 换成 `@dtjoy-graph/core/session` 和 `@dtjoy-graph/core/headless`。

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

```ts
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

## 关闭和恢复

路由离开前等待 `canLeave(session)`。`flush()` 等待当前请求结束，必要时再提交一次。若仍有修改或出现错误，保留会话并提示用户。路由确认离开且所有视图卸载后调用 `session.dispose()`，它会取消定时器并忽略迟到的响应，已发送的请求仍可能在存储端完成。

需要恢复草稿时，持久化 `session.snapshot()` 的 `base` 和 `local`。下次用 `createWorkspaceSession(base, storage, { draft: local })` 打开，再调用 `refresh()` 检查远端变化。不要用新下载的版本替换草稿的原始基准。

::: tip 已在使用工作区编辑器
会话已创建 `instance`、`plugins` 和 `editor`。继续用 `session.plugins.use(graphContainerPlugin(session.editor))` 安装[容器命令](./graph-containers.md)。会话负责确认写入，手动调用 `session.editor.markSaved(revision)` 会被拒绝。隐藏保存按钮可传 `showSave: false`，关闭内置保存与撤销快捷键可传 `shortcuts: false`。
:::
