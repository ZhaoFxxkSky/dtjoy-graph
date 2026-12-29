import {
  createWorkspaceRouter, pickText, relationId, workspacePortRoute, type StrataData, type WorkspaceBox, type WorkspaceSmartRouter,
  manualWorkspaceRoute, type WorkspaceEdgeStyle,
} from '@dtjoy-graph/core/workspace'
import {
  clamp, compact, distance, move, overlap, regular, truncate, type Group, type Point, type Positions,
} from './workspace-geometry.js'

// 先找两张卡片相向的一侧，再分开重复和双向的边。
export function curve(a: Point, b: Point, card: typeof regular, lane: number, preview = false, startH = card.h, endH = card.h) {
  const dx = b.x - a.x, dy = b.y - a.y
  const horizontal = Math.abs(dx) > card.w + 4
  const dir = (horizontal ? dx : dy) > 0 ? 1 : -1
  const cross = horizontal ? Math.min(startH, endH) : card.w
  const offset = clamp(lane * 8, -cross * 0.25, cross * 0.25)
  const bend = clamp((horizontal ? dy : dx) / cross, -1, 1) * cross * 0.23
  const shift = (p: Point, along: number, cross: number) => horizontal ? move(p, along, cross) : move(p, cross, along)
  const start = preview ? move(a, card.w / 2, 0) : shift(a, dir * (horizontal ? card.w : startH) / 2, offset)
  const end = preview ? b : shift(b, -dir * ((horizontal ? card.w : endH) / 2 + (horizontal && dir < 0 && !bend ? 10 : 3)), clamp(offset - bend, -cross * 0.35, cross * 0.35))
  const reach = Math.max(14, Math.abs(horizontal ? end.x - start.x : end.y - start.y) * 0.46)
  const p = preview ? move(start, Math.max(22, Math.abs(dx) / 3), 0) : shift(start, dir * reach, lane * 36 + bend * 0.55)
  const q = preview ? move(b, -20, 0) : shift(end, -dir * reach, lane * 36)
  if (a === b) {
    start.x = a.x + card.w / 2
    start.y = a.y
    end.x = a.x + card.w * 0.23
    end.y = a.y - startH / 2 - 3
    p.x = start.x + 65
    p.y = start.y - 5
    q.x = end.x + 10
    q.y = end.y - 58
  }
  const at = (t: number) => {
    const u = 1 - t
    const coord = (k: 'x' | 'y') => u ** 3 * start[k] + 3 * u * u * t * p[k] + 3 * u * t * t * q[k] + t ** 3 * end[k]
    return { x: coord('x'), y: coord('y') }
  }
  return { d: `M${start.x} ${start.y} C${p.x} ${p.y} ${q.x} ${q.y} ${end.x} ${end.y}`, at }
}

export function links(data: StrataData, points: Positions, small: boolean, zh: boolean, heights: Map<string, number>,
  frames: Group[], boxes: Map<string,WorkspaceBox>, orthogonal: boolean, smart?: WorkspaceSmartRouter,
  styles?: ReadonlyMap<string, WorkspaceEdgeStyle>, original?: StrataData) {
  const router = orthogonal ? createWorkspaceRouter(boxes) : undefined
  const card = small ? compact : regular
  const nodes = [...points.values()]
  const occupied = [...boxes.values()]
  occupied.push(...frames.map(g => g.tag))
  const groups = new Map<string, string[]>()
  const edges = data.relations.map(r => {
    const id = relationId(r)
    const key = JSON.stringify([r.source, r.target].sort())
    const group = groups.get(key) ?? []
    group.push(id)
    groups.set(key, group)
    return { r, group, id }
  })
  return edges.flatMap(({ r, group, id }) => {
    const a = points.get(r.source), b = points.get(r.target)
    if (!a || !b) return []
    const lane = group.indexOf(id) - (group.length - 1) / 2
    const text = truncate(r.type || pickText(r.label, zh ? 'zh-CN' : 'en') || (zh ? '关联' : 'link'), small ? 3.65 : 5.25)
    const w = Array.from(text).reduce((sum, c) => sum + (c.charCodeAt(0) > 255 ? 11 : 6.1), 9)
    const routed = manualWorkspaceRoute(data, r, boxes, styles?.get(id)?.waypoints, original) ?? smart?.(r, lane * 12)
    const path = routed ?? workspacePortRoute(data, r, boxes, lane * 12, orthogonal) ?? router?.(r.source, r.target, lane * 12)
    if (path) {
      const spans = path.points.slice(1).map((end,i)=>{
        const start = path.points[i]
        return { start, end, horizontal:start.y === end.y, length:distance(start,end) }
      }).sort((a,b)=>b.length-a.length)
      let box = {x:path.x, y:path.y, w, h:18}
      let horizontal = spans[0]?.horizontal ?? true
      let placed = false
      for (const span of spans) {
        const {start, end} = span
        if (span.length < (span.horizontal ? w : 18) + 6) continue
        for (const t of [.5,.32,.68,.2,.8]) {
          const candidate = { ...box, x:start.x+(end.x-start.x)*t, y:start.y+(end.y-start.y)*t }
          if (occupied.some(existing=>overlap(existing,candidate))) continue
          box = candidate
          horizontal = span.horizontal
          placed = true
          break
        }
        if (placed) break
      }
      occupied.push(box)
      return [{ ...r, relation:r, id, text, box, d:path.d, horizontal, blocked:path.blocked,
        routePoints:path.points, obstacleIds:routed?.obstacleIds ?? [] }]
    }
    const route = (offset: number) => curve(a, b, card, offset, false, heights.get(r.source), heights.get(r.target))
    let line = route(lane)
    // 拖动和插入后，直线可能穿过无关卡片。试两侧弧线，优先往画布内部绕。
    const blocked = (path: typeof line) => {
      for (let i = 1; i < 16; i++) {
        const p = path.at(i / 16)
        if (nodes.some(q => q !== a && q !== b && Math.abs(p.x - q.x) < card.w / 2 + 5 && Math.abs(p.y - q.y) < card.h / 2 + 5)) return true
      }
      return false
    }
    if (a !== b && blocked(line)) {
      const axis = Math.abs(a.x - b.x) > card.w + 4 ? 'y' : 'x'
      const side = nodes.reduce((sum, p) => sum + p[axis] - (a[axis] + b[axis]) / 2, 0) >= 0 ? 1 : -1
      const amount = ((axis === 'y' ? card.h : card.w) / 2 + 20) / 27
      for (const direction of [side, -side]) {
        const alternative = route(lane + direction * amount)
        if (!blocked(alternative)) { line = alternative; break }
      }
    }
    const { d, at } = line
    let box = { ...at(0.5), w, h: 18 }
    for (const t of [0.5, 0.38, 0.62, 0.27, 0.73]) {
      const candidate = { ...box, ...at(t) }
      if (!occupied.some(existing => overlap(existing, candidate))) { box = candidate; break }
    }
    occupied.push(box)
    return [{ ...r, relation:r, id, text, box, d, blocked:false, routePoints:[] as Point[], obstacleIds:[] as string[],
      horizontal: Math.abs(a.x - b.x) > Math.abs(a.y - b.y) }]
  })
}
