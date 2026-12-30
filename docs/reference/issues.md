# 校验问题码

`validate(data, { locale })` 返回 `DataIssue` 列表，不抛异常。`setData` 和 `normalize` 也会执行校验。

## 返回值

```ts
interface DataIssue {
  level: 'error' | 'warning'
  code: string     // 固定不变，程序按它判断
  message: string  // 给人看的，按所选语言
  path?: string    // 原始数据里的字段或记录路径
  id?: string      // 出问题的那一项（节点、关系、层、分组维度或组的 id）
}
```

`validate` 使用从 0 开始的原始下标。`relations[1].target` 指第二条关系的终点，`nodes[2].groups["service.team"]` 中的键名包含一个点。重复项指向后出现的记录，未填写 ID 的重复关系会指向整条关系。可用[定位练习](/playground.md?panel=diagnostics)查看选中效果。

## 问题码速查

根据 `level` 区分错误与警告。使用 `isFatal(issue)` 判断整份输入是否可用，具体处理见下表。

| `code` | 级别 | 触发条件 | 处理方式 |
|---|---|---|---|
| `invalid-shape` | error | 输入结构损坏，path 标识字段位置。 | 整份数据不可用，保留原图。 |
| `version` | error | `version` 不是 `2`。 | `normalize` 返回空图，`setData` 保留原数据并返回问题。 |
| `duplicate-grouping` | warning | 两个分组维度 id 相同。 | 忽略重复项。 |
| `duplicate-group` | warning | 同一维度里两个组 id 相同。 | 忽略重复项。`id` 是组的 id。 |
| `duplicate-layer` | error | 两层 id 相同。 | 忽略重复项。 |
| `unknown-grouping` | warning | `layer.grouping` 指向不存在的维度。 | 这一层用第一个维度。 |
| `duplicate-node` | error | 两个节点 id 相同（跨层也算）。 | 忽略重复项。 |
| `unknown-layer` | error | `node.layer` 指向不存在的层。 | 忽略该节点。 |
| `bad-ports` | error | 节点的端口配置不符合[命名规则](./fields.md#命名端口)。 | 保留节点，移除端口配置。 |
| `bad-port-reference` | error | `sourcePort` 未在起点输出中声明，或 `targetPort` 未在终点输入中声明。 | 忽略该关系，按 `path` 检查对应端口名。 |
| `unknown-group` | warning | `node.groups` 写的组在那个维度里不存在。 | 节点在那个维度里没有组。 |
| `bad-importance` | warning | 节点的 `importance` 不在 0..1。 | 保留；布局时夹到 0..1。 |
| `bad-weight` | warning | 节点的 `weight`（旧名，没写 `importance` 时）不在 0..1。 | 保留；布局时夹到 0..1。 |
| `deprecated-weight` | warning | 有节点写的是 `weight`（`importance` 的旧名）。所有这样的节点合报一条；`id` 是第一个，消息里有个数。 | 当 `importance` 读。把字段改名。 |
| `bad-weight` | warning | 关系的 `weight` 不是有限的正数。 | 按默认值 1 处理。 |
| `unknown-parent` | error | `node.parent` 不存在。 | 节点保留，当作没有 parent。 |
| `parent-layer` | error | 节点和 parent 不在同一层。 | 节点保留，当作没有 parent。 |
| `parent-cycle` | error | 顺着 `parent` 走回了自己。 | 环上的每个节点都保留，当作没有 parent。 |
| `dangling-relation` | error | 起点或终点引用的节点不存在，或已被校验丢弃。 | 忽略该关系。 |
| `duplicate-relation` | error | 两条关系显式写了相同的 `id`。 | 忽略重复项。 |
| `duplicate-relation` | warning | 两条没写 `id` 的关系生成了相同的 id。 | 忽略重复项。请给它们写上 id。 |
| `self-relation` | warning | `source === target`。 | 留在数据里，但不会画出来。 |
| `bad-label` | warning | 名称的值不符合 [LocalizedText](./fields.md#多种语言的名字) 的格式。 | 保留记录。关系显示类型，其他记录显示 ID。 |

`bad-weight` 和 `duplicate-relation` 分别对应两种情况。结合 `path`、`level` 和 `message` 区分。切换语言只改变消息文案，`code` 保持不变。

## 按问题码处理

```ts
import { validate } from 'dtjoy-graph/headless'

const issues = validate(data, { locale: 'zh-CN' })
const errors = issues.filter((i) => i.level === 'error')
if (errors.some((i) => i.code === 'duplicate-node')) {
  console.warn('请为每个节点使用唯一的 ID')
}
```

[查看图数据类型](./fields.md) · [跟随示例修复导入数据](../guide/import-checks.md)
