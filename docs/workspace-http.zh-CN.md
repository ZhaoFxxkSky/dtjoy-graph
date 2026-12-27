# 通过 HTTP 保存工作区

`createHttpWorkspaceStorage(url, options?)` 把一个已有的工作区地址接入 `WorkspaceStorage`。可以直接调用 `load()` 和 `save(workspace, expectedVersion)`，也可以交给 `createWorkspaceSync` 管理本地草稿。主入口和 `dtjoy-graph/headless` 都导出这些接口。

## 打开并提交一次修改

下面的函数接收宿主提供的地址和授权值。浏览器可传同源相对地址，Node.js 使用完整的 HTTP 或 HTTPS 地址。创建适配器不会发出请求。

```ts
import { createHttpWorkspaceStorage, createWorkspaceSync } from 'dtjoy-graph/headless'

export async function openBoard(url: string, authorization: string) {
  const storage = createHttpWorkspaceStorage(url, {
    headers: { Authorization: authorization },
  })
  const initial = await storage.load()
  const sync = createWorkspaceSync(initial, storage)
  return sync
}

export async function setOrthogonal(url: string, authorization: string) {
  const sync = await openBoard(url, authorization)
  const draft = sync.snapshot().local
  draft.routing = 'orthogonal'
  sync.edit(draft)
  await sync.save()
  const { status, dirty, error } = sync.snapshot()
  if (status === 'error') console.warn(error)
  if (status === 'ready' && !dirty) console.log('工作区已与远端一致')
  return sync
}
```

首次读取失败时 `storage.load()` 会抛错。交给同步器后，`await sync.save()` 结束时请检查 `sync.snapshot()`。状态为 `conflict`、`denied` 或 `error` 时本地编辑仍会保留。保存期间如果继续编辑，成功响应只确认已经发送的快照，更新的草稿仍可处于 `dirty` 状态。

## 服务端约定

请求和响应共用同一地址。服务端需在一次原子操作中校验 `If-Match` 并写入工作区，版本不符时保留当前内容。每次内容变更后应返回新的强 ETag。服务端负责校验身份、访问权限、工作区内容与请求大小。

| 请求 | 响应 | 适配器行为 |
|---|---|---|
| GET | 200，强 ETag，正文为原始 `dtjoy-graph/workspace-v1` JSON | 通过工作区校验后返回 `{ version, workspace }`。 |
| PUT | 200 或 204，强 ETag | 返回 `{ status: 'saved', version }`。成功确认只读状态码和响应头。 |
| PUT | 409 或 412 | 用同一地址重新 GET 一次，返回 `{ status: 'conflict', current }`。不会自动重新 PUT。 |
| PUT 或冲突后的 GET | 401 或 403 | 返回 `{ status: 'denied' }`。 |
| 单独 GET | 401 或 403 | `load()` 抛出带状态码的错误。 |
| 其他状态、网络错误、缺少必需的强 ETag、无效的工作区正文 | — | 操作失败。同步器进入 `error`。 |

`version` 是包含双引号的完整强 ETag。直接使用 `load()` 返回的值，保留大小写和引号。写入前适配器会验证工作区和预期版本，拒绝 `*`、弱标签 `W/"42"`、多个标签和未加引号的字符串。工作区 JSON 的 `schema`、图数据的 `version: 2` 与服务端版本各有独立含义。

以下为一次读取和下一次保存的关键 HTTP 头。两次传输的工作区正文都直接包含 `schema`、`data`、`positions`、`nodeStyles` 和使用到的可选字段，外层无需包装 `workspace`。

```http
GET /api/workspaces/billing HTTP/1.1
Accept: application/json

HTTP/1.1 200 OK
Content-Type: application/json
ETag: "42"

PUT /api/workspaces/billing HTTP/1.1
Content-Type: application/json
If-Match: "42"

HTTP/1.1 204 No Content
ETag: "43"
```

写入接口应按提交内容保存。若请求超时或 PUT 成功响应缺少 ETag，服务端可能已经写入。先调用 `await sync.refresh()` 核对当前版本和内容，再决定是否重试。不要直接用新版本号覆盖其他人的修改。

## 复核冲突

同步器保留共同基线、本地草稿和远端快照。首次不传 `choices` 可查看冲突清单。对同一组三份快照，用每项返回的 `key` 记录用户选择，再次计算合并结果。若复核期间快照发生变化，请重新核对选择。

```ts
import { mergeGraphWorkspaces, type WorkspaceSync } from 'dtjoy-graph/headless'

export function review(sync: WorkspaceSync, choices?: ReadonlyMap<string, 'local' | 'remote'>) {
  const { base, local, remote, status } = sync.snapshot()
  if (status !== 'conflict' || !remote) return
  return mergeGraphWorkspaces(base.workspace, local, remote.workspace, choices)
}

// 用户确认合并预览后调用。仍有未解决的冲突或引用无效时不提交。
export async function confirmMerge(sync: WorkspaceSync, choices: ReadonlyMap<string, 'local' | 'remote'>) {
  const result = review(sync, choices)
  if (!result?.workspace) return result
  sync.resolve(result.workspace)
  await sync.save()
  return sync.snapshot()
}
```

`conflicts` 也包含已选择的项目。请以 `workspace` 是否存在判断合并结果能否使用，若存在 `invalid`，需要先修复引用或其他数据问题。`resolve` 将远端版本设为新基线，下一次 `save` 使用该版本的 `If-Match`。其间若其他人又提交了修改，仍可能再次发生冲突。

## 接入宿主的请求逻辑

`HttpWorkspaceStorageOptions.headers` 接收字符串键值对象，创建时复制一次。适配器保留 `Accept`、`Content-Type`、`Content-Length` 和 `If-*` 头，大小写不同也不可覆盖。需要更新授权值或控制超时时，可注入 `fetch`，保留原请求方法、正文和条件头。

```ts
import { createHttpWorkspaceStorage } from 'dtjoy-graph/headless'

export function authenticatedStorage(url: string, authorization: () => Promise<string>) {
  return createHttpWorkspaceStorage(url, {
    async fetch(endpoint, init) {
      const headers = { ...init.headers, Authorization: await authorization() }
      return fetch(endpoint, { ...init, headers, signal: AbortSignal.timeout(10_000) })
    },
  })
}
```

默认使用运行环境的 `fetch`，请求设为 `cache: 'no-store'` 和 `redirect: 'error'`。浏览器跨域接入时，服务端需允许实际使用的来源、方法和请求头，并通过 `Access-Control-Expose-Headers: ETag` 让客户端读到版本。缺少该响应头时，浏览器中的适配器可能无法取得 ETag。
