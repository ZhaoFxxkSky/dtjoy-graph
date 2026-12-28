import type { WorkspacePosition } from './workspace.js'

/** An axis-aligned card with centre coordinates and full width and height. */
export interface WorkspaceBox extends WorkspacePosition {
  w: number
  h: number
}

export interface WorkspaceRoute {
  /** Ordered orthogonal polyline including both endpoints. */
  points: WorkspacePosition[]
  /** SVG path. Rounded routers also use quadratic bends. */
  d: string
  /** Arrow tip and final segment direction in degrees. */
  end: WorkspacePosition
  angle: number
  /** Suggested label centre on the polyline. */
  x: number
  y: number
  /** True only when routing failed and the fallback may intersect a card. */
  blocked: boolean
}

/** Signed lane displacement in world pixels, independent of traversal direction. */
export type WorkspaceRouter = (source: string, target: string, lane?: number) => WorkspaceRoute

type Point = WorkspacePosition

interface Card extends WorkspaceBox {
  left: number
  right: number
  top: number
  bottom: number
}

function contains(outer: Card, inner: Card) {
  return outer.left <= inner.left && outer.right >= inner.right && outer.top <= inner.top && outer.bottom >= inner.bottom
}

// Use the requested offset for the usual lanes and gently compress large
// bundles towards the corners, keeping the port inside its side of the card.
function offset(lane: number, size: number) {
  const limit = size * 0.45
  const linear = limit * 0.7
  if (Math.abs(lane) <= linear) return lane
  const tail = limit - linear
  return Math.sign(lane) * (limit - tail * (tail / (Math.abs(lane) - linear + tail)))
}

function port(card: Card, horizontal: boolean, sign: number, lane: number, gap = 0): Point {
  return horizontal
    ? { x: (sign > 0 ? card.right : card.left) + sign * gap, y: card.y + offset(lane, card.h) }
    : { x: card.x + offset(lane, card.w), y: (sign > 0 ? card.bottom : card.top) + sign * gap }
}

function clear(cards: Card[], start: Point, end: Point, a: Card, b: Card) {
  const x1 = Math.min(start.x, end.x), x2 = Math.max(start.x, end.x)
  const y1 = Math.min(start.y, end.y), y2 = Math.max(start.y, end.y)
  for (const card of cards) {
    const space = card === a || card === b ? 0 : 4
    if (x2 > card.left - space && x1 < card.right + space &&
        y2 > card.top - space && y1 < card.bottom + space) return false
  }
  return true
}

function visible(cards: Card[], points: Point[], a: Card, b: Card) {
  for (let i = 1; i < points.length; i++) {
    if (!clear(cards, points[i - 1], points[i], a, b)) return false
  }
  return true
}

function simplify(points: Point[]) {
  const result: Point[] = []
  for (const p of points) {
    const last = result[result.length - 1], prev = result[result.length - 2]
    if (last && last.x === p.x && last.y === p.y) continue
    if (prev && ((prev.x === last.x && p.x === last.x) || (prev.y === last.y && p.y === last.y))) result.pop()
    result.push(p)
  }
  return result
}

// Prefer a central horizontal stretch where a typical 64 x 18 label fits.
export function describe(points: Point[], cards: WorkspaceBox[], blocked: boolean): WorkspaceRoute {
  const end = points[points.length - 1], before = points[points.length - 2]
  const angle = end.x === before.x ? (end.y > before.y ? 90 : -90) : end.x > before.x ? 0 : 180
  let d = 'M' + points[0].x + ' ' + points[0].y
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const p = points[i], q = points[i - 1]
    total += Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
    d += ' L' + p.x + ' ' + p.y
  }
  let best = Infinity, x = end.x, y = end.y, distance = 0
  for (let i = 1; i < points.length; i++) {
    const p = points[i], q = points[i - 1]
    const length = Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
    for (const t of [0.5, 0.25, 0.75]) {
      const u = q.x + (p.x - q.x) * t, v = q.y + (p.y - q.y) * t
      let score = Math.abs(distance + t * length - total / 2) + (p.y === q.y ? 0 : 36)
      score += Math.max(0, 36 - Math.min(t, 1 - t) * length) * 2
      if (score >= best) continue
      for (const card of cards) {
        if (Math.abs(card.x - u) < card.w / 2 + 34 && Math.abs(card.y - v) < card.h / 2 + 11) {
          score += total + 120
          break
        }
      }
      if (score < best) { best = score; x = u; y = v }
    }
    distance += length
  }
  return { points, d, angle, end, x, y, blocked }
}

// Facing ports with a shared middle rail. The same lane sign always refers to
// the same world axis, even if the source and target are interchanged.
function direct(a: Card, b: Card, horizontal: boolean, lane: number) {
  const sign = (horizontal ? b.x - a.x : b.y - a.y) >= 0 ? 1 : -1
  const p = port(a, horizontal, sign, lane), q = port(b, horizontal, -sign, lane, 3)
  const u = horizontal ? p.x : p.y, v = horizontal ? q.x : q.y
  const mid = (u + v) / 2 + offset(lane, Math.max(0, Math.abs(v - u) - 20))
  return horizontal
    ? [p, { x: mid, y: p.y }, { x: mid, y: q.y }, q]
    : [p, { x: p.x, y: mid }, { x: q.x, y: mid }, q]
}

function around(a: Card, b: Card, horizontal: boolean, sign: number, lane: number) {
  const p = port(a, horizontal, sign, lane), q = port(b, horizontal, sign, lane, 3)
  const gap = sign * 22 + offset(lane, 26)
  if (horizontal) {
    const x = (sign > 0 ? Math.max(a.right, b.right) : Math.min(a.left, b.left)) + gap
    return [p, { x, y: p.y }, { x, y: q.y }, q]
  }
  const y = (sign > 0 ? Math.max(a.bottom, b.bottom) : Math.min(a.top, b.top)) + gap
  return [p, { x: p.x, y }, { x: q.x, y }, q]
}

function loop(a: Card, b: Card, sx: number, sy: number, lane: number, reach: number) {
  const p = port(a, true, sx, lane), q = port(b, false, sy, lane, 3)
  const x = (sx > 0 ? Math.max(a.right, b.right) : Math.min(a.left, b.left)) + sx * reach
  const y = (sy > 0 ? Math.max(a.bottom, b.bottom) : Math.min(a.top, b.top)) + sy * reach
  return [p, { x, y: p.y }, { x, y }, { x: q.x, y }, q]
}

function simple(cards: Card[], a: Card, b: Card, lane: number) {
  if (a === b) {
    const side = lane < 0 ? -1 : 1
    for (const reach of [28 + Math.min(50, Math.abs(lane)), 12]) {
      for (const sx of [side, -side]) for (const sy of [-side, side]) {
        const points = loop(a, b, sx, sy, lane, reach)
        if (visible(cards, points, a, b)) return points
      }
    }
    // A single exposed side is enough for a compact U-shaped self loop.
    for (const horizontal of [true, false]) for (const sign of [side, -side]) {
      const span = (horizontal ? a.h : a.w) / 4
      const shift = offset(lane, span)
      const p = port(a, horizontal, sign, shift - span), q = port(a, horizontal, sign, shift + span, 3)
      const u = port(a, horizontal, sign, shift - span, 14), v = port(a, horizontal, sign, shift + span, 14)
      const path = [p, u, v, q]
      if (visible(cards, path, a, b)) return path
    }
    return
  }
  const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y)
  const gaps = [dx - (a.w + b.w) / 2, dy - (a.h + b.h) / 2]
  const primary = dx >= dy
  for (const horizontal of [primary, !primary]) {
    if (gaps[horizontal ? 0 : 1] < 14) continue
    const points = direct(a, b, horizontal, lane)
    if (visible(cards, points, a, b)) return points
  }
  if (gaps[0] > 14 && gaps[1] > 14) {
    for (const horizontal of [primary, !primary]) {
      const sx = Math.sign(b.x - a.x), sy = Math.sign(b.y - a.y)
      const p = port(a, horizontal, horizontal ? sx : sy, lane)
      const q = port(b, !horizontal, horizontal ? -sy : -sx, lane, 3)
      const points = [p, horizontal ? { x: q.x, y: p.y } : { x: p.x, y: q.y }, q]
      if (visible(cards, points, a, b)) return points
    }
  }
  const side = lane > 0 ? 1 : -1
  for (const horizontal of [!primary, primary]) {
    if (horizontal ? gaps[1] < 0 : gaps[0] < 0) continue
    for (const sign of [side, -side]) {
      const points = around(a, b, horizontal, sign, lane)
      if (visible(cards, points, a, b)) return points
    }
  }
}

type Search = (a: Card, b: Card) => Point[] | undefined
interface Sockets { start: Point; end: Point; target: Card }

// Build a compressed grid only for routes that need more than the simple bends.
// Each box contributes its two padded sides and an interior coordinate on each
// axis. An adjacent pair of free grid points cannot straddle a blocked interval.
function channels(cards: Card[], lane: number, pad: number, sockets?: Sockets): Search {
  // Even at minimum clearance the final lead must approach the input from its left.
  const west = (card: Card) => card === sockets?.target ? Math.min(card.left - pad, sockets.end.x - 2) : card.left - pad
  const axis = (horizontal: boolean) => {
    const coords = new Set<number>()
    if (sockets && !horizontal) coords.add(sockets.start.y).add(sockets.end.y)
    for (const card of cards) {
      coords.add(horizontal ? west(card) : card.top - pad)
      coords.add((horizontal ? card.right : card.bottom) + pad)
      coords.add(horizontal ? card.x + offset(lane, card.w) : card.y + offset(lane, card.h))
    }
    const values = [...coords].sort((a, b) => a - b)
    const indices = new Map(values.map((v, i) => [v, i + 1]))
    return { values, index: (v: number) => indices.get(v)! }
  }
  const xs = axis(true), ys = axis(false)
  const width = xs.values.length + 2, height = ys.values.length + 2, size = width * height
  // Bound scratch space even if a caller supplies a whole large graph to the local editor router.
  if (size > 1_000_000) return () => undefined
  const wall = new Uint8Array(size)
  wall.fill(1, 0, width)
  wall.fill(1, size - width)
  for (let y = 1; y < height - 1; y++) wall[y * width] = wall[(y + 1) * width - 1] = 1
  for (const card of cards) {
    const left = xs.index(west(card)), right = xs.index(card.right + pad)
    const top = ys.index(card.top - pad), bottom = ys.index(card.bottom + pad)
    for (let y = top + 1; y < bottom; y++) wall.fill(1, y * width + left + 1, y * width + right)
  }
  const flags = new Uint8Array(size), previous = new Int32Array(size), queue = new Int32Array(size)
  return (a, b) => {
    flags.set(wall)
    previous.fill(-1)
    let count = 0
    const starts = new Map<number, Point>(), goals = new Map<number, Point>()
    function seed(tip: Point, lead: Point, goal: boolean) {
      const at = ys.index(lead.y) * width + xs.index(lead.x)
      if (!Number.isInteger(at) || wall[at] || !clear(cards, tip, lead, a, b)) return
      if (goal) {
        const start = starts.get(at)
        if (start && Math.abs(start.x - tip.x) + Math.abs(start.y - tip.y) <= 3) return
        goals.set(at, tip)
        flags[at] |= 8
      } else {
        starts.set(at, tip)
        previous[at] = -2
        queue[count++] = at
      }
    }
    if (sockets) {
      seed(sockets.start, { x: a.right + pad, y: sockets.start.y }, false)
      seed(sockets.end, { x: west(b), y: sockets.end.y }, true)
    } else for (const card of [a, b]) {
      const other = card === a ? b : a
      const first = Math.abs(a.x - b.x) >= Math.abs(a.y - b.y)
      for (const horizontal of [first, !first]) {
        const toward = (horizontal ? other.x - card.x : other.y - card.y) >= 0 ? 1 : -1
        for (const sign of [toward, -toward]) {
          const tip = port(card, horizontal, sign, lane, card === a ? 0 : 3)
          const lead = port(card, horizontal, sign, lane, pad)
          seed(tip, lead, card === b)
        }
      }
    }
    if (!goals.size) return

    // A breadth-first step spans one unobstructed straight run. Once a whole
    // horizontal (2) or vertical (4) interval has been visited, never rescan it.
    const right = (b.x - a.x || lane) >= 0 ? 1 : -1
    const down = (b.y - a.y || lane) >= 0 ? width : -width
    const recover = (at: number) => {
      const path = [goals.get(at)!]
      for (let j = at; j >= 0; j = previous[j]) {
        path.push({ x: xs.values[j % width - 1], y: ys.values[Math.floor(j / width) - 1] })
        if (previous[j] === -2) path.push(starts.get(j)!)
      }
      return path.reverse()
    }
    for (let i = 0; i < count; i++) if (flags[queue[i]] & 8) return recover(queue[i])
    for (let head = 0; head < count; head++) {
      const at = queue[head]
      if ((flags[at] & 6) === 6) continue
      for (let axis = 2; axis <= 4; axis += 2) {
        if (flags[at] & axis) continue
        const step = axis === 2 ? right : down
        flags[at] |= axis
        for (let sign = 1; sign >= -1; sign -= 2) {
          const delta = sign * step
          for (let j = at + delta; !(flags[j] & 1); j += delta) {
            flags[j] |= axis
            if (previous[j] !== -1) continue
            previous[j] = at
            if (flags[j] & 8) return recover(j)
            queue[count++] = j
          }
        }
      }
    }
    return undefined
  }
}

/** Snapshot a card set for repeated routing. Recreate after a card moves or resizes. */
export function createWorkspaceRouter(boxes: ReadonlyMap<string, WorkspaceBox>): WorkspaceRouter {
  return workspaceRoutes(boxes)
}

// Internal variant accepts a first pass with fixed sockets from workspacePortRoute.
export function workspaceRoutes(boxes: ReadonlyMap<string, WorkspaceBox>) {
  const index = new Map<string, Card>()
  for (const [id, box] of boxes) {
    if (typeof id !== 'string' || !box) throw new TypeError('Invalid workspace card')
    const { x, y, w, h } = box
    if (![x, y, w, h].every(n => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER) || w <= 0 || h <= 0) {
      throw new RangeError('Invalid workspace card geometry')
    }
    const left = x - w / 2, right = x + w / 2, top = y - h / 2, bottom = y + h / 2
    if (left >= right || top >= bottom) throw new RangeError('Degenerate workspace card')
    index.set(id, { x, y, w, h, left, right, top, bottom })
  }
  const cards = [...index.values()]
  const grids = new Map<number, Search[]>()
  function search(a: Card, b: Card, lane: number) {
    let pair = grids.get(lane)
    if (!pair) {
      if (grids.size >= 3) grids.delete(grids.keys().next().value!)
      pair = [channels(cards, lane, 17 + offset(lane, 16))]
      grids.set(lane, pair)
    }
    return pair[0](a, b) ?? (pair[1] ??= channels(cards, lane, 4))(a, b)
  }
  return (source: string, target: string, lane = 0, fixed?: WorkspaceRoute) => {
    const a = index.get(source), b = index.get(target)
    if (!a || !b) throw new RangeError('Unknown workspace route endpoint')
    if (!Number.isFinite(lane)) throw new RangeError('Invalid workspace route lane')
    if (fixed) {
      if (!fixed.blocked) return describe(simplify(fixed.points), cards, false)
      const sockets = { start: fixed.points[0], end: fixed.end, target: b }
      for (const pad of [17 + offset(lane, 16), 4]) {
        const path = channels(cards, lane, pad, sockets)(a, b)
        if (path) return describe(simplify(path), cards, false)
      }
      return fixed
    }
    // A contained endpoint has no exposed port. A shared lead would otherwise
    // produce a zero-length turn with an arrow pointing away from the target.
    if (a !== b && (contains(a, b) || contains(b, a))) {
      return describe(loop(a, b, 1, -1, lane, 28), cards, true)
    }
    const path = simple(cards, a, b, lane) ?? (a === b ? undefined : search(a, b, lane))
    if (path) return describe(simplify(path), cards, false)
    const xGap = Math.abs(b.x - a.x) - (a.w + b.w) / 2, yGap = Math.abs(b.y - a.y) - (a.h + b.h) / 2
    const fallback = Math.max(xGap, yGap) < 10
      ? loop(a, b, 1, -1, lane, 28)
      : direct(a, b, xGap >= yGap, lane)
    return describe(simplify(fallback), cards, true)
  }
}
