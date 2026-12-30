# 导入 JSON

四种画布都使用 [StrataData v2](../data.zh-CN.md)。[局部探索](http://localhost:5207/?view=explore&lang=zh) 还支持把业务简表转换成图数据。

## 导入节点和边

打开局部探索，点击 **导入 JSON**，粘贴以下内容，再选择 **导入并查看**。

```json
{
  "nodes": [
    { "id": "payment", "name": "Payments", "layer": "Services" },
    { "id": 7, "name": "Orders", "layer": "Services" },
    { "id": "ledger", "name": "Ledger", "layer": "Tables" }
  ],
  "edges": [
    { "from": 7, "to": "payment", "type": "calls" },
    { "from": "payment", "to": "ledger", "type": "writes" }
  ]
}
```

首个节点 Payments 是探索中心。切换到入向可看到 Orders，切换到出向可看到 Ledger。关系列表始终保留原始方向。

![以支付服务为中心的两跳子图](../images/explorer.zh-CN.png)

## 映射业务字段

如果接口使用自己的列名，可以在导入时指定映射。

```json
{
  "nodes": [
    { "code": "checkout", "title": "Checkout" },
    { "code": "payments", "title": "Payments" }
  ],
  "edges": [{ "caller": "checkout", "callee": "payments" }]
}
```

| 导入字段 | 对应列名 |
| --- | --- |
| 节点 ID | `code` |
| 节点名称 | `title` |
| 关系起点 | `caller` |
| 关系终点 | `callee` |

1. 粘贴简表，打开 **字段映射**，按上表选择列名。可选字段允许留空。
2. 点击 **预览映射**，核对前 3 个节点和前 3 条边。修改列名后需重新预览。
3. 点击 **确认导入**。若数据有误，按记录和原字段名[定位问题](./import-checks.md)。导入失败会保留上一张图。

## 简表转换规则

- 一个文件采用一种格式。v2 图按原样读取。
- 字符串与安全整数 ID 统一转为字符串，数字 `7` 和字符串 `"7"` 会发生冲突。相同起点、终点和类型的关系应分别提供唯一 ID。
- [简表适配器](../../demo/src/import-graph.ts)保留图标题、节点名称、层、节点类型和关系类型。按出现顺序建层，缺层时使用 `default`，缺名称时使用 ID。其他字段不会复制。

## 示例工具的限制

文件和粘贴内容只在浏览器里处理。以下限制仅适用于局部探索。

| 项目 | 限制 |
| --- | --- |
| 文件 | UTF-8 JSON，最大 2 MiB。达到 128 KiB 后使用 Worker 解析，可随时取消。 |
| 数据量 | 最多 10,000 个节点、30,000 条关系，节点及分组的父级链最多 64 层。 |
| 显示范围 | 一至三跳，最多 60 个节点。内部关系超过 800 条时切换为列表。 |

按 `/` 搜索全图，或点邻居切换中心。导出子图仅保留选中节点和内部关系，中心节点排在首位。导出的 v2 文件包含 ID、当前语言的名称、类型、图层和包含关系，省略属性、分组、权重及其他语言的名称。

导出前请核对 ID 和名称。导出的子图可以重新导入，支付影响报告使用独立格式。详见[局部子图查询规则](../headless.zh-CN.md#局部子图)。
