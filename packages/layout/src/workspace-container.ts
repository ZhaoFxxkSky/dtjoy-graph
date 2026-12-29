import { validate } from '@dtjoy-graph/model'
import type { StrataData, WorkspaceBox, WorkspacePosition } from './types.js'

export interface WorkspaceContainerLayoutOptions {
  /** Maximum blocks per row. By default use the ceiling of the square root. */
  columns?: number
  /** Minimum card clearance in canvas units. Defaults to 24. */
  gap?: number
  /** A lock anywhere in a child subtree pins the whole block. */
  lockedIds?: readonly string[]
}

export interface WorkspaceContainerLayoutResult {
  /** Includes every input node, including collapsed descendants. */
  positions: Map<string, WorkspacePosition>
  movedIds: string[]
}

function checkPoint({ x, y }: WorkspacePosition) {
  if (!(Math.abs(x) <= 100_000 && Math.abs(y) <= 100_000 && Number.isFinite(x) && Number.isFinite(y))) {
    throw new RangeError('Position outside canvas bounds')
  }
}

/** Arrange direct children below a fixed container. Each child subtree moves as
 * one rectangle. Unrelated cards and locked blocks stay in place. */
export function layoutWorkspaceContainer(data: StrataData, boxes: ReadonlyMap<string, WorkspaceBox>,
  id: string, options: WorkspaceContainerLayoutOptions = {}): WorkspaceContainerLayoutResult {
  const error = validate(data).find(issue => issue.level === 'error')
  if (error) throw new TypeError(error.message)
  if (!data.nodes.some(n => n.id === id && n.type === 'container')) throw new RangeError('Expected a container')
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Invalid container options')
  const { columns, gap = 24, lockedIds = [] } = options
  if (columns !== undefined && (!Number.isSafeInteger(columns) || columns < 1)) throw new RangeError('Invalid columns')
  if (!Number.isFinite(gap) || gap < 0) throw new RangeError('Invalid gap')
  if (!Array.isArray(lockedIds) || lockedIds.some(key => typeof key !== 'string')) throw new TypeError('Invalid locks')

  const positions = new Map<string, WorkspacePosition>()
  const children = new Map<string, string[]>()
  for (const { id: key, parent } of data.nodes) {
    const box = boxes.get(key)
    if (!box || !(box.w > 0 && box.h > 0 && Number.isFinite(box.w) && Number.isFinite(box.h))) {
      throw new RangeError('Missing or invalid box for ' + key)
    }
    checkPoint(box)
    positions.set(key, { x: box.x, y: box.y })
    if (parent !== undefined) {
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent)!.push(key)
    }
  }

  const locks = new Set(lockedIds)
  const fixed = new Set(positions.keys())
  const blocks = []
  for (const root of children.get(id) ?? []) {
    const members = new Set([root])
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (const key of members) {
      for (const child of children.get(key) ?? []) members.add(child)
      const box = boxes.get(key)!
      left = Math.min(left, box.x - box.w / 2)
      right = Math.max(right, box.x + box.w / 2)
      top = Math.min(top, box.y - box.h / 2)
      bottom = Math.max(bottom, box.y + box.h / 2)
    }
    if ([...members].some(key => locks.has(key))) continue
    for (const key of members) fixed.delete(key)
    blocks.push({ members, left, top, w: right - left, h: bottom - top })
  }

  const anchor = boxes.get(id)!
  const obstacles = [...fixed].map(key => boxes.get(key)!).sort((a, b) => a.y - a.h / 2 - (b.y - b.h / 2))
  const count = columns ?? Math.ceil(Math.sqrt(blocks.length))
  let y = anchor.y + anchor.h / 2 + gap
  for (let i = 0; i < blocks.length; i += count) {
    const row = blocks.slice(i, i + count)
    const w = row.reduce((sum, block) => sum + block.w, 0) + (row.length - 1) * gap
    const h = row.reduce((max, block) => Math.max(max, block.h), 0)
    let x = anchor.x - w / 2
    // Visit fixed cards top to bottom. Advancing past a collision can never
    // introduce a new collision with a card already visited.
    for (const box of obstacles) {
      if (box.y - box.h / 2 >= y + h + gap) break
      if (box.x + box.w / 2 + gap > x && box.x - box.w / 2 < x + w + gap) {
        y = Math.max(y, box.y + box.h / 2 + gap)
      }
    }
    for (const block of row) {
      for (const key of block.members) {
        const p = positions.get(key)!
        p.x += x - block.left
        p.y += y - block.top
        checkPoint(p)
      }
      x += block.w + gap
    }
    y += h + gap
  }
  const movedIds = [...positions.keys()].filter(key => {
    const p = positions.get(key)!, box = boxes.get(key)!
    return p.x !== box.x || p.y !== box.y
  })
  return { positions, movedIds }
}
