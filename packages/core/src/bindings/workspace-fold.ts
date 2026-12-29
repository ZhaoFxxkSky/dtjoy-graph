import type { WorkspaceFold, WorkspaceFilterResult } from '@dtjoy-graph/algorithm'
import type { WorkspacePosition } from '../workspace.js'

type Positions = Map<string, WorkspacePosition>

export function visiblePositions(all: Positions, fold?: WorkspaceFold, projection?: WorkspaceFilterResult) {
  if (projection) {
    const points: Positions = new Map()
    for (const { id } of projection.data.nodes) {
      const point = all.get(id)
      if (point) points.set(id,point)
    }
    return points
  }
  if (!fold?.hiddenBy.size) return all
  return new Map([...all].filter(([id]) => !fold.hiddenBy.has(id)))
}

/** Keep the offscreen coordinates when a gesture commits a visible subset. */
export function restoreHidden(points: Positions, all: Positions, fold?: WorkspaceFold) {
  if (!fold?.hiddenBy.size) return points
  const result = new Map(points)
  for (const id of fold.hiddenBy.keys()) result.set(id, all.get(id)!)
  return result
}

export function foldControl(fold: WorkspaceFold | undefined, id: string, name: string, zh: boolean) {
  const count = fold?.counts.get(id)
  if (!fold || !count) return
  const closed = fold.collapsedIds.includes(id)
  const label = zh ? (closed ? '展开' : '收起') + name + '，' + count + ' 个子节点'
    : (closed ? 'Expand ' : 'Collapse ') + name + ', ' + count + (count === 1 ? ' descendant' : ' descendants')
  return {
    attrs: { 'data-fold-id': id, 'aria-label': label, 'aria-expanded': !closed },
    text: (closed ? '+' : '−') + count,
    next: closed ? fold.collapsedIds.filter(key => key !== id) : [...fold.collapsedIds, id],
  }
}

// Track the last committed projection per canvas. Animate only returning nodes,
// never initial hydration, a data insertion, a drag or a parent re-render.
const history = new WeakMap<SVGSVGElement, Map<string, string>>()
export function animateWorkspaceFold(svg: SVGSVGElement | null, fold: WorkspaceFold | undefined, points: Positions) {
  if (!svg) return
  const before = history.get(svg)
  if (!fold) { history.delete(svg); return }
  if (before === fold.hiddenBy) return
  history.set(svg, fold.hiddenBy)
  if (!before?.size || svg.dataset?.motion === 'off' || svg.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  for (const node of svg.querySelectorAll<SVGGElement>('.ec-node,.ec-fold,.ec-port')) {
    const { nodeId, foldId, portId, inputId } = node.dataset
    const id = nodeId ?? foldId ?? portId ?? inputId
    if (id === undefined) continue
    const parent = before.get(id)
    if (parent === undefined) continue
    const from = points.get(parent), to = points.get(id)
    if (!from || !to) continue
    const translate = (from.x - to.x) + 'px ' + (from.y - to.y) + 'px'
    node.animate?.([{ translate, opacity:0 }, { translate:'0px 0px', opacity:1 }],
      { id:'ec-expand', duration:240, easing:'cubic-bezier(.2,.8,.25,1)' })
  }
}
