import { h, onBeforeUnmount, onMounted, shallowRef, type VNode } from 'vue'
import {
  type RelationSpec, type WorkspaceBox, type WorkspaceRoute, type workspaceEdge,
  type WorkspaceFrame, type WorkspacePosition, type WorkspaceRouting,
} from '@dtjoy-graph/core/workspace'

type Point = WorkspacePosition
type Box = WorkspaceBox
type Line = WorkspaceRoute | { d: string; end: Point; angle: number; at(t: number): Point }

export function truncate(text: string, max: number) {
  let count = 0, short = ''
  for (const c of text) {
    count += c.charCodeAt(0) > 255 ? 2 : 1
    if (count > max) return short + '…'
    short += c
  }
  return short
}

export function trigger(e: KeyboardEvent, action: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    action()
  }
}

// Render the same static SVG on the server and during hydration. Mount SMIL
// particles only for clients that allow motion and remove them on a live change.
export function useEdgeMotion() {
  const motion = shallowRef(false)
  let query: MediaQueryList | undefined
  const sync = () => { motion.value = !query?.matches }
  onMounted(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    query = window.matchMedia('(prefers-reduced-motion: reduce)')
    sync()
    query.addEventListener?.('change', sync)
  })
  onBeforeUnmount(() => query?.removeEventListener?.('change', sync))
  return motion
}

interface FrameBox extends Box {
  id: string
  ids: string[]
  color: string
  title: string
  caption: string
  count: string
  tag: Box
}

// Frame bounds are top-left based. Labels and occupied cards use centre coordinates.
export function frameLayout(
  frames: ReadonlyMap<string, WorkspaceFrame> | undefined,
  points: ReadonlyMap<string, Point>, width: number, height: number, relations: readonly RelationSpec[],
) {
  const result: FrameBox[] = []
  if (!frames?.size || !points.size) return result
  const occupied = Array.from(points.values(), p => ({ ...p, w: width, h: height }))
  const columns = relations.flatMap(r => {
    const a = points.get(r.source), b = points.get(r.target)
    if (!a || !b || a.x !== b.x || a.y === b.y) return []
    return [{ x: a.x, top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) }]
  }).sort((a, b) => a.x - b.x)
  for (const [id, { members, color, title }] of frames) {
    const ids = members.filter(key => points.has(key))
    if (!ids.length) continue
    const xs = ids.map(key => points.get(key)!.x), ys = ids.map(key => points.get(key)!.y)
    const x = Math.min(...xs) - width / 2 - 16, y = Math.min(...ys) - height / 2 - 39
    const w = Math.max(...xs) + width / 2 + 16 - x, h = Math.max(...ys) + height / 2 + 13 - y
    const count = ids.length === members.length ? String(ids.length) : ids.length + '/' + members.length
    const caption = truncate(title, Math.min(30, Math.floor((w - 49 - count.length * 7) / 6)))
    const tw = Math.min(w - 16, Array.from(caption).reduce((sum, c) => sum + (c.charCodeAt(0) > 255 ? 12 : 7), 32 + count.length * 7))
    const tag = { x: x + 8 + tw / 2, y: y + 14, w: tw, h: 23 }
    // In top-down layouts, keep the original position unless a vertical
    // connection crosses the title and an adjacent gap can hold it.
    let left = x + 8
    for (const line of columns) {
      if (line.top < tag.y && line.bottom > tag.y && line.x + 7 > left && line.x - 7 < left + tw) {
        left = line.x + 7
      }
    }
    if (left + tw <= x + w - 8) tag.x = left + tw / 2
    // Move a crowded title above the obstructing card or earlier title.
    for (const box of occupied.sort((a, b) => b.y - b.h / 2 - (a.y - a.h / 2))) {
      if (Math.abs(tag.x - box.x) * 2 < tag.w + box.w + 6 && Math.abs(tag.y - box.y) * 2 < tag.h + box.h + 6) {
        tag.y = box.y - (box.h + tag.h) / 2 - 4
      }
    }
    occupied.push(tag)
    result.push({ id, ids, color, title, count, caption, tag, x, y, w, h })
  }
  return result
}

export function fitFrames(view: Box, frames: FrameBox[]) {
  if (!frames.length) return view
  const x = Math.min(view.x, ...frames.map(g => g.x - 12))
  const y = Math.min(view.y, ...frames.map(g => g.tag.y - 28))
  const w = Math.max(view.x + view.w, ...frames.map(g => g.x + g.w + 12)) - x
  const h = Math.max(view.y + view.h, ...frames.map(g => g.y + g.h + 12)) - y
  return { x, y, w, h }
}

export function drawFrames(
  frames: FrameBox[], selected: Set<string>, select: (ids: string[]) => void,
  down: (e: PointerEvent, id: string, ids: string[]) => void,
) {
  const backgrounds: VNode[] = [], titles: VNode[] = []
  for (const { id, ids, color, title, count, caption, tag, x, y, w, h: height } of frames) {
    const active = String(ids.every(key => selected.has(key)))
    const attrs = { key: id, 'data-frame-id': id, 'data-count': count }
    backgrounds.push(h('rect', {
      class: 'ec-frame', ...attrs, x, y, width: w, height, rx: 15, fill: color, stroke: color, 'data-active': active,
    }))
    const label = title + ' · ' + count
    titles.push(h('g', {
      class: 'ec-frame-title', ...attrs, role: 'button', tabindex: 0,
      'aria-label': label, 'aria-pressed': active, style: { '--ec-frame': color },
      transform: 'translate(' + (tag.x - tag.w / 2) + ' ' + tag.y + ')',
      onPointerdown: (e: PointerEvent) => down(e, id, ids),
      onKeydown: (e: KeyboardEvent) => trigger(e, () => select(ids)),
      onClick: (e: MouseEvent) => { if (!e.detail) select(ids) },
    }, [
      h('title', label),
      h('rect', { y: -tag.h / 2, width: tag.w, height: tag.h, rx: 7 }),
      h('circle', { cx: 10, cy: 0, r: 3, fill: color }),
      h('text', { x: 18, y: 4 }, caption),
      h('text', { class: 'ec-frame-count', x: tag.w - 7, y: 4, 'text-anchor': 'end' }, count),
    ]))
  }
  return { backgrounds, titles }
}

type EdgePaint = ReturnType<typeof workspaceEdge<VNode | VNode[]>>

function edgeLabel(id: string, label: string, line: Line, occupied: Box[], flowing: boolean, render: EdgePaint['label']) {
  const caption = truncate(label, 10)
  const w = Array.from(caption).reduce((sum, c) => sum + (c.charCodeAt(0) > 255 ? 12 : 6), 12)
  const candidates = 'points' in line ? [{ x: line.x, y: line.y }, ...line.points.slice(1).map((p, i) =>
    ({ x: (line.points[i].x + p.x) / 2, y: (line.points[i].y + p.y) / 2 }))]
    : [0.5, 0.38, 0.62, 0.27, 0.73].map(t => line.at(t))
  if (flowing) {
    const start = 'points' in line ? line.points[0] : line.at(0)
    const horizontal = Math.abs(line.end.x - start.x) >= Math.abs(line.end.y - start.y)
    const dx = horizontal ? 0 : w / 2 + 6, dy = horizontal ? -13 : 0
    for (const p of candidates.slice()) {
      candidates.push({ x: p.x - dx, y: p.y - dy })
      p.x += dx
      p.y += dy
    }
  }
  const at = candidates.find(p => occupied.every(n =>
    Math.abs(p.x - n.x) * 2 > w + n.w + 6 || Math.abs(p.y - n.y) * 2 > 24 + n.h)) ?? candidates[0]
  occupied.push({ ...at, w, h: 18 })
  return h('g', { class: 'ec-edge-label', 'data-edge-id': id, transform: 'translate(' + at.x + ' ' + at.y + ')' },
    render ? [h('g', { class:'ec-edge-content' }, render(w, 18))] : [
      h('rect', { x: -w / 2, y: -9, width: w, height: 18, rx: 5 }),
      h('text', { 'text-anchor': 'middle', y: 3.5 }, caption),
    ])
}

export function drawEdge(
  id: string, index: number, line: Line, routing: WorkspaceRouting,
  paint: EdgePaint, active: boolean, near: boolean,
  tip: string, label: string | undefined, occupied: Box[], motion: boolean, select: () => void,
) {
  const { style, width, pattern, flow, duration, dash, overlay } = paint
  const color = style?.color
  const { d, end, angle } = line
  return h('g', {
    key: id, class: 'ec-edge', role: 'button', tabindex: 0,
    'data-edge-id': id, 'data-near': String(near), 'data-routing': routing,
    'data-blocked': 'blocked' in line ? String(line.blocked) : undefined,
    'data-color': color, 'data-pattern': pattern, 'data-width': width, 'data-base-width': style?.width ?? 1.6, 'data-flow': flow ?? 'off',
    style: color ? { '--ec-custom-line': color } : undefined,
    'aria-pressed': String(active), 'aria-label': tip, onClick: select,
    onKeydown: (e: KeyboardEvent) => trigger(e, select),
  }, [
    h('title', tip),
    active && h('path', { class: 'ec-selection', d, 'stroke-width': width + 6 }),
    h('path', { class: 'ec-link', d, 'stroke-width': width, 'stroke-dasharray': dash,
      'stroke-linecap': pattern === 'dotted' ? 'round' : 'butt' }),
    overlay && h('g', { class:'ec-edge-overlay', 'pointer-events':'none', 'aria-hidden':'true' }, overlay),
    flow === undefined && (near || active) && h('path', { class: 'ec-flow', d }),
    h('path', { class: 'ec-arrow', d: 'M0 0 -10 -5 -8 0 -10 5Z',
      transform: 'translate(' + end.x + ' ' + end.y + ') rotate(' + angle + ') scale(' + Math.max(1, width * 0.23) + ')' }),
    duration > 0 && motion && h('g', { class: 'ec-particle', 'data-edge-id': id, 'aria-hidden': 'true' }, [
      h('animateMotion', { path: d, dur: duration + 's', begin: -(index % 7) * 0.31 + 's', repeatCount: 'indefinite' }),
      h('circle', { r: 6 + width / 2, opacity: 0.22 }),
      h('circle', { r: 3 + width / 3, stroke: 'var(--ec-base)', 'stroke-width': 1 }),
      h('circle', { r: 1.4, fill: 'var(--ec-ink)' }),
    ]),
    label !== undefined && edgeLabel(id, label, line, occupied, duration > 0, paint.label),
  ])
}
