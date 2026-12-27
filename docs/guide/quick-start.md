# 快速开始

用 `WorkspaceCanvas` 在业务页面画出一条支付链路。订单服务调用支付服务，支付服务写入支付流水。点选卡片后，页面上方会同步显示所选节点的 ID。

也可以打开[画布配置器](/playground.md)，用自己的数据预览，再下载可直接替换的 `App.vue` 或 `App.tsx`。

## 运行第一张图

先按[安装指南](/guide/installation.md)添加本地预览包。下面两份代码各自包含数据、组件和样式引用。在对应的 Vite TypeScript 项目中，完整替换 `src/App.vue` 或 `src/App.tsx`，保留原来的应用挂载入口。

::: code-group

```vue [Vue · src/App.vue]
<script setup lang="ts">
import { ref } from 'vue'
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2,
  layers: [
    { id: 'service', name: '业务服务' },
    { id: 'db', name: '数据表' },
  ],
  nodes: [
    { id: 'order', layer: 'service', label: '订单服务' },
    { id: 'pay', layer: 'service', label: '支付服务' },
    { id: 'ledger', layer: 'db', label: '支付流水' },
  ],
  relations: [
    { id: 'charge', source: 'order', target: 'pay', label: '调用' },
    { id: 'write', source: 'pay', target: 'ledger', label: '写入' },
  ],
}

const ids = ref<string[]>(['pay'])
</script>

<template>
  <main style="width: min(92vw, 860px)">
    <p>已选节点 <code>{{ ids.join('、') || '无' }}</code></p>
    <WorkspaceCanvas
      :data="data"
      :layout="{ mode: 'layered', direction: 'LR' }"
      :selected-ids="ids"
      locale="zh-CN"
      light
      style="height: 420px"
      @selection-change="ids = $event"
    />
  </main>
</template>
```

```tsx [React · src/App.tsx]
import { useState } from 'react'
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

const data: StrataData = {
  version: 2,
  layers: [
    { id: 'service', name: '业务服务' },
    { id: 'db', name: '数据表' },
  ],
  nodes: [
    { id: 'order', layer: 'service', label: '订单服务' },
    { id: 'pay', layer: 'service', label: '支付服务' },
    { id: 'ledger', layer: 'db', label: '支付流水' },
  ],
  relations: [
    { id: 'charge', source: 'order', target: 'pay', label: '调用' },
    { id: 'write', source: 'pay', target: 'ledger', label: '写入' },
  ],
}

export default function App() {
  const [ids, setIds] = useState<string[]>(['pay'])
  return (
    <main style={{ width: 'min(92vw, 860px)' }}>
      <p>已选节点 <code>{ids.join('、') || '无'}</code></p>
      <WorkspaceCanvas
        data={data}
        layout={{ mode: 'layered', direction: 'LR' }}
        selectedIds={ids}
        onSelect={setIds}
        onEdge={() => setIds([])}
        locale="zh-CN"
        light
        style={{ height: 420 }}
      />
    </main>
  )
}
```

:::

在应用根目录运行 `npm run dev` 或 `pnpm dev`，打开终端输出的页面地址。两份示例都使用本地数据，无需启动后端。

1. 首屏应出现三张卡片、两条有向连线，初始选中 `pay`。
2. 点「订单服务」，已选节点变为 `order`。按住 Shift 再点「支付服务」，上方应显示两个 ID。
3. 拖动空白区域平移，滚轮缩放。画布默认只读，允许选中和浏览。要试拖动卡片，给 Vue 组件加上 `:read-only="false"`，或给 React 组件加上 `readOnly={false}`。

## 换成业务数据

保留 `version: 2` 和三个数组，把订单、支付与流水替换为自己的业务对象。

| 字段 | 如何填写 |
| --- | --- |
| `layers` | 每层有独立的 `id` 和显示名称 `name`，只有一个业务层也可以。 |
| `nodes` | 用稳定、全图唯一的字符串作为 `id`，用 `label` 显示名称，`layer` 填已有图层的 ID。 |
| `relations` | `source` 指向起点，`target` 指向终点。两端都填节点 ID。建议给每条关系分配唯一 ID，便于区分同一对节点间的多条关系。 |

使用接口数据时，可先调用 `dtjoy-graph/headless` 的 `validate(data)` 检查图层和关系引用。更新时替换数据对象，初始选择也要换成新图中的节点 ID。若要按业务语义筛选依赖，给关系添加稳定的 `type`，例如 `calls` 或 `writes`。界面仍然可以用中文 `label`。

## 常见问题

**导入后找不到节点或关系。** 在配置器的「编辑数据」里点击问题路径，直接跳到原始 JSON 的字段。可跟着[定位练习](./import-checks.md)修复一份支付链路数据。

**画布很窄或高度不对。** 示例给画布设置了 420 像素高度。放进自己的卡片时，让父容器有可用宽度。使用百分比高度时，父容器也要有明确高度。组件默认最小高度为 320 像素，更矮的面板还需要覆盖 `min-height`。

**样式缺失。** 检查是否导入了与框架对应的 `workspace.css`。若服务端直接使用 Node.js 加载组件，把 CSS 导入放在客户端打包入口。

**页面显示数据量提示。** 局部画布最多显示 60 个节点和 200 条关系。任一项超限时，可以先用[大图总览](/components/overview.md)定位，再提取局部子图。

要接入自定义卡片、坐标保存和对齐命令，继续阅读[二维画布](/components/canvas.md)。如果目标是多层映射或纯数据分析，先看[选择组件](/guide/choosing.md)。
