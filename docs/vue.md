# Vue 3

[简体中文](vue.zh-CN.md)

## Vue 3.5 and Canvas 2D

Use `dtjoy-graph/vue/workspace` for a Canvas overview or an editable SVG neighborhood. Import the CSS once in the client entry. These components work without WebGL and React. See the [standalone sample](../examples/vue/src/live.ts) and the [full guide in Chinese](vue-workspace.zh-CN.md).

```vue
<script setup lang="ts">
import { shallowRef } from 'vue'
import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, workspaceTokens } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
defineProps<{ data: StrataData }>()
const positions = shallowRef(new Map<string, WorkspacePosition>())
const colors = workspaceTokens('ocean', true)
</script>

<template>
  <WorkspaceCanvas :data="data" :positions="positions" :read-only="false"
    :tokens="colors" style="height: 480px"
    @positions="positions = $event ?? new Map()" />
</template>
```

Replace the input map after a drag. A null update requests automatic layout. The node slot receives SVG coordinates centered on the card. The SVG limit is 60 nodes and 200 relations. Use WorkspaceOverview for a larger graph and select a neighborhood for editing.

## WebGL

`dtjoy-graph/vue` exports a native Vue 3.5 component for the Three.js graph. It runs with Vue and Three.js alone. No React packages, React types or extra stylesheets are required.

Install from the local release archive. For TypeScript, use 5.4.5 or later and the matching Three.js declarations. Vue 3.5.44 uses the built-in `NoInfer` type, which is unavailable in TypeScript 5.2.

```sh
npm install ./dtjoy-graph-0.28.0-alpha.0.tgz vue@3.5.44 three@0.187.0
npm install -D @types/three@0.187.0
```

## Mount a graph

Use this in a Vue single-file component. The [runnable example](../examples/vue/src/main.ts) uses `h()` and plain TypeScript. It switches between two versions of an order graph and resets the camera through a template ref.

```vue
<script setup lang="ts">
import { shallowRef } from 'vue'
import type { SelectInfo, StrataData } from 'dtjoy-graph'
import { StrataCanvas, type StrataCanvasHandle } from 'dtjoy-graph/vue'

const canvas = shallowRef<StrataCanvasHandle | null>(null)
const graph = shallowRef<StrataData>({
  version: 2,
  layers: [{ id: 'services', name: 'Services' }],
  nodes: [
    { id: 'checkout', layer: 'services', label: 'Checkout' },
    { id: 'billing', layer: 'services', label: 'Billing' },
  ],
  relations: [{ source: 'checkout', target: 'billing', type: 'calls' }],
})
const selected = shallowRef<string | null>(null)
function select({ node }: SelectInfo) {
  selected.value = node?.label ?? null
}
</script>

<template>
  <button :disabled="!canvas?.strata" @click="canvas?.strata?.shot('overview')">Reset view</button>
  <StrataCanvas ref="canvas" :data="graph" style="height: 540px" @select="select">
    <template #default="{ strata }">
      <output v-if="strata" style="position: absolute; left: 16px; top: 16px; color: white">
        {{ selected ?? 'Select a node' }}
      </output>
    </template>
    <template #fallback="{ error }">
      <p role="alert">{{ error instanceof Error ? error.message : 'Graph unavailable' }}</p>
    </template>
  </StrataCanvas>
</template>
```

The container `.kgs-canvas` fills its parent with a default minimum height of 320px. Override it with a class or inline style. The engine owns the inner `.kgs-canvas-host`. Use the default slot for overlay controls. Both the slot and the template ref expose `{ strata, apis }`. Both values are null until successful creation.

## Data and lifecycle

- Supply a plain graph in a `shallowRef`. Assign `graph.value = nextGraph` to request a new layout. The component compares the underlying object by identity and ignores nested changes. Passing `null` or `undefined` leaves the last graph in place.
- Each mount creates its own `Strata` instance. The component reads `options`, `plugins` and the optional `create(host, options)` factory once. Use an engine method such as `setTheme()` for live changes or change the Vue `key` to recreate the instance.
- `@ready="onReady"` calls `onReady(strata, apis)` after installing plugins and submitting any initial data. Return a cleanup function to remove your own subscriptions before the component unsubscribes and disposes the engine. For async layout, await `strata.ready()` and check `strata.layoutInfo?.error`.
- `@issues` receives a `DataIssue[]` on each successful `setData` call, including `[]`. `@error` receives a creation error or a synchronous update exception. A later update can retry on the same engine. Creation failures render the `#fallback` slot, the `fallback` prop (content or a function of the error), or a localized alert, in that order. A missing WebGL context has error code `webgl-unavailable`.
- Engine listeners are active before the first graph loads. Supported events are `@hover`, `@select`, `@focus`, `@hero`, `@layers`, `@expanded`, `@context-lost`, `@context-restored`, `@locale`, `@theme` and `@layout`. Render functions use `onSelect`, `onContextLost` and the other names in `StrataEventProps`.

## Typed plugins

Plugin APIs follow the order of the `plugins` tuple. This render function uses `StrataCanvasProps` to infer the ripple API and returns the selection unsubscribe function from `onReady`.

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

Use `StrataCanvasHandle<typeof plugins>` for the same tuple in a template ref. The entry also exports `PluginApis`, `StrataFactory` and `StrataEventProps`.

## Server rendering

Server rendering produces the container, an empty host and the default slot. Engine creation and WebGL access start in `onMounted`. Keep the initial slot content consistent across server and client, then read `strata` after mount. To validate or analyse data on the server without rendering a component, see [headless use](headless.md).
