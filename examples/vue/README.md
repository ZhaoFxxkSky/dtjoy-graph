# Vue 3 order flow

[简体中文](#订单履约与血缘)

Use Node 24 and pnpm 11.25.0. Run these commands from the repository root to build `@dtjoy-graph/vue` and its local `@dtjoy-graph/core` dependency.

```sh
pnpm install --frozen-lockfile
pnpm --filter "@dtjoy-graph/vue..." build
pnpm -C examples/vue dev
```

Open the URL printed by Vite. The [3D view](src/main.ts) uses `StrataCanvas`. Select a service, add the refunds table and reset the camera.

Follow **2D workspace** to `/live.html`. The [2D view](src/live.ts) uses `@dtjoy-graph/vue/workspace`, its `workspace.css` and `@dtjoy-graph/core/headless`. Pause the simulated updates, drag a service card and switch to the overview. Both views share the same coordinates. Only the 3D page needs Three.js.

For a standalone copy, see [installing the two archives](../README.md#use-one-outside-this-repository).

## 订单履约与血缘

在仓库根目录运行上面的命令。Vite 启动后，首页展示 `@dtjoy-graph/vue` 的三维画布。选中服务，点击 **Add refunds table** 查看新增的退款表，再用 **Reset view** 复位镜头。

点击 **2D workspace** 进入 `/live.html`。暂停回放，拖动服务卡片，再切换到全图浏览，检查两种视图是否共享坐标。点击“下一批”可手动推进模拟数据，点击“下载工作区”可保存当前版本。二维入口只需要 Vue 组件包和 core，三维入口还需要 Three.js。

复制到仓库外时，按照[独立安装说明](../README.md#在仓库外运行)配置 Vue 和 core 的本地安装包。
