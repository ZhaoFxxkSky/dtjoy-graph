import type { RelationSpec, StrataData, WorkspaceNodePorts } from './types.js'
import { workspaceRoutes, type WorkspaceBox, type WorkspaceRoute } from './workspace-routing.js'
import { rounded, routePortPair } from './workspace-port-route.js'
import { validWorkspacePorts } from './workspace-ports.js'

export interface WorkspaceSmartRoute extends WorkspaceRoute {
  /** Sorted ids of other cards whose interiors intersect the centre-to-centre segment. */
  obstacleIds: string[]
}

export type WorkspaceSmartRouter = (edge: RelationSpec, lane?: number) => WorkspaceSmartRoute

// Intersect open parameter intervals on the segment. A corner touch, a segment
// along a side or a zero-length self reference does not pass through a card.
export function crosses(a: Pick<WorkspaceBox, 'x' | 'y'>, b: Pick<WorkspaceBox, 'x' | 'y'>, card: WorkspaceBox) {
  let enter = 0, exit = 1
  for (const axis of ['x', 'y'] as const) {
    const delta = b[axis] - a[axis], half = (axis === 'x' ? card.w : card.h) / 2
    const low = card[axis] - half, high = card[axis] + half
    if (delta === 0) {
      if (a[axis] <= low || a[axis] >= high) return false
    } else {
      const p = (low - a[axis]) / delta, q = (high - a[axis]) / delta
      enter = Math.max(enter, Math.min(p, q))
      exit = Math.min(exit, Math.max(p, q))
    }
  }
  return enter < exit
}

/**
 * Snapshot card geometry and port names. Recreate after a move, resize or port
 * edit. Rounds a clear orthogonal polyline, retaining its original corners in
 * points. A fixed port can require a separate grid search. Enclosed endpoints
 * or grids exceeding one million cells can yield a visible blocked fallback.
 * Obstacle ids describe the centre segment, not intersections of the final path.
 */
export function createSmartWorkspaceRouter(
  data: StrataData, boxes: ReadonlyMap<string, WorkspaceBox>,
): WorkspaceSmartRouter {
  if (!Array.isArray(data?.nodes) || typeof boxes?.get !== 'function') throw new TypeError('Expected graph nodes and a box map')
  const cards = new Map<string, WorkspaceBox>()
  for (const id of [...boxes.keys()].sort()) {
    const { x, y, w, h } = boxes.get(id)!
    cards.set(id, { x, y, w, h })
  }
  const route = workspaceRoutes(cards)
  const obstacles = [...cards.values()]
  const ports = new Map<string, WorkspaceNodePorts | undefined>()
  for (const node of data.nodes) {
    if (typeof node?.id !== 'string' || ports.has(node.id)) throw new TypeError('Invalid workspace node id')
    const names = node.ports
    if (names !== undefined && !validWorkspacePorts(names)) throw new TypeError('Invalid workspace ports')
    ports.set(node.id, names && { outputs: names.outputs?.slice(), inputs: names.inputs?.slice() })
  }
  return (edge, lane = 0) => {
    const { source, target, sourcePort, targetPort } = edge
    const outputs = ports.get(source)?.outputs, inputs = ports.get(target)?.inputs
    if (!Number.isFinite(lane)) throw new RangeError('Invalid workspace route lane')
    if ((sourcePort !== undefined && !outputs?.includes(sourcePort)) ||
        (targetPort !== undefined && !inputs?.includes(targetPort))) throw new RangeError('Unknown workspace port')
    const fixed = routePortPair(edge, cards, lane, true, outputs, inputs)
    const line = route(source, target, lane, fixed)
    const obstacleIds: string[] = []
    const a = cards.get(source)!, b = cards.get(target)!
    if (a.x !== b.x || a.y !== b.y) {
      for (const [id, card] of cards) {
        if (card !== a && card !== b && crosses(a, b, card)) obstacleIds.push(id)
      }
    }
    return { ...line, d: rounded(line.points, obstacles), obstacleIds }
  }
}
