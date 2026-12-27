import { createApp, h, shallowRef } from 'vue'
import { StrataCanvas, type StrataCanvasHandle } from '@dtjoy-graph/vue'
import { orders, withRefunds } from './data'

createApp({
  setup() {
    const canvas = shallowRef<StrataCanvasHandle | null>(null)
    const data = shallowRef(orders)
    const selected = shallowRef<string | null>(null)

    function toggleRefunds() {
      selected.value = null
      data.value = data.value === orders ? withRefunds : orders
    }

    return () => [
      h('header', [
        h('h1', 'Order lineage'),
        h('a', {href:'./live.html'}, '2D workspace'),
        h('output', selected.value ?? 'Select a node to see its name'),
        h('button', {
          disabled: !canvas.value?.strata,
          onClick: () => canvas.value?.strata?.shot('overview'),
        }, 'Reset view'),
        h('button', {
          disabled: !canvas.value?.strata,
          onClick: toggleRefunds,
        }, data.value === orders ? 'Add refunds table' : 'Remove refunds table'),
      ]),
      h(StrataCanvas, {
        ref: canvas,
        data: data.value,
        options: { hero: 'service' },
        onSelect: ({ node }) => { selected.value = node?.label ?? null },
        onIssues: (issues) => issues.forEach((issue) => console.warn(issue.message)),
      }),
    ]
  },
}).mount('#app')
