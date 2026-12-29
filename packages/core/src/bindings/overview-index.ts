import type { Dot, Edge } from './overview-scene.js'

export interface Bounds { left: number, top: number, right: number, bottom: number }
export interface Cell { nodes: Dot[], edges: Edge[] }

// Store each object once. A short edge belongs to the upper-left cell of
// its bounding box and can extend one cell to the right and/or down.
// Spanning edges are always tested, even with both endpoints offscreen.
export function createOverviewIndex(nodes: Dot[], edges: Edge[], bounds: Bounds) {
  if (nodes.length < 512) return
  const { left, right, top, bottom } = bounds
  const width = right - left, height = bottom - top
  const cells = Math.ceil(nodes.length / 16)
  const limit = (n: number) => Math.max(1, Math.min(128, Math.ceil(n)))
  const columns = width ? limit(height ? Math.sqrt(cells * width / height) : cells) : 1
  const rows = height ? limit(cells / columns) : 1
  const column = (x: number) => columns === 1 ? 0 :
    Math.max(0, Math.min(columns - 1, Math.floor((x - left) / width * columns)))
  const row = (y: number) => rows === 1 ? 0 :
    Math.max(0, Math.min(rows - 1, Math.floor((y - top) / height * rows)))
  const grid: Cell[] = Array.from({ length: columns * rows }, () => ({ nodes: [], edges: [] }))
  const spanning: Edge[] = []
  for (const n of nodes) grid[row(n.y) * columns + column(n.x)].nodes.push(n)
  for (const edge of edges) {
    const { a, b } = edge
    const x = column(a.x), y = row(a.y), u = column(b.x), v = row(b.y)
    if (Math.abs(x - u) > 1 || Math.abs(y - v) > 1) spanning.push(edge)
    else grid[Math.min(y, v) * columns + Math.min(x, u)].edges.push(edge)
  }

  // Inverting a screen transform can round an exact hit across a cell boundary.
  const dx = Math.max(1, Math.abs(left), Math.abs(right)) * Number.EPSILON * 4
  const dy = Math.max(1, Math.abs(top), Math.abs(bottom)) * Number.EPSILON * 4
  return (area: Bounds, includeEdges: boolean): Cell => {
    const result: Cell = { nodes: [], edges: [] }
    const xMin = area.left - dx, yMin = area.top - dy, xMax = area.right + dx, yMax = area.bottom + dy
    if (xMax < left || xMin > right || yMax < top || yMin > bottom) return result
    const x0 = column(xMin), y0 = row(yMin), x1 = column(xMax), y1 = row(yMax)
    if (!x0 && !y0 && x1 === columns - 1 && y1 === rows - 1) return { nodes, edges: includeEdges ? edges : [] }
    // When most links cross many cells, scanning the original list avoids
    // copying a graph-sized array on every pointer move.
    const scanEdges = includeEdges && spanning.length * 4 > edges.length * 3
    const pad = includeEdges && !scanEdges ? 1 : 0
    for (let y = Math.max(0, y0 - pad); y <= y1; y++) {
      for (let x = Math.max(0, x0 - pad); x <= x1; x++) {
        const cell = grid[y * columns + x]
        if (x >= x0 && y >= y0) for (const n of cell.nodes) result.nodes.push(n)
        if (pad) for (const edge of cell.edges) result.edges.push(edge)
      }
    }
    if (scanEdges) result.edges = edges
    else if (includeEdges) for (const edge of spanning) result.edges.push(edge)
    return result
  }
}
