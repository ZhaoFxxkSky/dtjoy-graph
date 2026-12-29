// 布局的存取：StrataLayout ↔ JSON（两张 Map 换成数组），以及注入的布局能不能用。
// 纯数据，不引入 three、d3：headless 里算好、存到服务端的布局，拿回来直接交给 StrataOptions.layout。

import { message, type Locale, type MessageOverrides } from '@dtjoy-graph/model'
import type { DataIssue, GroupFrame, LayerBounds, LinkClass, PinPosition, PlacedNode, Resolved, StrataLayout, StrataLayoutJSON } from './types.js'

/** A layout as a value `JSON.stringify` can write. Map order is kept. */
export function layoutToJSON(layout: StrataLayout): StrataLayoutJSON {
  return {
    format: 1,
    nodes: [...layout.nodes.values()].map((n) => ({ ...n, blocks: [...n.blocks] })),
    linkClass: [...layout.linkClass.entries()],
    ...copyMetadata(layout),
  }
}

type Metadata = Omit<StrataLayout, 'nodes' | 'linkClass'>

function copyMetadata(layout: Metadata): Metadata {
  return {
    radii: [...layout.radii],
    groups: layout.groups.map((g) => ({ ...g, centroid: [g.centroid[0], g.centroid[1]] })),
    anchor: layout.anchor,
    blocks: layout.blocks.map((b) => ({ ...b, anchors: [...b.anchors], aligned: [...b.aligned], center: [b.center[0], b.center[1]] })),
    ...(layout.flat ? { flat: true } : {}),
    ...(layout.frames ? { frames: layout.frames.map((f) => ({ shape: f.shape, bounds: { ...f.bounds }, ...(f.offset ? { offset: { ...f.offset } } : {}) })) } : {}),
    ...(layout.groupFrames ? { groupFrames: layout.groupFrames.map((f) => ({ group: f.group, layer: f.layer, ...(f.parent ? { parent: f.parent } : {}), bounds: { ...f.bounds }, offset: { ...f.offset } })) } : {}),
    ...(layout.hierarchy ? { hierarchy: { reversed: [...layout.hierarchy.reversed] } } : {}),
  }
}

const LINK_CLASSES: readonly LinkClass[] = ['primary', 'inner', 'outer']
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const isCount = (v: number) => Number.isSafeInteger(v) && v >= 0
const isIndex = (v: number, size: number) => isCount(v) && v < size
const isPoint = (v: unknown) => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1])
const isOffset = (p: PinPosition) => !!p && isNum(p.x) && isNum(p.z)
const isBounds = (b: LayerBounds) =>
  !!b && isNum(b.minX) && isNum(b.maxX) && isNum(b.minZ) && isNum(b.maxZ) && b.minX <= b.maxX && b.minZ <= b.maxZ

// 外部注入的数组可能有空位，Array.every 会跳过它们。
function all<T>(items: T[], valid: (item: T) => boolean): boolean {
  if (!Array.isArray(items)) return false
  for (const item of items) if (!valid(item)) return false
  return true
}

function validGroupFrames(frames: GroupFrame[], layers: number): boolean {
  if (!Array.isArray(frames)) return false
  const parents = new Map<string, string | undefined>()
  for (const f of frames) {
    if (!f || !isIndex(f.layer, layers) || !isId(f.group) || (f.parent !== undefined && !isId(f.parent)) || !isBounds(f.bounds) || !isOffset(f.offset)) return false
    // 同一个组可出现在多层；父组必须在本层，且父链不能成环。
    const key = `${f.layer}:${f.group}`
    if (parents.has(key)) return false
    parents.set(key, f.parent === undefined ? undefined : `${f.layer}:${f.parent}`)
  }
  const done = new Set<string>()
  for (const key of parents.keys()) {
    if (done.has(key)) continue
    const path = new Set<string>()
    for (let p: string | undefined = key; p !== undefined && !done.has(p); p = parents.get(p)) {
      if (!parents.has(p) || path.has(p)) return false
      path.add(p)
    }
    for (const p of path) done.add(p)
  }
  return true
}

// JSON 反序列化和注入布局走同一份检查。前者抛出格式错误，后者保留自动布局回退。
function metadataProblem(m: Metadata): string | null {
  if (!all(m.radii, (r) => isNum(r) && r > 0)) return 'an invalid layer radius'
  const layers = m.radii.length
  if (layers === 0 ? m.anchor !== -1 : !isIndex(m.anchor, layers)) return 'an invalid anchor'
  if (m.flat !== undefined && typeof m.flat !== 'boolean') return 'an invalid flat flag'
  if (m.frames !== undefined && (!all(m.frames, (f) =>
    !!f && (f.shape === 'circle' || f.shape === 'rect') && isBounds(f.bounds) && (f.offset === undefined || isOffset(f.offset)),
  ) || m.frames.length !== layers)) return 'an invalid layer frame'
  if (m.groupFrames !== undefined && !validGroupFrames(m.groupFrames, layers)) return 'an invalid group frame'
  if (m.hierarchy !== undefined && (!m.hierarchy || !all(m.hierarchy.reversed, isId))) return 'invalid hierarchy metadata'
  const seen = new Set<string>()
  if (!Array.isArray(m.groups)) return 'invalid groups'
  for (const [i, g] of m.groups.entries()) {
    if (!g || g.index !== i || !isId(g.id) || seen.has(g.id) || !isPoint(g.centroid) || !isNum(g.angle) || !isNum(g.span) || !isNum(g.spread)) return 'an invalid group'
    seen.add(g.id)
  }
  if (!Array.isArray(m.blocks)) return 'invalid blocks'
  for (const [i, b] of m.blocks.entries()) {
    if (!b || b.index !== i || !isIndex(b.anchorLayer, layers) || !isIndex(b.alignedLayer, layers) || !isPoint(b.center)
      || !all(b.anchors, isId) || !all(b.aligned, isId) || !b.anchors.length || !b.aligned.length
      || !['one-one', 'one-many', 'many-one', 'many-many'].includes(b.type)) return 'an invalid mapping block'
  }
  return null
}

function nodeProblem(n: PlacedNode, m: Metadata): string | null {
  if (!n || !isId(n.id) || !isNum(n.layer) || !isNum(n.x) || !isNum(n.z) || !isNum(n.r)) return 'a node without id, layer, x, z or r'
  if (!isIndex(n.layer, m.radii.length) || (n.group !== -1 && !isIndex(n.group, m.groups.length))
    || !all(n.blocks, (block) => isIndex(block, m.blocks.length))) return 'an invalid node layer, group or block index'
  if (n.r < 0 || !isCount(n.depth) || !isCount(n.degree) || !isNum(n.importance) || n.importance < 0 || n.importance > 1)
    return 'an invalid radius, depth, degree or importance'
  return null
}

function validLinkClasses(classes: Map<string, LinkClass>): boolean {
  if (!(classes instanceof Map)) return false
  for (const [id, cls] of classes) if (!isId(id) || !LINK_CLASSES.includes(cls)) return false
  return true
}

/** Reads a layout back from JSON (`JSON.parse` of it, or `layoutToJSON`'s result). Throws `TypeError` on a wrong shape; whether every node is placed is checked by `setData` (see `checkLayout`). */
export function layoutFromJSON(json: unknown): StrataLayout {
  const j = json as StrataLayoutJSON | null
  if (!j || typeof j !== 'object' || j.format !== 1) throw new TypeError('dtjoy-graph: not a layout written by layoutToJSON (format 1)')
  if (!Array.isArray(j.nodes) || !Array.isArray(j.radii) || !Array.isArray(j.groups) || !Array.isArray(j.blocks) || !Array.isArray(j.linkClass) || !isNum(j.anchor))
    throw new TypeError('dtjoy-graph: layout JSON is missing nodes, radii, groups, blocks, linkClass or anchor')
  const problem = metadataProblem(j)
  if (problem) throw new TypeError(`dtjoy-graph: layout JSON has ${problem}`)
  const nodes = new Map<string, PlacedNode>()
  for (const n of j.nodes) {
    // 旧缓存中节点没有 blocks 时等价于空数组。
    const node = n && n.blocks === undefined ? { ...n, blocks: [] } : n
    const issue = nodeProblem(node, j)
    if (issue) throw new TypeError(`dtjoy-graph: layout JSON has ${issue}`)
    if (nodes.has(node.id)) throw new TypeError('dtjoy-graph: layout JSON has a duplicate node id')
    nodes.set(node.id, { ...node, blocks: [...node.blocks] })
  }
  const linkClass = new Map<string, LinkClass>()
  for (const pair of j.linkClass) {
    if (!Array.isArray(pair) || pair.length !== 2 || !isId(pair[0]) || !LINK_CLASSES.includes(pair[1]) || linkClass.has(pair[0]))
      throw new TypeError('dtjoy-graph: layout JSON has an invalid or duplicate link class')
    linkClass.set(pair[0], pair[1])
  }
  return { nodes, linkClass, ...copyMetadata(j) }
}

/** Whether an injected layout fits this graph: a plate radius per layer and a position on its own layer for every node. Returns `null` when it fits, otherwise a `warning` (`code: 'layout-incomplete'`). */
export function checkLayout(data: Resolved, layout: StrataLayout | null | undefined, locale?: Locale, overrides?: MessageOverrides): DataIssue | null {
  const okShape = !!layout && layout.nodes instanceof Map && validLinkClasses(layout.linkClass)
    && !metadataProblem(layout) && layout.radii.length === data.layers.length
  const missing = new Set<string>()
  for (const [li, layer] of data.layers.entries()) {
    for (const n of layer.nodes) if (!okShape || layout.nodes.get(n.id)?.layer !== li) missing.add(n.id)
  }
  if (okShape) {
    // 引擎会遍历缓存的所有点计算镜头范围，即使个别点已不在本次数据里。
    for (const [id, p] of layout.nodes) {
      if (nodeProblem(p, layout) || p.id !== id || (p.group !== -1 && data.groups[p.group]?.id !== layout.groups[p.group].id)) missing.add(id)
    }
    for (const block of layout.blocks) {
      for (const id of block.anchors) if (!layout.nodes.has(id)) missing.add(id)
      for (const id of block.aligned) if (!layout.nodes.has(id)) missing.add(id)
    }
    if (missing.size === 0) return null
  }
  const first = missing.values().next().value
  return {
    level: 'warning',
    code: 'layout-incomplete',
    message: message(locale, 'issue.layout-incomplete', { count: missing.size, node: first ?? '-' }, overrides),
    ...(first !== undefined ? { id: first } : {}),
  }
}
