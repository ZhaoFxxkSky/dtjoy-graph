# Strata 三维引擎 API

[全部 API](./reference/index.md) · [三维组件](./components/strata.md) · [图数据格式](./data.zh-CN.md) · [插件开发](./plugins.zh-CN.md) · [English](api.md)

`Strata` 负责三维场景、图层和镜头。下面列出构造参数、实例方法、视图状态和事件。要在 Vue 或 React 中使用二维组件，请查看[局部画布](./components/canvas.md)或[全图总览](./components/overview.md)。

```ts
import { Strata, StrataError, type StrataOptions, type StrataView } from 'dtjoy-graph'
```

## `new Strata(host, options?)`

```ts
constructor(host: HTMLElement, options?: StrataOptions)
```

在 `host` 里建 WebGL 画布，启动动画循环。`setData` 之前什么都不画。

拿不到 WebGL 上下文时抛 `StrataError`，`code: 'webgl-unavailable'`。这时页面上什么都没挂，原来的错误在 `cause` 上。

`options` 只读一次。`locale`、`messages`、`theme`、`labels`、`colorBy` 有 setter（`setLocale`、`setTheme`、`setLabels`、`setColorBy`）。没有 setter 的选项（`nodeStyles`、`anchor`、`layoutMode`、`layout`、`layoutWorker`、`secondaryScale`）要改，就销毁实例重建一个。

## `StrataOptions`

| 选项 | 类型 | 缺省 | 含义 |
|---|---|---|---|
| `motion` | `boolean` | `true` | 是否允许播放动效。系统的“减少动态效果”设置优先，运行中更改系统设置也会生效。 |
| `hero` | `string` | 基准层 | 哪一层当主角（层的 id）：原大、原亮；其余缩小、变暗。给了 `heroMix` 就不看它。不写就是基准层（`anchor`，它也没写就是映射最多的那层）。 |
| `heroMix` | `Record<string, number>` | — | 每层当主角的分量 0..1（层的 id → 分量）。1 原大，0 是配角，没写到的层按 0 算。分量最大的那层是主角。 |
| `follow` | `boolean` | `false` | 主角跟着你在问的东西走：选中哪层的节点，哪层当主角；插件也可以让它跟（路径走到哪层、选中哪处变化）。创建后用 `setFollow` 换。 |
| `secondaryScale` | `number` | `0.56` | 紧挨主角的那层相对主角的大小，夹在 0.2..1。更远的层每远一层再乘 0.72，不小于 0.24。 |
| `anchor` | `string` | 映射最多的那层 | 布局的基准层（层的 id）：它自己按力导摆，别的层向它对齐。和 [headless.zh-CN.md](headless.zh-CN.md) 里的 `LayoutOptions.anchor`、`StrataLayout.anchor` 是同一个东西。 |
| `layoutMode` | `'force' \| 'grid' \| 'concentric' \| 'tree' \| 'hierarchy'` | `'force'` | 整张图的摆法。`'force'` 分层叠放：基准层在分组扇区里力导，别的层按映射向它对齐。其余四种是平面布局——**所有层**的节点铺进同一平面，只画一张共用的盘：`'grid'` 按组和度排行×列，`'concentric'` 从度最大的节点起一圈圈向外，`'tree'` 按全部关系（层内的和映射）画径向树。平面布局里映射是普通的面内边，不分主次、没有层距。和 [headless.zh-CN.md](headless.zh-CN.md) 里的 `LayoutOptions.mode` 是同一个东西。注入了 `layout` 就不看它。 |
| `layoutSpec` | `LayoutSpec` | — | 显式布局请求，分别指定 `scope`（全图 / 每层 / 每组）、`algorithm`、`arrangement`（叠放 / 共享平面 / 并排）和 `alignment`（是否按映射对齐）。除四种旧预设外，当前支持每层独立执行算法后以 `stack` 或 `side-by-side` 编排、`alignment: 'none'`。并排时各层使用真实内容宽度和 `LayerFrame.offset` 进行场景偏移，节点、盘面、关系、拾取与相机共用同一变换；默认聚焦主角层，切换布局或主角层时使用连续偏移与镜头过渡，“总览”仍可查看整排。优先级：注入 `layout` > `layoutSpec` > `layoutMode`。`scope: 'groups'` 时各组独立计算，再通过 `arrangement` 并排、纵向叠放或矩阵组合，分组边界和偏移写入 `groupFrames`；可用 `grouping` 指定分组维度。`GroupSpec.parent` 支持多级父子容器，跨组排序会参考连接强度和重心。创建后可用 `setLayoutSpec(spec)` 切换；旧 `setLayoutMode()` 会清除它并换回旧预设。树算法可用 `tree.orientation` 选择 `radial`（径向同心树）、`left-right`（LR）、`right-left`（RL）、`top-bottom`（TB）或 `bottom-top`（BT）；`hierarchy` 是有向层次布局，使用 `hierarchy.orientation` 选择 LR、RL、TB、BT，并记录循环中反向的关系 id。 |
| `layout` | `LayoutProvider` | — | 注入算好的布局，见[注入布局](#注入布局)。 |
| `layoutWorker` | `boolean \| number` | `false` | 打开后大图的布局放到 Web Worker 里算。`true`：顶层节点（各层加起来）300 个起；数字：自己定门槛（`0` 表示所有完整布局都尝试用 Worker）；`false`：总在主线程，和 0.3 一样。使用 Worker 计算完整布局时，`setData` 在图画上之前就返回。见[大图：在 Web Worker 里布局](#大图在-web-worker-里布局)。 |
| `hidden` | `string[]` | `[]` | 一开始就隐藏的层。 |
| `pins` | `Record<string, { x: number; z: number }>` | — | 固定节点的层内局部坐标。拖拽节点会自动保存为固定位置；也可用 `pinNode(id, position?)` 固定、`unpinNode(id)` 放开、`setPins()` 批量恢复。布局切换、Worker、展开和 `view` 保存都保留固定位置。 |
| `relationVisibility` | `'all' \| 'adjacent' \| 'selected'` | `'all'` | 静止时关系的强调方式：全部、主角层及相邻关系、当前节点相关关系。运行时可用 `setRelationVisibility()` 切换，不重算布局。 |
| `expanded` | `string[]` | `[]` | 一开始就展开的节点（子节点画出来）。 |
| `colorBy` | `Record<string, string>` | 每层自己的维度 | 让一层按另一个维度着色（层的 id → 维度的 id），位置不动。之后用 `setColorBy` 换。见[按另一个维度着色](#按另一个维度着色)。 |
| `childLimit` | `number` | `40` | 一个展开的节点最多画几个子节点。带关系的子节点都画；不带的按数据顺序补到上限，其余的仍收着（父节点的名字后面跟着 `+N`）。`Infinity` 全画。见 [data.zh-CN.md](data.zh-CN.md#包含和上卷)。 |
| `labels` | `LabelOptions` | 处处 `auto` | 哪些名字出：一个缺省的模式，按层、按节点类型、按节点的覆盖，一屏的上限，和名字最宽多少。之后用 `setLabels` 换。见[名字](#名字)。 |
| `nodeStyles` | `Record<string, NodeStyle>` | 内置的几种 | 节点的 `type` → `{ shape?, mono?, childNoun? }`，盖在 `DEFAULT_NODE_STYLES` 上。见 [data.zh-CN.md](data.zh-CN.md#节点nodespec)。 |
| `locale` | `Locale`（`string`） | `'en'` | 问题描述、报错、面板和插件文字的语言。内置 `'en'`、`'zh-CN'`，别的先 `registerLocale`。code 不变。之后用 `setLocale` 换。 |
| `messages` | `Partial<Record<MessageKey, string>>` | — | 按实例覆盖个别文案，不管现在是什么语言。见 [theming-and-i18n.zh-CN.md](theming-and-i18n.zh-CN.md)。 |
| `theme` | `DeepPartial<Theme>` | `DARK` | 盖在夜景主题上的覆盖项，只对这个实例。之后用 `setTheme` 换。见 [theming-and-i18n.zh-CN.md](theming-and-i18n.zh-CN.md)。 |

“主角”只在至少两层时才有。只有一层时没有主角，`setHero`、`setHeroMix` 不起作用（照样返回现在的 `HeroInfo`，`id` 是 `null`）。

### 名字

```ts
type LabelMode = 'auto' | 'always' | 'hover'
interface LabelOptions {
  mode?: LabelMode                    // 缺省 'auto'
  layers?: Record<string, LabelMode>  // 层的 id → 模式
  types?: Record<string, LabelMode>   // 节点的 type → 模式
  nodes?: Record<string, LabelMode>   // 节点的 id → 模式
  max?: number                        // 一屏最多几个名字，缺省 160
  maxWidth?: number                   // 名字最宽多少 CSS 像素，更长的截断加「…」；缺省 160，0 = 不截
}
```

各个模式平时出哪些名字（指着一个节点时，它和邻居的名字总是出）：

| 模式 | 主角层 | 配角层 |
|---|---|---|
| `auto` | 每层按重要度排前 40 到 60 个的名字（这层的六成，至少 40 个，至多 60 个左右）；不超过 40 个节点的层名字全出。只有一层时聚焦它，它的名字全出。 | 排前 8 个的和枢纽留着，淡一点，其余的淡出。离主角两层以上：都不出。 |
| `always` | 总是出。 | 总是出，淡一点。 |
| `hover` | 只在指着它或它的邻居时出（聚焦的层也一样）。 | 同左。 |

越具体的越优先：`nodes`，再 `types`，再 `layers`，最后 `mode`。不认得的值当没写。重要度是 `NodeSpec.importance`，没写就按同层里的连接数排名（展开出来的子节点在兄弟之间排）。屏幕上会压住的名字仍然互相避让，重要的先占位（`always` 的最先），最多画 `max` 个。展开出来的子节点（字段）按同样的规则；`auto` 下父节点展开着名字就出。自己画名字的插件模式（看变化、审计）照它们自己的规则。

长名字截到 `maxWidth` 个 CSS 像素（按镜头对准的距离量，近处的字跟着整块标签一起放大），末尾加省略号：不然一个 `ods_external_data_procurement_contract_detail` 这样的长表名就能横跨半个屏幕，把周围的名字都挤掉。截的位置按读者眼里的「字」算，中日韩文字、带变音符号的字母、emoji 都不会从中间切开。指着或选中的节点、它点亮的邻居、回放的路径上的节点出全名；审计回答里的节点、看变化时指着和选中的节点也是。避让按实际画出来的宽度算。`maxWidth: 0`（或 `Infinity`）不截。

```ts
new Strata(host, {
  labels: {
    layers: { catalog: 'always' },     // 小小的目录层：名字全出，当配角时也出
    types: { field: 'hover' },         // 字段名只在悬停时出
    nodes: { 'onto:company': 'always' },
  },
})
strata.setLabels({ mode: 'always', max: 300 })
strata.setLabels({ maxWidth: 240 })     // 名字可以长一些
```

### 按另一个维度着色

一层的维度（`LayerSpec.grouping`）管两件事：给节点上色，在基准层上还把盘面分成扇区、布局按扇区摆。想从「按领域着色」换成「按状态着色」，改数据就得整个重新布局，读者刚记住的那张图就没了。`colorBy` 只换颜色：

```ts
new Strata(host, { colorBy: { table: 'system' } })   // 表按系统着色，摆放仍按领域
strata.setColorBy({ table: 'status' })                // 换颜色，什么都不动
strata.setColorBy({})                                 // 回到每层自己的维度
strata.colorBy                                        // { onto: 'domain', table: 'status' }
```

- **什么都不动。** 位置、疆域、选中、隐藏的层、展开的节点、镜头都照旧，不重新布局。
- **跟着着色维度走的：** 节点的颜色、线两端的颜色、光晕、盘面的点阵和底色、组的强调（`highlightGroup`、指着一个节点时），悬停、选中事件里的 `NodeInfo.group` / `groupName`，路径插件的颜色。展开出来的子节点在这个维度里自己没有组时，按卡片的规则（和不用 `colorBy` 时一样）：映射出去的取它映射到的节点现在画的颜色，外键取父节点现在的颜色，其余没有组（灰）；别的在这个维度里没有组的节点用中性色。强调着的组（`highlightGroup`）不再是哪一层着色的组时，强调清掉。
- **疆域留在布局给的地方。** 基准层盘面上写的组名标的是布局那个维度的扇区。基准层按别的维度着色时它们退成灰色：组名说的是「在哪」，颜色说的是「是什么」。节点下面的底色跟着色维度走，看得出每种颜色在扇区里聚在哪儿。
- 没列出的层、不认得的层或维度，按这层自己的维度。这张表 `setData` 之后还在。`strata.colorBy` 列出每个有维度的层、它的颜色来自哪个维度；`StrataView` 和 `colorBy` 事件里也有它，图例可以跟着它变。
- 组的颜色和 `colorBy` 无关：数据载入时每个维度的每个组都定好了颜色（自己的 `color`，没有就按数据里的顺序从色板取下一个）。
- 插件的模式用自己的颜色（看变化、审计把大部分图退成灰）；审计画的是布局那个维度的颜色。

## 属性

| 成员 | 类型 | 含义 |
|---|---|---|
| `locale` | `Locale`（getter） | 这个实例现在的语言。 |
| `messages` | `Partial<Record<MessageKey, string>>`（getter） | 按实例覆盖的文案。 |
| `theme` | `Theme`（getter） | 合并后的主题（`createTheme(options.theme)`，或者最后一次 `setTheme` 的）。 |
| `labels` | `LabelOptions`（getter） | 名字的规则（`options.labels`，或者最后一次 `setLabels` 的）。给的是拷贝。 |
| `colorBy` | `Record<string, string>`（getter） | 每层按哪个维度着色（层的 id → 维度的 id），有维度的层都列出来；`setData` 之前是空的。每次给一个新对象。 |
| `reducedMotion` | `boolean`（只读） | 应用关闭动效或系统开启“减少动态效果”时为 `true`。此时停止自转，路径回放直接显示全程。 |
| `transitioning` | `boolean`（只读） | 节点是否正在入场或切换布局。镜头移动和插件播放不计入。 |
| `data` | `StrataData \| null`（getter） | 当前已提交的只读数据，包含 `updateNodeLabels` 提交的名称。后台布局还在算时仍是上一份。 |
| `layoutInfo` | `LayoutInfo \| null`（getter） | 最近一次 `setData` 的布局到哪一步了（`layout` 事件带的就是它）；还没给过数据是 `null`。见[大图：在 Web Worker 里布局](#大图在-web-worker-里布局)。 |
| `mode` | `string \| null`（getter） | 正在接管画面的模式属于哪个插件（对比时是 `'diff'`），没有是 `null`。 |
| `layers` | `LayerInfo[]`（getter） | 每一层，显示还是隐藏，有几个顶层节点。 |
| `hero` | `HeroInfo`（getter） | 现在的主角、是否跟随、各层分量（和 `hero` 事件带的一样）。别和选项 `hero`（起始主角的层 id）弄混。 |
| `follow` | `boolean`（getter） | 主角是不是跟着选中走（`setFollow`）。 |
| `spread` | `number`（getter） | 层距的倍数（`setSpread`）。 |
| `inset` | `{ top, right, bottom, left }`（getter） | 面板挡住的四边，CSS 像素（`setInset`）。给的是拷贝。 |
| `expanded` | `string[]`（getter） | 展开着、而且确实有子节点的节点（和 `expanded` 事件带的一样）。 |
| `collapsedGroups` | `string[]`（getter） | 已收起成分组聚合节点的组 id。 |
| `selected` | `string \| null`（getter） | 选中的节点的 id（`select`）。 |
| `focus` | `string \| null`（getter） | 聚焦的层的 id（`focusLayer`；和 `focus` 事件带的一样）。只在一层时有；几层并存时是 `null`。 |
| `group` | `string \| null`（getter） | 强调的组，`"维度/组"`（`highlightGroup`）。 |
| `view` | `StrataView`（getter） | 恢复当前视图所需的全部信息，都用 id；每次给一份新的。见 [`StrataView`](#strataview)。 |

```ts
interface LayerInfo {
  id: string
  name: string
  visible: boolean
  count: number                  // 顶层节点数（收着的、展开出来的子节点都不算）
}
interface HeroInfo {
  id: string | null              // 分量最大的那层；只有一层时是 null
  follow: boolean
  mix: Record<string, number>    // 层的 id → 分量 0..1
}
```

## 方法

### 数据

| 方法 | 返回 | 含义 |
|---|---|---|
| `setData(data: StrataData, options?: SetDataOptions)` | `DataIssue[]` | 校验、丢掉有问题的项、布局、画出来。返回查出来的问题（没问题是空数组）。选中、聚焦、插件的模式都清掉；隐藏的层、展开的节点按 id 保留。发 `hero`、`layers`、`expanded`。整份数据用不了（契约版本不对：不带 id 的 error，见 `isFatal`）时什么都不换：画面和 `strata.data` 都是原来的，只返回问题。注入的布局用不了时多一条 `layout-incomplete`（warning）。打开了 `layoutWorker` 时，大图的完整布局可在 Web Worker 里算：问题马上返回，新数据稍后画上（见[大图：在 Web Worker 里布局](#大图在-web-worker-里布局)）。 |
| `updateNodeLabels(changes: Readonly<Record<string, LocalizedText>>)` | `number` | 按原始节点 ID 批量替换名称，同步返回实际变化的节点数。保留选中、固定位置、镜头和展开状态。 |
| `cancelLayout()` | `boolean` | 取消当前待处理的布局或分阶段更新并丢弃排队的视图。成功返回 true，空闲或已销毁时返回 false。 |
| `ready()` | `Promise<void>` | 空闲时立即完成。等待期间若有新的有效更新，改等最新任务。提交、取消、失败或销毁都会结束等待，不会 reject。请检查 `layoutInfo?.error`。 |

#### 连续更新名称

假设数据中已有 `payment` 和 `ledger` 两个节点，等布局提交并退出接管画面的插件模式后即可改名。

```ts
await strata.ready()
const changed = strata.updateNodeLabels({
  payment: { en: 'Payments', 'zh-CN': '支付服务' },
  ledger: 'Ledger',
})
```

- 多语言名称整项替换。原输入和旧版数据保持不变，后续操作请以最新的 `strata.data` 为准。重新传入旧数据会恢复旧名称。关系、层级或属性变化用 `setData`。
- 未加载数据、已销毁或没有变化时返回 0。后台布局进行中或插件接管画面时抛错。不存在、被校验剔除或重复的 ID 抛出 `RangeError`，无效名称抛出 `TypeError`。任一项失败都不会写入这批名称。
- 提交后通知插件 `model`，发出 `layers` 和受影响的 `hover`、`select` 事件。回调内再次提交会先更新数据，待当前事件派发结束后通知。下一帧绘制新名称。此次操作不重新布局，`layoutInfo` 仍记录最近一次 `setData`。

### 动效

换版时按节点 ID 从上一帧的位置过渡。展开的字段从父节点展开，新增节点从已存在的邻居附近进入。删除的节点直接移除。全量换版及展开时，任一版超过 8,000 个节点或 20,000 条边，节点直接就位。布局复用和局部插入仍能对变化部分做过渡。关闭动效时，正在播放的路径和版本比较直接到达末尾。

| 方法 | 返回 | 含义 |
|---|---|---|
| `setMotion(enabled: boolean)` | `void` | 设置应用是否允许动效。关闭后，节点过渡和镜头移动立即完成。重新开启后仍遵循系统设置。 |
| `replayEntrance(duration = 1.15)` | `boolean` | 重播当前图的入场动画，保留数据、选中状态和镜头位置。成功开始播放时返回 `true`。时长以秒计，非正数或非有限数会抛出 `RangeError`。 |

布局尚未完成、正在拖拽节点、插件接管画面或动效已关闭时，`replayEntrance()` 返回 `false`。尚未加载数据、图中没有节点或实例已销毁时也返回 `false`。`await strata.ready()` 等到布局任务结束，此时节点过渡可能仍在进行。

### 插件

| 方法 | 返回 | 含义 |
|---|---|---|
| `use<Api>(plugin: StrataPlugin<Api>)` | `Api` | 装一个插件，返回它的接口。同名的装第二次抛 `StrataError('plugin-installed')`。销毁以后再装同名的，交回原来的接口，不抛。 |

#### 用 `ripplePlugin()` 展示关系传播

每个实例安装一次插件。下面的示例从点击的节点出发，沿入边反查两跳。传播动画保留选中状态和镜头位置。

```ts
import { ripplePlugin, type RippleOptions } from 'dtjoy-graph'

const ripple = strata.use(ripplePlugin())
const options: RippleOptions = { direction: 'incoming', maxHops: 2 }
const unsubscribe = strata.on('select', ({ source, node }) => {
  if (source !== 'pointer') return
  if (node) ripple.play(node.id, options)
  else ripple.stop()
})
```

- `RippleApi.play(root, options?)` 成功启动时返回 `true`，并替换上一轮动画。起点被折叠时从其可见祖先出发。传播会跳过隐藏层，沿最短可见路径依次点亮节点，每个节点只响应一次。
- `direction` 默认双向 `'both'`，也可沿入边 `'incoming'` 或出边 `'outgoing'` 传播。`maxHops` 默认为 3，须为非负安全整数。设为 0 时只点亮起点。`duration` 为整轮动画的总秒数，默认 2.5，须为有限正数。
- 参数无效、起点不存在或位于隐藏层、图不可用、插件接管画面或动效已关闭时，`play` 返回 `false`。读取 `ripple.playing` 查看播放状态，用 `ripple.stop()` 停止播放。示例中的 `unsubscribe()` 用于取消点击监听。
- 更换模型、主题或可见层，进入插件模式，关闭动效或销毁实例，都会停止播放。重新开启动效后需主动播放。

### 主角和层

| 方法 | 返回 | 含义 |
|---|---|---|
| `setHero(layer: string)` | `HeroInfo` | 让这一层当主角（分量 1，其余 0），它也成为主角的“家”。隐藏的、不存在的层不理；只有一层时不起作用。镜头重新取景。返回调用之后的主次：`id` 不是 `layer` 就是没换成。 |
| `setHeroMix(mix: Record<string, number>)` | `HeroInfo` | 连续的版本：给每层一个分量 0..1（越界的夹回来），没写到的层**和隐藏的层**按 0。最后全是 0（比如分量只给了隐藏的层）就当没给，现在的主角保持 1。返回调用之后的主次，其中 `mix` 是实际生效的分量。 |
| `setFollow(on: boolean)` | `HeroInfo` | 开关“主角跟着选中走”。发 `hero`；返回调用之后的主次。 |
| `setLayerVisible(layer: string, visible: boolean)` | `LayerInfo \| null` | 显示或隐藏一层。返回这一层调用之后的 `LayerInfo`，层不存在时是 `null`。最后一张可见的图藏不了：这时结果里 `visible` 还是 `true`。隐藏的层淡出；被它隔开的两层之间画虚线的**穿透线**；主角被隐藏时让给最近的可见层。发 `layers`（主角换了还发 `hero`）。 |
| `focusLayer(layer: string \| null)` | `void` | 只有一层时：聚焦它（镜头框住它；`strata.focus` 和 `focus` 事件都是它的 id），`null` 放开。几层并存时“看哪一层”就是主角，所以它等于 `setHero(layer)`，`null` 回到主角的“家”：不聚焦，不发 `focus`（发的是 `hero`）。见 [design.zh-CN.md](design.zh-CN.md#点一层)。 |
| `setSpread(s: number)` | `void` | 层距的倍数（缺省 1）。用 `spread` 读回来。 |

### 节点和组

| 方法 | 返回 | 含义 |
|---|---|---|
| `select(id: string \| null)` | `void` | 按 id 选中节点（`null` 清掉，不认得的 id 也是清掉）。收起的子节点选中它画出来的祖先。和点一下走同一条路：发 `select` 事件（`source: 'api'`），开着 `follow` 时主角换到它那一层（用户没动过镜头才重新取景）。 |
| `expand(id: string, on = true)` | `void` | 展开一个节点（`false` 收起）。 |
| `setExpanded(ids: Iterable<string>)` | `void` | 设定展开的节点全集，别的都收起。顶层节点的位置不变。发 `expanded` 和 `hover(null)`。 |
| `setGroupCollapsed(id: string, collapsed: boolean)` | `void` | 收起或展开一个组。收起时它的后代节点按层聚合成节点，关系端点沿 `GroupSpec.parent` 链合并；同时收起父子组只显示最外层，展开外层后内层状态仍保留。支持完整 id 和短 id，双击聚合节点也可展开。发 `groupCollapsed`。 |
| `toggleGroup(id: string)` | `void` | 在分组展开和聚合显示之间切换。 |
| `highlightGroup(id: string \| null)` | `void` | 强调一个组：写 `"维度/组"`，或者只写组 id（先在 `colorBy` 换上来的维度里找，再在各层着色的维度里找，最后哪个都行）。`null` 清掉。 |
| `setColorBy(colorBy: Record<string, string>)` | `void` | 让层按另一个维度着色（层的 id → 维度的 id），不重新布局；替换上一次给的表，`{}` 回到每层自己的维度。不认得的 id 忽略。插件收到 `onChange('model')`；结果变了时发 `colorBy`。见[按另一个维度着色](#按另一个维度着色)。 |

### 镜头

| 方法 | 返回 | 含义 |
|---|---|---|
| `fitNodes(ids: readonly string[])` | `void` | 移动镜头以容纳指定节点。收起项按可见祖先或聚合点取景，忽略未知 id 和隐藏层，不改变选择和布局。 |
| `shot(name: ShotName, opts?: ShotOptions)` | `void` | 移动镜头，见[镜头](#镜头)。`opts.layer` 是层的 id，`'layer'` 用它。`opts.duration` 单位是秒（缺省 1.3），`0` 直接跳过去。 |
| `setInset(inset: Inset)` | `void` | 四边被面板挡住的宽度（CSS 像素）：`{ top?, right?, bottom?, left? }`，没写的边是 0（`setInset({})` 清掉）。镜头让画面在剩下的区域里居中。一个方向上挡掉六成以上就不管那个方向。 |

```ts
interface ShotOptions { layer?: string; duration?: number }
interface Inset { top?: number; right?: number; bottom?: number; left?: number }
```

### 语言、主题和名字

| 方法 | 返回 | 含义 |
|---|---|---|
| `setLocale(locale: Locale, messages?)` | `void` | 换语言；给了 `messages` 连文案覆盖一起换。之后的问题描述、报错、悬停提示的名词、React 面板跟着换。按语言给的名字（[`LocalizedText`](data.zh-CN.md#多种语言的名字)）重新挑、重画，不重新布局；选中、展开、镜头都不动。发 `locale`；有这样的名字时还发 `layers`，并对指着的、选中的节点按新名字再发一次 `hover`、`select`（source 是 `'api'`；模式接管时不发）。看变化插件没指定语言时按新语言重新比一遍。已经返回过的问题不会改。 |
| `text(key: MessageKey, vars?)` | `string` | 按实例的语言和覆盖取一条字。 |
| `setTheme(overrides: DeepPartial<Theme>)` | `void` | 换主题。`overrides` 和选项一样盖在 `DARK` 上（写了 `scheme: 'light'` 就盖在 `LIGHT` 上）（`setTheme({})` 就回到 `DARK`）。重建清屏色、背景、盘面、标签图集、节点和线的颜色（组的颜色按新色板重取）。布局、选中、隐藏的层、展开的节点、镜头都不动。插件的 `onChange` 收到 `'theme'`；发 `theme`。 |
| `setLabels(labels: LabelOptions)` | `void` | 换名字的规则（`setLabels({})` 回到处处 `auto`）。下一帧生效；布局、选中、镜头都不动。见[名字](#名字)。 |

### 视图状态

| 方法 | 返回 | 含义 |
|---|---|---|
| `setView(view: Partial<StrataView>)` | `void` | 恢复视图。每一项都可以不给；数据里已经没有的层、节点跳过。发 `hero`、`layers`。 |

### 事件和销毁

| 方法 | 返回 | 含义 |
|---|---|---|
| `on(event, cb)` | `() => void` | 订阅核心事件，返回取消订阅的函数。 |
| `dispose()` | `void` | 停掉循环、释放 GPU 资源、摘掉画布、丢掉 WebGL 上下文、调插件的销毁钩子、清掉监听。可以调几次；之后别的方法都不做事。 |

## `StrataView`

```ts
interface StrataView {
  heroMix: Record<string, number> // 层的 id → 当主角的分量（和 StrataOptions.heroMix、setHeroMix 一样）
  follow: boolean
  hidden: string[]               // 隐藏的层
  expanded: string[]             // 展开的节点
  collapsedGroups?: string[]     // 收起成聚合节点的组
  pins?: Record<string, { x: number; z: number }> // 固定节点位置
  expandedLayer?: string | null  // 展开聚焦展示的层
  colorBy: Record<string, string> // 层的 id → 颜色来自哪个维度（strata.colorBy）
  selected: string | null        // 选中的节点
  group: string | null           // 强调的组，"维度/组"
  focus: string | null           // 聚焦的层（只在一层的情况下）
  spread: number
  camera: { position: [number, number, number]; target: [number, number, number] }
  // 再加上每个登记了视图状态的插件各一项，比如 `path?: string[] | null`
}
```

它是纯 JSON，可以存下来、放进地址里、换个地方恢复：

```ts
const view = strata.view
localStorage.setItem('view', JSON.stringify(view))
// 之后
strata.setView(JSON.parse(localStorage.getItem('view')!))
// 也可以只给一部分
strata.setView({ hidden: ['onto'], selected: 'tbl:company' })
```

`setView` 按这个顺序应用：`follow`、`spread`、`expanded`、`colorBy`、`hidden`、`heroMix`、`pins`、`collapsedGroups`、`expandedLayer`、`focus`、`group`、插件的那几项、`selected`、`camera`。没给 `camera`、而用户也没动过镜头时，重新取总览。

恢复 `selected` 照样发 `select`（`source: 'api'`），但**不**跟随、不动镜头：这是恢复状态，不是用户在问某个节点。

路径插件会加一项 `path`，看变化插件会加一项 `diff`，审计插件会加一项 `audit`（见 [plugins.zh-CN.md](plugins.zh-CN.md)）。插件的项不能和上面核心的项重名。

## 事件

用 `strata.on(name, cb)` 订阅，回调拿到第二列的值。

| 事件 | 带的值 | 什么时候发 |
|---|---|---|
| `hover` | `HoverInfo \| null` | 指针进入、在节点上移动、离开（`null`）。展开/收起以后、模式接管时也会发 `null`。悬停只由指针触发，所以没有 `source`。 |
| `select` | `SelectInfo` | 选中变了：单击（按下抬起之间没拖动，`source: 'pointer'`），或者 `select()`、`ctx.select()`、`setView({ selected })`（`source: 'api'`）。选中清掉时（点在空白处、再点一次选中的节点、`select(null)`）`node` 是 `null`。指针选中的，`pointer.hit` 分得清这两种点法：指针下的节点，点在空白处是 `null`。 |
| `tick` | `number` | 每画一帧，带引擎的时钟（秒）。 |
| `motion` | `boolean` | 仅在实际生效的动效状态改变时触发。启用动效时为 `true`，始终等于 `!strata.reducedMotion`。 |
| `focus` | `string \| null` | 聚焦的层变了（只在一层时）：`focusLayer()`、`setView({ focus })`、俯视镜头（聚焦这一层；几层时叠看前先清掉聚焦）、聚焦着的时候模式接管（`null`）。带的总是新的 `strata.focus`。 |
| `hero` | `HeroInfo` | 主角、分量或跟随开关变了；`setData`、`setView` 之后。 |
| `layers` | `LayerInfo[]` | 显示/隐藏或聚合后的节点数变了；`setData`、`setView`、分组收起/展开之后；模式接管和交还时；层名按语言给时 `setLocale` 之后。 |
| `expanded` | `string[]` | 展开的节点变了（带的是新的 `strata.expanded`）；`setData` 之后。 |
| `groupCollapsed` | `{ id: string; collapsed: boolean }` | `setGroupCollapsed` 或 `toggleGroup` 实际改变了一个组的聚合状态；双击聚合节点展开时也会发。 |
| `contextlost` | `null` | WebGL 上下文丢了，循环停下。 |
| `contextrestored` | `null` | 上下文还回来了，资源重新上传，循环接着跑。 |
| `locale` | `Locale` | 调了 `setLocale()`。 |
| `theme` | `Theme` | 调了 `setTheme()`；带的是新的完整主题。 |
| `layout` | `LayoutInfo` | Worker 或分阶段更新开始时发出 `pending: true`。完成、失败或主动取消时发出 `pending: false`。同步更新只发完成事件。 |
| `colorBy` | `Record<string, string>` | 某层着色的维度变了（`setColorBy`、`setView`）；`setData` 之后也发。带的是新的 `strata.colorBy`。 |

```ts
interface NodeInfo {
  id: string                 // 节点的 id
  label: string              // 画出来的名字，按现在的语言（对比时可能是新名字）
  type: string | null        // 节点的 type（entity、table、field……）；数据里没写是 null
  layer: string              // 层的 id
  layerName: string          // 层的名字，按现在的语言
  group: string | null       // 组的 id，“维度/组”，在这层着色的那个维度里
  groupName: string | null   // 组的名字，按现在的语言
  folds: number              // 收着几个子节点；大于 0 就能展开
  childNoun: string | null   // 子节点叫什么（NodeStyle.childNoun，按现在的语言挑好）
  expanded: boolean
}
interface HoverInfo extends NodeInfo {
  pointer: { x: number; y: number }  // 指针位置，相对画布的 CSS 像素
}
interface SelectInfo {
  node: NodeInfo | null      // 选中的节点；null = 选中清掉了
  source: 'pointer' | 'api'
  pointer: { x: number; y: number; hit: string | null } | null  // 'api' 时是 null；hit：指针下的节点，null 是空白处
}
```

插件的事件在插件自己的接口上（`path.on('step')`、`diff.on('enter' | 'exit')`、`audit.on('enter' | 'exit' | 'select')`）。

## 镜头

```ts
type ShotName = 'overview' | 'top' | 'layer'
```

| 调用 | 效果 |
|---|---|
| `shot('overview')` | 框住所有可见的层。有主角时主角铺满画面，配角露在它的上方或下方。 |
| `shot('top')` | 几层并存时是**叠看**：层距收到几乎为零，从正上方看，重合的关系就是一致的。换别的镜头、`setHeroMix`、`setSpread` 或换主角时退出叠看。只有一层时是这一层的俯视地图。 |
| `shot('layer', { layer: id })` | 框住一层，给层的 id。不认得的 id 什么都不做。 |

框住一条路径、一处变化归插件管（`path.shot(opts?)`、`diff.shot(hunkId, opts?)`，选项都是 `{ duration? }`）。

## 错误

`StrataError extends Error`，多一个固定的 `code`；`message` 跟着实例的 `locale`。

| `code` | 谁抛 |
|---|---|
| `webgl-unavailable` | `new Strata()` |
| `plugin-installed` | `use()` 装了同名的插件 |
| `view-core-key` | 插件的 `ctx.registerView()` 用了核心的项（`heroMix`、`follow`……） |
| `view-key-taken` | 插件的 `ctx.registerView()` 用了别的插件登记过的项 |
| `locale-builtin` | `registerLocale('en' \| 'zh-CN', …)` |
| `audit-layers` | `auditMappings()` 给的层不存在或者两个一样，或者数据不到两层（`dtjoy-graph/headless`；文案跟着 `opts.locale`） |

数据的问题不抛，由 `setData` / `validate` 作为 `DataIssue` 返回（见 [data.zh-CN.md](data.zh-CN.md#校验)）。

## 注入布局

```ts
type LayoutProvider = (data: Resolved, defaults: LayoutOptions) => StrataLayout | null | undefined
```

引擎每次要布局一张图时先问 `options.layout`：`setData` 时全部收起的全景，看变化插件里两版的合集（`ctx.layoutOf`）。返回一份 `StrataLayout` 就用它；返回 `null` / `undefined` 就由引擎自己算。`defaults` 是引擎自己算时交给 `layoutStrata` 的选项（盘面半径、`anchor`），`layoutStrata(data, defaults)` 就能得到和内置一样的结果。

返回的布局要把 `data` 的每个节点放在它自己那一层，每层一个半径（`checkLayout`）。否则 `setData` 多返回一条 `layout-incomplete`（warning，`id` 是第一个缺的节点），布局改为引擎自己算。展开的子节点总是用 `placeChildren` 添在给的布局上，顶层节点的位置不动。

```ts
import { layoutFromJSON } from 'dtjoy-graph/headless'

const cached = layoutFromJSON(await (await fetch('/layout.json')).json()) // 服务端用 layoutToJSON 存的
const strata = new Strata(host, { layout: () => cached })
strata.setData(data)
```

### 更新时保持位置

`setData` 自动比较收起后的图。用 `await strata.ready()` 等待提交，检查 `strata.layoutInfo?.error`，通过 `strategy` 查看这次更新的处理方式。

- `reuse` 复用上次布局。只改标签或展示属性时保留原坐标，重要度有变化时刷新对应层的数值。
- `insert` 在已有邻居周围为新增节点找空位，已有节点保持原坐标。适用于按层堆叠或全图平面的力导布局。每组在同一层内连通的新增点至少要有一条边接到同层旧点，可以整条链一起追加。布局从旧点向外逐跳放置，同一跳按 ID 排序。若任一组没有连接或放不下，整批回退到完整布局。原有关系、跨层映射、层与分组保持不变。单次最多新增 `min(64, max(4, ceil(N / 10)))` 个点，N 为旧布局节点数。
- `injected` 使用通过校验的外部布局。
- `full` 执行完整布局。`reason` 标明原因，例如 `mappings` 表示跨层映射变化，`no-space` 表示附近没有合适的空位。分组布局、并排、已折叠分组或新增点已固定时也会放弃局部插入。

当布局函数未返回布局时，`setData(data, { reuseFallback: true })` 允许内置规划器尝试复用或局部插入。外部布局仍然优先。如果上次提交的是外部布局，首次回到内置布局时会重新计算。该选项默认关闭。

默认情况下复用和插入均同步完成，`worker` 为 `false`。数据校验、整理、模型和渲染更新仍然执行。原有选择和插件模式仍按 `setData` 规则重置。请保持节点、分组和关系 id 稳定。

### 分阶段更新与取消

当图中已有上万个节点，且仍要让用户操作图时，可用 `cooperative: true`。演示中的[连续更新](http://localhost:5207/?lang=zh&stress=8333&worker=1&layout=force&bench=stream)支持勾选这个选项。下例仅在新数据确实提交后读取分段耗时。

```ts
const issues = strata.setData(next, {
  cooperative: true,
  view: { selected: 'payment', spread: 1.2 },
})
await strata.ready()
if (strata.data === next && !strata.layoutInfo?.error) {
  console.table(strata.layoutInfo?.timings)
}
```

- 保持输入数据和视图快照只读。校验、数据投影和局部布局规划仍同步执行。引擎在构建模型前和提交渲染器前分别让出主线程，最后一次性换图。等待时旧图仍可操作。单段工作本身仍可能阻塞，完整布局建议同时启用 `layoutWorker`。
- 通过 `view` 把视图绑定到这一版数据。等待期间的 `setView` 会合并进这个快照，后写的字段优先。同一任务因布局或折叠分组改变而重启时保留它。另一次有效的 `setData` 会丢弃它。传 `view: {}` 可仅隔离后续的视图操作。省略 `view` 时，原有的 `setView` 队列会跟随下一次没有指定视图的有效更新。
- 需要中止时，在按钮事件中调用 `strata.cancelLayout()`。取消成功后，保留旧图并发出 `pending: false`、`error: 'cancelled'` 的布局事件。取消不会撤回已经提交的修改。切换数据时原来的 `ready()` 等待最新任务。完成、取消、失败、销毁都会结束等待，请检查错误与数据引用。
- 成功后的 `layoutInfo.timings` 以毫秒记录整理、投影、布局（含 Worker 往返）、模型、渲染器提交。总耗时 `ms` 还包含调度等待、通知和视图恢复，均不计 GPU 最终显示。`pending: true` 可以与 `worker: false` 同时出现。

### 大图：在 Web Worker 里布局

`setData` 里最费时的是布局：三百来个节点起就要几百毫秒，一万个要好几秒，这期间页面不响应。用 `layoutWorker` 打开（`true`：300 个顶层节点起；数字：自己定门槛），需要完整布局且达到门槛时，`setData` 会把布局放到 Web Worker 里算。缺省不打开，因为打开后 `setData` 在数据画上之前就返回，你下一行代码看到的东西就变了：

- `setData` 在主线程上校验、整理，马上返回问题（`layout-incomplete` 也在里面：注入的布局先查过了）。
- 前一张图留着（第一次就是空的）。布局算好了，新数据一步换上：发 `hero`、`layers`、`expanded`，再发 `pending: false` 的 `layout`，然后 `ready()` resolve。
- **模式、路径、镜头的调用先 `await ready()`**（`diff.show`、`audit.show`、`path.play`、`select`、`shot`、`focusLayer`……）。在那之前它们作用在前一份数据上，这期间开始的模式在新数据画上时结束（和任何 `setData` 时一样）。`setView` 例外：布局还在算时调它，会先存着，新数据画上以后再恢复（调了几次就合在一起，后来的字段盖前面的）。
- 又来了新的 `setData`，就顶掉在算的那次（worker 停掉）。`dispose` 也停掉它，`ready()` 放开。
- 布局失败了：前一张图留着，`layout` 带着 `pending: false` 和 `error`；`ready()` 照样 resolve（它不会 reject）。
- 没有 `Worker`（测试、服务端渲染）、用了注入的布局、节点数不到门槛、worker 加载不了（内容安全策略不让、打包器没带上文件）时，在主线程算。结果一样；`layoutInfo.worker` 说明是哪种。

```ts
interface LayoutInfo {
  strategy?: 'full' | 'reuse' | 'insert' | 'injected'
  reason?: 'initial' | 'provider' | 'layout' | 'layers' | 'groups' | 'mappings' | 'nodes' | 'relations' | 'mode' | 'batch' | 'no-neighbour' | 'no-space' | 'pinned'
  pending: boolean   // 任务进行中，旧图可用
  worker: boolean    // 布局是在 Web Worker 里算的
  nodes: number      // 布局的顶层节点数，各层加起来
  ms: number         // 从 setData 到画上用了多少毫秒；还在算时是 0
  cooperative?: boolean
  timings?: Readonly<import('dtjoy-graph').LayoutTimings>
  error?: string     // 失败原因、cancelled 或 disposed
}

const strata = new Strata(host, { layoutWorker: true })
strata.setData(data)            // 马上返回问题
await strata.ready()
if (!strata.layoutInfo?.error && strata.data === data) strata.select('c:order')
```

worker 是 `dist/layout/worker.js`（d3-force 打在里面，不引别的文件），写法是 `new Worker(new URL('../layout/worker.js', import.meta.url), { type: 'module' })`：Vite、webpack 5、Rollup 加 `@web/rollup-plugin-import-meta-assets`、Parcel、Next.js 都不用配置就认得。见[打包器](getting-started.zh-CN.md#打包工具)。插件自己布局的图（`ctx.layoutOf`，看变化插件用它布局两版的合集）仍在主线程算。

### 缓存布局

布局是确定的：同样的数据，同样的位置。不想每次加载都算一遍，就在不怕卡的地方（构建步骤、服务端）算一次，存成 JSON，再注入进来：

```ts
// 构建步骤（Node）
import { resolve, layoutStrata, layoutToJSON } from 'dtjoy-graph/headless'
const { resolved } = resolve(data)
// 引擎用的盘面半径：26，随最大那层的节点数长
const most = Math.max(...resolved.layers.map((l) => l.nodes.length))
const layout = layoutStrata(resolved, { radius: 26 * Math.max(1, Math.sqrt(most / 110)) })
writeFileSync('layout.json', JSON.stringify(layoutToJSON(layout)))

// 浏览器
import { layoutFromJSON } from 'dtjoy-graph/headless'
const cached = layoutFromJSON(await (await fetch('/layout.json')).json())
const strata = new Strata(host, { layout: () => cached })
strata.setData(data) // 立刻画上，不算布局
```

注入的布局会和数据对一遍（`checkLayout`）。数据后来变了（有缓存里没摆的节点），`setData` 返回一条 `layout-incomplete`，自己算布局（打开了 `layoutWorker` 时大图照样在 worker 里算）；这时重新生成缓存。用了 `anchor` 选项的话，`layoutStrata` 也传上 `anchor`。

## 在折叠节点上显示命中数

使用三层服务依赖示例的 `data` 和已有的 `strata` 实例。每个实例安装一次插件，提交数据后再传入命中节点的原始 ID。

```ts
import { impactBadgesPlugin, traceImpact } from 'dtjoy-graph'

const badges = strata.use(impactBadgesPlugin())
strata.setData(data)
await strata.ready()
if (!strata.layoutInfo?.error) {
  const result = traceImpact(data, {
    root: 'payments', direction: 'incoming', types: ['reads', 'depends', 'maps-to'],
  })
  badges.show(result.hits.map(hit => hit.id))
  strata.setGroupCollapsed('domain/commerce', true)
}
```

`show(ids)` 会替换上次命中，重复 ID 只计一次。分组和包含关系被折叠时，每层的可见代表只统计收进该节点的命中。节点本身和未知 ID 均不计入。隐藏层不显示标记。展开、重新折叠和切换语言都会更新文字。计数与路径回放可以同时显示，`badges.clear()` 或下一次成功换图会清除标记。

[纯计算入口](headless.zh-CN.md)的 `groupImpact` 可按分组统计列表命中，包括已展开的节点。只看变化时可以向 `show` 传入 `compareImpact` 算出的变化 ID，导出报告时仍保留完整证据。

## `dtjoy-graph` 的其他导出

除了 `Strata`，核心入口还导出插件契约（`Emitter`、`StrataPlugin`、`StrataContext`、`StrataOverlay`、`StrataMode`、`ModeHandle`、`FrameInfo`、`PlatePoint`、`StrataChange`、`StrataEvents`、`ViewSlot`、`Spotlight`），类型 `HeroInfo`、`HoverInfo`、`NodeInfo`、`SelectInfo`、`SelectSource`、`LayerInfo`、`LayoutInfo`、`LayoutProvider`、`ShotName`、`ShotOptions`、`Inset`、`PointerPosition`、`StrataOptions`、`StrataView`、`FitOptions`、`LabelOptions`、`LabelMode`，以及 [`dtjoy-graph/headless`](headless.zh-CN.md) 的全部。

模型、样式、渲染器、每帧画的样子（`Looks`、`NodeLook`、`EdgeLook`、`BaseNode`……）不从这里导出：它们在 `dtjoy-graph/internals`，给接管画面的插件用，**不受 semver 保护**（见 [plugins.zh-CN.md](plugins.zh-CN.md#dtjoy-graphinternals)）。
