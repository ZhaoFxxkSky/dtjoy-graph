import type { WorkspacePosition } from './workspace.js'
import type { WorkspaceBox } from './workspace-routing.js'

export interface WorkspaceOverlapOptions {
  /** Nodes allowed to move. Omit to consider every visible node. */
  ids?: readonly string[]
  /** Fixed obstacles, even when included in ids. */
  lockedIds?: readonly string[]
  /** Non-negative clearance for relocated nodes, in canvas units. Defaults to 12. */
  gap?: number
}

export interface WorkspaceOverlapResult {
  /** Fresh centres of all visible nodes, in input order. */
  positions: Map<string, WorkspacePosition>
  movedIds: string[]
  /** Number of initially intersecting pairs, excluding touching edges. */
  overlaps: number
  /** Pairs of fixed nodes still intersecting after placement. */
  remaining: number
  firstRemaining?: [string, string]
}

interface Card extends WorkspaceBox {
  id: string
  fixed: boolean
  count: number
}

function ids(values: readonly string[] | undefined) {
  if (values === undefined) return
  if (!Array.isArray(values)) throw new TypeError('Expected an array of node ids')
  const set = new Set(values)
  for (const id of set) if (typeof id !== 'string') throw new TypeError('Expected a string id')
  return set
}

function checkSpan(center: number, length: number) {
  const half = length / 2
  if (!Number.isFinite(center) || !Number.isFinite(length) || !Number.isFinite(Math.abs(center) + half) ||
    center - half >= center + half) throw new RangeError('Invalid workspace box extent')
}

function intersects(a: WorkspaceBox, b: WorkspaceBox) {
  return Math.abs(a.x - b.x) < a.w / 2 + b.w / 2 && Math.abs(a.y - b.y) < a.h / 2 + b.h / 2
}

// Round outward only when adding a radius loses enough precision to leave a collision.
function boundary(center: number, offset: number) {
  const value = center + offset
  return Math.abs(value - center) < Math.abs(offset)
    ? value + Math.sign(offset) * Math.max(Number.MIN_VALUE, Math.abs(value) * Number.EPSILON)
    : value
}

function nearest(card: Card, placed: Card[], horizontal: boolean, gap: number) {
  const origin = horizontal ? card.x : card.y
  const spans: [number, number][] = []
  for (const other of placed) {
    const dx = card.w / 2 + other.w / 2 + gap, dy = card.h / 2 + other.h / 2 + gap
    if (horizontal ? Math.abs(card.y - other.y) >= dy : Math.abs(card.x - other.x) >= dx) continue
    const center = horizontal ? other.x : other.y, radius = horizontal ? dx : dy
    spans.push([boundary(center, -radius), boundary(center, radius)])
  }
  // The origin is inside a retained obstacle. Find its connected interval of
  // forbidden centres. Two open intervals meeting at one point leave a valid slot.
  spans.sort((a, b) => a[0] - b[0])
  let low = -Infinity, high = -Infinity
  for (const [start, end] of spans) {
    if (start >= high) {
      if (high > origin) break
      low = start
    }
    high = Math.max(high, end)
  }
  return origin - low < high - origin ? low : high
}

/**
 * Retain fixed nodes and a stable non-overlapping subset, then move each
 * displaced card along the least expensive axis. Only moved cards need a gap.
 */
export function resolveWorkspaceOverlaps(
  boxes: ReadonlyMap<string, WorkspaceBox>, options: WorkspaceOverlapOptions = {},
): WorkspaceOverlapResult {
  if (typeof boxes?.get !== 'function' || !options || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('Expected a workspace box map and options')
  }
  const { gap = 12 } = options
  if (!Number.isFinite(gap) || gap < 0) throw new RangeError('Expected a finite non-negative gap')
  const selected = ids(options.ids), locked = ids(options.lockedIds)
  const positions = new Map<string, WorkspacePosition>()
  const cards: Card[] = []
  for (const [id, box] of boxes) {
    if (typeof id !== 'string' || !box || typeof box !== 'object') throw new TypeError('Expected a box with a string id')
    const { x, y, w, h } = box
    checkSpan(x, w)
    checkSpan(y, h)
    positions.set(id, { x, y })
    cards.push({ id, x, y, w, h, fixed: !!locked?.has(id) || !!selected && !selected.has(id), count: 0 })
  }
  const result: WorkspaceOverlapResult = { positions, movedIds: [], overlaps: 0, remaining: 0 }
  cards.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  for (let i = 0; i < cards.length; i++) {
    const a = cards[i]
    for (let j = i + 1; j < cards.length; j++) {
      const b = cards[j]
      if (!intersects(a, b)) continue
      a.count++
      b.count++
      result.overlaps++
      if (a.fixed && b.fixed) {
        result.remaining++
        result.firstRemaining ??= [a.id, b.id]
      }
    }
  }
  if (result.overlaps === result.remaining) return result
  // Prefer low-degree cards, e.g. keep both ends of a chain and move its middle.
  const placed = cards.filter(card => card.fixed || !card.count)
  const moving: Card[] = []
  for (const card of cards.filter(c => !c.fixed && c.count).sort((a, b) => a.count - b.count)) {
    if (placed.some(other => intersects(card, other))) moving.push(card)
    else placed.push(card)
  }
  for (const card of moving) {
    const x = nearest(card, placed, true, gap), y = nearest(card, placed, false, gap)
    if (Math.abs(x - card.x) <= Math.abs(y - card.y)) card.x = x
    else card.y = y
    checkSpan(card.x, card.w)
    checkSpan(card.y, card.h)
    positions.set(card.id, { x: card.x, y: card.y })
    result.movedIds.push(card.id)
    placed.push(card)
  }
  return result
}
