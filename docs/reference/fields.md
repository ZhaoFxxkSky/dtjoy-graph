# 图数据类型

[最小示例](../data.zh-CN.md#总览)展示如何把数据交给画布。本页按 TypeScript 接口列出字段，名称后有 `?` 的字段可省略。

## StrataData

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `version` | `2` | 数据格式版本。其他值会触发 [version 错误](./issues.md#问题码速查)。 |
| `title?` | `string` | 图标题，用于版本对比。 |
| `layers` | `LayerSpec[]` | 图层，从上到下排列。 |
| `nodes` | `NodeSpec[]` | 所有图层的节点。 |
| `relations` | `RelationSpec[]` | 层内关系和跨层映射。 |
| `groupings?` | `GroupingSpec[]` | 用于分区和着色的分组维度。 |

## 图层 LayerSpec {#layerspec}

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 在图层列表中唯一。 |
| `name` | `LocalizedText` | 显示在层列表和三维图层边缘。 |
| `grouping?` | `string` | 当前层使用的分组维度 ID。默认使用第一个维度。 |

三维布局默认选择跨层映射最多的一层作为基准，也可用 `anchor` 指定。其他层按映射关系向它对齐。

## 节点 NodeSpec {#nodespec}

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 在所有图层中唯一。 |
| `layer` | `string` | 所属层 ID。 |
| `label` | `LocalizedText` | 显示名称。运行时缺失则显示 ID，格式错误会额外报告 `bad-label`。 |
| `type?` | `string` | 业务类型，通过 `nodeStyles` 配置形状。 |
| `parent?` | `string` | 同层父节点 ID。见[包含和上卷](#包含和上卷)。 |
| `ports?` | `WorkspaceNodePorts` | [命名端口](../guide/ports.md)，`inputs` 和 `outputs` 分别指定输入和输出名称。 |
| `groups?` | `Record<string, string>` | 从分组维度 ID 到组 ID 的映射。 |
| `importance?` | `number` | 范围为 0 到 1，决定大小、亮度和[标签优先级](../api.zh-CN.md#名字)。默认按同层连接数排名，子节点在同级中排名。 |
| `weight?` | `number` | 旧版 `importance` 的别名。两者并存时优先取 `importance`。校验时合并报告一次 `deprecated-weight`。 |
| `attrs?` | `Attrs` | 自定义 JSON 属性，参与版本比较。 |

### 命名端口

`ports` 至少提供 `inputs` 或 `outputs` 之一。每个方向允许 1 到 3 个名称，同一方向内不可重复。名称区分大小写，长度为 1 到 24，不能含首尾空白和控制字符。

连线的 `sourcePort` 必须引用起点的输出名称，`targetPort` 必须引用终点的输入名称。参见[命名端口示例](../guide/ports.md)和[校验问题码](./issues.md#问题码速查)。

### 三维节点样式

下表列出 `DEFAULT_NODE_STYLES` 的内置类型。

| `type` | 形状 | 名字用等宽字 | 子节点叫什么 |
|---|---|---|---|
| `relation` | `octa`（菱形） | 否 | — |
| `table` | `tablet`（标牌） | 是 | fields / 字段 |
| `field` | `tablet` | 是 | — |
| `metric` | `prism` | 否 | — |
| `document` | `page` | 否 | — |
| 其他 | `bead`（圆点） | 否 | — |

通过 `nodeStyles` 覆盖形状或新增业务类型。设置 `childNoun` 可自定义悬停提示中子节点的名称，支持 [LocalizedText](#多种语言的名字)。

```ts
new Strata(host, {
  nodeStyles: {
    board: { shape: 'page' },
    column: { shape: 'tablet', mono: true },
    entity: { childNoun: { en: 'attributes', 'zh-CN': '属性' } },
  },
})
```

## 关系 RelationSpec {#relationspec}

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id?` | `string` | 默认由 `relationId()` 根据起点、类型和终点生成。比较版本或存在平行边时建议显式指定。 |
| `source` | `string` | 起点的节点 ID。 |
| `target` | `string` | 终点的节点 ID。 |
| `sourcePort?` | `string` | 起点的输出端口名。 |
| `targetPort?` | `string` | 终点的输入端口名。 |
| `type?` | `string` | 关系类型，参与上卷和版本对比。 |
| `label?` | `LocalizedText` | 默认使用 `type`。 |
| `weight?` | `number` | 正数，默认 1。表示映射的分量。 |
| `primary?` | `boolean` | 优先选作主映射，仅对跨层关系生效。 |
| `attrs?` | `Attrs` | 连接键、过滤条件等自定义信息，参与版本比较。 |

## 分组 GroupingSpec 与 GroupSpec {#groupingspec}

```ts
interface GroupingSpec { id: string; name?: LocalizedText; groups: GroupSpec[] }
interface GroupSpec { id: string; name: LocalizedText; color?: string /* #rrggbb */; parent?: string }
```

- **维度**。每层通过 `layer.grouping` 选择一个维度，默认使用第一个。节点可在多个维度中分别指定归属，如 `groups: { domain: 'sales', system: 'erp' }`。
- **颜色**。基准层按组划分扇区。未指定颜色的组按顺序使用 `theme.palette`。通过 [setColorBy](../api.zh-CN.md#按另一个维度着色) 可单独切换着色维度。
- **标识**。同一维度内的组 ID 唯一。调用 `highlightGroup()` 或读取 `strata.group` 时使用完整的 `维度/组`。没有重名时，`highlightGroup()` 也接受组 ID。
- **嵌套**。`GroupSpec.parent` 必须指向同一维度内的父组。没有父组的记录保持平级。

调用 `setGroupCollapsed(id, true)` 后，组内成员及后代按层聚合，层内关系与跨层映射分别合并。父子组同时收起时只显示最外层。双击或传入 `false` 展开外层，内层仍保留原状态。折叠状态保存在 `StrataView.collapsedGroups` 中。

::: details 完整分组示例

```ts
import type { StrataData } from 'dtjoy-graph'

const data: StrataData = {
  version: 2,
  title: '企业模型', // 可选
  layers: [
    // 从上到下
    { id: 'onto', name: '本体', grouping: 'domain' },
    { id: 'table', name: '物理表', grouping: 'database' },
  ],
  groupings: [
    { id: 'domain', name: '领域', groups: [{ id: 'party', name: '市场主体' }, { id: 'equity', name: '股权投资', color: '#46d8a8' }] },
    { id: 'database', groups: [{ id: 'ods', name: 'ODS' }] },
  ],
  nodes: [
    { id: 'onto:investment', layer: 'onto', label: '投资', type: 'relation', groups: { domain: 'equity' } },
    { id: 'tbl:investment', layer: 'table', label: 'investment', type: 'table', groups: { domain: 'equity', database: 'ods' } },
    { id: 'tbl:investment.amount', layer: 'table', label: 'amount', type: 'field', parent: 'tbl:investment' },
  ],
  relations: [{ source: 'onto:investment', target: 'tbl:investment.amount', type: '落地', attrs: { filter: 'amount > 0' } }],
}
```

:::

## 多语言文本 LocalizedText {#多种语言的名字}

节点、图层、分组、关系名称和 `NodeStyle.childNoun` 接受字符串或语言映射。

```ts
type LocalizedText = string | Record<string, string>
const label: LocalizedText = { en: 'Company', 'zh-CN': '企业' }
```

`pickText(value, locale)` 按以下顺序选择名称。

1. 优先匹配完整语言标识，例如 `fr-CA`。
2. 查找基础语言 `fr`，再按 `fallbackChain(locale)` 依次查找，最后尝试 `en`。
3. 均未命中时，使用映射中的第一项。

`normalize(data, { locale })` 生成的名称均为字符串，`strata.data` 保留原始多语言对象。`setLocale` 更新文字并保留布局、选区、折叠状态和镜头。版本比较使用当前语言下的名称，仅改动其他语言时需切换到对应语言才能查看差异。

未提供名称时回退到 ID，关系回退到类型。空对象、非字符串值等错误格式还会产生 `bad-label` 警告。

## 包含和上卷

用同层的 `parent` 表示包含关系，例如表包含字段。三维引擎默认收起子节点。

| 操作 | 节点和关系的变化 |
| --- | --- |
| 收起 | 将连线端点移到最近的可见祖先。起点、终点、类型都相同的连线合并，分量相加。两端落到同一祖先的内部关系隐藏。 |
| 展开 | 调用 `strata.expand(id)`、`setExpanded(ids)`，或双击节点。连线回到原始端点，其他顶层节点保持原位。 |
| 限制数量 | `childLimit` 默认为 40，优先显示自身或后代有关联的节点，再按数据顺序补齐。关联节点可超过上限。`Infinity` 表示全部显示。 |

例如，三条同类型映射分别指向同一张表的三个字段，每条权重为 1。收起表后只显示一条权重为 3 的映射。

- 上卷关系的 ID 由可见起点、类型和可见终点拼接而成。任意原始关系标记为 `primary` 时，结果也会保留该标记。
- `members` 列出原始关系 ID。`attrs` 只保存在原始关系中。可以在 `normalize(data).data.relations` 中按 ID 查询，或展开节点再比较属性。

::: details 展开卡片与版本对比的显示规则

卡片放在父节点周围较空的一侧，每列最多 20 行。优先按跨层映射目标分段，字段多的段在前，再显示同层关联和其余字段。段内保持数据顺序。跨层字段沿用目标颜色，其他字段使用灰色。嵌套卡片向外排列。

超出上限的隐藏数量保存在 `ResolvedNode.more` 中，名称旁显示 `+N`。对比插件通过 `foldBeyondLimit` 统一两版的折叠范围，使用比较徽标代替数量标记。

:::

## 分量和主映射

多对多映射按主映射连接形成的节点块进行对齐。

1. 基准一侧的每个节点挑一条主映射：先看 `primary: true`，再看 `weight` 最大，再看对方的映射少，最后按 id。
2. 对齐一侧还没被挑中的节点，用同样的办法各挑一条。
3. 被主映射连在一起的节点是一个块。块分 `one-one`、`one-many`、`many-one`、`many-many`。一对一的表正落在本体下方；一对多的围着那个点散开；多对一的落在几个本体的重心下面。

映射线分三类：`primary`（主映射）、`inner`（同一个块里的其余映射）、`outer`（块和块之间，画成细虚线）。`layoutStrata()` 的结果里有 `blocks` 和 `linkClass`。没有映射的表排到外圈，朝着它外键邻居的方向；没有映射的本体留在本体布局给它的位置，下面没有线。

表之间的外键不参与定位。这样本体上的一条关系和实现它的外键上下重合，“叠看”（`shot('top')`）靠的就是这一点。
