import type {
  StrataData, WorkspaceBox, WorkspaceFrame, WorkspaceNodeStyle, WorkspacePosition,
} from '@dtjoy-graph/core/workspace'

export type Point = WorkspacePosition
export type View = Point & { zoom: number }
export type Positions = Map<string, Point>
export type Box = WorkspaceBox
export type Group = Box & { id: string, title: string, caption: string, color: string, ids: string[], count: string, tag: Box }

export const regular = { w: 146, h: 60, dx: 232, dy: 120 }
export const compact = { w: 96, h: 48, dx: 148, dy: 96 }
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const move = (p: Point, x: number, y: number): Point => ({ x: p.x + x, y: p.y + y })
export const world = (p: Point, v: View): Point => ({ x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom })
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const inBounds = (p: Point) => Math.abs(p.x) <= 100_000 && Math.abs(p.y) <= 100_000
export const overlap = (a: Box, b: Box) => Math.abs(a.x - b.x) * 2 < a.w + b.w + 6 && Math.abs(a.y - b.y) * 2 < a.h + b.h + 6

export function truncate(value: string, max: number) {
  let n = 0, text = '', short = ''
  for (const char of value) {
    n += char.charCodeAt(0) > 255 ? 1 : /[ ilrfIt.:]/.test(char) ? 0.31 : /[A-Zwm]/.test(char) ? 0.7 : 0.55
    if (n > max) return short + '…'
    text += char
    if (n <= max - 0.85) short = text
  }
  return text
}

export function boxBetween(a: Point, b: Point): Box {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

// Match the SVG hit rectangle even after the canvas captures the pointer.
export function portHalfHeight(count: number, height: number, radius: number) {
  return count > 1 ? Math.min(11, height / (2 * count)) : radius
}

// 小图上交换格子，优先避开穿过其它卡片的连线，其次减少交叉和逆向。相同输入总有相同位置。
export function arrange(data: StrataData, small: boolean): Positions {
  const n = data.nodes.length
  const cols = Math.max(1, Math.ceil(Math.sqrt(n * (small ? 0.62 : 1.12))))
  const cells = Array.from({ length: cols * Math.ceil(n / cols) }, (_, i) => ({ x: i % cols, y: Math.floor(i / cols) }))
  const { dx, dy } = small ? compact : regular
  if (n > 18 || data.relations.length > 50) {
    return new Map(data.nodes.map(({ id }, i) => [id, { x: cells[i].x * dx, y: cells[i].y * dy }]))
  }
  const index = new Map(data.nodes.map((node, i) => [node.id, i]))
  const pairs = data.relations.flatMap(r => {
    const a = index.get(r.source), b = index.get(r.target)
    return a === undefined || b === undefined || a === b ? [] : [[a, b] as const]
  })
  const side = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const slots = cells.map((_, i) => i)
  const point = (i: number) => cells[slots[i]]
  function score() {
    let cost = 0
    for (let i = 0; i < pairs.length; i++) {
      const a = point(pairs[i][0]), b = point(pairs[i][1])
      const x = b.x - a.x, y = b.y - a.y
      cost += 3 * (x * x + y * y) + (x < 0 ? 6 : x === 0 ? 1 : 0) + (y < 0 ? 1 : 0)
      if (Math.abs(x) > 1 || Math.abs(y) > 1) {
        for (let j = 0; j < n; j++) {
          const p = point(j)
          if (p !== a && p !== b && side(a, b, p) === 0 && (p.x - a.x) * (p.x - b.x) + (p.y - a.y) * (p.y - b.y) < 0) cost += 38
        }
      }
      for (let j = 0; j < i; j++) {
        const c = point(pairs[j][0]), d = point(pairs[j][1])
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) cost += 17
      }
    }
    return cost
  }
  const swap = (i: number, j: number) => { const a = slots[i]; slots[i] = slots[j]; slots[j] = a }
  let best = score()
  for (let k = 0; k < 10; k++) {
    const before = best
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        swap(i, j)
        const next = score()
        if (next < best) best = next
        else swap(i, j)
      }
    }
    if (before === best) break
  }
  return new Map(data.nodes.map(({ id }, i) => [id, { x: point(i).x * dx, y: point(i).y * dy }]))
}

// 手动摆放过的节点保留在原位。新节点优先放在空格，空格都被占用时从同一列向下找。
export function placeNew(initial: Positions, manual: ReadonlyMap<string, Point>, card: typeof regular): Positions {
  const kept: Positions = new Map()
  for (const id of initial.keys()) {
    const p = manual.get(id)
    // 工作区允许任意有限数。极远坐标会令 SVG 矩阵溢出，当前画布改用空格补位。
    if (p && inBounds(p)) kept.set(id, p)
  }
  if (!kept.size) return initial
  if (kept.size === initial.size) return kept
  const free = (p: Point) => {
    for (const q of kept.values()) if (Math.abs(p.x - q.x) < card.w + 20 && Math.abs(p.y - q.y) < card.h + 12) return false
    return true
  }
  for (const [id, p] of initial) {
    if (kept.has(id)) continue
    let slot = free(p) ? p : [...initial.values()].find(free) ?? p
    while (!free(slot)) slot = move(slot, 0, card.dy)
    kept.set(id, slot)
  }
  return kept
}

export function cardHeights(data: StrataData, nodeStyles: ReadonlyMap<string, WorkspaceNodeStyle>, small: boolean) {
  const card = small ? compact : regular
  return new Map(data.nodes.map(({ id }) => {
    const template = nodeStyles.get(id)?.template
    return [id, template === 'compact' ? (small ? 34 : 40) : template === 'detail' ? (small ? 61 : 74) : card.h]
  }))
}

export function cardBoxes(points: Positions, w: number, heights: Map<string, number>) {
  return new Map<string, WorkspaceBox>(Array.from(points, ([id,p]) => [id, { ...p, w, h: heights.get(id)! }]))
}

export function frameLayout(frames: ReadonlyMap<string, WorkspaceFrame>, points: Positions, heights: Map<string, number>, card: typeof regular) {
  const output: Group[] = []
  for (const [id, frame] of frames) {
    const ids = frame.members.filter(key => points.has(key))
    if (!ids.length) continue
    const xs = ids.map(key => points.get(key)!.x)
    const y = Math.min(...ids.map(key => points.get(key)!.y - heights.get(key)! / 2)) - 16
    const bottom = Math.max(...ids.map(key => points.get(key)!.y + heights.get(key)! / 2)) + 13
    const x = Math.min(...xs) - card.w / 2 - 15
    const w = Math.max(...xs) + card.w / 2 + 15 - x
    const count = ids.length === frame.members.length ? String(ids.length) : ids.length + '/' + frame.members.length
    const title = truncate(frame.title, Math.min(15, (w - 41 - count.length * 7) / 12))
    const tw = Math.min(w - 8, [...title].reduce((width, c) => width + (c.charCodeAt(0) > 255 ? 12 : 7), 32 + count.length * 7))
    const tag = { x: x + 6 + tw / 2, y: y - 1, w: tw, h: 23 }
    for (const previous of output) if (overlap(previous.tag, tag)) tag.y = previous.tag.y - 28
    output.push({ id, title: frame.title, caption: title, ids, count, color: frame.color, x, y, w, h: bottom - y, tag })
  }
  return output
}

export function fit(points: Positions, size: Point, small: boolean, loops: string[], groups: Group[], named: boolean, extents?: Point[]): View {
  const { w, h } = small ? compact : regular
  const nodes = [...points.values()]
  // Reserve both sides before drawing the first connection. Otherwise adding
  // a return path or parallel lane can move the ports as the pointer is released.
  if (named && nodes.length) {
    const xs = nodes.map(p => p.x), ys = nodes.map(p => p.y)
    nodes.push({x:Math.min(...xs)-44, y:Math.min(...ys)-46}, {x:Math.max(...xs)+44, y:Math.max(...ys)+46})
  }
  for (const id of loops) {
    const p = points.get(id)
    if (p) nodes.push(move(p, 54, -48))
  }
  if (extents?.length) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const p of extents) {
      minX = Math.min(minX,p.x); minY = Math.min(minY,p.y)
      maxX = Math.max(maxX,p.x); maxY = Math.max(maxY,p.y)
    }
    // The fit pass already pads node centres by half a card.
    nodes.push({x:minX+w/2,y:minY+h/2},{x:maxX-w/2,y:maxY-h/2})
  }
  const xs = nodes.map(p => p.x), ys = nodes.map(p => p.y)
  const left = Math.min(...xs.map(x => x - w / 2), ...groups.map(g => g.x))
  const top = Math.min(...ys.map(y => y - h / 2), ...groups.map(g => g.tag.y - g.tag.h / 2))
  const right = Math.max(...xs.map(x => x + w / 2), ...groups.map(g => g.x + g.w))
  const bottom = Math.max(...ys.map(y => y + h / 2), ...groups.map(g => g.y + g.h))
  if (!nodes.length) return { x: size.x / 2, y: size.y / 2, zoom: 1 }
  const zoom = Math.max(0.001, Math.min(1.4, Math.max(40, size.x - 36) / (right - left), Math.max(40, size.y - 84) / (bottom - top)))
  return { x: (size.x - (left + right) * zoom) / 2, y: (size.y - 48 - (top + bottom) * zoom) / 2, zoom }
}
