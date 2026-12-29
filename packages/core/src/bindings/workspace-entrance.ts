import type { StrataData } from '@dtjoy-graph/model'
import type { WorkspacePosition } from '@dtjoy-graph/layout/workspace'

type Points = Map<string, WorkspacePosition>

/** Walk out from all surviving nodes at once. A new chain starts at its
 * closest existing neighbor, even when the data arrives in reverse order. */
export function workspaceEntrance(from: Points, to: Points, data: StrataData) {
  const starts: Points = new Map()
  for (const id of to.keys()) {
    const point = from.get(id)
    if (point) starts.set(id, point)
  }
  if (!starts.size || starts.size === to.size) return from
  const links = new Map<string, string[]>()
  function connect(a: string, b: string) {
    if (!to.has(a) || !to.has(b)) return
    if (!links.has(a)) links.set(a, [])
    if (!links.has(b)) links.set(b, [])
    links.get(a)!.push(b)
    links.get(b)!.push(a)
  }
  for (const node of data.nodes) if (node.parent !== undefined) connect(node.id, node.parent)
  for (const edge of data.relations) connect(edge.source, edge.target)
  // Appending to a Map during iteration gives breadth-first traversal.
  for (const [id, point] of starts) {
    for (const next of links.get(id) ?? []) if (!starts.has(next)) starts.set(next, point)
  }
  return starts
}

/** Shrink the automatic camera bounds smoothly without returning deleted
 * nodes to hit testing, routing, minimaps or persisted positions. */
export function departingBounds(before: Points, to: Points) {
  const anchor = [...to].find(([id]) => before.has(id))?.[1]
  if (!anchor) return
  const removed = [...before].filter(([id]) => !to.has(id))
  if (!removed.length) return
  return (points: Points, t: number) => {
    const fit = new Map(points)
    for (const [id, p] of removed) {
      fit.set(id, { x: p.x + (anchor.x - p.x) * t, y: p.y + (anchor.y - p.y) * t })
    }
    return fit
  }
}
