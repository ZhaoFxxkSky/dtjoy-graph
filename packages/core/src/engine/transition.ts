// 图版更替只在提交时按 id 对齐一次。每帧只需要变化节点和关联边的下标。
import type { Model } from '../model.js'
import type { Looks, NodeLook, PinPosition } from '../types.js'
import type { Morph } from './morph.js'

interface Move {
  origin: PinPosition
  distance: number
  delay: number
  initial: number
  reveal: number
  halo?: NonNullable<NodeLook['halo']>
}

export interface Change {
  nodes: Map<number, Move>
  edges: { index: number; initial: number; reverse: boolean }[]
}

// 旧版节点还没完全显现就接着更新时，沿用它在上一帧的入场进度。不要把悬停或隐藏层的透明度当作入场进度。
export const painted = new WeakMap<Looks, Morph>()

export function revealOf(m: Morph, i: number): number {
  return m.change?.nodes.get(i)?.reveal ?? m.entry?.[i] ?? 1
}

function offsets(before: Model, after: Model, m: Morph) {
  const from = new Map<number, PinPosition>()
  const to = new Map<number, PinPosition>()
  const layers = new Map(before.data.layers.map((l, i) => [l.id, i]))
  let changed = false
  for (const [i, frame] of (after.renderer.frames ?? []).entries()) {
    const old = layers.get(after.data.layers[i].id)
    const a = old === undefined ? undefined : before.renderer.frames?.[old]?.offset
    const b = frame.offset
    if (a) from.set(i, { ...a })
    if (b) to.set(i, { ...b })
    if (a?.x !== b?.x || a?.z !== b?.z) changed = true
  }
  if (changed) {
    m.offsetFrom = from
    m.offsetTo = to
  }
  return from
}

// 只从新增节点向外看邻居，多源 BFS 沿新增子图传播旧锚点。等长路径优先同层、距离更近的锚点。
function arrivals(after: Model, added: Set<number>, record: (i: number, anchor: number | undefined, distance: number) => void) {
  const reached = new Map<number, { anchor: number; distance: number; score: number }>()
  const queue: number[] = []
  const visit = (i: number, anchor: number, distance: number) => {
    const last = reached.get(i)
    if (last && last.distance < distance) return
    const n = after.base.nodes[i], a = after.base.nodes[anchor]
    const p = after.layout.nodes.get(n.id)!, q = after.layout.nodes.get(a.id)!
    const score = n.layer === a.layer ? (p.x - q.x) ** 2 + (p.z - q.z) ** 2 : Infinity
    if (last && (last.score < score || (last.score === score && after.base.nodes[last.anchor].id <= a.id))) return
    if (!last) queue.push(i)
    reached.set(i, { anchor, distance, score })
  }
  for (const i of added) {
    // 展开出来的字段优先从所属表出发，即使它也有指向其他表的外键。
    const parent = after.specs[i].parent
    const host = parent === undefined ? undefined : after.index.get(parent)
    if (host !== undefined && !added.has(host)) visit(i, host, 1)
    else for (const j of after.adj[i]) if (!added.has(j)) visit(i, j, 1)
  }
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k]
    const { anchor, distance } = reached.get(i)!
    for (const j of after.adj[i]) if (added.has(j)) visit(j, anchor, distance + 1)
  }
  for (const i of added) {
    const source = reached.get(i)
    record(i, source?.anchor, source?.distance ?? 1)
  }
}

// 通常旧边顺序没变，跳过新增端点就能顺次匹配。只有换序或删边才需要补建 id 表。
function matchEdges(before: Model, after: Model) {
  let next = 0
  let relations: Map<string, number> | undefined
  const children = new Map<string, number>()
  const same = (i: number, j: number) => {
    const a = before.base.edges[i], b = after.base.edges[j]
    return a && a.kind === b.kind && before.edgeId[i] === after.edgeId[j] &&
      before.base.nodes[a.s].id === after.base.nodes[b.s].id && before.base.nodes[a.t].id === after.base.nodes[b.t].id
  }
  return (j: number) => {
    if (!relations && same(next, j)) return next++
    if (!relations) {
      relations = new Map()
      for (let i = next; i < before.base.edges.length; i++) {
        const e = before.base.edges[i]
        if (e.kind === 'contain') children.set(before.base.nodes[e.t].id, i)
        else relations.set(before.edgeId[i], i)
      }
    }
    const e = after.base.edges[j]
    const old = e.kind === 'contain' ? children.get(after.base.nodes[e.t].id) : relations.get(after.edgeId[j])
    return old !== undefined && same(old, j) ? old : undefined
  }
}

export function transitionMorph(before: Model, live: Looks | null, after: Model, start: number, duration: number, stable: boolean): Morph | null {
  if (!(duration > 0) || !Number.isFinite(duration)) return null
  const { nodes, edges } = after.base
  if (!stable && (Math.max(nodes.length, before.base.nodes.length) > 8000 || Math.max(edges.length, before.base.edges.length) > 20000)) return null
  const change: Change = { nodes: new Map(), edges: [] }
  const m: Morph = { start, duration, from: new Map(), stagger: null, change }
  const layerFrom = offsets(before, after, m)
  const previous = live && painted.get(live)
  const added = new Set<number>()
  const record = (i: number, source: number | undefined, distance: number) => {
    const n = nodes[i]
    const old = source === undefined ? undefined : before.base.nodes[source]
    const a = old && before.renderer.frames?.[old.layer]?.offset
    const b = layerFrom.get(n.layer)
    const p = old && (live?.nodes[source!] ?? before.layout.nodes.get(old.id))
    const x = p ? p.x + ((a?.x ?? 0) - (b?.x ?? 0)) : 0
    const z = p ? p.z + ((a?.z ?? 0) - (b?.z ?? 0)) : 0
    const initial = distance ? 0 : previous ? revealOf(previous, source!) : 1
    if (initial === 1) {
      const target = after.layout.nodes.get(n.id)!
      if (x === target.x && z === target.z) return
    }
    const origin = { x, z }
    m.from.set(n.id, origin)
    change.nodes.set(i, { origin, distance, delay: 0, initial, reveal: initial })
  }
  for (let i = 0; i < nodes.length; i++) {
    const id = nodes[i].id
    const old = before.base.nodes[i]?.id === id ? i : before.index.get(id)
    if (old === undefined) added.add(i)
    else record(i, old, 0)
  }
  if (added.size) {
    let depth = 1
    arrivals(after, added, (i, anchor, distance) => {
      record(i, anchor === undefined ? undefined : before.index.get(nodes[anchor].id), distance)
      depth = Math.max(depth, distance)
    })
    for (const move of change.nodes.values()) {
      if (move.distance > 1) move.delay = 0.46 * (move.distance - 1) / Math.max(3, depth - 1)
    }
  }
  const match = matchEdges(before, after)
  for (let i = 0; i < edges.length; i++) {
    const { s, t } = edges[i]
    const a = change.nodes.get(s), b = change.nodes.get(t)
    const old = a?.distance || b?.distance ? undefined : match(i)
    const last = previous && old !== undefined ? live?.edges[old] : undefined
    const initial = old === undefined ? 0 : last?.progress ?? 1
    if (!a && !b && initial === 1) continue
    const reverse = last?.fromTarget ?? ((a?.distance ?? 0) > (b?.distance ?? 0))
    change.edges.push({ index: i, initial, reverse })
  }
  return change.nodes.size || change.edges.length || m.offsetFrom ? m : null
}
