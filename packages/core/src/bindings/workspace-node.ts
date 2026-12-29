import type { NodeSpec } from '../types.js'
import type { WorkspaceNodeStyle } from '../workspace.js'
import type { WorkspaceMetric } from '../workspace-metrics/store.js'

/** Shared context for SVG card content, SVG badges and HTML actions in the 2D canvas. */
export interface WorkspaceNodeRenderProps {
  node: NodeSpec
  name: string
  layerName: string
  /** Resolved node or layer color, possibly a CSS variable. */
  color: string
  /** Dimensions in canvas units before zoom. */
  width: number
  height: number
  /** True for the compact React card. Vue cards have a fixed size. */
  small: boolean
  selected: boolean
  /** True when position edits are locked for this node. */
  locked: boolean
  /** True in the read-only canvas and in filter previews. */
  readOnly: boolean
  /** True when this visible parent has a collapsed branch. */
  collapsed: boolean
  /** Current live reading, independent of node attributes and saved workspace styles. */
  metric?: WorkspaceMetric
  style?: WorkspaceNodeStyle
}

interface Rect { left: number; top: number; width: number; height: number }

// 在容器自己的像素坐标内排版。靠近顶部时翻转，保留模式按钮和缩放栏的位置。
export function actionPosition(card: Rect, panel: Pick<Rect,'width'|'height'>,
  width: number, height: number, top: number, bottom: number) {
  if (!panel.width || !panel.height || card.left >= width || card.top >= height ||
      card.left + card.width <= 0 || card.top + card.height <= 0) return
  const left = card.left + (card.width - panel.width) / 2
  const above = card.top - panel.height - 12
  const below = card.top + card.height + 12
  const limit = height - bottom - panel.height
  const flip = above < top && (below <= limit || top - above > below - limit)
  return {
    x: Math.round(Math.max(8, Math.min(left, width - panel.width - 8))),
    y: Math.round(Math.max(top, Math.min(flip ? below : above, limit))),
  }
}

const focusable = 'button:enabled, a[href], input:enabled, select:enabled, textarea:enabled, [tabindex="0"]'

/** Bind the single visible selection to its HTML action group without adding interactive SVG descendants. */
export function attachNodeActions(panel: HTMLElement) {
  const host = panel.parentElement!
  const svg = host.querySelector<SVGSVGElement>('.ec-canvas')
  const node = svg?.querySelector<SVGGElement>('.ec-node[aria-pressed="true"]')
  const card = node?.querySelector<SVGRectElement>('.ec-card')
  if (!svg || !node || !card) return
  const place = () => {
    const box = host.getBoundingClientRect(), rect = card.getBoundingClientRect()
    const width = host.clientWidth, height = host.clientHeight
    if (!box.width || !box.height) {
      panel.style.visibility = 'hidden'
      return
    }
    const sx = width / box.width, sy = height / box.height
    const position = actionPosition({
      left:(rect.left-box.left)*sx, top:(rect.top-box.top)*sy,
      width:rect.width*sx, height:rect.height*sy,
    }, {width:panel.offsetWidth,height:panel.offsetHeight}, width,height,
    host.parentElement?.querySelector(':scope > .dg-modes, :scope > .dg-search') ? 56 : 8,
    host.querySelector('.ec-controls') ? 60 : 8)
    panel.style.visibility = position ? 'visible' : 'hidden'
    if (position) panel.style.transform = 'translate(' + position.x + 'px,' + position.y + 'px)'
  }
  const enter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || !e.altKey || e.isComposing || panel.style.visibility !== 'visible') return
    const target = panel.querySelector<HTMLElement>(focusable)
    if (!target) return
    e.stopPropagation()
    e.preventDefault()
    target.focus({ preventScroll:true })
  }
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return
    e.stopPropagation()
    e.preventDefault()
    node.focus({ preventScroll:true })
  }
  node.setAttribute('aria-keyshortcuts','Alt+Enter')
  node.addEventListener('keydown',enter,true)
  panel.addEventListener('keydown',escape)
  // Vue 缩放改变 viewBox，React 则改变节点外层的 transform。只追踪当前节点的祖先。
  const changes = new MutationObserver(place)
  for (let el: Element | null = card; el && el !== host; el = el.parentElement) {
    changes.observe(el,{attributes:true,attributeFilter:['transform','viewBox','width','height']})
  }
  const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place)
  resize?.observe(host)
  resize?.observe(panel)
  place()
  return () => {
    resize?.disconnect()
    changes.disconnect()
    node.removeAttribute('aria-keyshortcuts')
    node.removeEventListener('keydown',enter,true)
    panel.removeEventListener('keydown',escape)
  }
}
