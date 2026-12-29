# React 二维画布与工作区历史

在编辑模式下给局部画布传入 `onConnect`，即可从节点右侧圆点拖出连线。通过 `connectionRules` 定义校验，`onConnectRejected` 接收拒绝原因。配置 `ports.inputs` 和 `ports.outputs` 后，将回调的第三个参数展开到新关系中即可保存端口名称。使用 `view.nodeStyles` 可绑定[业务卡片](./guide/business-cards.md)的状态与指标。详见[连线规则](./guide/connections.md)和[多端口与改接](./guide/ports.md)。

[English](workspace.md) · [可运行示例](../examples/workspace/README.md) · [工作区文件格式](headless.zh-CN.md#保存和恢复工作区)

用 React 18 或 19 嵌入局部二维关系图。SVG 画布支持服务端渲染，无需 WebGL，入口没有引入 Three.js、Vue 或差异插件。包级仍声明 Three.js 为 peer。三维项目请使用 [React](react.zh-CN.md) 或 [Vue 3](vue.zh-CN.md) 入口。

依赖与样式入口见[安装组件](./guide/installation.md)。

## 实例主题与动态图

React 与 [Vue](vue-workspace.zh-CN.md) 的二维入口都导出 `workspaceTokens(theme, light, overrides)`。主题名可选 default、ocean、sunset、orchid。第二个参数为 true 时使用浅色。第三个参数可覆盖部分颜色或 layerColors。把返回对象传给画布的 tokens，并让 light 与所选模式一致。颜色从可信任的宿主配置读取。Canvas 2D 建议使用十六进制等浏览器可解析的颜色。切换颜色不会重置缩放。工作区文件只记录标准主题名，自定义颜色和明暗模式由宿主管理。

- [后台布局](workspace-worker.zh-CN.md)返回可传给 positions 的坐标表。布局运行器与组件分开创建，直接传 layout 时组件会同步计算。
- [增量更新](workspace-patch.zh-CN.md)按修订号提交一批编辑，仅更新属性时复用未变化的记录。结构变更需要重新验证整图。运行 `pnpm bench:patch` 可复测两种开销。

## 大图总览

[万点示例](http://localhost:5207/?view=components&panel=scale)使用同一包中的 `WorkspaceOverview` 浏览整图，`WorkspaceCanvas` 负责精细编辑。总览在浏览器中使用 Canvas 2D。服务端输出宿主与控件，客户端挂载后绘制。无 Canvas 2D 时显示节点数和前六个节点的按钮，宿主仍可用 `searchNodes` 搜索全图。


```tsx
import { useState } from 'react'
import { WorkspaceOverview } from 'dtjoy-graph/react/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Network({ data }: { data: StrataData }) {
  const [id, select] = useState<string>()
  const [focus, setFocus] = useState<{ id: string, seq: number }>()
  return <>
    <button disabled={id === undefined} onClick={() => {
      if (id !== undefined) setFocus(f => ({ id, seq: (f?.seq ?? 0) + 1 }))
    }}>Focus</button>
    <WorkspaceOverview data={data} style={{ height: 560 }}
      layout={{ mode: 'layered', direction: 'LR' }}
      selectedId={id} onSelect={select}
      focusId={focus?.id} focusKey={focus?.seq}
      onMetrics={({ drawMs, visibleNodes }) => console.log(drawMs, visibleNodes)} />
  </>
}
```

| 参数 | 说明 |
|---|---|
| `data` | 有效的 v2 图。外部数据先用 `validate` 或工作区解码校验。保持输入不可变，修改后替换引用。 |
| `positions`、`layout` | 已知坐标优先，缺失坐标由布局函数计算。全部点有有效坐标时跳过自动布局。 |
| `selectedId`、`onSelect(id)` | 选中并高亮邻边。省略选中参数时内部管理选择。用 `focusId` 居中并放大，递增 `focusKey` 可重复定位同一节点。 |
| `showEdges`、`showLabels` | 默认开启。缩小后仅标注选中点，放大后显示更多名称和箭头。 |
| `layerColors`、`light`、`locale` | 按图层顺序循环使用颜色。总览默认浅色、英文，支持 `zh-CN`。 |
| `onMetrics` | 返回 `visibleNodes`、`drawnEdges`、`zoom`（每个布局单位对应的 CSS 像素）、`layoutMs` 和 `drawMs`。场景重建时更新布局与索引准备耗时。平移和聚焦时复用该值。绘制耗时只覆盖 CPU 发出当前帧绘图指令的时间，不代表 FPS、GPU 完成时间或页面加载速度。 |

拖动平移，滚轮或双指缩放。聚焦画布后方向键平移，+ 和 - 缩放，Home 或 0 适应全图，Enter 选择最靠近视口中心的节点。用 `createNeighborhoodIndex(data).query({ root, direction:'both', maxHops:1, maxNodes:12 })` 提取邻域。密集子图还要单独限制边数，向用户说明截取范围。

### 自动布局与业务样式

- `layoutWorkspace(data, options)` 从主入口或 `dtjoy-graph/headless` 导入，返回按原节点顺序排列的新坐标 Map。默认分层向右。`mode` 可选 `layered`、`radial`、`grid`、`tree` 和 `force`，方向可选 `LR`、`TB`、`RL`、`BT`。通过 `root` 指定树根、放射中心或力导向锚点。传入 `previous` 可[只排布新增节点](guide/layout.md)。节点中心间距 `gapX` 和 `gapY` 默认 232、120，最小 166、86。
- 分层布局合并强连通分量再排序，径向按无向跳数扩展，网格适合快速浏览。布局运行在调用线程。可在宿主 Worker 中预计算坐标后传入。极长单向链会生成很宽的布局。SVG 编辑器对绝对值超过 100,000 的手工坐标改用默认格子。
- SVG 组件可传 `layout` 设置自动位置，不传时保持原布局。已有位置优先。通过 `tokens` 设置 background、grid、card、border、text、muted、accent、active、edge 和 layerColors。只传入可信的 CSS 颜色。
- `renderBadge` 在节点右上角绘制 SVG 角标，参数与 `renderNode` 相同，可叠加在默认或自定义卡片上。`renderEdgeLabel` 的原点是连线标签中心，参数为 relation、id、label、width、height、selected、near、small、style。返回 null 隐藏标注。宿主回调不随工作区文件保存。
- [`extensions`](./guide/node-actions.md#按类型扩展节点与连线) 按类型设置节点内容、连线样式、路径装饰和点选行为。类型专用的 `label` 优先于 `renderEdgeLabel`。

### 性能复测

在仓库根目录依次运行 `pnpm build`、`pnpm build:workspace` 和 `pnpm bench:overview --browser chromium --runs 5`。需安装对应 Playwright 浏览器，已有 Edge 时可将环境变量 `PLAYWRIGHT_CHANNEL` 设为 msedge。也可选 firefox 或 webkit。记录保存在 artifacts。每轮在新页面用固定模拟图分别验证六种布局的实际节点和连线计数，再聚焦到邻域。业务分区使用预设坐标，其他五种布局由 Worker 计算。workerWallMs 包含主线程校验、索引构建、启动、计算和通信，sceneMs 记录主线程收到坐标后的场景准备。不同图结构与设备表现会有差异。

## 最小接入

```tsx
import { useState } from 'react'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import type { StrataData } from 'dtjoy-graph/headless'

export function Topology({ data }: { data: StrataData }) {
  const [ids, select] = useState<string[]>([])
  return <WorkspaceCanvas
    data={data} locale="zh-CN" light style={{ height: 480 }}
    selectedIds={ids} onSelect={select}
    renderNode={({ name, width, selected }) => (
      <text textAnchor="middle" y={4} fontSize={width < 120 ? 11 : 13}
        fill={selected ? '#006752' : '#183955'}>
        {Array.from(name).slice(0, 6).join('')}
      </text>
    )}
  />
}
```

外层提供确定高度，默认最小高度 320px。若要放在较矮的面板，同时设置 `height` 和 `minHeight`。导入一次独立 CSS。页面并存多套 SSR React 根时，请为每个根设置不同的 `identifierPrefix`，服务端和客户端保持一致。

如果直接用 Node 运行 SSR，且没有处理 CSS 的打包器，请将上例中的 `import 'dtjoy-graph/react/workspace.css'` 移到浏览器入口。服务端仅引入组件和类型。纯 Node 直接加载 CSS 会抛出 `ERR_UNKNOWN_FILE_EXTENSION`。

| 属性 | 行为 |
| --- | --- |
| `data` | 有效的 v2 图。空图和超过 60 点或 200 边的输入显示提示。超过 18 点或 50 边使用网格布局。大图先使用 `extractNeighborhood` 并限制规模。 |
| `view` | 可选 `WorkspaceView`。传入后由宿主管理位置，更新时替换对象和变化的 Map。省略时组件在内存中保存拖动结果。 |
| `readOnly` | 默认开启。可选择、缩放和平移。开启编辑后可以拖动节点、整体移动分组和重置布局。 |
| `selectedIds`、`edgeId` | 任一传入即为受控选择。边优先。配合 `onSelect(ids)`、`onEdge(id)`，切换时由宿主清理另一项。 |
| `lockedIds` | 传入要锁定位置的节点 ID 列表，优先于 `view.lockedIds`。仍可点选、连线或作为对齐基准。 |
| `collapsedIds`、`onCollapsedChange(ids)` | 按 `parent` [收起与展开后代](guide/folding.md)。父节点显示后代总数，宿主收到新列表后更新状态。 |
| `onPositions(updates)` | 移动后收到全部输入节点的坐标。自动布局保留锁定和隐藏的坐标，无需保留时返回 null，可见节点全部锁定时只适应视图。更新时保留图外坐标。 |
| `onConnect(from, to, ports?)` | 允许编辑且提供回调后才显示端口。宿主校验关系并替换数据。 |
| `onMenu(x, y, hit)` | 右键或长按回调，坐标相对于视口。宿主菜单需自行处理权限。 |
| `renderNode` | 返回 SVG 内容，原点为卡片中心，不接收指针事件。参数包括 node、name、layerName、width、height、small、selected、style、color、readOnly、locked 和 collapsed。 |
| `renderNodeActions` | 在单选节点旁渲染 [HTML 操作栏](./guide/node-actions.md)，参数同上。按 Alt+Enter 聚焦控件，按 Esc 返回节点。 |
| `light`、`locale` | 默认深色、英文。支持 `zh-CN` 和 `en`。主题、动画和分组配置见工作区格式，系统减少动态设置优先。 |

## 拓扑编辑

局部画布最多显示 60 个节点和 200 条关系。按住 Shift 点选多张卡片，两张起可对齐，三张起可等距分布。聚焦画布后方向键微移 1 个画布单位，按住 Shift 移动 10 个单位。

~~~tsx
import { useRef } from 'react'
import { WorkspaceCanvas, type WorkspaceCanvasHandle } from 'dtjoy-graph/react/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Topology({ data }: { data: StrataData }) {
  const tools = useRef<WorkspaceCanvasHandle>(null)
  return <>
    <button onClick={() => tools.current?.align('middle')}>Align</button>
    <button onClick={() => tools.current?.align('distributeX')}>Distribute</button>
    <button onClick={() => tools.current?.resolveOverlaps()}>整理重叠节点</button>
    <button onClick={() => tools.current?.fit()}>Fit</button>
    <WorkspaceCanvas data={data} handleRef={tools} style={{ height: 520 }}
      readOnly={false} routing="orthogonal" snap snapThreshold={6} />
  </>
}
~~~

- 连线依次读取 `routing` 属性、`view.routing` 和缺省值 `curve`。使用 `orthogonal` 会尽量绕开其他卡片。`smart` 还支持命名端口绕行和圆角路径，可通过 `handleRef` 调用 `getRoutingReport()` 查看受阻路线。重叠或封闭导致无路可走时，回退折线有 `data-blocked="true"` 标记。连线之间仍可能交叉，标签也可能重叠。详见[正交与智能避障](workspace-routing.zh-CN.md)。
- 智能吸附默认关闭。开启后按屏幕像素计算，默认阈值为 6，拖动时按住 Alt 可暂时关闭。参考线不写入工作区。详见[对齐与分布](workspace-align.zh-CN.md)。
- `handleRef.current?.focusNode(id, { duration: 360 })` 将可见节点移到画布中心，时长单位为毫秒。省略时长或启用减少动态效果时立即居中。找不到可见节点时返回 `false`。
- `handleRef` 暴露 `align(command, anchorId?: string)`、`nudge(dx, dy)`、`resolveOverlaps(options?)`、`getPositions()` 和 `fit()`。前两项无法移动时返回 `false`。受控视图要把 `onPositions` 回传的可见坐标合并到新的 Map，重置时只删除可见条目。
- 对齐默认以选区为基准。调用 `tools.current?.align('top', 'pay')` 可保持 `pay` 原位，按各卡片的实际高度对齐顶边。若指定的基准节点不可见或未选中，对齐返回 `false`。等距分布忽略 `anchorId`，始终保持首尾卡片的位置。
- 若要保存连线选择，写入 `view.routing`。旧文件缺省时仍使用曲线。旧版程序重新保存可能丢弃新字段。

### 整理重叠节点

上例的「整理重叠节点」处理全部可见卡片。用 `tools.current?.resolveOverlaps({ ids: selectedIds, preview: true })` 预览当前选区，传 `ids: []` 只统计重叠。画布已有的位置锁和本次传入的 `lockedIds` 同时生效。`gap` 默认是 12 个画布单位。

预览和只读模式只返回[整理方案](headless.zh-CN.md#整理重叠节点)。确认后去掉 `preview` 再调用，有位移时通过 `onPositions` 一次回传全部可见坐标。若任一目标坐标超出 ±100000，React 画布会在提交前抛出 `RangeError`。

### 节点模板与选区复制

~~~ts
import { copyWorkspaceSelection, createGraphEditor, workspaceNodeTemplates } from 'dtjoy-graph/headless'

const templates = workspaceNodeTemplates('zh-CN')
const editor = createGraphEditor(data)
const plan = copyWorkspaceSelection(data, view, selectedIds)
const next = { data: editor.apply(plan.edits), view: plan.view }
~~~

模板提供可修改的类型、名称、样式和属性。宿主为它分配唯一 ID 并指定已有图层。复制前可把 `getPositions()` 拿到的自动布局坐标合并进视图。副本保留内部关系和完整分组，脱离未选中的父节点。整批编辑成功后再一起提交图与视图，便于一步撤销。节点库面板和全局快捷键由[示例编辑器](../demo/src/EditSpace.tsx)接入。

## 撤销、保存和冲突

```ts
import {
  createGraphWorkspace, createWorkspaceHistory, WorkspaceHistoryError,
  type GraphWorkspace, type StrataData,
} from 'dtjoy-graph/headless'

export function session(data: StrataData, mayEdit: () => boolean) {
  const h = createWorkspaceHistory(createGraphWorkspace(data), {
    historyLimit: 10, canChange: () => mayEdit(),
  })
  async function save(write: (file: GraphWorkspace) => Promise<void>) {
    const rev = h.revision
    await write(h.snapshot())
    try {
      h.markSaved(rev)
      return true
    } catch (e) {
      if (e instanceof WorkspaceHistoryError && e.code === 'stale') return false
      throw e
    }
  }
  return { h, save }
}
```

调用 `h.snapshot()` 获取独立副本，修改后用 `h.commit(next, revision)` 提交。提交前记录编辑所依据的修订号。提交、`h.undo(revision)` 和 `h.redo(revision)` 返回新修订号，内容相同或无历史时返回原号。每次实际变化都会调用同步策略，只有明确返回 true 才放行。策略未传时默认允许。

- `h.dirty` 比较当前和已保存工作区的序列化内容，数组或属性顺序不同也可能算修改。下载不等同于确认持久化。
- `WorkspaceHistoryError.code` 区分过期修订 `stale`、策略拒绝 `denied` 和重入 `busy`。无效工作区会抛出 TypeError。失败不修改历史。
- 默认保留 20 次完整快照，设置 0 可关闭撤销。历史保存在内存中，每次提交都校验并序列化完整工作区。高频遥测放在业务层，仅在编辑结束时提交。

## 上线前检查

1. 示例数据为模拟值。使用真实规模的子图在目标浏览器测试拖动、键盘选择、触控和减少动态效果。只向客户端发送用户有权读取的数据。
2. 只读和历史策略限制当前页面的操作。服务端仍须验证身份、租户、写权限、数据和版本。修订号仅在一个历史实例中有效。跨标签或多人保存使用服务端版本条件，并串行提交或显式解决冲突。
3. `save` 返回 false 时，较早写入可能已在服务端生效。先核对服务端版本与本地修改，不自动覆盖。按需替换组件的 key 和历史实例来切换不同文档。
4. 自定义节点是宿主代码，无法随 JSON 传输。工作区快照包含完整属性，导出前按业务规则检查敏感数据。还需保留包内的 LICENSE 和第三方说明。
