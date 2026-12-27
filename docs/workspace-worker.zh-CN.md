# 在 Web Worker 中计算二维布局

[大图示例](../examples/workspace/src/useLayout.ts) · [工作区画布](workspace.zh-CN.md) · [无渲染接口](headless.zh-CN.md)

`createWorkspaceLayoutRunner` 适用于需要反复换图、切换布局或调整中心节点的页面。它与同步的 `layoutWorkspace` 共用算法，返回节点中心坐标。可以把结果交给 React、Vue 或自己的 Canvas 和 SVG 渲染器。

## 在 Vite 中接入

从 `dtjoy-graph/headless` 或 `dtjoy-graph` 导入运行器。专用的 `dtjoy-graph/workspace-worker` 入口交给打包器加载。每个需要独立换图的画布创建一个运行器。

```ts
import {
  createWorkspaceLayoutRunner,
  type StrataData, type WorkspaceLayoutOptions, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import LayoutWorker from 'dtjoy-graph/workspace-worker?worker&inline'

export function createLayoutSession(
  draw: (positions: Map<string, WorkspacePosition>) => void,
) {
  const runner = createWorkspaceLayoutRunner({
    createWorker: () => new LayoutWorker(),
    timeoutMs: 30_000,
  })

  async function update(data: StrataData, options: WorkspaceLayoutOptions = {}) {
    try {
      const result = await runner.run(data, options)
      draw(result.positions)
      return result.engine
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      throw error
    }
  }

  return { update, dispose: runner.dispose }
}
```

在页面中调用 `session.update(data, { mode: 'layered', direction: 'LR' })`。改用径向布局时，可直接再次调用 `session.update(data, { mode: 'radial', root: 'orders' })`，其中 `orders` 是图中已有的节点 ID。页面卸载时调用 `session.dispose()`。

Vite 的 `?worker&inline` 将 Worker 打进应用包，适用于离线页面。需要单独加载 Worker 文件时可改为 `?worker`。TypeScript 项目应包含 `vite/client` 类型。开发服务器和生产包的资源加载方式可能不同，请在目标部署环境确认 `result.engine`。

## 浏览器模块 Worker

也可以由宿主应用部署模块文件并指定地址。将同一版本发布包的 `dist/` 内容部署到示例中的 `/vendor/dtjoy-graph/`，保留 `chunks/` 等相对路径。库本身不指定地址。

```ts
import { createWorkspaceLayoutRunner } from 'dtjoy-graph/headless'

const runner = createWorkspaceLayoutRunner({
  createWorker: () => new Worker('/vendor/dtjoy-graph/workspace-layout.worker.js', {
    type: 'module',
  }),
})
```

工厂每次应创建一个新的专用 Worker。运行器负责订阅消息、复用空闲实例和终止任务。多个运行器之间请勿共用同一 Worker。

## 返回结果、取消与回退

| 接口 | 行为 |
| --- | --- |
| `createWorkspaceLayoutRunner(options?)` | 返回 `WorkspaceLayoutRunner`。配置类型为 `WorkspaceLayoutRunnerOptions`。创建时不会启动 Worker。 |
| `runner.run(data, options?)` | 返回 `Promise<WorkspaceLayoutResult>`。结果的 `positions` 为按输入节点顺序排列的 `Map<string, WorkspacePosition>`，`engine` 为 `'worker'` 或 `'main'`。 |
| `runner.dispose()` | 取消当前任务并释放资源。可重复调用。已销毁的运行器不能再次使用。 |

同一个运行器只保留最新请求。新请求会取消尚未完成的旧请求，包括正在计算的 Worker 任务。旧请求、销毁时未完成的请求以及销毁后的新请求都以 `name === 'AbortError'` 的错误拒绝。已完成的结果仍由调用方持有。

省略 `createWorker` 时可在 Node 或浏览器主线程运行。工厂抛错、消息收发失败、响应无效或超时后，运行器会释放故障 Worker，使用本次快照在主线程计算。此后同一运行器继续使用主线程，需重试 Worker 时可新建运行器。`timeoutMs` 默认 30,000 毫秒，取值范围为 1 到 2,147,483,647 的整数，仅限制等待 Worker 回复的时间。

图数据和布局参数沿用 `layoutWorkspace` 的校验规则。无效输入使 `run()` 返回的 Promise 拒绝，不会禁用正常的 Worker。

## 性能边界

调用 `run()` 时主线程先校验数据并截取布局快照。同一轮同步调用中只有最后一次会派发计算。快照只包含节点 ID、端点索引和布局配置，业务属性、多语言标签和 Vue 响应式代理无需跨线程复制。每条关系最多使用两个 32 位端点索引，网格模式无需发送关系。Worker 返回可转移的双精度坐标缓冲区，主线程再按原节点顺序组装结果。

主线程仍负责校验、消息传递和绘制。回退为 `'main'` 时，布局计算也会占用主线程。小图可以直接调用同步的 `layoutWorkspace`。
