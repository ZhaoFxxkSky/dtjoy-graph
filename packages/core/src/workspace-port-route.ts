import type { StrataData, RelationSpec } from './types.js'
import type { WorkspacePosition as Point } from './workspace.js'
import { describe, type WorkspaceBox, type WorkspaceRoute } from './workspace-routing.js'
import { workspacePortOffset } from './workspace-ports.js'

export function socket(p: WorkspaceBox, names: readonly string[] | undefined, name: string | undefined, side: number) {
  const index = name === undefined ? 0 : Math.max(0, names?.indexOf(name) ?? 0)
  return {
    x: p.x + side * (p.w / 2 + (side < 0 ? (names?.length ? 7 : 3) : 0)),
    y: p.y + workspacePortOffset(index, names?.length || 1, p.h),
  }
}

// Preserve horizontal entry and exit even for reverse connections and loops.
export function rounded(points: Point[], obstacles?: readonly WorkspaceBox[]) {
  const coords = (p:Point) => p.x + ' ' + p.y
  let d = 'M' + coords(points[0])
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], a = points[i-1], b = points[i+1]
    let radius = Math.min(9, Math.hypot(a.x-p.x,a.y-p.y)/2, Math.hypot(b.x-p.x,b.y-p.y)/2)
    // A quadratic stays in the convex hull of its controls. Bound its entire
    // corner square by the nearest card, including the source and target.
    if (obstacles) for (const card of obstacles) {
      const clearance = Math.max(Math.abs(p.x-card.x)-card.w/2, Math.abs(p.y-card.y)-card.h/2)
      radius = Math.min(radius, clearance)
    }
    if (radius <= 0) {
      d += ' L' + coords(p)
      continue
    }
    const shift = (q:Point) => coords({ x:p.x + Math.sign(q.x-p.x)*radius, y:p.y + Math.sign(q.y-p.y)*radius })
    d += ' L' + shift(a) + ' Q' + coords(p) + ' ' + shift(b)
  }
  return d + ' L' + coords(points[points.length-1])
}

/**
 * Named sockets have fixed sides. For ordinary edges return undefined so the
 * existing automatic router can choose any side. Curves round the polyline bends.
 */
export function workspacePortRoute(
  data: StrataData, edge: RelationSpec, boxes: ReadonlyMap<string, WorkspaceBox>,
  lane = 0, orthogonal = false,
): WorkspaceRoute | undefined {
  const outputs = data.nodes.find(n => n.id === edge.source)?.ports?.outputs
  const inputs = data.nodes.find(n => n.id === edge.target)?.ports?.inputs
  return routePortPair(edge, boxes, lane, orthogonal, outputs, inputs)
}

export function routePortPair(
  edge: RelationSpec, boxes: ReadonlyMap<string, WorkspaceBox>, lane: number, orthogonal: boolean,
  outputs?: readonly string[], inputs?: readonly string[],
): WorkspaceRoute | undefined {
  if (!outputs?.length && !inputs?.length) return
  const a = boxes.get(edge.source), b = boxes.get(edge.target)
  if (!a || !b) return
  const start = socket(a, outputs, edge.sourcePort, 1)
  const end = socket(b, inputs, edge.targetPort, -1)
  const cards = [...boxes.values()]
  const gap = end.x - start.x
  const spread = (max:number) => max * (Math.abs(lane)/(Math.abs(lane)+max))
  const delta = spread(18)
  let chosen: Point[] | undefined
  let fallback: Point[] | undefined
  function consider(points: Point[]) {
    if (chosen) return
    const path = points.filter((p, i) => !i || p.x !== points[i-1].x || p.y !== points[i-1].y)
    if (path.length < 2) return
    fallback ??= path
    for (let i=1; i<path.length; i++) {
      const p = path[i-1], q = path[i]
      for (const card of cards) {
        const margin = card === a || card === b ? 0 : 5
        if (Math.max(p.x,q.x) > card.x-card.w/2-margin && Math.min(p.x,q.x) < card.x+card.w/2+margin &&
            Math.max(p.y,q.y) > card.y-card.h/2-margin && Math.min(p.y,q.y) < card.y+card.h/2+margin) return
      }
    }
    chosen = path
  }
  if (gap > 0 && (start.y !== end.y || !lane)) {
    const x = start.x + gap/2 + Math.sign(lane)*spread(gap/4)
    consider([start, {x,y:start.y}, {x,y:end.y}, end])
  }
  const above = Math.min(a.y-a.h/2, b.y-b.h/2)-20-delta
  const below = Math.max(a.y+a.h/2, b.y+b.h/2)+20+delta
  const rails = lane > 0 ? [below, above] : [above, below]
  if (Math.abs(a.y-b.y) > (a.h+b.h)/2+24) rails.unshift((a.y+b.y)/2 + Math.sign(lane)*delta)
  if (!chosen) {
    for (const card of cards) rails.push(card.y-card.h/2-12,card.y+card.h/2+12)
    for (const reach of [18+delta, 10]) {
      const lead = gap > 0 ? Math.min(reach, gap/3) : reach
      const x1 = start.x+lead, x2 = end.x-lead
      if (x1 === x2) continue
      for (const y of rails) {
        if (y === start.y || y === end.y) continue
        consider([start, {x:x1,y:start.y}, {x:x1,y}, {x:x2,y}, {x:x2,y:end.y}, end])
        if (chosen) break
      }
      if (chosen) break
    }
  }
  const line = describe(chosen ?? fallback!, cards, !chosen)
  if (!orthogonal) line.d = rounded(line.points)
  return line
}
