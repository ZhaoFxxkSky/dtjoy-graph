import type { GraphContainers } from '@dtjoy-graph/editor/containers'
import {
  layoutWorkspaceContainer, type StrataData, type WorkspaceBox, type WorkspacePosition,
  type WorkspaceContainerLayoutOptions, type WorkspaceContainerLayoutResult,
} from '@dtjoy-graph/layout/workspace'
import { containerOutlines } from './workspace-subtree.js'

type Positions = Map<string, WorkspacePosition>
type Boxes = ReadonlyMap<string, WorkspaceBox>
type Target = {
  id: string; depth: number; area: number
  rect: { x: number; y: number; width: number; height: number }
}

export function containerDropLabel(hint: { 'data-drop-target': string; 'data-drop-action': string },
  names: ReadonlyMap<string, string>, zh: boolean) {
  const id = hint['data-drop-target']
  const name = names.get(id) ?? id
  switch (hint['data-drop-action']) {
    case 'enter': return zh ? '移入「' + name + '」' : 'Move into ' + name
    case 'leave': return zh ? '移出「' + name + '」' : 'Move out of ' + name
    default: return zh ? '无法移动到此处' : 'Cannot drop here'
  }
}

export interface WorkspaceContainerDrop {
  /** Install graphContainerPlugin on the instance driving this canvas. */
  containers: GraphContainers
  /** Arrange on entry. Use false to preserve the dropped coordinates. */
  layout?: false | Pick<WorkspaceContainerLayoutOptions, 'columns' | 'gap'>
}

export interface WorkspaceContainerHandle {
  /** Preview or apply a layout to a visible container, including folded members. */
  arrangeContainer(id: string, options?: WorkspaceContainerLayoutOptions & { preview?: boolean }): WorkspaceContainerLayoutResult | null
}

export function arrangeContainer(data: StrataData, boxes: Boxes, locks: readonly string[] | undefined, id: string,
  options: WorkspaceContainerLayoutOptions & { preview?: boolean } = {}) {
  if (!data.nodes.some(n => n.id === id && n.type === 'container')) return null
  const { lockedIds = [] } = options
  return layoutWorkspaceContainer(data, boxes, id, {
    ...options, lockedIds: Array.isArray(lockedIds) ? [...locks ?? [], ...lockedIds] : lockedIds,
  })
}

/** Freeze hit areas at pointerdown. A dragged child would otherwise keep
 * extending its parent outline, making it impossible to leave the group. */
export function beginContainerDrag(drop: WorkspaceContainerDrop | undefined, data: StrataData,
  visible: StrataData, boxes: Boxes, key: string, moving: readonly string[]) {
  if (!drop || !moving.length) return
  const { containers, layout } = drop
  const nodes = new Map(data.nodes.map(n => [n.id, n]))
  const selected = new Set(moving)
  function ancestors(id: string) {
    const path = new Set<string>()
    for (let p = nodes.get(id)?.parent; p !== undefined && !path.has(p); p = nodes.get(p)?.parent) path.add(p)
    return [...path]
  }
  const ids = moving.filter(id => !ancestors(id).some(p => selected.has(p)))
  if (!ids.length) return
  const parent = nodes.get(ids[0])!.parent
  // A business hierarchy may have a different meaning. Leave it intact.
  if (parent !== undefined && nodes.get(parent)?.type !== 'container') return
  const outlines = new Map(containerOutlines(visible, boxes).map(o => [o.id, o.attrs]))
  const targets: Target[] = []
  for (const { id, type } of visible.nodes) {
    if (type !== 'container' || selected.has(id)) continue
    const path = ancestors(id)
    if (path.some(p => selected.has(p))) continue
    const card = boxes.get(id)
    if (!card) continue
    const outline = outlines.get(id)
    const rect = outline
      ? { x: outline.x, y: outline.y, width: outline.width, height: outline.height }
      : { x: card.x - card.w / 2, y: card.y - card.h / 2, width: card.w, height: card.h }
    targets.push({ id, rect, depth: path.length, area: rect.width * rect.height })
  }
  targets.sort((a, b) => b.depth - a.depth || Number(b.id === parent) - Number(a.id === parent) || a.area - b.area)
  const current = targets.find(t => t.id === parent)
  function hit(points: Positions) {
    const p = points.get(key)
    if (!p) return
    const target = targets.find(({ rect: r }) =>
      p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height)
    if (target?.id === parent) return
    const outline = target ?? current
    if (!outline) return
    const edit = { action: 'move' as const, ids, parent: target?.id ?? null }
    const allowed = containers.isCurrent(data) && containers.canApply(edit)
    return { edit, allowed, attrs: {
      ...outline.rect, rx: 14, 'data-drop-target': outline.id,
      'data-drop-action': allowed ? target ? 'enter' : 'leave' : 'blocked',
    } }
  }
  return {
    bounds: new Map(targets.map(t => [t.id, t.rect])),
    preview: (points: Positions) => hit(points)?.attrs,
    /** Return false on rejection. Plan positions before publishing the edit,
     * so a failed layout cannot leave a half-applied reparenting operation. */
    finish(active: WorkspaceContainerDrop | undefined, source: StrataData, points: Positions,
      makeBoxes: (points: Positions) => Boxes, lockedIds?: readonly string[]): Positions | false {
      if (source !== data || active?.containers !== containers || !containers.isCurrent(data)) return false
      const match = hit(points)
      if (!match) return points
      if (!match.allowed) return false
      const { edit } = match
      const to = edit.parent
      if (to !== null && layout !== false) {
        const roots = new Set(ids)
        const next = { ...data, nodes: data.nodes.map(n => roots.has(n.id) ? { ...n, parent: to } : n) }
        try {
          points = layoutWorkspaceContainer(next, makeBoxes(points), to, { ...layout, lockedIds }).positions
        } catch (error) {
          if (error instanceof RangeError) return false
          throw error
        }
      }
      containers.apply(edit, points)
      return points
    },
  }
}
