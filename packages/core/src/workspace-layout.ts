import { relationId, validate } from './resolve.js'
import { extend, force, tree } from './workspace-placement.js'
import type { StrataData } from './types.js'
import type { WorkspacePosition } from './workspace.js'

/** Automatic placement strategies for the editing canvas. */
export type WorkspaceLayout = 'grid' | 'layered' | 'radial' | 'tree' | 'force'
export type WorkspaceDirection = 'LR' | 'TB' | 'RL' | 'BT'

export interface WorkspaceLayoutOptions {
  /** Defaults to layered. */
  mode?: WorkspaceLayout
  /** Primary axis for ranks, grid traversal and the first radial spoke. Defaults to LR. */
  direction?: WorkspaceDirection
  /** Positive, finite horizontal centre spacing. Defaults to 232, with a minimum of 166. */
  gapX?: number
  /** Positive, finite vertical centre spacing. Defaults to 120, with a minimum of 86. */
  gapY?: number
  /** Tree root, radial centre or force anchor. Trees prefer a source. Ties use degree then id. */
  root?: string
  /** Preserve these centres exactly. Only new ids are placed. Removed ids are ignored. */
  previous?: ReadonlyMap<string, WorkspacePosition>
}

/** @internal */
export interface Vertex extends WorkspacePosition {
  id: string
  outgoing: Vertex[]
  neighbours: Vertex[]
  depth: number
  finish: number
  score: number
  parent?: Vertex
  incoming?: boolean
}

const byId = (a: Vertex, b: Vertex) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0
// Largest built-in card (detail template). Axis-aligned neighbours have 20 x 12
// units of breathing room, diagonal neighbours on the rings at least 12 x 8.
const card = { width: 146, height: 74 }

// Numeric coordinates below are in grid units. Scale and transpose only at the API boundary.
function connect(vertices: Vertex[], links: Uint32Array, fixed?: Float64Array) {
  for (let i = 0; i < links.length; i += 2) {
    if (fixed && !Number.isNaN(fixed[2*links[i]]) && !Number.isNaN(fixed[2*links[i+1]])) continue
    const from = vertices[links[i]], to = vertices[links[i + 1]]
    from.outgoing.push(to)
    to.incoming = true
    from.neighbours.push(to)
    to.neighbours.push(from)
  }
  // Parallel and reciprocal links must not bias the barycentres or root selection.
  for (const v of vertices) {
    v.outgoing = [...new Set(v.outgoing)].sort(byId)
    v.neighbours = [...new Set(v.neighbours)].sort(byId)
  }
}

// First pass of Kosaraju, with explicit stack frames for long chains.
function finishOrder(component: Vertex[]) {
  const order: Vertex[] = []
  const stack: { node: Vertex; next: number }[] = []
  for (const root of component.sort(byId)) {
    if (root.finish !== -1) continue
    root.finish = -2
    stack.push({ node: root, next: 0 })
    while (stack.length) {
      const current = stack[stack.length - 1]
      const child = current.node.outgoing[current.next++]
      if (!child) {
        current.node.finish = order.length
        order.push(current.node)
        stack.pop()
      } else if (child.finish === -1) {
        child.finish = -2
        stack.push({ node: child, next: 0 })
      }
    }
  }

  return order
}

// Visit strongly connected components in topological order. A cycle of any size
// occupies a compact block instead of spreading every member along a single line.
function layered(component: Vertex[]) {
  const order = finishOrder(component)
  const incoming: Vertex[][] = Array.from({ length: order.length }, () => [])
  for (const v of order) for (const next of v.outgoing) incoming[next.finish].push(v)
  const assigned = new Uint8Array(order.length)
  const columns: Vertex[][] = []
  for (let i = order.length - 1; i >= 0; i--) {
    if (assigned[i]) continue
    const group = [order[i]]
    assigned[i] = 1
    let base = 0
    for (let j = 0; j < group.length; j++) {
      const node = group[j]
      base = Math.max(base, node.x)
      for (const prev of incoming[node.finish]) {
        if (assigned[prev.finish]) continue
        assigned[prev.finish] = 1
        group.push(prev)
      }
    }

    // Longest path ranks between blocks. Snake through tall blocks so a simple
    // cycle can turn at a column boundary without crossing all intervening rows.
    const width = Math.ceil(Math.sqrt(group.length))
    const height = Math.ceil(group.length / width)
    if (group.length > 1) group.sort((a, b) => b.finish - a.finish)
    for (let j = 0; j < group.length; j++) {
      const col = Math.floor(j / height)
      const index = col % 2 ? Math.min((col + 1) * height, group.length) - 1 - j % height : j
      const node = group[index]
      node.x = base + col
      const column = columns[node.x] ??= []
      column.push(node)
      for (const next of node.outgoing) if (!assigned[next.finish]) next.x = Math.max(next.x, base + width)
    }
  }
  const centre = (column: Vertex[]) => {
    for (let i = 0; i < column.length; i++) column[i].y = i - (column.length - 1) / 2
  }
  for (const column of columns) centre(column)

  // Alternate downstream and upstream sweeps. Give nearby ranks more influence.
  for (let pass = 0; pass < 4; pass++) {
    const step = pass % 2 ? -1 : 1
    for (let i = step > 0 ? 1 : columns.length - 2; i >= 0 && i < columns.length; i += step) {
      const column = columns[i]
      if (column.length < 2) continue
      for (const node of column) {
        let sum = 0, weight = 0
        for (const v of node.neighbours) {
          const distance = (i - v.x) * step
          if (distance <= 0) continue
          sum += v.y / distance
          weight += 1 / distance
        }
        node.score = weight ? sum / weight : node.y
      }
      column.sort((a, b) => a.score - b.score || a.y - b.y)
      centre(column)
    }
  }
}

// BFS keeps siblings together. Consecutive rings and adjacent points in one ring
// are separated by at least one padded card diagonal in normalized coordinates.
function radial(component: Vertex[], step: number) {
  let start = 1, radius = 0
  while (start < component.length) {
    let end = start + 1
    while (end < component.length && component[end].depth === component[start].depth) end++
    const count = end - start
    radius = Math.max(radius + step, count > 1 ? step / (2 * Math.sin(Math.PI / count)) : 0)
    for (let i = start; i < end; i++) {
      const angle = 2 * Math.PI * (i - start) / count
      const x = Math.cos(angle), y = Math.sin(angle)
      component[i].x = Math.abs(x) < 1e-12 ? 0 : radius * x
      component[i].y = Math.abs(y) < 1e-12 ? 0 : radius * y
    }
    start = end
  }
}

function arrange(vertices: Vertex[], mode: WorkspaceLayout, root: string | undefined, step: number) {
  // Each weak component has its own origin. Pack their bounding boxes in rows,
  // keeping the first component fixed, even when a requested root is isolated.
  vertices.sort((a, b) => Number(b.id === root) - Number(a.id === root)
    || (mode === 'tree' ? Number(!!a.incoming) - Number(!!b.incoming) : 0)
    || b.neighbours.length - a.neighbours.length || byId(a, b))
  const boxes = []
  let area = 0
  for (const first of vertices) {
    if (first.depth >= 0) continue
    first.depth = 0
    const nodes = [first]
    for (let i = 0; i < nodes.length; i++) {
      for (const v of nodes[i].neighbours) {
        if (v.depth >= 0) continue
        v.depth = nodes[i].depth + 1
        if (mode === 'tree') v.parent = nodes[i]
        nodes.push(v)
      }
    }
    if (nodes.length > 1) {
      if (mode === 'layered') layered(nodes)
      else if (mode === 'tree') tree(nodes)
      else if (mode === 'force') force(nodes)
      else radial(nodes, step)
    }
    let left = 0, right = 0, top = 0, bottom = 0
    for (const { x, y } of nodes) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    const width = right - left + 1, height = bottom - top + 1
    area += width * height
    boxes.push({ nodes, left, top, width, height })
  }
  if (boxes.length < 2) return
  const limit = Math.ceil(Math.sqrt(area))
  let x = 0, y = 0, height = 0
  for (const box of boxes) {
    if (x > 0 && x + box.width > limit) {
      x = 0
      y += height
      height = 0
    }
    for (const node of box.nodes) {
      node.x += x + boxes[0].left - box.left
      node.y += y + boxes[0].top - box.top
    }
    x += box.width
    height = Math.max(height, box.height)
  }
}

function spacing(value: number, min: number, axis: string) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('Invalid workspace ' + axis)
  return Math.max(min, value)
}

/** @internal A validated snapshot shared by the synchronous and worker paths. */
export interface WorkspaceLayoutInput {
  ids: string[]
  links: Uint32Array
  mode: WorkspaceLayout
  direction: WorkspaceDirection
  fixed?: Float64Array
  dx: number
  dy: number
  root?: string
}

/** @internal Keep labels, attributes, proxies and unrelated options out of the worker message. */
export function workspaceLayoutInput(data: StrataData, options: WorkspaceLayoutOptions = {}): WorkspaceLayoutInput {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Invalid workspace layout options')
  const { mode = 'layered', direction = 'LR', gapX = 232, gapY = 120, root, previous } = options
  if (!['grid','layered','radial','tree','force'].includes(mode)) throw new TypeError('Invalid workspace layout mode')
  if (!['LR','TB','RL','BT'].includes(direction)) throw new TypeError('Invalid workspace layout direction')
  if (root !== undefined && typeof root !== 'string') throw new TypeError('Invalid workspace root')
  const dx = spacing(gapX, card.width + 20, 'gapX'), dy = spacing(gapY, card.height + 12, 'gapY')
  const issues = validate(data)
  const error = issues.find(issue => issue.level === 'error')
  if (error) throw new TypeError(error.message)
  const ids: string[] = []
  for (const node of data.nodes) ids.push(node.id)
  if (root !== undefined && !ids.includes(root)) throw new RangeError('Unknown workspace root: ' + root)
  let fixed: Float64Array | undefined
  if (previous !== undefined) {
    if (typeof previous?.get !== 'function' || typeof previous.has !== 'function') throw new TypeError('Invalid previous positions')
    for (let i = 0; i < ids.length; i++) {
      if (!previous.has(ids[i])) continue
      const p = previous.get(ids[i])
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new RangeError('Invalid previous position: ' + ids[i])
      fixed ??= new Float64Array(ids.length * 2).fill(NaN)
      fixed[i*2] = p.x
      fixed[i*2+1] = p.y
    }
  }
  const links = new Uint32Array(mode === 'grid' ? 0 : 2 * data.relations.length)
  let count = 0
  if (links.length) {
    const index = new Map<string, number>()
    for (let i = 0; i < ids.length; i++) index.set(ids[i], i)
    const seen = issues.some(issue => issue.code === 'duplicate-relation') ? new Set<string>() : null
    for (const edge of data.relations) {
      if (seen) {
        const id = relationId(edge)
        if (seen.has(id)) continue
        seen.add(id)
      }
      if (edge.source === edge.target) continue
      links[count++] = index.get(edge.source)!
      links[count++] = index.get(edge.target)!
    }
  }
  return { ids, links: links.subarray(0, count), mode, direction, dx, dy, fixed,
    root: mode === 'radial' || mode === 'tree' || mode === 'force' ? root : undefined }
}

/** @internal Interleaved x/y coordinates, in original node order. */
export function workspaceCoordinates(input: WorkspaceLayoutInput): Float64Array {
  const { ids, links, mode, direction, dx, dy, root, fixed } = input
  if (fixed && !fixed.includes(NaN)) return fixed.slice()
  const vertical = direction === 'TB' || direction === 'BT'
  const sx = direction === 'RL' ? -dx : dx, sy = direction === 'BT' ? -dy : dy
  const coords = new Float64Array(ids.length * 2)
  const vertices: Vertex[] = []
  const side = Math.ceil(Math.sqrt(ids.length))
  if (mode !== 'grid' || fixed) {
    for (const id of ids) vertices.push({ id, x: 0, y: 0, outgoing: [], neighbours: [], depth: -1, finish: -1, score: 0 })
  }
  if (mode !== 'grid') {
    connect(vertices, links, fixed)
    const radialStep = Math.max(1, Math.hypot((card.width + 12) / dx, (card.height + 8) / dy))
    const active = fixed ? vertices.filter((v, i) => v.neighbours.length || Number.isNaN(fixed[2*i])) : vertices.slice()
    arrange(active, mode, root, radialStep)
  } else if (fixed) {
    vertices.forEach((v, i) => { v.x = i % side; v.y = Math.floor(i / side) })
  }
  if (fixed) extend(vertices, fixed, sx, sy, vertical)
  for (let i = 0; i < ids.length; i++) {
    if (fixed && !Number.isNaN(fixed[2*i])) {
      coords[2*i] = fixed[2*i]
      coords[2*i+1] = fixed[2*i+1]
      continue
    }
    const u = vertices[i]?.x ?? i % side
    const v = vertices[i]?.y ?? Math.floor(i / side)
    coords[2 * i] = (vertical ? v : u) * sx + 0
    coords[2 * i + 1] = (vertical ? u : v) * sy + 0
  }
  return coords
}

/** @internal Reconstruct positions once, in the caller's realm. */
export function workspacePositions(ids: string[], coords: Float64Array): Map<string, WorkspacePosition> {
  if (!(coords instanceof Float64Array) || coords.length !== ids.length * 2) throw new TypeError('Invalid workspace coordinates')
  const result = new Map<string, WorkspacePosition>()
  for (let i = 0; i < ids.length; i++) {
    const x = coords[2 * i], y = coords[2 * i + 1]
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('Workspace coordinates overflow')
    result.set(ids[i], { x, y })
  }
  return result
}

/** Place every original node, including folded children. Returns a fresh map in input node order. */
export function layoutWorkspace(data: StrataData, options: WorkspaceLayoutOptions = {}): Map<string, WorkspacePosition> {
  const input = workspaceLayoutInput(data, options)
  return workspacePositions(input.ids, workspaceCoordinates(input))
}
