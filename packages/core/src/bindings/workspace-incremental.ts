import { layoutWorkspace, type WorkspaceLayoutOptions, type WorkspacePosition } from '@dtjoy-graph/layout/workspace'
import type { StrataData } from '@dtjoy-graph/model'
import { placeContainers } from './workspace-subtree.js'

interface Placement {
  key: string
  positions: Map<string, WorkspacePosition>
  overrides: Set<string>
  retained: boolean
}

/**
 * Plan from the last committed targets. Callers commit after rendering, so an
 * abandoned render or an intermediate animation frame cannot pin a new node.
 */
export function incrementalWorkspaceLayout(data: StrataData, layout: WorkspaceLayoutOptions | undefined,
  saved: ReadonlyMap<string, WorkspacePosition> | undefined, previous: Placement | undefined, reset: number,
  containers = false): Placement {
  const { mode = 'layered', direction = 'LR', gapX = 232, gapY = 120, root } = layout ?? {}
  const key = JSON.stringify([mode, direction, gapX, gapY, root, reset])
  const reuse = previous?.key === key ? previous : undefined
  const fixed = new Map<string, WorkspacePosition>()
  const overrides = new Set<string>()
  let retained = false
  for (const { id } of data.nodes) {
    const prior = reuse?.positions.get(id)
    if (prior) retained = true
    const point = saved?.get(id)
    if (point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
        Math.abs(point.x) <= 100_000 && Math.abs(point.y) <= 100_000) {
      fixed.set(id, point)
      overrides.add(id)
    } else if (layout?.previous?.has(id)) {
      fixed.set(id, layout.previous.get(id)!)
      overrides.add(id)
    } else if (prior && !reuse?.overrides.has(id)) {
      fixed.set(id, prior)
    }
  }
  const positions = layoutWorkspace(data, { ...layout, previous: fixed })
  if (containers) placeContainers(data, positions, fixed, gapX, gapY)
  return { key, retained, overrides, positions }
}
