# 定位导入问题

从接口拿到一份图数据，画布却找不到关系终点。先打开[定位练习](/playground.md?panel=diagnostics)，在草稿里修复两处错误，再决定是否应用。

## 修复支付链路

练习里有两个节点，ID 分别是 `order` 和 `pay`。第一条关系把终点写成了 `payments`，支付服务的重要度也超出了范围。

1. 点击 `relations[0].target`。编辑框会选中 `"payments"`，把它替换为 `"pay"`，保留双引号。
2. 点击 `nodes[1].importance`。将选中的 `1.4` 改为 `0.8`，这里要填数字。
3. 校验通过后还会显示一条自环提示。点击 `relations[1].target`，可以看到第二条关系的起点和终点都是 `pay`。如果这是重试调用，可以保留它。
4. 点击「应用数据」查看两张卡片。点击「撤销」恢复练习前的图。也可以在导入前按 Esc 退出。

每次输入都会重新检查草稿。用 Tab 移动到问题按钮，按 Enter 也能选中字段。路径中的数组下标从 0 开始，编辑器显示的行、列从 1 开始。字段缺失时，选区会落在包含它的记录上。

## 检查自己的数据

在[画布配置器](/playground.md)中打开「编辑数据」，粘贴 [v2 JSON](/data.zh-CN.md) 或导入文件。局部画布上限为 60 个节点、200 条关系、256 KiB。检查在浏览器本地完成。

| 看到的结果 | 如何处理 |
| --- | --- |
| JSON 语法或结构错误 | 先修复这一处，结构完整后才会继续核对引用。若缺少结束符，光标可能停在文本末尾。 |
| 多个字段错误 | 先检查节点 ID 和图层，再修复关系。修正一个缺失节点可能同时消除多条引用错误。 |
| 只有提示 | 可直接应用。请先确认自环、未知分组等是否符合业务预期。 |

配置器会阻止重复 ID 和重复的隐式关系，以免多条记录共用一个图形。若需要同一方向的多条关系，请给每条关系设置不同的 `id`。应用时按 ID 保留已有节点位置和样式。要连同画布设置一起恢复，请改用[工作区文件](./workspaces.md)。

## 在应用里标出问题字段

使用 `validate` 获取结构化结果。`code` 用于程序判断，`path` 用于定位原始记录，`message` 用于展示。切换语言不会改变字段路径。

```ts
import { validate } from '@dtjoy-graph/core/headless'

const issues = validate({
  version: 2,
  layers: [{ id: 'api', name: '服务' }],
  nodes: [{ id: 'order', layer: 'api', label: '订单服务' }],
  relations: [{ id: 'charge', source: 'order', target: 'pay' }],
}, { locale: 'zh-CN' })

console.log(issues[0].code) // dangling-relation
console.log(issues[0].path) // relations[0].target
```

全量包使用 `dtjoy-graph/headless`。核心校验保留[问题码表](/reference/issues.md)定义的级别。局部编辑器会额外检查容量和字段值，例如越界的 `importance` 会阻止应用。展示路径时将它当作文本，不要作为 JavaScript 表达式求值。
