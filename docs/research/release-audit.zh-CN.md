# 独立发布前的工程核查与验收清单

2026-12-26 · 本地维护记录 · [返回路线图](../roadmap.zh-CN.md)

以下为改造前的历史基线。改造后状态见[本地预览变更](../../CHANGELOG.md)。当前目录是无 `.git` 的源码副本，无法从这里确认原始提交历史、远端权限或外部 CI 状态。以下文件位置以这份快照为准。公开前请按“允许清单”重新审阅本文与项目内其他材料。

## 一、可重复的基线

Windows，Node 24.24.0，pnpm 11.25.0，仓库声明 pnpm 11.24.0。按 pnpm 锁文件安装并禁用安装脚本。因环境中 pnpm 脚本运行时的依赖检查尝试重建存储链接，直接调用了本地工具的 Node 入口。

| 检查 | 本次结果 | 如何解读 |
|---|---|---|
| 根项目 `tsc -b --force`、声明构建、四个 examples 的 `tsc --noEmit` | 通过 | 示例使用本地 workspace，尚未在全新外部工程安装 tarball |
| Vitest | 26 个文件，482/482 通过 | 未覆盖下表全部跨模块组合 |
| 库构建 | Vite 8.3.8 与声明生成成功 | 10 个 JS 入口，另有 CSS、Worker 等 |
| `node scripts/check-pack.mjs` | 失败，4 项 | 1 项总体积，2 个声明文件中文注释，1 项 Windows 子进程找不到 pnpm |
| 独立 `pnpm pack --dry-run --json` | 列出 105 个文件 | `dist/` 外仅两个 README、LICENSE、CHANGELOG、package.json。未发包，不能据此推断源码站与演示站安全 |
| Playwright | 原配置依赖的 corepack 在本机缺失。临时改用本地 Vite 和无头 Edge 后，9 项均因控制台 404 失败。仅给 `/favicon.ico` 返回 204 再跑，9/9 通过 | 诊断结果。未改项目演示页，标准 Chromium、Firefox、Safari 仍需独立验证 |
| 场景与基准 | [脚本](verify-roadmap.mjs) 通过 | 依赖反查使用脚本内独立参考实现。商城审计、布局调用本地构建的 headless |

复跑时使用 Node 24，在根目录运行。先按项目版本安装 pnpm。第二行检查业务断言，第三行额外计时。脚本只用虚构案例，读取源码中的数据生成器和已构建的库，修改源码后要重新构建。

```sh
pnpm install --frozen-lockfile && pnpm build
node docs/research/verify-roadmap.mjs
node docs/research/verify-roadmap.mjs --bench
```

本机 i5-12600KF，使用 `stress(n)`，每组预热一次、测五次取中位数。单位 ms，固定默认半径，只计 `layoutStrata`，排除 resolve、传输、增量合并、绘制和浏览器首帧。两种模式的布局目标不同。

| 参数 n | 实际节点 | 实际关系 | grid | force |
|---:|---:|---:|---:|---:|
| 300 | 360 | 782 | 1.2 | 326.3 |
| 1,000 | 1,200 | 2,581 | 2.7 | 638.7 |
| 3,000 | 3,600 | 7,657 | 9.4 | 1,144.4 |

**优先处理更新时阻塞主线程的问题。** [expansion.ts](../../packages/core/src/engine/expansion.ts#L105) 先完整计算，之后才保留旧坐标。[index.ts](../../packages/core/src/engine/index.ts#L451) 在 Worker 返回后还在主线程调用 [applyIncremental](../../packages/core/src/engine/incremental.ts#L57)。其中的 [separate](../../packages/layout/src/strata/util.ts#L62) 做三遍两两检查，即使点都固定，10,000 个点也要访问 149,985,000 对次。这个数是循环次数推算，并非帧率测量。

0.3 阶段先在固定浏览器与硬件上建立首屏、同 id 重载、加 1% 节点、折叠、快速换布局五组基线。记录主线程最长任务、Worker 时间、可交互首帧、位移分布、显存相关资源计数。初步目标如下，待 20 次浏览器采样校准。

- 无布局相关改动时，布局调用次数为 0。锁定节点在相同坐标空间内位移小于 0.0001。
- 3,600 点加 1% 节点时，主线程更新的 P95 最长任务先以 50 ms 为目标，超出则按合并、建模、上传、标签分别定位。对照组固定布局和浏览器，禁用随机相机动画。
- 连续 20 次更新只提交最后有效版本，反复挂载销毁 30 次后无残留 Worker、帧循环或监听器。跟踪 GPU 资源是否持续增长。
- 基准结果允许比较版本，同机器连续两批退化超过 15% 时先排查。未测设备不承诺节点上限和固定帧率。

## 二、M0 与 alpha 的八个发布条件

### A01 · 公开边界和独立身份

- [ ] 以已审核文件清单创建公开源码。排除本地 `testData/` 中的业务模型、绝对路径，以及 `demo/src/authorization.ts` 中保留的原始标识与关系。先用合成样本替代，检查截图、快照和构建文件。排除 `__MACOSX`、`.DS_Store`、`node_modules`、各层 `dist`、`test-results`。原文件留在本地，不能只写忽略规则就假设历史已清理。
- [ ] 确认个人、组织和第三方材料各自可公开的范围。对保留的上游代码保留 [原 LICENSE](../../LICENSE) 的版权与许可文本，按实际贡献新增自己的署名。对照 [MIT 文本](https://opensource.org/license/mit) 和 [D3 许可](https://github.com/d3/d3-force/blob/main/LICENSE) 逐项检查 Worker 和站点实际打入的依赖，随分发提供第三方声明，在包检查允许清单中同步要求。
- [ ] 建议先使用自己控制的 [npm scope](https://docs.npmjs.com/cli/v11/using-npm/scope/) 和独立的 0.1.0-alpha.0。未确认前使用私有包保护或关闭发布任务。替换 package 元数据、仓库、问题地址、示例依赖、TS paths、Vite alias、类型测试、安装命令、页头、在线链接和发布脚本。文档单列来源和兼容范围，保留旧来源历史另存，独立 CHANGELOG 从新项目开始。
- [ ] 分别列出公开仓库、演示静态文件、npm tarball 的实际内容，复查三处。测试仓库外导入确实解析到自有包。发布作业验证包名、版本、仓库和 tag，禁止使用旧项目身份。

### A02 · 恢复可重复的发布检查

- [ ] [包检查脚本](../../scripts/check-pack.mjs) 当前测得全部未压缩 JS 486,684 B，超过 400,000 B 限制约 21.7%。核心入口闭包 308.1 KiB，headless 112.2 KiB，Worker 约 84.35 kB。它们有共享代码，不应相加作为用户下载量。保留禁止打入 React、three、kgdiff 的检查，拆开对比总包、最小消费者 gzip、Worker 和可选插件，查清增长来源后调整预算。
- [ ] 处理 `dist/engine/index.d.ts` 第 80、82 行和 `dist/layout/strata.d.ts` 第 4 行的注释规则，在源码改。Windows 上 `execFileSync('pnpm', ...)` 返回 ENOENT，独立终端预检成功。采用跨平台可执行入口，分别验证 Windows 和 Linux。单独执行 dry-run 不能代替完整检查通过。
- [ ] 冻结一份 pnpm 锁文件。现有 npm 锁缺 Playwright。补这份副本缺失的 CI、发布和 Pages 配置。移除 [打包器脚本](../../scripts/check-bundlers.mjs#L331) 对根 `.npmrc` 的无条件复制，避免带入个人配置。为 [演示页](../../demo/index.html) 配置图标，保留控制台零错误断言。
- [ ] 干净目录内对同一 tarball 验证原生、React、headless、diff。构建并运行新手示例。覆盖真实 Worker 资源路径与失败回退、使用 diff 才加载 WASM、React 18/19、NodeNext 与 bundler 类型解析。明确 three 是当前包的必需 peer，headless 运行时不导入 three 与安装时是否解析 peer 分开说明。

### A03 · React 换数据与首次事件

[canvas.tsx](../../packages/react/src/canvas.tsx#L123) 的 `onIssues?.(strata.setData(data))` 在没有回调时连参数也跳过，已应用的引用却被记录了。[store.ts](../../packages/core/src/bindings/store.ts#L129) 首次提交早于事件绑定。上游也有相关[修复记录](https://github.com/iiwish/kgstrata/blob/v0.6.0/CHANGELOG.md)。

- [ ] 数据提交独立执行，回调只消费结果。在第一次提交前绑定事件，明确实例就绪与布局完成的区别。真实 DOM 挂载下测空数据 → A → B、同引用重渲染、有无回调、StrictMode、卸载中止、Worker 先后返回。最后的有效数据只能显示一次，首次 pending 和完成事件可观察。

### A04 · Worker 与主线程的分组一致性

[layoutInput](../../packages/core/src/layout/background.ts#L24) 省略了组的 parent 与节点的 groups，[分组布局](../../packages/layout/src/strata/groups.ts#L129) 会读取这些字段。两个子组共用父组，显式指定分组维度时，主线程有父子三组，精简输入可退化为未分组。

- [ ] 共享布局输入契约，对同一个多级分组样本分别跑主线程、序列化后的 Worker 输入、浏览器真实 Worker 及加载失败回退。比较组身份、父子、边界、回边、映射分类和坐标。覆盖非默认分组维度与折叠。

### A05 · 快照、聚合和插件状态

[view.ts](../../packages/core/src/engine/view.ts#L46) 忽略空的固定、折叠和层展开状态。恢复时又把缺项当作保持原值。[恢复分组](../../packages/core/src/engine/view.ts#L147) 绕过常规重建通知，[路径插件](../../packages/core/src/path/index.ts#L139) 仍可能用旧下标。模拟渲染器复现了读路径进度时引用不存在节点的异常。

- [ ] 取初始快照 → 固定点、收组、展开层 → JSON 往返 → 恢复，三项都应清空。反向用例也通过。局部更新仍保留缺项。
- [ ] 用测试夹具 `small(2)` 和 grid，播放 `tbl:products`，再 `setView({ collapsedGroups: ['sales'] })`。读进度和下一帧均无异常。路径、审计、差异按原始 id 重新绑定。隐藏端点可定位到祖先或明确提示，面板和图例同步。

### A06 · 状态、生命周期和异步竞争

- [ ] [构造时的关系显示设置](../../packages/core/src/engine/index.ts#L80) 在 [show 重置状态](../../packages/core/src/engine/index.ts#L496) 时丢失。三种关系策略分别覆盖首次加载、API 调整、第二次换数据。React 图例从引擎事件订阅，双击展开后按钮状态一致。
- [ ] 布局切换当前直接改传入的 options。用冻结对象初始化两个实例，切换其中一个不能影响另一个。销毁后 `setPins` 等操作不得调用 renderer。子节点固定后不能被重新放置覆盖，若暂不支持则显式拒绝。
- [ ] [pending 时切换布局](../../packages/core/src/engine/index.ts#L268) 会直接返回。保证最后一次有效操作可见或显式报告被拒原因。快速执行换图、改编排、折叠、切审计、销毁，不提交过期帧。

### A07 · 数据、关系和异常输入

- [ ] 用坏 JSON 结构、重复 id、悬空关系、非有限坐标、损坏布局、旧格式快照、同名短组 id 和虚拟聚合 id 冲突验证契约。致命输入保留旧画面并给稳定问题码及字段路径。映射审计必须标出是否截断，[当前上限](../../packages/core/src/audit/compute.ts#L212) 为同层枚举 2,000 条。用 2,001 条等长路径且高权重在末尾的用例验证排序或截断说明。
- [ ] 结果列表和高亮使用同一组原始关系 id。测试合并边、平行边、同表零跳、方向相反、无映射和环。区分缺映射、在搜索预算内不可达、搜索被截断三种情况。

### A08 · 外部使用体验与回归

- [ ] 新建一个不使用 [demo 别名](../../demo/vite.config.ts) 的最小消费者，复制文档里的安装和初始化代码。测试数据替换、层次并排、折叠父组、视图恢复、销毁。保留原有 9 项页面交互测试，补一条不读取私有 `core` 的完整用户路径。
- [ ] [压力场景](../../demo/src/App.tsx#L68) 使用自己的节点路径，大图无匹配的 diff 数据时明确禁用。等待布局就绪后再进入分析模式。区分 WebGL 失败和插件初始化错误。
- [ ] 文档首页给出三条入口，分别为浏览器、React 和无渲染分析。统一中英文数据、五种预设和合法组合说明，明确当前支持范围。新增贡献指南、漏洞私下报告渠道、带最小数据与版本信息的缺陷模板。第一批外部任务选文档示例、输入夹具和无障碍回归，不要求贡献者先掌握渲染器。
