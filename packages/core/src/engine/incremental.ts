// 比较收起后的布局输入，先决定能否复用，真正需要重排时才调布局器或 Worker。
import { collapseGroups } from '../layout/group-collapse.js'
import { givenImportance, importanceOf } from '../layout/importance.js'
import { layoutSpecFromOptions } from '../layout/spec.js'
import { nodeRadius } from '../layout/strata.js'
import { centroidOf, hash01, TAU, wrap } from '../layout/util.js'
import type { GroupTerritory, PlacedNode, Resolved, ResolvedLink, ResolvedNode, StrataLayout } from '../types.js'
import type { Core } from './core.js'
import type { LayoutInfo } from './types.js'

type Reason = NonNullable<LayoutInfo['reason']>
type Plan =
  | { strategy: 'full'; reason: Reason; layout?: undefined }
  | { strategy: 'reuse' | 'insert'; layout: StrataLayout }

const full = (reason: Reason): Plan => ({ strategy: 'full', reason })

// 保持输入顺序，避免平行映射在同权时改变主映射选择。名称和展示属性不参与布局。
function sameEdge(a: ResolvedLink | undefined, b: ResolvedLink) {
  return a && a.id === b.id && a.source === b.source && a.target === b.target &&
    a.type === b.type && a.weight === b.weight && a.primary === b.primary
}

function append(map: Map<string, string[]>, id: string, other: string) {
  const list = map.get(id)
  if (list) list.push(other)
  else map.set(id, [other])
}

// 以所有接到旧图的新点为第一轮。整轮结束才登记下一轮，确保每个点只参考
// 最短路径上前一轮的邻居，不受同一轮的插入顺序影响。平行边仍按原次数参与重心。
function insertionOrder(count: number, parents: Map<string, string[]>, peers: Map<string, string[]>): string[] | null {
  const order = [...parents.keys()].sort()
  let start = 0
  while (order.length < count) {
    const next = new Map<string, string[]>()
    const end = order.length
    for (let i = start; i < end; i++) {
      const id = order[i]
      for (const other of peers.get(id) ?? []) {
        if (!parents.has(other)) append(next, other, id)
      }
    }
    // 仍有新点，但没有能从旧图走到的新邻居。此时还没有修改任何坐标。
    if (!next.size) return null
    for (const id of [...next.keys()].sort()) {
      parents.set(id, next.get(id)!)
      order.push(id)
    }
    start = end
  }
  return order
}

/** 旧图中按 id 可重用的坐标，只依赖已提交的规范化投影，不依赖调用方是否原地改过原始数据。 */
export function planLayout(c: Core, data: Resolved): Plan {
  if (c.options.layout) return full('provider')
  const { collapsed, baseLayout: previous, layoutSpec } = c.expansion
  if (!collapsed || !previous) return full('initial')
  const spec = layoutSpecFromOptions({ mode: c.options.layoutMode, spec: c.options.layoutSpec })
  if (layoutSpec !== JSON.stringify(spec)) return full('layout')
  const before = collapseGroups(collapsed, c.collapsedGroups)
  if (data.layers.length !== before.layers.length || data.layers.some((l, i) => l.id !== before.layers[i].id || l.grouping !== before.layers[i].grouping)) return full('layers')
  if (data.groups.length !== before.groups.length || data.groups.some((g, i) => {
    const old = before.groups[i]
    return g.id !== old.id || g.grouping !== old.grouping || g.parent !== old.parent
  })) return full('groups')
  if (data.links.length !== before.links.length || data.links.some((link, i) => !sameEdge(before.links[i], link))) return full('mappings')

  const additions = new Set<string>()
  const refresh = new Set<number>()
  for (const [li, layer] of data.layers.entries()) {
    const old = before.layers[li].nodes
    let oldById: Map<string, ResolvedNode> | undefined
    let matched = 0
    for (const [i, node] of layer.nodes.entries()) {
      const p = previous.nodes.get(node.id)
      if (!p) {
        additions.add(node.id)
        refresh.add(li)
        continue
      }
      if (p.layer !== li) return full('nodes')
      // 常见更新保持顺序，只有插在中间或换序时才额外建索引。
      const original = old[i]?.id === node.id ? old[i] : (oldById ??= new Map(old.map((n) => [n.id, n]))).get(node.id)
      if (!original) return full('nodes')
      if (node.group !== original.group || (spec.grouping && node.groups?.[spec.grouping] !== original.groups?.[spec.grouping])) return full('groups')
      if (givenImportance(node) !== givenImportance(original)) refresh.add(li)
      matched++
    }
    if (matched !== old.length) return full('nodes')
  }
  // 分组容器、并排区域、网格/树等都有全局约束，不靠覆盖新布局的位置冒充增量。
  if (additions.size) {
    if (spec.algorithm !== 'force' || spec.scope === 'groups' || spec.arrangement === 'side-by-side' || c.collapsedGroups.size) return full('mode')
    if (additions.size > Math.min(64, Math.max(4, Math.ceil(previous.nodes.size / 10)))) return full('batch')
    for (const id of additions) if (c.pins.has(id)) return full('pinned')
  }

  const extraDegree = new Map<string, number>()
  const parents = new Map<string, string[]>()
  const peers = new Map<string, string[]>()
  const connect = (id: string, other: string) => {
    extraDegree.set(id, (extraDegree.get(id) ?? 0) + 1)
    if (!additions.has(id)) return
    if (additions.has(other)) append(peers, id, other)
    else if (previous.nodes.has(other)) append(parents, id, other)
  }
  for (const [li, layer] of data.layers.entries()) {
    const edges = before.layers[li].edges ?? []
    let matched = 0
    for (const edge of layer.edges ?? []) {
      if (additions.has(edge.source) || additions.has(edge.target)) {
        if (edge.source === edge.target) continue
        connect(edge.source, edge.target)
        connect(edge.target, edge.source)
      } else if (!sameEdge(edges[matched++], edge)) return full('relations')
    }
    if (matched !== edges.length) return full('relations')
  }
  if (!refresh.size) return { strategy: 'reuse', layout: previous }
  const order = insertionOrder(additions.size, parents, peers)
  if (!order) return full('no-neighbour')

  const nodes = new Map(previous.nodes)
  const pending = new Map<string, PlacedNode>()
  const radii = previous.radii.slice()
  const degree = (id: string) => (previous.nodes.get(id)?.degree ?? 0) + (extraDegree.get(id) ?? 0)
  for (const layer of refresh) {
    const members = data.layers[layer].nodes
    const importance = importanceOf(members, degree)
    for (const node of members) {
      const old = previous.nodes.get(node.id)
      const d = degree(node.id)
      const value = importance.get(node.id)!
      if (old && old.degree === d && old.importance === value) continue
      const r = nodeRadius(d)
      if (old) {
        nodes.set(node.id, { ...old, r, degree: d, importance: value })
        radii[layer] = Math.max(radii[layer], Math.hypot(old.x, old.z) + r + 2.5)
      } else {
        const group = node.group === undefined ? -1 : data.groups.findIndex(g => g.id === node.group)
        pending.set(node.id, { id: node.id, layer, x: 0, z: 0, r, degree: d, importance: value, group, depth: 0, blocks: [] })
      }
    }
  }
  if (!additions.size) return { strategy: 'reuse', layout: { ...previous, nodes } }

  // 仅检查新点附近的旧点，不遍历旧点之间的组合。平面共用索引，叠放按层隔离。
  const grid = new NeighbourGrid(!!previous.flat)
  for (const [li, layer] of before.layers.entries()) {
    if (previous.flat || refresh.has(li)) for (const node of layer.nodes) grid.add(nodes.get(node.id)!)
  }
  const affectedGroups = new Set<number>()
  for (const id of order) {
    const p = pending.get(id)!
    const via = parents.get(id)!
    // 多个旧锚点的累加顺序也固定，避免不同边序的浮点误差。单点更新沿用原顺序。
    if (order.length > 1 && via.length > 2) via.sort()
    const centre = via.length === 1 ? nodes.get(via[0])! : centroidOf(via.map(other => nodes.get(other)!))!
    const group = p.layer === previous.anchor ? previous.groups[p.group] : undefined
    const position = grid.findPosition(p, centre, group)
    if (!position) return full('no-space')
    Object.assign(p, position)
    nodes.set(id, p)
    grid.add(p)
    radii[p.layer] = Math.max(radii[p.layer], Math.hypot(p.x, p.z) + p.r + 2.5)
    if (group) affectedGroups.add(p.group)
  }

  // 保留原来的角度分区、映射块及其重心。只有新增成员所在的锚层分组需要刷新统计。
  const members = new Map<number, PlacedNode[]>()
  for (const group of affectedGroups) members.set(group, [])
  if (members.size) for (const p of nodes.values()) if (p.layer === previous.anchor) members.get(p.group)?.push(p)
  const groups = previous.groups.map((group) => {
    const list = members.get(group.index)
    if (!list) return group
    const { x, z } = centroidOf(list)!
    let spread = 0
    for (const p of list) spread = Math.max(spread, Math.hypot(p.x - x, p.z - z))
    return { ...group, spread, centroid: [x, z] as [number, number], angle: previous.flat ? Math.atan2(z, x) : group.angle }
  })
  return { strategy: 'insert', layout: { ...previous, nodes, radii, groups } }
}

// 单元格边长覆盖两个最大半径和留白，只需看周围 3×3 个格子。
const CLEARANCE = 0.8
const CELL = nodeRadius(10) * 2 + CLEARANCE

class NeighbourGrid {
  // 依次按层、列、行索引，候选点探测期间无需拼接字符串键。
  private planes = new Map<number, Map<number, Map<number, PlacedNode[]>>>()
  constructor(private readonly flat: boolean) {}

  add(p: PlacedNode) {
    const layer = this.flat ? 0 : p.layer
    const x = Math.floor(p.x / CELL)
    const z = Math.floor(p.z / CELL)
    let plane = this.planes.get(layer)
    if (!plane) this.planes.set(layer, plane = new Map())
    let column = plane.get(x)
    if (!column) plane.set(x, column = new Map())
    const list = column.get(z)
    if (list) list.push(p)
    else column.set(z, [p])
  }

  private clear(p: PlacedNode, x: number, z: number) {
    const plane = this.planes.get(this.flat ? 0 : p.layer)
    if (!plane) return true
    const cx = Math.floor(x / CELL)
    const cz = Math.floor(z / CELL)
    for (let i = -1; i <= 1; i++) {
      const column = plane.get(cx + i)
      if (!column) continue
      for (let j = -1; j <= 1; j++) {
        const cell = column.get(cz + j)
        if (!cell) continue
        for (const other of cell) if (Math.hypot(x - other.x, z - other.z) < p.r + other.r + CLEARANCE) return false
      }
    }
    return true
  }

  findPosition(p: PlacedNode, centre: { x: number; z: number }, group?: GroupTerritory) {
    const start = hash01(p.id) * TAU
    for (let k = 0; k < 64; k++) {
      const angle = start + (k * TAU) / 1.618033988749895
      const distance = 2.5 + p.r + Math.floor(k / 12) * CELL
      const x = centre.x + Math.cos(angle) * distance
      const z = centre.z + Math.sin(angle) * distance
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue
      if (!this.flat && group && Math.abs(wrap(Math.atan2(z, x) - group.angle)) > group.span / 2) continue
      if (this.clear(p, x, z)) return { x, z }
    }
    return null
  }
}
