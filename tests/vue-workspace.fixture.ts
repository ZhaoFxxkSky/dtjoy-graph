// Served only by the Playwright fixture via the demo's Vite aliases.
import { createApp, h, ref, shallowRef } from 'vue'
import { WorkspaceCanvas, type WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import type { StrataData, WorkspaceEdgeStyle } from 'dtjoy-graph/headless'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'app', name: '业务服务' }],
  nodes: ['order', 'pay', 'report'].map(id => ({ id, label: id, layer: 'app' })),
  relations: [
    { source: 'order', target: 'pay', label: '提交' },
    { id: 'sync', source: 'pay', target: 'report', label: '同步' },
    { id: 'retry', source: 'pay', target: 'order', label: '重试' },
  ],
}
const frames = new Map([['team', { title: '交易组', color: '#00836c', members: ['pay', 'order', 'outside'] }]])
const edgeStyles = new Map<string, WorkspaceEdgeStyle>([
  ['order||pay', { color: '#1162ac', width: 4, pattern: 'dashed', flow: 'slow' }],
  ['sync', { width: 3, pattern: 'dotted', flow: 'normal' }],
  ['retry', { flow: 'fast' }],
])

createApp({
  setup() {
    const selectedIds = ref<string[]>([])
    const edgeId = ref<string>()
    const positions = shallowRef(new Map([
      ['order', { x: 0, y: 0 }], ['pay', { x: 265, y: 0 }], ['report', { x: 500, y: 100 }],
    ]))
    const readOnly = ref(false)
    const moves = ref(0)
    const lock = ref(false), hit = ref(''), smart = ref(false)
    const canvas = shallowRef<WorkspaceCanvasHandle>()
    const minimap = ref(false), hide = ref(false), narrow = ref(false)
    return () => h('main', [
      h('button', { onClick: () => { readOnly.value = !readOnly.value } }, '切换只读'),
      h('button', { onClick: () => { minimap.value = !minimap.value } }, '切换小地图'),
      h('button', { onClick: () => { hide.value = !hide.value } }, '切换工具栏'),
      h('button', { onClick: () => { narrow.value = !narrow.value } }, '切换尺寸'),
      h('button', { onClick: () => canvas.value?.zoom(3) }, '外部放大'),
      h('button', { onClick: () => canvas.value?.focusNode('report') }, '定位报表'),
      h('button', { onClick: () => canvas.value?.fit() }, '外部适应'),
      h('button', { onClick: () => { lock.value = !lock.value } }, '切换支付锁'),
      h('button', { onClick: () => canvas.value?.align('top') }, '顶对齐'),
      h('button', { onClick: () => canvas.value?.align('top', 'pay') }, '顶对齐 pay'),
      ...['order', 'report'].map(id => h('button', { onClick: () => canvas.value?.align('top', id) }, '顶对齐 ' + id)),
      h('button', { onClick: () => canvas.value?.align('distributeX', 'outside') }, '水平等距'),
      h('button', { onClick() {
        smart.value = !smart.value
        positions.value = new Map([
          ['order', { x: 0, y: 0 }], ['pay', { x: 500, y: 0 }], ['report', { x: 250, y: 0 }],
        ])
      } }, '切换智能避障'),
      h('button', { onClick: () => { hit.value = JSON.stringify(canvas.value?.getRoutingReport()) } }, '读取路线'),
      h('output', { id: 'moves' }, String(moves.value)),
      h('output', { id: 'saved' }, [...positions.value.keys()].join(',')),
      h('output', { id: 'hit' }, hit.value),
      h(WorkspaceCanvas, {
        ref: canvas, minimap: minimap.value, hideControls: hide.value,
        data, frames, edgeStyles, locale: 'zh-CN', routing: smart.value ? 'smart' : 'orthogonal',
        style: narrow.value ? 'height:600px;width:360px' : 'height:540px;width:900px',
        selectedIds: selectedIds.value, edgeId: edgeId.value, positions: positions.value, readOnly: readOnly.value,
        lockedIds: lock.value ? ['pay', 'outside', 'pay'] : undefined,
        onMenu(_x, _y, item) { hit.value = item.node ?? '' },
        onConnect(from, to) { hit.value = from + ' → ' + to },
        onEdge(id) { edgeId.value = id },
        onSelectionChange(ids) {
          selectedIds.value = ids
          edgeId.value = undefined
        },
        onPositions(points) {
          moves.value++
          positions.value = points ?? new Map()
        },
      }),
    ])
  },
}).mount('#app')
