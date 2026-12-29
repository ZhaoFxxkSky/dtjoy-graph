import { relationId } from '@dtjoy-graph/model'
import type { RelationSpec, StrataData } from '../types.js'
import type { WorkspacePosition as Point } from '../workspace.js'
import { describe, type WorkspaceBox } from '../workspace-routing.js'
import { socket } from '../workspace-port-route.js'
import { crosses, type WorkspaceSmartRoute } from '../workspace-smart.js'
import { readWaypoints } from '../workspace-fields.js'

function boundary(card: WorkspaceBox, toward: Point, side: number) {
  const dx = toward.x - card.x, dy = toward.y - card.y
  if (!dx && !dy) return { x: card.x + side * card.w / 2, y: card.y }
  // 直接取边界坐标，避免舍入误差把端点误判在卡片内部。
  if (Math.abs(dx) * card.h >= Math.abs(dy) * card.w) {
    return { x: card.x + Math.sign(dx) * card.w / 2, y: card.y + dy * card.w / (2 * Math.abs(dx)) }
  }
  return { x: card.x + dx * card.h / (2 * Math.abs(dy)), y: card.y + Math.sign(dy) * card.h / 2 }
}

/** Route through explicit world points. Named sockets keep their lead-in and exit sides. */
export function manualWorkspaceRoute(data: StrataData, edge: RelationSpec, boxes: ReadonlyMap<string, WorkspaceBox>,
  waypoints: readonly Point[] | undefined, original: StrataData = data): WorkspaceSmartRoute | undefined {
  if (!waypoints) return
  if (original !== data) {
    const id = relationId(edge)
    const source = original.relations.find(item => relationId(item) === id)
    if (source?.source !== edge.source || source.target !== edge.target) return
  }
  const a = boxes.get(edge.source), b = boxes.get(edge.target)
  if (!a || !b) return
  const bends = readWaypoints(waypoints)
  const outputs = data.nodes.find(node => node.id === edge.source)?.ports?.outputs
  const inputs = data.nodes.find(node => node.id === edge.target)?.ports?.inputs
  const start = outputs?.length ? socket(a, outputs, edge.sourcePort, 1) : boundary(a, bends[0], 1)
  const end = inputs?.length ? socket(b, inputs, edge.targetPort, -1) : boundary(b, bends[bends.length - 1], -1)
  const points = [start]
  if (outputs?.length) points.push({ x: start.x + 16, y: start.y })
  points.push(...bends)
  if (inputs?.length) points.push({ x: end.x - 16, y: end.y })
  points.push(end)
  const obstacleIds = []
  let blocked = false
  for (const [id, box] of boxes) {
    if (box !== a && box !== b && crosses(a, b, box)) obstacleIds.push(id)
    for (let i = 1; i < points.length; i++) {
      if (crosses(points[i-1], points[i], box)) blocked = true
    }
  }
  return { ...describe(points, [...boxes.values()], blocked), obstacleIds: obstacleIds.sort() }
}
