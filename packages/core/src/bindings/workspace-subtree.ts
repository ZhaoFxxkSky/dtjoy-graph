import type { StrataData } from '@dtjoy-graph/model'
import type { WorkspaceFold } from '@dtjoy-graph/algorithm'
import type { WorkspaceBox } from '@dtjoy-graph/layout/workspace'
import type { WorkspaceNodeStyle, WorkspacePosition } from '../workspace.js'

type Positions = Map<string, WorkspacePosition>

function childrenOf(data: StrataData) {
  const children = new Map<string, string[]>()
  for (const { id, parent } of data.nodes) if (parent !== undefined) {
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent)!.push(id)
  }
  return children
}

function hierarchy(data: StrataData) {
  const children = childrenOf(data)
  const nodes = new Map(data.nodes.map(node => [node.id, node]))
  const order: string[] = []
  for (const { id, parent } of data.nodes) {
    if (parent === undefined || !nodes.has(parent)) order.push(id)
  }
  for (const id of order) order.push(...(children.get(id) ?? []))
  return { children, nodes, order: order.reverse() }
}

/** New parents have no business edges of their own. Prefer the open side of
 * the member bounds that encloses the fewest unrelated nodes. */
export function placeContainers(data: StrataData, points: Positions, fixed: Positions, gapX: number, gapY: number) {
  if (!data.nodes.some(node => node.type === 'container' && !fixed.has(node.id))) return
  const { nodes, children, order } = hierarchy(data)
  const dx = Math.max(gapX, 176), dy = Math.max(gapY, 96)
  for (const id of order) {
    if (nodes.get(id)!.type !== 'container' || fixed.has(id) || !children.has(id)) continue
    const members = new Set(children.get(id))
    for (const key of members) for (const child of children.get(key) ?? []) members.add(child)
    const xs = [...members].map(key => points.get(key)!.x)
    const ys = [...members].map(key => points.get(key)!.y)
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
    const x = (left + right) / 2, y = (top + bottom) / 2
    const candidates = [{ x, y: top - dy }, { x, y: bottom + dy }, { x: left - dx, y }, { x: right + dx, y }]
    let best = Infinity
    for (const point of candidates) {
      if (Math.abs(point.x) > 100_000 || Math.abs(point.y) > 100_000) continue
      let score = 0
      for (const [key, p] of points) {
        if (key === id || members.has(key)) continue
        if (Math.abs(point.x - p.x) < 176 && Math.abs(point.y - p.y) < 96) { score = Infinity; break }
        if (p.x >= Math.min(left, point.x) && p.x <= Math.max(right, point.x) &&
            p.y >= Math.min(top, point.y) && p.y <= Math.max(bottom, point.y)) score++
      }
      if (score < best) {
        best = score
        points.set(id, point)
        if (!score) break
      }
    }
  }
}

/** Build the drag set once, including visible descendants in any input order.
 * Overlapping selections translate each node at most once. */
export function movingNodes(data: StrataData, roots: Iterable<string>, locked: ReadonlySet<string>, subtrees?: boolean) {
  const ids = new Set(roots)
  for (const id of locked) ids.delete(id)
  if (subtrees && ids.size) {
    const children = childrenOf(data)
    for (const id of ids) for (const child of children.get(id) ?? []) {
      if (!locked.has(child)) ids.add(child)
    }
  }
  return [...ids]
}

/** Retain offscreen coordinates. Only deliberate subtree moves supply locks
 * and translate hidden descendants with their visible ancestor. */
export function restoreHidden(points: Positions, all: Positions, fold?: WorkspaceFold,
  move?: { data: StrataData; locks?: readonly string[] }) {
  if (!fold?.hiddenBy.size) return points
  const result = new Map(points)
  const movable = move && new Set(movingNodes(move.data, points.keys(), new Set(move.locks), true))
  for (const [id, owner] of fold.hiddenBy) {
    const point = all.get(id)!
    const to = movable?.has(id) && points.get(owner)
    const from = all.get(owner)!
    result.set(id, to ? { x: point.x + (to.x - from.x), y: point.y + (to.y - from.y) } : point)
  }
  return result
}

/** Merge the visible card bounds from leaves up. A nested outline is itself
 * contained in its parent's bounds. No display-only ids enter the graph. */
export function containerOutlines(data: StrataData, boxes: ReadonlyMap<string, WorkspaceBox>,
  styles?: ReadonlyMap<string, WorkspaceNodeStyle>) {
  const { children, nodes, order } = hierarchy(data)
  const bounds = new Map<string, { left: number; top: number; right: number; bottom: number }>()
  const outlines = []
  for (const id of order) {
    const card = boxes.get(id)
    if (!card) continue
    let left = card.x - card.w / 2, right = card.x + card.w / 2
    let top = card.y - card.h / 2, bottom = card.y + card.h / 2
    for (const child of children.get(id) ?? []) {
      const box = bounds.get(child)
      if (!box) continue
      left = Math.min(left, box.left)
      right = Math.max(right, box.right)
      top = Math.min(top, box.top)
      bottom = Math.max(bottom, box.bottom)
    }
    if (children.has(id) && nodes.get(id)!.type === 'container') {
      left -= 12
      right += 12
      top -= 14
      bottom += 12
      const color = styles?.get(id)?.color ?? 'var(--ec-accent)'
      outlines.push({ id, points: [{ x: left, y: top }, { x: right, y: bottom }], attrs: {
        'data-container-id': id, x: left, y: top, width: right - left, height: bottom - top,
        rx: 16, stroke: color, fill: color,
      } })
    }
    bounds.set(id, { left, top, right, bottom })
  }
  return outlines.reverse()
}
