---
title: 历史版本与还原
description: 从 IndexedDB 读取已保存的工作区版本。在 Vue 和 React 中预览旧图、还原、撤销，再按当前版本保存。
---

<script setup>
import WorkspaceSessionDemo from '../.vitepress/demos/WorkspaceSessionDemo.vue'
</script>

# 历史版本与还原

同事把“支付服务”改成了“支付中心”，现在需要恢复原名。点 **还原 v1**，画布会显示旧名称，当前版本仍为 **v2**。试试 **撤销** 和 **重做**，最后点 **保存**。新版本为 **v3**，列表里仍能找到 v2。

<ClientOnly>
  <WorkspaceSessionDemo versions />
</ClientOnly>

这个示例只在内存里保留最近 5 版，刷新后重置。实际项目可以用下面的浏览器存储，也可以用服务端返回的历史文件。

## 选择保留策略

| 需要恢复的内容 | 在哪里设置 | 可以恢复到何时 |
| --- | --- | --- |
| 当前编辑中的上一步 | `createWorkspaceSession` 的 `historyLimit` | 当前会话，默认保留 20 次操作 |
| 刷新前没有确认的修改 | [草稿导出与恢复](./workspace-session.md#恢复未确认的修改) | 由应用保管草稿，重开后核对存储版本 |
| 上周保存的整份图 | `openIndexedDBWorkspaceStorage` 的 `retainVersions` | 同一站点、浏览器和文档键下仍保留的旧版本 |

历史归档默认关闭。设置 `retainVersions: 10` 后，每次成功保存都会把被替换的旧版本放进历史，最多保留 10 份。当前版本单独保存。首次创建、读取、版本冲突和失败的写入都不会新增历史。

## 读取一份历史文件

把下面的代码保存为 `versions.ts`。传入按账户和文档区分的键，例如 `JSON.stringify([accountId, documentId])`。应用打开文档后，通过 `document.session` 接入[可编辑画布](./workspace-session.md#接入画布)。使用分包时，三个导入路径的前缀都可以换成 `@dtjoy-graph/core`。

```ts [versions.ts]
import { readGraphWorkspace, type GraphWorkspace } from 'dtjoy-graph/headless'
import { openIndexedDBWorkspaceStorage, type IndexedDBWorkspaceStorage } from 'dtjoy-graph/indexeddb'
import { createWorkspaceSession, type WorkspaceSession } from 'dtjoy-graph/session'

export async function openWithHistory(key: string, initial: GraphWorkspace) {
  const store = await openIndexedDBWorkspaceStorage(key, { initial, retainVersions: 10 })
  try {
    const session = createWorkspaceSession(await store.load(), store, { watch: store.subscribe })
    await session.refresh()
    return {
      session,
      list: store.listArchivedVersions,
      preview: (version: string) => previewVersion(session, store, version),
      close() { session.dispose(); store.close() },
    }
  } catch (error) {
    store.close()
    throw error
  }
}

export async function previewVersion(
  session: WorkspaceSession,
  store: Pick<IndexedDBWorkspaceStorage, 'loadArchivedVersion'>,
  version: string,
) {
  const expected = session.getSnapshot()
  if (expected.status !== 'ready' || expected.dirty) throw new Error('请先处理当前修改')
  const archived = await store.loadArchivedVersion(version)
  return {
    version: archived.version,
    ...readGraphWorkspace(archived.workspace),
    restore: () => session.restore(expected, archived.workspace),
  }
}

export type VersionPreview = Awaited<ReturnType<typeof previewVersion>>
```

1. 调用 `const document = await openWithHistory(key, initial)`。在版本面板打开时调用 `await document.list()`。
2. 列表按版本从新到旧排列，只读取元数据。每行有版本标识 `version`、归档时间 `archivedAt`（毫秒）、节点数 `nodeCount` 和连线数 `relationCount`。时间指这一版被替换的时刻。版本标识按原样传回，保留其中的引号。
3. 用户选中一行后，调用 `const preview = await document.preview(row.version)`。把结果传给下方组件。旧版本可能刚好被另一标签页清理，此时会收到 `missing`，重新读取列表即可。
4. 确认还原后，主画布会显示新内容。调用 `document.session.save()` 或点 **保存**。离开前[确认保存结果](./workspace-session.md#离开页面)，再调用 `document.close()`。

## 预览与确认

两套组件都展示只读预览。主画布仍然绑定当前会话。还原会一起替换整份图、位置、锁定、样式、分组框和显示设置。Vue 中用 `shallowRef` 保留预览对象。

::: code-group

```vue [Vue]
<script setup lang="ts">
import type { VersionPreview } from './versions'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

const props = defineProps<{ preview: VersionPreview }>()
const emit = defineEmits<{ restored: [], failed: [cause: unknown] }>()
function confirm() {
  try { props.preview.restore() }
  catch (cause) { emit('failed', cause); return }
  emit('restored')
}
</script>

<template>
  <WorkspaceCanvas :data="preview.data" :positions="preview.view.positions"
    :node-styles="preview.view.nodeStyles" :edge-styles="preview.view.edgeStyles"
    :frames="preview.view.frames" :locked-ids="preview.view.lockedIds"
    :routing="preview.view.routing" :read-only="true" style="height: 320px" />
  <button type="button" @click="confirm">还原 {{ preview.version }}</button>
</template>
```

```tsx [React]
import type { VersionPreview } from './versions'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

type Props = {
  preview: VersionPreview
  onRestored(): void
  onFailed(cause: unknown): void
}

export default function VersionView({ preview, onRestored, onFailed }: Props) {
  function confirm() {
    try { preview.restore() }
    catch (cause) { onFailed(cause); return }
    onRestored()
  }
  return <>
    <WorkspaceCanvas data={preview.data} view={preview.view}
      routing={preview.view.routing} readOnly style={{ height: 320 }} />
    <button type="button" onClick={confirm}>还原 {preview.version}</button>
  </>
}
```

:::

确认成功后可关闭预览。收到 `failed` 或 `onFailed` 时，保留当前会话并检查错误。局部画布最多展示 60 个节点、200 条连线，大图可以用[全图总览](/components/overview.md)或先列出版本摘要。

## 还原时的保护

- **当前文档有新变化**。还原需要开始预览时的状态对象。编辑、撤销或刷新都会让旧预览过期，抛出 `WorkspaceHistoryError`，错误码为 `stale`。重新预览后再确认。
- **仍在编辑或同步**。未保存、读写中、存在冲突或尚未确认上次保存时会返回 `busy` 错误。先保存、撤销或处理冲突。处于三维、筛选视图或没有编辑权限时会返回 `denied`。
- **还原后又改主意**。内容有变化时，还原计为一次编辑，使用当前会话的撤销上限。若已主动开启自动保存，还原也会按同一策略保存。
- **其他人已写入新版**。还原始终沿用当前版本标识。保存时发现版本不一致会进入[冲突处理](./workspace-session.md#处理冲突)。接入 HTTP 历史接口时，也用 `session.restore(expected, oldWorkspace)` 提交本地编辑，历史文件的旧 ETag 只用来读取它。

::: tip 保存范围
每个连接按自己的 `retainVersions` 保存。传 0 或省略会保留已有历史，停止增加和修剪。要持续保留固定数量的版本，同一份文档的各写入端需要采用相同设置。空间不足、归档或清理失败时，整个事务一起回滚。清除站点数据会删除本地版本，跨设备备份由应用提供。
:::
