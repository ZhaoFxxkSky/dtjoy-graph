---
title: StrataCanvas 三维分层
description: 用 Vue、React 和 Three.js 呈现应用层、服务层与数据层之间的映射关系。
---

<script setup>
import StrataDemo from '../.vitepress/demos/StrataDemo.vue'
</script>

# StrataCanvas 三维分层

当同一条业务链路跨越应用、服务和数据表时，可以把每类节点放在独立的层上。

## 交互示例

选中服务层的支付服务，顺着跨层连线查看它依赖的表，再切换到数据层查看表间关系。

<ClientOnly>
  <StrataDemo />
</ClientOnly>

::: details 查看示例数据（Vue 和 React 共用）
<<< @/.vitepress/demos/strata-data.ts
:::

## 快速接入 {#挂载组件}

先[安装组件包](/guide/installation.md)。本示例使用 `three@0.187.0`，浏览器需支持 WebGL 2。容器要有确定的高度。用一张新的数据对象替换旧数据，组件会保留引擎实例。

::: code-group

```vue [Vue]
<script setup lang="ts">
import { StrataCanvas } from 'dtjoy-graph/vue'
import type { StrataData } from 'dtjoy-graph'

defineProps<{ data: StrataData }>()
</script>

<template>
  <StrataCanvas :data="data" :options="{ locale: 'zh-CN' }" style="height: 480px">
    <template #fallback>无法启动三维画布，请检查 WebGL 支持。</template>
  </StrataCanvas>
</template>
```

```tsx [React]
import { StrataCanvas } from 'dtjoy-graph/react'
import 'dtjoy-graph/react/styles.css'
import type { StrataData } from 'dtjoy-graph'

export function Layers({ data }: { data: StrataData }) {
  return <StrataCanvas data={data} options={{ locale:'zh-CN' }}
    style={{ height: 480 }} onSelect={({node}) => console.log(node?.id)} />
}
```

:::

## API 参数与事件 {#常用参数与事件}

| 名称 | 说明 |
| --- | --- |
| `data` | [StrataData v2](/data.zh-CN.md)，节点通过 `layer` 关联到层。换图时替换对象引用。 |
| `options.hero` | 选择要重点显示的图层 ID。切换重点图层可调用 `setHero(id)`。 |
| `options.motion` | 缺省为 true。用户启用减少动态效果时，系统偏好优先。 |
| `plugins` | 按声明顺序安装的[插件](/plugins.zh-CN.md)。与 options 一样在实例创建时读取。 |
| `@ready` / `onReady` | 获取引擎与插件 API。依赖布局结果时再等待 `strata.ready()`。 |
| `@select` / `onSelect` | 选中节点或清空选择时读取 `node`，取消选择时需处理空值。 |

## 操作镜头与动效

通过 Vue 模板引用取得 `canvas.value?.strata`。React 可在 `onReady` 中获取实例。调用 `shot('top')` 切到俯视视角，`shot('overview')` 回到全景。布局完成后可用 `replayEntrance()` 重播入场，返回 false 表示本次没有启动动画。

Vue 和 React 组件在卸载时释放实例。直接使用 `new Strata()` 时由应用调用 `dispose()`。

[Vue 组件接口](/vue.zh-CN.md) · [React 组件接口](/react.zh-CN.md) · [引擎 API](/api.zh-CN.md) · [原生 TypeScript](/getting-started.zh-CN.md)
