// 分组独立布局：支持平级分组和 parent 指定的多级嵌套分组。
import type { GroupFrame, LayoutSpec, Resolved, ResolvedNode } from '../types.js'
import type { PlaneCtx, Pos } from './util.js'

export interface GroupLayoutBase {
  R: number
  groupIndex: Map<string, number>
  sectors: PlaneCtx['sectors']
  deg: (id: string) => number
  intraNbrs: Map<string, string[]>
  rWorld: (n: ResolvedNode) => number
  nodeLayer: Map<string, number>
  out: Map<string, Pos>
}

interface GroupPart {
  id: string
  layer: number
  parent?: string
  nodes: ResolvedNode[]
  local: Map<string, Pos>
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  offset: Pos
  children: GroupPart[]
}

function emptyBounds() {
  return { minX: -1, maxX: 1, minZ: -1, maxZ: 1 }
}

function boundsOf(part: Pick<GroupPart, 'nodes' | 'local'>, rWorld: (n: ResolvedNode) => number) {
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
  for (const n of part.nodes) {
    const p = part.local.get(n.id) ?? { x: 0, z: 0 }
    const pad = rWorld(n) + 2.5
    bounds.minX = Math.min(bounds.minX, p.x - pad)
    bounds.maxX = Math.max(bounds.maxX, p.x + pad)
    bounds.minZ = Math.min(bounds.minZ, p.z - pad)
    bounds.maxZ = Math.max(bounds.maxZ, p.z + pad)
  }
  return bounds.minX === Infinity ? emptyBounds() : bounds
}

function orderParts(list: GroupPart[], data: Resolved, layer: number): GroupPart[] {
  if (list.length < 2) return list
  const partOf = new Map<string, string>()
  for (const part of list) for (const n of part.nodes) partOf.set(n.id, part.id)
  const weights = new Map<string, Map<string, number>>()
  const add = (a: string, b: string) => {
    if (a === b) return
    const out = weights.get(a) ?? new Map<string, number>()
    out.set(b, (out.get(b) ?? 0) + 1)
    weights.set(a, out)
  }
  for (const edge of data.layers[layer].edges ?? []) {
    const a = partOf.get(edge.source)
    const b = partOf.get(edge.target)
    if (!a || !b || a === b) continue
    add(a, b)
    add(b, a)
  }
  const order = list.map((p) => p.id).sort((a, b) => (weights.get(b)?.size ?? 0) - (weights.get(a)?.size ?? 0) || a.localeCompare(b))
  for (let pass = 0; pass < 4; pass++) {
    const at = new Map(order.map((id, i) => [id, i] as const))
    order.sort((a, b) => {
      const score = (id: string) => {
        const linked = weights.get(id)
        if (!linked) return at.get(id) ?? 0
        let sum = 0
        let total = 0
        for (const [other, weight] of linked) {
          sum += (at.get(other) ?? 0) * weight
          total += weight
        }
        return total > 0 ? sum / total : at.get(id) ?? 0
      }
      const sa = score(a)
      const sb = score(b)
      return sa - sb || (weights.get(b)?.size ?? 0) - (weights.get(a)?.size ?? 0) || a.localeCompare(b)
    })
  }
  return order.map((id) => list.find((p) => p.id === id)!)
}

function arrangeParts(list: GroupPart[], spec: LayoutSpec, gap: number, data: Resolved, layer: number): GroupPart[] {
  if (!list.length) return list
  list = orderParts(list, data, layer)
  if (spec.arrangement === 'side-by-side') {
    const total = list.reduce((sum, p) => sum + p.bounds.maxX - p.bounds.minX, 0) + gap * (list.length - 1)
    let cursor = -total / 2
    for (const p of list) {
      p.offset.x = cursor - p.bounds.minX
      p.offset.z = -(p.bounds.minZ + p.bounds.maxZ) / 2
      cursor += p.bounds.maxX - p.bounds.minX + gap
    }
  } else if (spec.arrangement === 'stack') {
    const total = list.reduce((sum, p) => sum + p.bounds.maxZ - p.bounds.minZ, 0) + gap * (list.length - 1)
    let cursor = -total / 2
    for (const p of list) {
      p.offset.x = -(p.bounds.minX + p.bounds.maxX) / 2
      p.offset.z = cursor - p.bounds.minZ
      cursor += p.bounds.maxZ - p.bounds.minZ + gap
    }
  } else {
    const columns = Math.ceil(Math.sqrt(list.length))
    const rows = Math.ceil(list.length / columns)
    const cellW = Math.max(...list.map((p) => p.bounds.maxX - p.bounds.minX)) + gap
    const cellH = Math.max(...list.map((p) => p.bounds.maxZ - p.bounds.minZ)) + gap
    list.forEach((p, i) => {
      const col = i % columns
      const row = Math.floor(i / columns)
      p.offset.x = (col - (columns - 1) / 2) * cellW - (p.bounds.minX + p.bounds.maxX) / 2
      p.offset.z = (row - (rows - 1) / 2) * cellH - (p.bounds.minZ + p.bounds.maxZ) / 2
    })
  }
  return list
}

export function layoutGroups(data: Resolved, intraEdges: [string, string][][], spec: LayoutSpec, plane: (nodes: ResolvedNode[], edges: [string, string][], ctx: PlaneCtx) => void, base: GroupLayoutBase): GroupFrame[] {
  const defs = new Map(data.groups.map((g) => [g.id, g]))
  const allParts: GroupPart[] = []
  const roots: GroupPart[] = []
  const gap = Math.max(6, base.R * 0.25)

  data.layers.forEach((layer, li) => {
    const direct = new Map<string, ResolvedNode[]>()
    for (const n of layer.nodes) {
      if (n.parent !== undefined || base.nodeLayer.get(n.id) !== li) continue
      const id = spec.grouping ? (n.groups?.[spec.grouping] ?? `__ungrouped:${li}`) : (n.group ?? `__ungrouped:${li}`)
      const list = direct.get(id)
      if (list) list.push(n)
      else direct.set(id, [n])
    }
    const byId = new Map<string, GroupPart>()
    const ensure = (id: string) => {
      const existing = byId.get(id)
      if (existing) return existing
      const part: GroupPart = { id, layer: li, nodes: [], local: new Map(), bounds: emptyBounds(), offset: { x: 0, z: 0 }, children: [] }
      byId.set(id, part)
      allParts.push(part)
      return part
    }
    for (const id of direct.keys()) ensure(id)
    for (const part of byId.values()) {
      const parentId = defs.get(part.id)?.parent
      if (!parentId || parentId === part.id || !defs.has(parentId)) continue
      const parent = ensure(parentId)
      let cursor: GroupPart | undefined = parent
      let cycle = false
      const seen = new Set<GroupPart>()
      while (cursor && !seen.has(cursor)) {
        if (cursor === part) { cycle = true; break }
        seen.add(cursor)
        cursor = cursor.parent ? byId.get(cursor.parent) : undefined
      }
      if (cycle) continue
      part.parent = parentId
      parent.children.push(part)
    }
    for (const [id, nodes] of direct) {
      const part = byId.get(id)!
      if (part.children.length === 0) part.nodes = nodes
      else {
        const self: GroupPart = { id: `${id}::__self`, layer: li, parent: id, nodes, local: new Map(), bounds: emptyBounds(), offset: { x: 0, z: 0 }, children: [] }
        part.children.push(self)
        allParts.push(self)
      }
    }
    let layerRoots = [...byId.values()].filter((p) => !p.parent)
    const layoutPart = (part: GroupPart) => {
      if (part.nodes.length > 0) {
        const ids = new Set(part.nodes.map((n) => n.id))
        const edges = intraEdges[li].filter(([a, b]) => ids.has(a) && ids.has(b))
        plane(part.nodes, edges, { R: base.R, groupIndex: base.groupIndex, sectors: base.sectors, deg: base.deg, intraNbrs: base.intraNbrs, rWorld: base.rWorld, out: part.local })
      }
      for (const child of part.children) layoutPart(child)
      if (part.children.length > 0) {
        part.children = arrangeParts(part.children, spec, gap, data, li)
        part.bounds = part.children.reduce((bounds, child) => ({
          minX: Math.min(bounds.minX, child.bounds.minX + child.offset.x),
          maxX: Math.max(bounds.maxX, child.bounds.maxX + child.offset.x),
          minZ: Math.min(bounds.minZ, child.bounds.minZ + child.offset.z),
          maxZ: Math.max(bounds.maxZ, child.bounds.maxZ + child.offset.z),
        }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity })
      } else part.bounds = boundsOf(part, base.rWorld)
    }
    for (const root of layerRoots) layoutPart(root)
    layerRoots = arrangeParts(layerRoots, spec, gap, data, li)
    roots.push(...layerRoots)
  })

  const frames: GroupFrame[] = []
  const emit = (part: GroupPart, parentOffset: Pos) => {
    const offset = { x: parentOffset.x + part.offset.x, z: parentOffset.z + part.offset.z }
    if (offset.x === 0) offset.x = 0
    if (offset.z === 0) offset.z = 0
    for (const n of part.nodes) {
      const local = part.local.get(n.id) ?? { x: 0, z: 0 }
      base.out.set(n.id, { x: local.x + offset.x, z: local.z + offset.z })
    }
    frames.push({ group: part.id, layer: part.layer, ...(part.parent ? { parent: part.parent } : {}), bounds: { ...part.bounds }, offset })
    for (const child of part.children) emit(child, offset)
  }
  for (const root of roots) emit(root, { x: 0, z: 0 })
  return frames
}
