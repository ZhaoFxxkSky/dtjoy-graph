import {
  defineComponent, h, onBeforeUnmount, shallowRef, toRaw, watchPostEffect,
  type ComponentPublicInstance, type PropType, type PublicProps,
} from 'vue'
import {
  attachOverview, pickText, workspaceVariables, type WorkspaceOverviewLOD, type WorkspaceOverviewMetrics, type WorkspaceOverviewProps,
} from '@dtjoy-graph/core/overview'
import { common, controls } from './workspace-controls.js'

export type { WorkspaceOverviewLOD, WorkspaceOverviewMetrics, WorkspaceOverviewProps }

/** Vue 3 Canvas 2D overview with layout, navigation and per-frame metrics. */
export const WorkspaceOverview = defineComponent({
  name: 'WorkspaceOverview',
  props: {
    ...common,
    layerColors: Array as PropType<readonly string[]>,
    focusId: String,
    focusKey: Number,
    lod: Object as PropType<WorkspaceOverviewProps['lod']>,
  },
  emits: ['select', 'metrics'],
  setup(props, { emit }) {
    const canvas = shallowRef<HTMLCanvasElement | null>(null)
    const output = shallowRef<HTMLOutputElement | null>(null)
    const unavailable = shallowRef(false)
    const selected = shallowRef<string>()
    let handle: ReturnType<typeof attachOverview> | undefined
    let mounted: HTMLCanvasElement | null = null
    function select(id: string) {
      if (props.selectedId === undefined) selected.value = id
      emit('select', id)
    }
    watchPostEffect(() => {
      const el = canvas.value
      if (el !== mounted) {
        handle?.dispose()
        handle = undefined
        mounted = el
        if (el && output.value) {
          let ctx: CanvasRenderingContext2D | null = null
          try { ctx = el.getContext('2d') } catch { /* The host may disable canvas access. */ }
          if (!ctx) { unavailable.value = true; return }
          handle = attachOverview(el, ctx, output.value)
        }
      }
      handle?.update({
        ...props, data: toRaw(props.data), positions: toRaw(props.positions),
        layout: props.layout && { ...props.layout }, selectedId: props.selectedId ?? selected.value,
        onSelect: select, onMetrics: (m: WorkspaceOverviewMetrics) => emit('metrics', m),
      })
    })
    onBeforeUnmount(() => handle?.dispose())

    return () => {
      const { data, locale, light, tokens } = props
      const zh = locale === 'zh-CN', nodes = data.nodes.length, edges = data.relations.length
      const summary = zh ? '图谱总览 · ' + nodes + ' 个节点 · ' + edges + ' 条关系'
        : 'Graph overview · ' + nodes + (nodes === 1 ? ' node' : ' nodes') + ' · ' + edges + (edges === 1 ? ' relation' : ' relations')
      const host = { class: 'eco-surface', 'data-light': String(light), style: workspaceVariables(tokens, true) }
      if (!nodes) return h('div', host, [h('p', { class: 'eco-status', role: 'status' }, zh ? '暂无节点。' : 'No nodes to display.')])
      if (unavailable.value) return h('div', host, [h('div', { class: 'eco-status', role: 'status' }, [
        h('strong', zh ? '此浏览器无法使用 Canvas 2D。' : 'Canvas 2D is unavailable in this browser.'),
        h('span', summary),
        h('div', { class: 'eco-list' }, data.nodes.slice(0, 6).map(n => h('button', {
          key: n.id, type: 'button', 'aria-pressed': String((props.selectedId ?? selected.value) === n.id), onClick: () => select(n.id),
        }, pickText(n.label, locale) || n.id))),
      ])])
      return h('div', host, [
        h('canvas', { class: 'eco-canvas', ref: canvas, role: 'img', 'aria-label': summary, tabindex: 0 }, summary),
        controls('eco', zh, n => handle?.zoom(n), () => handle?.fit(), h('output', { ref: output, 'aria-live': 'off' })),
      ])
    }
  },
}) as unknown as new () => ComponentPublicInstance<WorkspaceOverviewProps & PublicProps>
