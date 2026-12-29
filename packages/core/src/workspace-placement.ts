import type { WorkspacePosition as Point } from './workspace.js'
import type { Vertex } from './workspace-layout.js'

// The discovery parent is unique even for cycles and multiple incoming links.
// Count leaves bottom-up, then reserve disjoint horizontal intervals for each subtree.
export function tree(nodes: Vertex[]) {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    node.score = Math.max(1, node.score)
    if (node.parent) node.parent.score += node.score
  }
  for (const node of nodes) {
    node.x = node.depth
    let start = node.y - node.score / 2
    for (const child of node.neighbours) {
      if (child.parent !== node) continue
      child.y = start + child.score / 2
      start += child.score
    }
  }
}

// One cell per centre spacing. A user may pin several cards to identical or
// overlapping points. Keep every pin, and reject colliding candidates for new cards.
function occupancy() {
  const cells = new Map<string, Point[]>()
  let overflow: { x:number; y:number; slot:number } | undefined
  function add(p: Point) {
    const key = Math.floor(p.x) + ':' + Math.floor(p.y)
    const cell = cells.get(key)
    if (cell) cell.push(p)
    else cells.set(key, [p])
    return p
  }
  function free(x: number, y: number) {
    const col = Math.floor(x), row = Math.floor(y)
    for (let i = -1; i <= 1; ++i) for (let j = -1; j <= 1; ++j) {
      const near = cells.get((col + i) + ':' + (row + j))
      if (!near) continue
      for (const p of near) if (Math.abs(x - p.x) < .999999 && Math.abs(y - p.y) < .999999) return false
    }
    return true
  }
  function place(x: number, y: number) {
    if (free(x, y)) return add({ x, y })
    // Prefer perpendicular offsets before changing the rank.
    for (let radius = 1; radius <= 6; ++radius) {
      for (let i = 0; i <= radius; ++i) {
        const j = radius - i
        for (const a of i ? [i, -i] : [0]) for (const b of j ? [j, -j] : [0]) {
          if (free(x+a, y+b)) return add({ x:x+a, y:y+b })
        }
      }
    }
    // Share a square spiral across crowded inserts so large hubs stay compact.
    // Occupancy only grows, so rejected slots never need to be visited again.
    if (!overflow) {
      if (Math.max(Math.abs(x), Math.abs(y)) > 1e12) throw new RangeError('Workspace coordinates overflow')
      overflow = { x:Math.round(x), y:Math.round(y), slot:0 }
    }
    while (true) {
      const i = ++overflow.slot
      const r = Math.ceil((Math.sqrt(i + 1) - 1) / 2)
      const side = i - (2*r - 1)**2
      const t = side % (2*r) - r
      const px = overflow.x + (side < 2*r ? t : side < 4*r ? r : side < 6*r ? -t : -r)
      const py = overflow.y + (side < 2*r ? -r : side < 4*r ? t : side < 6*r ? r : -t)
      if (free(px, py)) return add({ x:px, y:py })
    }
  }
  return { add, place }
}

// Deterministic spring relaxation in grid units. The first vertex anchors the
// component. For large components, sample distant charges on a rotating stride
// and keep all actual springs. The final spatial index enforces card separation.
export function force(nodes: Vertex[]) {
  const count = nodes.length
  const rounds = count > 500 ? 24 : 64
  const stride = Math.ceil(count / 80)
  const velocity = new Float64Array(count * 2)
  for (let i = 1; i < count; ++i) {
    const angle = (i - 1) * 2.399963229728653
    nodes[i].x = Math.sqrt(i) * Math.cos(angle)
    nodes[i].y = Math.sqrt(i) * Math.sin(angle)
  }
  for (let pass = 0; pass < rounds; ++pass) {
    const heat = 1 - pass / rounds
    for (let i = 1; i < count; ++i) {
      const v = nodes[i]
      let fx = -v.x * .025, fy = -v.y * .025
      for (const u of v.neighbours) {
        const dx = u.x - v.x, dy = u.y - v.y
        const k = .28 * (1 - 1.35 / Math.max(.01, Math.hypot(dx, dy))) / v.neighbours.length
        fx += dx * k
        fy += dy * k
      }
      for (let j = (pass + i) % stride; j < count; j += stride) {
        if (i === j) continue
        const dx = v.x - nodes[j].x, dy = v.y - nodes[j].y
        const d2 = dx*dx + dy*dy + .04
        const k = .32 * stride / (d2 * Math.sqrt(d2))
        fx += dx * k
        fy += dy * k
      }
      const factor = Math.min(1, .72 / Math.max(.01, Math.hypot(fx, fy))) * heat
      velocity[i*2] = velocity[i*2] * .52 + fx * factor
      velocity[i*2+1] = velocity[i*2+1] * .52 + fy * factor
    }
    for (let i = 1; i < count; ++i) {
      nodes[i].x += velocity[i*2]
      nodes[i].y += velocity[i*2+1]
    }
  }
  const meanSquare = nodes.reduce((sum, v) => sum + v.x*v.x + v.y*v.y, 0) / count
  const spread = Math.max(1, Math.sqrt(.4 * count / Math.max(1, meanSquare)))
  const grid = occupancy()
  for (const v of nodes) {
    const p = grid.place(v.x * spread, v.y * spread)
    v.x = p.x
    v.y = p.y
  }
}

// The automatic layout contains the additions and their immediate anchors only.
// Propagate the displacement of known neighbours outwards, one hop at a time.
// Store exact input coordinates separately so normalization never rounds a pin.
export function extend(vertices: Vertex[], fixed: Float64Array, sx: number, sy: number, vertical: boolean) {
  const grid = occupancy()
  const queue: Vertex[] = []
  const positions = new Map<Vertex, Point>()
  const seen = new Set<Vertex>()
  vertices.forEach((v, i) => {
    const x = fixed[2*i], y = fixed[2*i+1]
    if (Number.isNaN(x)) return
    const u = x / sx, w = y / sy
    positions.set(v, grid.add(vertical ? { x:w, y:u } : { x:u, y:w }))
    seen.add(v)
    if (v.neighbours.length) queue.push(v)
  })
  const byId = (a: Vertex, b: Vertex) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  queue.sort(byId)
  for (let i = 0; i < queue.length; i++) {
    for (const next of queue[i].neighbours) {
      if (seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  for (const v of vertices.filter(v => !seen.has(v)).sort(byId)) queue.push(v)
  for (const v of queue) {
    if (positions.has(v)) continue
    let x = 0, y = 0, n = 0
    for (const u of v.neighbours) {
      const p = positions.get(u)
      if (!p) continue
      x += p.x - u.x
      y += p.y - u.y
      n++
    }
    positions.set(v, grid.place(v.x + x / (n || 1), v.y + y / (n || 1)))
  }
  for (const [v, p] of positions) {
    v.x = p.x
    v.y = p.y
  }
}
