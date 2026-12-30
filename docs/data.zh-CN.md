---
title: 图数据格式
description: 用 StrataData v2 组织图层、节点和关系，校验并交给 Vue 或 React 画布。
---

# 图数据格式

Vue 和 React 的四种画布共用一份 `StrataData`。先定义图层和节点，再用节点 ID 建立关系。要查可选字段，直接看[图数据类型](./reference/fields.md)。

## 最小示例 {#总览}

下面的图只有一层、两个节点和一条从订单到支付的连线。保存为 `data.ts`，即可传给画布的 `data` 属性。

```ts
import type { StrataData } from 'dtjoy-graph/headless'

export const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: '服务' }],
  nodes: [
    { id: 'order', layer: 'service', label: '订单服务' },
    { id: 'pay', layer: 'service', label: '支付服务' },
  ],
  relations: [
    { id: 'charge', source: 'order', target: 'pay', label: '调用' },
  ],
}
```

::: code-group

```vue [Vue]
<script setup lang="ts">
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { data } from './data'
</script>

<template>
  <WorkspaceCanvas :data="data" style="height: 360px" />
</template>
```

```tsx [React]
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import { data } from './data'

export default function App() {
  return <WorkspaceCanvas data={data} style={{ height: 360 }} />
}
```

:::

## 组织数据 {#stratadata}

| 字段 | 用途 | 约束 |
| --- | --- | --- |
| `version` | 数据格式版本 | 固定为数字 `2` |
| `layers` | 定义图层及显示顺序 | 每层 ID 唯一 |
| `nodes` | 定义实体和所属层 | 节点 ID 在全图唯一 |
| `relations` | 表示由起点指向终点的关系 | 两端必须引用已有节点，无连线时传 `[]` |

### 图层 {#层-layerspec}

节点的 `layer` 对应 [LayerSpec](./reference/fields.md#layerspec) 的 `id`。例如新增一个 `db` 层并把账单表放进去，支付服务和账单表之间的连线就成了跨层映射。

### 节点 {#节点-nodespec}

用 `id` 标识节点，`label` 负责显示名称。给节点改名时保持 ID 不变，已有连线和选区就能继续引用它。详见 [NodeSpec](./reference/fields.md#nodespec)。

### 关系 {#关系-relationspec}

`source` 是起点，`target` 是终点。同一对节点可以有多条关系。若方向和类型也相同，请给每条关系显式指定不同的 ID。详见 [RelationSpec](./reference/fields.md#relationspec)。

### 分组 {#分组-groupingspec-和-groupspec}

例如，支付服务可以同时属于“交易域”和“支付团队”。在 `groupings` 定义两个维度，在节点的 `groups` 指定各自的归属。详见[分组定义](./reference/fields.md#groupingspec)。

### 多语言名称 {#多种语言的名字}

`label` 可以直接写字符串，也可以写成 `{ 'zh-CN': '支付', en: 'Payment' }`。显示语言变化时，节点 ID 保持不变。详见[语言回退规则](./reference/fields.md#多种语言的名字)。

## 校验数据 {#校验}

拿到后端数据后，用 `validate` 检查结构与引用。用 `code` 判断问题类型，按 `path` 定位原字段，向用户展示 `message`。

```ts
import { validate } from 'dtjoy-graph/headless'
import { data } from './data'

for (const issue of validate(data, { locale: 'zh-CN' })) {
  console.log(issue.level, issue.code, issue.path, issue.message)
}
```

例如，把示例中的 `target` 改成 `'payments'`，就会在 `relations[0].target` 得到 `dangling-relation`。可以[动手修复](./guide/import-checks.md)，或查阅[全部问题码](./reference/issues.md)。

## 导入已有文件 {#本地-json-导入}

接口返回 `nodes` 和 `edges` 简表时，先在[导入 JSON](./guide/import-json.md) 中映射字段，再导出 v2 图。需要保留节点位置、样式或锁定状态时，请使用[工作区文件](./guide/workspaces.md)。

## 多层建模 {#建模建议}

### 包含和上卷

用 `parent` 表示同层的包含关系，例如表和字段。三维视图收起表时，字段上的映射会[汇总到表](./reference/fields.md#包含和上卷)。保留字段级关系，展开后就可以查看明细。

### 分量和主映射

多个节点跨层关联时，用 `weight` 表达关系的分量，用 `primary` 指明优先对齐的映射。业务条件、连接键等信息放在 `attrs` 中。详见[主映射选择规则](./reference/fields.md#分量和主映射)。

[English](./data.md)
