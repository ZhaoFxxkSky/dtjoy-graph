# React payment topology · 支付链路拓扑

## 版本同步

在本示例目录安装依赖，运行 `pnpm dev` 后访问 `/?panel=sync`。仓库内开发前在根目录执行 `pnpm build`。使用独立示例压缩包时先解压整个目录，再在 workspace 中执行 `pnpm install --frozen-lockfile`。

1. 改节点名称，点「模拟他人修改」，然后刷新版本。比较同一字段，做出选择后应用合并并保存。可先下载本地副本。
2. 或用「另开一页编辑」打开相同来源的第二页，分别修改名称和团队。两页先后保存，后提交的一方可确认合并。合并期间如果出现第三次更新，下一次保存仍进行版本检查。
3. 打开「模拟离线」，移动节点或改名。保存失败时保留草稿。恢复后手动重试。草稿在当前标签页刷新后仍可恢复，关闭标签页前请先保存或导出。模拟离线开关仅在当前页面生效。
4. 「只读模式」可验证前端交互限制。文件服务另有独立的只读启动选项。

[React 接入](src/SyncDemo.tsx)使用[存储适配](src/sync-store.ts)。浏览器模式在一个 IndexedDB 读写事务中比较版本与写入。无法打开数据库时会提示临时内存模式。草稿由 sessionStorage 保存，含本地副本与原始基准。损坏的草稿单独备份到同一会话中的 :invalid: 时间戳键。浏览器存储有容量和可用性限制。

### 本地 HTTP 服务

在 workspace 目录使用 Node 22.12+ 或 Node 24 启动。先构建一次示例。

~~~sh
pnpm build
pnpm test:server
pnpm server
~~~

打开 [HTTP 示例](http://127.0.0.1:5274/)。服务只监听 127.0.0.1，用 `GET /api/payment` 返回工作区和 ETag，用带 If-Match 的 PUT 更新。成功后返回新的强 ETag。缺少版本时返回 428，版本不匹配返回 412。请求体限制为 4 MiB，示例图限制为 1 至 60 个节点和最多 200 条关系。

停掉写入服务后用 `pnpm server --readonly` 再启动。界面仍能编辑本地草稿，服务端会对写入返回 403。调整端口可设置 DTJOY_SYNC_PORT。默认文件在本目录 .dtjoy/payment.json，设置 DTJOY_SYNC_FILE 可指定其他文件。请让一个进程独占该文件。每次写入前比较版本，再在同一目录创建临时文件并替换原文件。

这是单机单文档示例，没有账号认证和租户隔离。上线时在请求上下文中决定用户身份和读写范围，在同一事务内校验文档版本并提交。切换用户和文档时隔离草稿与同步实例。需要离线加载整个应用时还需自行部署静态资源缓存。

Open `/?panel=sync` to compare two tab edits. Run `pnpm build`, `pnpm test:server` and `pnpm server` for a file-backed HTTP example. Start with `pnpm server --readonly` to check denied writes. The service is a single-process loopback demo. Authentication, tenancy and durable multi-process storage belong to the host.

## 万点全景

[后台布局](src/useLayout.ts)将 Vite 的模块 Worker 内联，布局失败或禁用 Worker 时可在主线程计算。右侧性能栏分别显示布局总耗时、场景准备与本帧绘制。切换配色不会重新计算布局。

开发服务器启动后访问 `/?panel=scale`。也可在业务预览页点“万点全景”。[大图示例](src/LargeGraph.tsx) 与 [数据生成器](src/network.ts) 共用固定种子，包含 20 个模拟业务域。可选 500、2,000 或 10,000 个节点。

“导入 JSON”读取 v2 图谱或工作区 v1，最多 16 MiB、10,000 节点、30,000 条关系、128 层 JSON，节点和图层需有名称，节点 ID 不能空白。用工作区的坐标定位，其他外观字段不应用到总览。文件仅在本页解析。

定位节点后通过“局部编辑”提取双向一跳邻域，桌面最多 12 点、窄屏最多 7 点，最多保留 200 条关系。改名同步回本页全图，拖动仅改变局部布局。下载局部工作区可保留子图坐标与样式。导入后可下载完整 v2 图谱，保留图属性，不含工作区布局或样式。刷新前请自行保存。

Open `/?panel=scale` to try Canvas navigation, layout modes, selection, metrics and local SVG editing. Imports stay in memory and use the limits above. Whole-graph JSON includes attributes. The separate workspace download stores the displayed neighborhood and positions only.

## 支付服务示例

This app uses the packaged SVG canvas, controlled selection, custom SVG cards, directed flow, graph analysis and a bounded workspace history. Data is simulated. No WebGL, API key or server is needed. Build the library first when using a workspace link. In the standalone starter archive keep the local tarball one directory above this project.

在源码仓库先运行 `pnpm install --frozen-lockfile` 和 `pnpm build`，再进入本目录运行 `pnpm dev`。独立示例压缩包内保留上级目录的 tgz，进入本目录运行 `pnpm install --frozen-lockfile` 和 `pnpm dev`。执行 `pnpm typecheck` 与 `pnpm build` 可以检查类型、生成静态站点。

- 点击“模拟延迟”观察支付服务的 P95、趋势和上游调用方。数据由 [sample.ts](src/sample.ts) 在本地模拟。
- 默认只读。进入编辑后可拖动卡片、从端口新增连线。示例拦截同向重复和会产生环路的连接，撤销和重做也要通过宿主授权回调。
- “导出工作区”保存图结构、节点坐标和基础样式，可由工作区 v1 编辑器读回。实时覆盖层、告警情景、自定义 SVG 和历史不写入文件。
- “接入代码”提供 React SVG、Vue 3 WebGL 与工作区历史片段。实际宿主代码在 [Topology.tsx](src/Topology.tsx)。
- 每次连接与拖动均由示例宿主提交，刷新后重置。生产系统仍应在服务端核验访问权限、修订号和数据完整性。只读开关只约束页面交互。
