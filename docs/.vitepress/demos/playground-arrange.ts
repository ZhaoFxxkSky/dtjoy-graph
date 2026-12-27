import { alignWorkspace, type WorkspaceAlignment, type WorkspacePosition } from 'dtjoy-graph/headless'

// The playground uses the Vue canvas's fixed-size cards, in unscaled canvas units.
const w = 146, h = 60
const overlaps = (a:WorkspacePosition, b:WorkspacePosition) =>
  Math.abs(a.x - b.x) < w && Math.abs(a.y - b.y) < h

/** Preview only. The canvas handle owns the actual move and the positions event. */
export function checkArrangement(
  points:ReadonlyMap<string, WorkspacePosition>, ids:readonly string[], command:WorkspaceAlignment, anchor?:string,
) {
  const boxes = new Map(Array.from(points, ([id, p]) => [id, { ...p, w, h }]))
  const next = alignWorkspace(boxes, ids, command, anchor)
  const entries = [...points]
  let count = 0
  let first: [string,string] | undefined
  for (let i = 0; i < entries.length; i++) {
    const [id, a] = entries[i]
    for (let j = i + 1; j < entries.length; j++) {
      const [other, b] = entries[j]
      if (overlaps(a,b) || !overlaps(next.get(id)!, next.get(other)!)) continue
      count++
      first ??= [id, other]
    }
  }
  return { count, first }
}
