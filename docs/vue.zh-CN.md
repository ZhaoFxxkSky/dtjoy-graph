# Vue 3

[English](vue.md) · [Vue 二维组件](vue-workspace.zh-CN.md) · [订单履约示例](http://localhost:5207/live.html)

## 三维组件

`dtjoy-graph/vue` 提供基于 Vue 3.5 的原生 Three.js 图谱组件。使用这个入口只需 Vue 和 Three.js，无需安装 React、React 类型或单独引入样式表。

从本地发布包安装。TypeScript 项目请使用 5.4.5 或更高版本，并安装与 Three.js 版本一致的类型声明。Vue 3.5.44 用到了内置的 `NoInfer` 类型，TypeScript 5.2 缺少该类型。

```sh
npm install ./dtjoy-graph-0.28.0-alpha.0.tgz vue@3.5.44 three@0.187.0
npm install -D @types/three@0.187.0
```

## 挂载图谱

下面的代码可直接放进 Vue 单文件组件。[可运行示例](../examples/vue/src/main.ts) 使用 `h()` 和普通 TypeScript，演示在两版订单图之间切换，并通过模板引用重置镜头。

```vue
<script setup lang="ts">
import { shallowRef } from 'vue'
import type { SelectInfo, StrataData } from 'dtjoy-graph'
import { StrataCanvas, type StrataCanvasHandle } from 'dtjoy-graph/vue'

const canvas = shallowRef<StrataCanvasHandle | null>(null)
const graph = shallowRef<StrataData>({
  version: 2,
  layers: [{ id: 'services', name: '服务' }],
  nodes: [
    { id: 'checkout', layer: 'services', label: '结算' },
    { id: 'billing', layer: 'services', label: '账单' },
  ],
  relations: [{ source: 'checkout', target: 'billing', type: 'calls' }],
})
const selected = shallowRef<string | null>(null)
function select({ node }: SelectInfo) {
  selected.value = node?.label ?? null
}
</script>

<template>
  <button :disabled="!canvas?.strata" @click="canvas?.strata?.shot('overview')">重置视角</button>
  <StrataCanvas ref="canvas" :data="graph" :options="{ locale: 'zh-CN' }" style="height: 540px" @select="select">
    <template #default="{ strata }">
      <output v-if="strata" style="position: absolute; left: 16px; top: 16px; color: white">
        {{ selected ?? '请选择节点' }}
      </output>
    </template>
    <template #fallback="{ error }">
      <p role="alert">{{ error instanceof Error ? error.message : '无法显示图谱' }}</p>
    </template>
  </StrataCanvas>
</template>
```

外层容器 `.kgs-canvas` 填满父元素，默认最小高度为 320px。可以通过类名或行内样式覆盖。引擎独占内层 `.kgs-canvas-host`，要在图上叠加控件，可以使用默认插槽。默认插槽和模板引用均提供 `{ strata, apis }`，创建成功前两个值均为 `null`。

## 数据与生命周期

- 建议用 `shallowRef` 保存普通图对象，换图时赋值 `graph.value = nextGraph`。组件按原始对象引用判断是否更新，原地修改内部字段不会触发重新布局。传入 `null` 或 `undefined` 会保留上一张图。
- 每次挂载创建一个独立的 `Strata` 实例。`options`、`plugins` 和可选的工厂函数 `create(host, options)` 只在挂载时读取。运行时可用 `setTheme()` 等引擎方法调整配置，或修改 Vue 的 `key` 重新创建实例。
- `@ready="onReady"` 在插件安装完成、初始数据已提交后调用 `onReady(strata, apis)`。可以返回一个清理函数，组件卸载时先执行它，再取消事件订阅并销毁引擎。异步布局需要等待 `strata.ready()` 并检查 `strata.layoutInfo?.error`。
- 每次 `setData` 成功返回后，`@issues` 都会收到 `DataIssue[]`，没有问题时为 `[]`。`@error` 接收创建失败或数据更新时抛出的同步异常。后续更新失败后可在原实例上重试。创建失败时优先渲染 `#fallback` 插槽，其次是 `fallback` 属性（内容或接收错误的函数），最后是本地化提示。WebGL 不可用时错误码为 `webgl-unavailable`。
- 首次加载数据前已绑定引擎事件，支持 `@hover`、`@select`、`@focus`、`@hero`、`@layers`、`@expanded`、`@context-lost`、`@context-restored`、`@locale`、`@theme`、`@layout`。渲染函数使用 `StrataEventProps` 中的 `onSelect`、`onContextLost` 等属性名。

## 插件类型

插件 API 的顺序与 `plugins` 元组一致。这段渲染函数通过 `StrataCanvasProps` 推断波纹插件的类型，并从 `onReady` 返回取消选中事件订阅的函数。

```ts
import { h } from 'vue'
import { ripplePlugin, type StrataData } from 'dtjoy-graph'
import { StrataCanvas, type StrataCanvasProps } from 'dtjoy-graph/vue'

const plugins = [ripplePlugin()] as const
export function graphView(data: StrataData) {
  const props: StrataCanvasProps<typeof plugins> = {
    data, plugins,
    onReady(strata, [ripple]) {
      return strata.on('select', ({ node }) => {
        if (node) ripple.play(node.id)
        else ripple.stop()
      })
    },
  }
  return h(StrataCanvas<typeof plugins>, props)
}
```

模板引用使用 `StrataCanvasHandle<typeof plugins>` 可得到同样的插件类型。入口还导出 `PluginApis`、`StrataFactory` 和 `StrataEventProps`。

## 服务端渲染

服务端只生成外层容器、空的引擎宿主和默认插槽内容。创建引擎与访问 WebGL 都在 `onMounted` 中执行。请保持服务端和客户端的初始插槽内容一致，挂载后再读取 `strata`。如果只想在服务端校验或分析图数据，可参阅[无渲染用法](headless.zh-CN.md)。
