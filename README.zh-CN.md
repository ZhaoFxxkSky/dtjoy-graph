# dtjoy-graph

[English](README.md) · [上手](docs/getting-started.zh-CN.md) · [示例](examples/README.md)

**可嵌入的多层关系图组件。** 将服务、表和看板放在各自的层中，按领域分组，追踪一次变更的潜在影响。支持 Three.js、React、Vue 3 和纯计算入口。

## pnpm 分包

使用[业务卡片](docs/guide/business-cards.md)在节点上展示状态和指标。自定义[业务节点模板](docs/guide/node-palette.md)，在 Vue、React 和无渲染服务之间复用[连线校验](docs/guide/connections.md)。通过[命名端口和改接](docs/guide/ports.md)区分同一节点的不同业务入口，替换端点时保留连线 ID 和属性。

[分包安装与迁移](docs/guide/packages.md)列出了四个本地安装包及其依赖关系。用 `@dtjoy-graph/core/headless` 做图分析，二维画布使用 `@dtjoy-graph/vue/workspace` 或 `@dtjoy-graph/react/workspace`。图片导出可单独安装 `@dtjoy-graph/workspace-image`。已有应用也可以沿用全量包 `dtjoy-graph`，同一项目建议选用一套入口。

```sh
pnpm install --frozen-lockfile
pnpm --filter @dtjoy-graph/vue... build
pnpm --filter @dtjoy-graph/vue test
pnpm build
pnpm check:packages --offline
```

运行 `pnpm pack:packages` 生成四份安装包到 `artifacts/`。打开[节点素材库](http://127.0.0.1:5174/playground.html?panel=palette)，拖入或点选业务节点。在「导出源码」中选「分包」，即可生成独立包的导入语句。

维护源码时，可在构建前运行 `pnpm typecheck:packages`。提交前用 `pnpm check:git` 对照[源码清单](scripts/source-files.txt)检查漏项和额外文件，暂存后用 `pnpm check:git --staged` 核对 Git 索引。详见[贡献指南](CONTRIBUTING.md#before-committing)。

## 组件文档

[快速开始](docs/guide/quick-start.md) · [选择组件](docs/guide/choosing.md) · [示例中心](docs/examples/index.md) · [API 索引](docs/reference/index.md)

在仓库根目录运行 `pnpm install` 和 `pnpm docs:dev`，打开 [VitePress 文档](http://127.0.0.1:5174/)。在[画布配置器](http://127.0.0.1:5174/playground.html)中导入自己的 v2 JSON，直接调整布局、节点位置和主题，下载对应的 Vue 或 React 源码。图数据在浏览器本地处理。

按 Ctrl / ⌘ + S 下载[工作区文件](docs/guide/workspaces.md)，再用 Ctrl / ⌘ + O 打开，继续编辑。手动开启「自动暂存」后，同一标签页刷新时会恢复最近的草稿。

用[小地图](http://127.0.0.1:5174/playground.html?panel=edge&map=1)定位节点，全屏调整布局，或[进入只读演示](http://127.0.0.1:5174/playground.html?panel=edge&mode=present)。Vue 和 React 画布共用[图片导出接口](docs/guide/sharing.md)。当前视窗 SVG 可能保留画外文字，只分享可见部分时请选 PNG。

```ts
import { exportWorkspaceImage } from 'dtjoy-graph/workspace-image'

// 在浏览器中等待工作区挂载后调用。
const canvas = document.querySelector<SVGSVGElement>('svg.ec-canvas')!
const { blob, width, height } = await exportWorkspaceImage(canvas, { format: 'png', scale: 2 })
```

打开[交易流向示例](http://127.0.0.1:5174/guide/canvas-design.html)试调支付粒子的速度。在[连线属性](http://127.0.0.1:5174/playground.html?panel=edge)中修改线型、颜色和宽度，切到「分组框」维护成员。Vue 与 React 导出源码都会保留这些设置。

在[节点设计面板](http://127.0.0.1:5174/playground.html?panel=node)试改支付服务的图标和卡片模板。按住 Shift 多选节点，右键复制选区，内部连线和节点样式会一起保留。组件的样式接口和菜单事件见 [Vue 工作区](docs/vue-workspace.zh-CN.md)。

`pnpm docs:build` 生成 `docs/.vitepress/dist/` 并检查站内链接。`pnpm docs:preview --port 4174` 预览构建结果。若部署到子目录，请在构建、预览和测试时将 `DOCS_BASE` 设为对应的路径，例如 `/dtjoy-graph/`。

## 版本同步

[打开版本同步工作区](http://localhost:5207/?view=components&panel=sync)。给支付服务改名，点「模拟他人修改」，再点「刷新版本」。比较原值和双方的修改，选择想保留的内容，应用合并后单独保存。也可以点击「另开一页编辑」，在两个页面分别改名称和负责团队。

同一来源下的示例页面通过 IndexedDB 共享版本。草稿存放在当前标签页的 sessionStorage。独立示例另附可实际读写文件的 HTTP 服务。框架无关的同步、条件写入与合并 API 可从主入口或 headless 导入。

[同步状态](docs/workspace-sync.zh-CN.md) · [三方合并](docs/workspace-merge.zh-CN.md) · [HTTP 接入](docs/workspace-http.zh-CN.md) · [运行本地服务](examples/workspace/README.md#版本同步)

## 拓扑编辑器

[打开支付链路](http://localhost:5207/?view=explore&analysis=edit&lang=zh&studio=1)。按住 Shift 点账单服务，再按 Ctrl+D，复制支付和账单之间的调用关系。按 Ctrl+Z 撤销。打开「节点库」添加数据库，拖动时会出现参考线，按住 Alt 可临时关闭吸附。按 `?` 查看快捷键。

[React 接入](docs/workspace.zh-CN.md#拓扑编辑) · [Vue 接入](docs/vue-workspace.zh-CN.md) · [连线避障](docs/workspace-routing.zh-CN.md) · [对齐算法](docs/workspace-align.zh-CN.md)

## Vue 二维组件与实时更新

[打开订单履约链路](http://localhost:5207/live.html)，点“下一批”检查模拟延迟，接入退款分支，或拖动并下载当前工作区。页面使用 Vue 3.5 的 SVG 插槽、Canvas 浏览和 [增量更新](docs/workspace-patch.zh-CN.md)。[查看接入代码](examples/vue/src/live.ts) · [Vue 二维文档](docs/vue-workspace.zh-CN.md)

React 和 Vue 共享四套明暗配色，支持按实例覆盖。万点示例优先用 [Web Worker 计算布局](docs/workspace-worker.zh-CN.md)，不可用时在主线程计算。构建库后运行 `pnpm build:workspace` 可生成两个独立的离线 HTML 文件。

## 万点全景

[打开服务依赖全景](http://localhost:5207/?view=components&panel=scale)。用一张 Canvas 浏览 10,000 个节点和 30,000 条关系，切换分层、径向或网格布局。搜索 `svc-03501` 定位支付网关，点“局部编辑”以 SVG 调整一跳邻域。也可导入自己的图谱。

[组件接入与性能测量](docs/workspace.zh-CN.md#大图总览) · [业务示例](examples/workspace/src/LargeGraph.tsx)

## 业务组件接入

启动开发服务器后打开[支付链路拓扑](http://localhost:5207/?view=components)，试用模拟延迟、依赖查询、编辑授权和环路拦截。点击“接入代码”切换 React、Vue 和工作区历史示例。构建库后运行 `pnpm build:workspace` 可生成离线页面。

- [React 二维画布和工作区历史](docs/workspace.zh-CN.md) · [示例](examples/workspace) · SVG 渲染，无需 WebGL
- [Vue 3 三维画布](docs/vue.zh-CN.md) · [示例](examples/vue) · 无需 React
- [React 三维画布与 hooks](docs/react.zh-CN.md)

## 本地体验

使用 Node 24 和 pnpm 11.25.0，运行 `pnpm install --frozen-lockfile` 和 `pnpm dev`，打开[服务依赖示例](http://localhost:5207/?data=dependency&layers=3&layout=force&lang=zh)。点击“查看支付表影响”，对比变更前后的 5 个与 6 个对象。选择销售看板，沿账单服务追到支付表。示例只沿配置的依赖、读取和映射关系反查，不推断实际故障。

打开[动效演示](http://localhost:5207/?data=dependency&layers=3&layout=force&lang=zh&motion=demo)，入场后会从支付表沿关系扩散一次。选中其他节点可以换起点。底部可重播入场、停止扩散或关闭动效。用 `?motion=off` 静态启动，系统开启“减少动态效果”时始终优先。[动效 API](docs/api.zh-CN.md#动效) 说明如何在自己的组件中控制播放。

全景下按 `/` 搜索名称或 ID，按图层和类型筛选，用方向键和回车定位。收起“交易链路”再打开影响分析，聚合点上会显示 4 个命中。点“只看变化”可定位新增的发票服务。选择具体对象可展开它的依赖路径，逐条核对关系类型和 ID。导出 JSON 后，在相同层数的示例中导入可重放所选路径。WebGL 不可用时演示自动提供可搜索的文本视图。

![销售看板通过账单服务依赖支付表](docs/images/payments-layers.png)

## 画布样式和动画

打开[支付链路工作台](http://localhost:5207/?view=explore&analysis=edit&lang=zh&studio=1)。沿支付服务、账单服务、通知服务、事件表到归档表观察四段连线上的粒子。选中任意连线，可以单独调线宽、线型、颜色和粒子速度。系统启用“减少动态效果”后粒子暂停。

点击一个节点，或按 Shift 多选节点，试试标准、精简、详细三种卡片以及图标、形状与配色。用画布工具栏的主题选择器切换青瓷、深海、紫藤和日落。点击分组标题可选中可见成员，拖动标题能一起移动。使用“创建分组”和“管理分组”加入、移出或解散容器。节点一次只能属于一个画布分组。分组与主题不会改变用于分析的节点、包含关系和连接方向。

工作区沿用 v1 格式。旧版文件可以直接读入。0.11 读取新版文件时会忽略新增样式字段，用旧版重新保存会丢失这些设置。离线编辑页默认加载上述示例，普通编辑入口保持默认配色。

## 图谱编辑

打开[编辑器](http://localhost:5207/?view=explore&analysis=edit&lang=zh)，从支付服务右侧圆点拖到归档表，填写关系类型并应用。切到最短路径，原来的 4 跳变为 1 跳。回到编辑器按 Ctrl+Z 撤销，Ctrl+Shift+Z 重做。也可以用“添加关系”选择起点和终点。按 / 在全图查找节点。

“新建图谱”从第一个节点开始。“保存图谱”下载当前完整的 v2 JSON，包括已导入的属性、分组和多语言名称。简表只保留导入时映射过的字段。重新导入或新建会清空历史。

按住 Shift 点击多张卡片，也可以打开“框选”后拖动空白处。整组移动、改样式和删除都能撤销。Ctrl+A 选择当前画布可见的节点。右键点击节点或连线打开快捷菜单。放大后可以拖动小地图定位。

要保留布局和颜色，请在“工作区”中选择“下载工作区”，通过“打开工作区”读回。工作区文件最多 4 MiB，图数据部分仍限 2 MiB。它保留完整图数据和手动设置的位置与样式，撤销记录、缩放和选择状态仅在当前会话使用。[工作区 API](docs/headless.zh-CN.md#保存和恢复工作区)

“自动保存到本机”默认关闭。开启后浏览器会保存一份完整草稿，包括图谱属性。同一浏览器中的其他用户可能读到，请在共享设备上谨慎开启。刷新后从工作区恢复草稿，按需重新开启自动保存。删除草稿只会移除本机副本。浏览器禁止存储或空间不足时，请下载工作区文件。

局部编辑画布最多显示 18 个节点和 50 条关系。较大图谱可搜索定位并从侧栏选择相连关系。完整文件需满足[导入限制](docs/data.zh-CN.md#本地-json-导入)，简表转换后也要在 2 MiB 内。应用提交失败会保留原图与撤销记录。[使用公开 API 编辑图数据](docs/headless.zh-CN.md#编辑图数据)。

## 图谱分析

运行 `pnpm build:analysis` 可在 `artifacts` 下生成独立的分析页和编辑页，两份 HTML 均可离线打开。也可从开发服务器打开[最短路径](http://localhost:5207/?view=explore&analysis=path&lang=zh)、[影响分析](http://localhost:5207/?view=explore&analysis=impact&lang=zh)或[环路检测](http://localhost:5207/?view=explore&analysis=cycles&lang=zh)。三种查询共用导入的数据，计算范围覆盖未折叠的原图。

- **最短路径**按边数计算。点起点和终点按名称或 ID 搜索，或在图上点选终点。示例从支付服务经过账单服务、通知服务和事件表到达归档表，共 4 跳。
- **影响分析**沿入边反查来源或沿出边查找去向。选中一条结果查看每步经过的关系 ID。可达只表示图中的连接，实际影响要结合业务关系类型判断。
- **环路检测**列出含环的强连通分量，每组给出一条有向闭环作为证据。自环单独成组时也会显示。

画布最多显示 60 个节点、800 条关系。超过时展示所选路径或关系列表。使用“下载图片”保存当前画布 PNG。“导出分析”可生成可打印 HTML、带查询和证据的 JSON 报告，以及可再导入的 v2 证据子图。报告保留 ID 与当前语言的名称，忽略属性和分组。公开算法见 [headless API](docs/headless.zh-CN.md#最短路径与环路)。

## 用自己的数据试一遍

打开[局部探索](http://localhost:5207/?view=explore&lang=zh)，点击“导入 JSON”，粘贴[节点边表或 v2 图](docs/data.zh-CN.md#本地-json-导入)。自定义列名可以先点“字段映射”，预览后再确认导入。按 `/` 可从全图选中心节点。切换入向、出向和跳数，再用关系列表核对方向。文件只在本地处理。下载结果保留 ID 和当前语言的名称，分享前请检查。

在自己的应用里调用 [`extractNeighborhood`](docs/headless.zh-CN.md#局部子图) 即可生成同样的子图，不依赖演示页或 WebGL。

## 直接接入

- [React 服务影响分析](examples/impact/README.md) 支持切换变更节点、查看直接和间接影响、回放路径。先执行 `pnpm build`，再运行 `pnpm --filter dtjoy-graph-example-impact dev`。
- [Node 版本检查](examples/headless/README.md) 可接入 CI。构建后运行 `pnpm --filter dtjoy-graph-example-headless demo`，查看命中数量不变而证据变化的例子。
- [万级图实测](http://localhost:5207/?lang=zh&stress=8333&worker=1&layout=force) 在演示页内按步执行改名、插入和新增映射。使用已安装的 Playwright 浏览器运行 `pnpm bench:10k` 可生成 5 次独立测量的中位数和原始记录。
- [连续更新实测](http://localhost:5207/?lang=zh&stress=8333&worker=1&layout=force&bench=stream) 每帧用 [`updateNodeLabels`](docs/api.zh-CN.md#连续更新名称) 改名，追加 16 张相连的表，再用 [`createNeighborhoodIndex`](docs/headless.zh-CN.md#局部子图) 查询 100 个中心。运行 `pnpm bench:stream` 可核对全部旧坐标和子图结果。
- [万点图动效检查](scripts/check-motion.mjs) 运行 `pnpm check:motion`，核对局部插入过程中旧节点的位置、新增连线的进度与动效中断后的状态。需安装 Playwright Chromium，或设置 `PLAYWRIGHT_CHANNEL=msedge` 使用已安装的 Edge。

## 能做什么

- **分阶段提交与取消。** 给 `setData` 传入 [`{ cooperative: true, view: snapshot }`](docs/api.zh-CN.md#分阶段更新与取消)，让浏览器在构建模型和提交画面前处理其他事件。调用 `cancelLayout()` 可取消待处理的更新并保留旧图。演示页可展开耗时明细，用 `pnpm bench:stream --sync` 可对照同步更新。
- **更新时保留位置。** 改名时复用布局，满足条件的力导图可在相邻位置插入少量新点。用 [`layoutInfo.strategy`](docs/api.zh-CN.md#更新时保持位置) 查看实际策略。
- **按层或分组编排。** 支持网格、同心圆、树、力导和有向层次布局，支持嵌套分组折叠、位置固定与并排展示。
- **追踪影响。** 用 `traceImpact` 计算最短依赖距离，用 `impactPath` 重放一条可核对的路径。
- **层和层对齐。** 按对应块（一对一、一对多、多对一、多对多）上下对齐；布局是确定性的。
- **主角和配角。** 一层铺满画面，其余缩小、变暗。可以换主角、让主角跟着选中走，也可以按分量连续过渡。
- **隐藏层和穿透线。** 隐藏中间一层，被它隔开的两层之间画虚线：指标直接连到它最终落的表上。
- **包含关系。** 节点可以包含子节点（表包含字段）。子节点平时收起，它们的关系上卷到父节点、分量相加；双击展开。
- **路径回放**（插件）。一个问题先在本体上走，再落到表上，一步一步点亮。
- **两版对比**（插件）。用 [kgdiff](https://github.com/iiwish/kgdiff) 算两版之间的语义变化：新增、删除、改名、合并、映射调整，可以回放。
- **映射审计**（插件）。哪些本体关系在外键上走不通、哪些外键在本体里没有对应、哪些节点没有映射：缺口标在图上，也列在面板里。
- **React 组件。** `<StrataCanvas>`、hooks 和面板（层列表、主次滑杆、路径列表、变化面板、审计面板）。
- **语言和主题按实例配。** 英文和简体中文；主题的每个颜色都能改。
- **不带渲染的入口。** 校验、布局、穿透计算不需要 three.js，能在 Node、Worker 里跑。
- **视图状态都用 id。** `strata.view` / `setView()` 可以存成 JSON、放进地址里。

## 安装

本地预览版，尚未发布到 npm。在源码根目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm pack
```

把生成的压缩包复制到应用根目录，执行以下命令。

```sh
npm install ./dtjoy-graph-0.25.0-alpha.0.tgz three
```

React 入口另装 `react react-dom`。只有版本对比入口需要 `@kgdiff/*`。

## 30 秒上手

宿主元素要有尺寸，画布会铺满它。

```ts
import { Strata, type StrataData } from 'dtjoy-graph'

const data: StrataData = {
  version: 2,
  layers: [
    { id: 'onto', name: '本体' },
    { id: 'table', name: '物理表' },
  ],
  nodes: [
    { id: 'onto:company', layer: 'onto', label: '企业' },
    { id: 'onto:person', layer: 'onto', label: '自然人' },
    { id: 'tbl:company', layer: 'table', label: 'company', type: 'table' },
    { id: 'tbl:person', layer: 'table', label: 'person', type: 'table' },
  ],
  relations: [
    { source: 'onto:person', target: 'onto:company', type: '任职' },
    { source: 'tbl:person', target: 'tbl:company', type: 'fk' },
    { source: 'onto:company', target: 'tbl:company', type: '落地' },
    { source: 'onto:person', target: 'tbl:person', type: '落地' },
  ],
}

const strata = new Strata(document.getElementById('graph')!, { hero: 'onto', locale: 'zh-CN' })
const issues = strata.setData(data) // 数据里查出来的问题，没问题是 []
// 不用了：strata.dispose()
```

React（另装 `react`、`react-dom`）：

```tsx
import { LayerList, StrataCanvas } from 'dtjoy-graph/react'
import 'dtjoy-graph/react/styles.css'

export function Graph() {
  return (
    <StrataCanvas data={data} options={{ hero: 'onto', locale: 'zh-CN' }} style={{ height: 600 }}>
      <aside className="kgs-panel" style={{ position: 'absolute', left: 16, top: 16, width: 200, padding: 8 }}>
        <LayerList />
      </aside>
    </StrataCanvas>
  )
}
```

## 无渲染的影响分析

```ts
import { createImpactReport, impactPath, readImpactReport } from 'dtjoy-graph/headless'

const report = createImpactReport(data, {
  root: 'tbl:company',
  types: ['落地', '任职'],
  direction: 'incoming',
}, 'example-v1', 'onto:person')
const json = JSON.stringify(report)
const restored = readImpactReport(JSON.parse(json), data, 'example-v1')
console.log(impactPath(restored.result, 'onto:person'))
// ['tbl:company', 'onto:company', 'onto:person']
```

沿用上方的 `data`。从企业表反查，先找到企业，再找到任职于企业的自然人。导入时会按数据修订号重新计算并核对结果。报告包含节点和关系 ID，分享前请确认这些标识可以公开。

多版本分析可用 `compareImpact` 比较完整证据路径，用 `groupImpact` 汇总各组命中，再由 [`impactBadgesPlugin`](docs/api.zh-CN.md#在折叠节点上显示命中数) 标记图中的折叠节点。

## 按需加能力

**路径回放**（`dtjoy-graph/path`，不用多装）：

```ts
import { pathPlugin } from 'dtjoy-graph/path'

const path = strata.use(pathPlugin())
path.play(['onto:person', 'onto:company', 'tbl:company'])
path.on('step', ({ ids, reached }) => console.log(`${reached}/${ids.length}`))
```

**两版对比**（`dtjoy-graph/diff`，另装 `@kgdiff/core @kgdiff/scene @kgdiff/compute`；会多出三个 WebAssembly 文件，共约 1.9 MB）：

```ts
import { diffPlugin } from 'dtjoy-graph/diff'

const diff = strata.use(diffPlugin())
const result = await diff.show(before, after) // 被后来的请求顶掉时是 null
diff.play(true)
diff.exit()
```

Vite 8、webpack 5、Next.js 16 不用配置。Vite 6（开发服务器）、Rollup、esbuild、Parcel 2 各要几行配置，见[打包工具](docs/getting-started.zh-CN.md#打包工具)。

**映射审计**（`dtjoy-graph/audit`，不用多装）：哪些本体关系在外键上走不通、哪些外键没有对应、哪些节点没有映射，画在图上。

```ts
import { auditPlugin } from 'dtjoy-graph/audit'

const audit = strata.use(auditPlugin())
const result = audit.show() // 也可以只要 JSON：dtjoy-graph/headless 的 auditMappings
audit.select({ kind: 'relation', id: result!.relations[0].id })
```

**不带渲染**（`dtjoy-graph/headless`，运行时不需要 three.js）：

```ts
import { validate, resolve, layoutStrata } from 'dtjoy-graph/headless'

const issues = validate(data)
const layout = layoutStrata(resolve(data).resolved) // 位置、对应块、映射线的分类
```

## 数据契约速览

四个扁平的列表：`layers`（从上到下）、`nodes`、`relations`，以及可选的 `groupings`。

- 关系只有一种：两端在同一层就是层内的关系，在不同层就是映射。
- `parent` 表示“包含于”（字段在表里）。收起的子节点上的关系上卷到父节点，分量相加。
- 映射上的 `weight` 和 `primary` 决定哪条映射拿来对齐。
- `type` 说节点是什么；画成什么形状由 `nodeStyles` 选项定。
- `setData` 和 `validate` 不抛异常，返回带固定 code 的问题（`duplicate-node`、`dangling-relation`……）。

完整说明：[docs/data.zh-CN.md](docs/data.zh-CN.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [上手](docs/getting-started.zh-CN.md) | 安装、最小页面、容器尺寸、销毁、常见问题 |
| [数据契约](docs/data.zh-CN.md) | 层、节点、关系、分组、包含、全部校验问题码 |
| [API](docs/api.zh-CN.md) | `Strata` 的成员、选项、视图状态、事件、镜头 |
| [插件](docs/plugins.zh-CN.md) | 路径回放、两版对比、映射审计、自己写插件 |
| [React](docs/react.zh-CN.md) | `<StrataCanvas>`、hooks、面板、CSS 变量、SSR |
| [主题和语言](docs/theming-and-i18n.zh-CN.md) | `locale`、`setLocale`、登记一种语言、`setTheme`、主题的每一项 |
| [不带渲染](docs/headless.zh-CN.md) | 不渲染时的校验、布局、映射审计、穿透计算 |
| [设计](docs/design.zh-CN.md) | 对齐、构图、视觉背后的规则 |
| [组件规格（目标草案）](docs/component-spec.zh-CN.md) | 整体能力边界、统一布局模型、失效规则和分阶段路线 |
| [示例](examples) | 能直接跑的原生、React、两版对比、自定义插件示例 |

## 入口

| 引入 | 里面有什么 | 需要 |
|---|---|---|
| `dtjoy-graph` | `Strata`、插件契约、`headless` 的全部 | `three` |
| `dtjoy-graph/path` | `pathPlugin()` | `three` |
| `dtjoy-graph/diff` | `diffPlugin()`、kgdiff 适配 | `three`、`@kgdiff/*` |
| `dtjoy-graph/audit` | `auditPlugin()` | `three` |
| `dtjoy-graph/headless` | 校验、整理、布局、映射审计、多层比例、穿透、类型 | — |
| `dtjoy-graph/internals` | 给接管模式的插件用的模型、样式、渲染器类型（**不受 semver 保护**） | `three` |
| `dtjoy-graph/react` | `<StrataCanvas>`、hooks、面板 | `three`、`react` |
| `dtjoy-graph/vue/workspace` | Vue 3 二维总览和可编辑画布，另引入 `dtjoy-graph/vue/workspace.css` | `vue` |
| `dtjoy-graph/workspace-worker` | 二维布局专用模块 Worker 入口 | 无 |
| `dtjoy-graph/vue` | Vue 3 三维画布、事件和插槽 | `three`、`vue` |
| `dtjoy-graph/react/workspace` | Canvas 总览 `<WorkspaceOverview>` 和 SVG 编辑 `<WorkspaceCanvas>` | `react` |
| `dtjoy-graph/react/workspace.css` | 二维画布必需样式 | — |
| `dtjoy-graph/react/path` | `<PathList>` | `three`、`react` |
| `dtjoy-graph/react/diff` | `<DiffPanel>` | `three`、`react`、`@kgdiff/*` |
| `dtjoy-graph/react/audit` | `<AuditPanel>` | `three`、`react` |
| `dtjoy-graph/react/styles.css` | 可选的面板样式 | — |

## 兼容性与贡献

三维渲染需要 WebGL。创建失败时可使用 React 或 Vue 的 fallback、纯计算结果列表或 SVG 工作区。见 [贡献指南](CONTRIBUTING.md) 和 [变更记录](CHANGELOG.md)。

## 来源和许可

本项目基于 [iiwish/kgstrata](https://github.com/iiwish/kgstrata) · [MIT](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
