import { h, type PropType, type VNode } from 'vue'
import type { StrataData, WorkspaceLayoutOptions, WorkspacePosition, WorkspaceTokens } from '@dtjoy-graph/core/overview'

export const enabled = { type: Boolean, default: true } as const
export const common = {
  data: { type: Object as PropType<StrataData>, required: true },
  layout: Object as PropType<WorkspaceLayoutOptions>,
  positions: Object as PropType<ReadonlyMap<string, WorkspacePosition>>,
  tokens: Object as PropType<WorkspaceTokens>,
  selectedId: String,
  light: enabled,
  locale: { type: String as PropType<'zh-CN' | 'en'>, default: 'en' },
  showLabels: enabled,
  showEdges: enabled,
} as const

function button(cls: string, label: string, content: string | VNode, onClick: () => void) {
  return h('button', { type: 'button', class: cls, 'aria-label': label, title: label, onClick }, [content])
}
export function controls(prefix: string, zh: boolean, zoom: (factor: number) => void, fit: () => void, output: VNode, reset?: () => void) {
  const auto = zh ? '自动布局' : 'Auto layout'
  return h('div', { class: prefix + '-controls' }, [
    reset && button('ec-auto', auto, auto, reset),
    button(prefix + '-zoom-out', zh ? '缩小' : 'Zoom out', '−', () => zoom(1 / 1.5)),
    output,
    button(prefix + '-zoom-in', zh ? '放大' : 'Zoom in', '+', () => zoom(1.5)),
    button(prefix + '-fit', zh ? '适应画布' : 'Fit to view', h('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, [
      h('path', { d: 'M7 3H3v4m10-4h4v4M3 13v4h4m10-4v4h-4' }), h('rect', { x: 7, y: 7, width: 6, height: 6, rx: 1 }),
    ]), fit),
  ])
}
