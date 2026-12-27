import type { WorkspacePosition } from './workspace.js'
import type { WorkspaceBox } from './workspace-routing.js'

/** Horizontal and vertical alignment or equal edge-to-edge spacing. */
export type WorkspaceAlignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'distributeX' | 'distributeY'

/** An x guide is vertical at x = value. Its endpoints are y = from and y = to, and conversely for y. */
export interface WorkspaceGuide {
  axis: 'x' | 'y'
  value: number
  from: number
  to: number
}

export interface WorkspaceSnapResult {
  /** Replace the requested offset with this one for every dragged box. */
  delta: WorkspacePosition
  /** At most one guide per axis, in x then y order, in canvas coordinates. */
  guides: WorkspaceGuide[]
}

type Axis = WorkspaceGuide['axis']
type Entry = [id: string, box: WorkspaceBox]
type Span = { min: number; mid: number; max: number }
type Match = { offset: number; distance: number; priority: number; value: number; from: number; to: number }

function finite(n: number) {
  if (!Number.isFinite(n)) throw new RangeError('Expected finite workspace coordinates')
  return n
}

function checkSpan(center: number, length: number) {
  const half = finite(length) / 2
  if (finite(center) - half >= center + half) throw new RangeError('Expected a positive workspace box size')
  finite(Math.abs(center) + half)
}

function partition(boxes: ReadonlyMap<string, WorkspaceBox>, ids: readonly string[]) {
  if (typeof boxes?.get !== 'function' || !Array.isArray(ids)) throw new TypeError('Expected a box map and selected ids')
  const keys = new Set(ids)
  for (const id of keys) if (typeof id !== 'string') throw new TypeError('Expected a string id')
  const moving: Entry[] = [], fixed: WorkspaceBox[] = []
  for (const [id, box] of boxes) {
    if (typeof id !== 'string' || !box || typeof box !== 'object') throw new TypeError('Expected a box with a string id')
    checkSpan(box.x, box.w)
    checkSpan(box.y, box.h)
    if (keys.has(id)) moving.push([id, box])
    else fixed.push(box)
  }
  return { moving, fixed }
}

const size = (axis: Axis, box: WorkspaceBox) => axis === 'x' ? box.w : box.h

function span(axis: Axis, moving: Entry[]): Span {
  let min = Infinity, max = -Infinity
  for (const [, box] of moving) {
    const r = size(axis, box) / 2
    min = Math.min(min, box[axis] - r)
    max = Math.max(max, box[axis] + r)
  }
  return { min, max, mid: moving.length === 1 ? moving[0][1][axis] : min / 2 + max / 2 }
}

// Ties prefer centres, then matching sides, then opposite sides. Coordinates break
// remaining ties independently of Map insertion order. Extend collinear guides.
function nearest(axis: Axis, group: Span, fixed: WorkspaceBox[], offset: number, tolerance: number): Match | undefined {
  const cross = axis === 'x' ? 'y' : 'x'
  let best: Match | undefined
  function consider(box: WorkspaceBox, anchor: number, value: number, priority: number) {
    const snapped = value - anchor
    const distance = Math.abs(snapped - offset)
    if (distance > tolerance) return
    const order = best && (distance - best.distance || priority - best.priority || value - best.value || snapped - best.offset)
    if (order !== undefined && order > 0) return
    const half = size(cross, box) / 2
    const from = box[cross] - half, to = box[cross] + half
    if (!best || order !== 0) best = { offset: snapped, distance, priority, value, from, to }
    else {
      best.from = Math.min(best.from, from)
      best.to = Math.max(best.to, to)
    }
  }
  for (const box of fixed) {
    const c = box[axis], r = size(axis, box) / 2
    consider(box, group.mid, c, 0)
    consider(box, group.min, c - r, 1)
    consider(box, group.max, c + r, 1)
    consider(box, group.min, c + r, 2)
    consider(box, group.max, c - r, 2)
  }
  return best
}

/**
 * Snap a selection's bounding box to the centres and edges of unselected visible boxes.
 * Both the drag offset from the original positions and the non-negative tolerance use
 * canvas units. Duplicate and hidden ids are ignored. Neither inputs nor box sizes change.
 */
export function snapWorkspace(
  boxes: ReadonlyMap<string, WorkspaceBox>, ids: readonly string[], delta: WorkspacePosition, tolerance = 6,
): WorkspaceSnapResult {
  if (!delta || typeof delta !== 'object') throw new TypeError('Expected a drag offset')
  const next = { x: finite(delta.x), y: finite(delta.y) }
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new RangeError('Expected a finite non-negative tolerance')
  const { moving, fixed } = partition(boxes, ids)
  const guides: WorkspaceGuide[] = []
  if (moving.length) {
    const x = span('x', moving), y = span('y', moving)
    const sx = nearest('x', x, fixed, next.x, tolerance)
    const sy = nearest('y', y, fixed, next.y, tolerance)
    if (sx) next.x = sx.offset
    if (sy) next.y = sy.offset
    const left = finite(x.min + next.x), right = finite(x.max + next.x)
    const top = finite(y.min + next.y), bottom = finite(y.max + next.y)
    if (sx) guides.push({ axis: 'x', value: sx.value, from: Math.min(top, sx.from), to: Math.max(bottom, sx.to) })
    if (sy) guides.push({ axis: 'y', value: sy.value, from: Math.min(left, sy.from), to: Math.max(right, sy.to) })
  }
  return { delta: next, guides }
}

function distribute(axis: Axis, moving: Entry[], out: Map<string, WorkspacePosition>) {
  if (moving.length < 3) return
  moving.sort(([a, p], [b, q]) => p[axis] - q[axis] || (a < b ? -1 : a > b ? 1 : 0))
  const first = moving[0][1], last = moving[moving.length - 1][1]
  const start = first[axis] + size(axis, first) / 2
  let free = finite(last[axis] - size(axis, last) / 2 - start)
  for (let i = 1; i < moving.length - 1; i++) free -= size(axis, moving[i][1])
  if (free < 0) return
  const gap = free / (moving.length - 1)
  let occupied = 0
  for (let i = 1; i < moving.length - 1; i++) {
    const [id, box] = moving[i]
    const length = size(axis, box)
    out.get(id)![axis] = finite(start + occupied + i * gap + length / 2)
    occupied += length
  }
}

/**
 * Return fresh centre positions for all visible boxes in input order. Align to
 * the selection bounds or to a fixed selected box. An anchor outside the visible
 * selection leaves positions unchanged. Distribution ignores the anchor and
 * requires at least three visible selected boxes and room between the endpoints.
 */
export function alignWorkspace(
  boxes: ReadonlyMap<string, WorkspaceBox>, ids: readonly string[], command: WorkspaceAlignment, anchorId?: string,
): Map<string, WorkspacePosition> {
  let axis: Axis
  switch (command) {
    case 'left': case 'center': case 'right': case 'distributeX':
      axis = 'x'
      break
    case 'top': case 'middle': case 'bottom': case 'distributeY':
      axis = 'y'
      break
    default: throw new TypeError('Unknown workspace alignment')
  }
  const { moving } = partition(boxes, ids)
  const out = new Map<string, WorkspacePosition>()
  for (const [id, { x, y }] of boxes) out.set(id, { x, y })
  if (command === 'distributeX' || command === 'distributeY') {
    distribute(axis, moving, out)
    return out
  }
  if (anchorId !== undefined && typeof anchorId !== 'string') throw new TypeError('Expected a string id')
  if (moving.length < 2) return out
  const factor = command === 'left' || command === 'top' ? 0.5
    : command === 'right' || command === 'bottom' ? -0.5 : 0
  let target: number, referenceSize = 0
  if (anchorId === undefined) {
    const { min, max, mid } = span(axis, moving)
    target = factor > 0 ? min : factor < 0 ? max : mid
  } else {
    const anchor = moving.find(([id]) => id === anchorId)?.[1]
    if (!anchor) return out
    target = anchor[axis]
    referenceSize = size(axis, anchor)
  }
  for (const [id, box] of moving) {
    // Subtract sizes first so equal-sized cards retain the exact anchor coordinate.
    if (id !== anchorId) out.get(id)![axis] = finite(target + factor * (size(axis, box) - referenceSize))
  }
  return out
}
