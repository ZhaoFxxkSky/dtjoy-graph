// 输入 → 要画的图，分三步：
// validate 查（有问题的项不会悄悄消失，都记在 issues 里）；
// normalize 整理（补缺省、丢掉出错的项，别的什么都不丢）；
// project 按“展开了哪些节点”收起、上卷，按层装好。

import type { Locale } from './locale.js'
import { inspect, isFatal, textIn, type Accepted } from './validation.js'
import { DARK } from './theme.js'
import type {
  DataIssue,
  NodeStyle,
  NormalNode,
  Normalized,
  Resolved,
  ResolvedEdge,
  ResolvedGroup,
  ResolvedLayer,
  ResolvedLink,
  ResolvedNode,
  StrataData,
} from './types.js'

export { isFatal, relationId, validate, type ValidateOptions } from './validation.js'

/** The built-in node type styles; `nodeStyles` entries with the same name replace them. */
export const DEFAULT_NODE_STYLES: Record<string, NodeStyle> = {
  relation: { shape: 'octa' },
  table: { shape: 'tablet', mono: true, childNoun: { en: 'fields', 'zh-CN': '字段' } },
  field: { shape: 'tablet', mono: true },
  metric: { shape: 'prism' },
  document: { shape: 'page' },
}

export interface ResolveOptions {
  /** Node type → how it is drawn. */
  nodeStyles?: Record<string, NodeStyle>
  /** Groups without a colour take colours from it in order; default: the palette of `DARK`. */
  palette?: readonly string[]
  /** Language of issue messages (`DataIssue.message`) and of the names given per language (`LocalizedText`); default `'en'`. Codes do not change. */
  locale?: Locale
}

const groupKey = (grouping: string, group: string) => `${grouping}/${group}`

/** Whether any name is given per language (internal: `setLocale` skips re-normalizing without one). */
export function hasLocalizedText(data: StrataData): boolean {
  const rec = (v: unknown) => v !== null && typeof v === 'object'
  return (
    data.layers.some((l) => rec(l.name)) ||
    data.nodes.some((n) => rec(n.label)) ||
    data.relations.some((r) => rec(r.label)) ||
    (data.groupings ?? []).some((g) => rec(g.name) || g.groups.some((x) => rec(x.name)))
  )
}

/** Normalizes: drops broken items (all in `issues`), fills defaults, keeps everything else, including folded children and their relations. A layer's grouping defaults to the first; missing relation ids are generated and invalid weights count as 1; a `parent` that is missing, in another layer or in a cycle is ignored. */
export function normalize(data: StrataData, opts: ResolveOptions = {}): { data: Normalized; issues: DataIssue[] } {
  const accepted: Accepted = { nodes: new Map(), relations: [] }
  const issues = inspect(data, opts, accepted)
  // 整份数据用不了（契约版本不对）：什么都不收，交回一张空图和问题
  if (issues.some(isFatal)) return { data: { groups: [], layers: [], nodes: [], relations: [] }, issues }
  const badParents = new Set<string>()
  for (const issue of issues) {
    if (issue.id !== undefined && (issue.code === 'unknown-parent' || issue.code === 'parent-layer' || issue.code === 'parent-cycle')) badParents.add(issue.id)
  }
  const styles = { ...DEFAULT_NODE_STYLES, ...opts.nodeStyles }
  const palette = opts.palette ?? DARK.palette
  // 按语言给的名字在这里挑成字符串：往后（布局、样式、对比、面板）只见字符串。换语言重新整理一遍，布局照用
  const locale = opts.locale

  // ── 分组 ──
  const groups: ResolvedGroup[] = []
  const groupIds = new Set<string>()
  const groupKeys = new Map<string, Map<string, string>>()
  for (const g of data.groupings ?? []) {
    if (groupKeys.has(g.id)) continue
    const keys = new Map<string, string>()
    groupKeys.set(g.id, keys)
    for (const x of g.groups) {
      const id = groupKey(g.id, x.id)
      keys.set(x.id, id)
      if (groupIds.has(id)) continue
      groupIds.add(id)
      groups.push({ id, name: textIn(x.name, locale) ?? x.id, color: x.color ?? palette[groups.length % palette.length], grouping: g.id, ...(x.parent ? { parent: groupKey(g.id, x.parent) } : {}) })
    }
  }
  // 同组节点复用定义中的完整键。维度或组 id 可含斜杠，未命中时仍按原完整键规则查找。
  const groupFor = (dim: string, group: string) => {
    const known = groupKeys.get(dim)?.get(group)
    if (known !== undefined) return known
    const key = groupKey(dim, group)
    return groupIds.has(key) ? key : undefined
  }
  const firstGrouping = data.groupings?.[0]?.id

  // ── 层 ──
  const layers: Normalized['layers'] = []
  const layerAt = new Map<string, number>()
  for (const l of data.layers) {
    if (layerAt.has(l.id)) continue
    layerAt.set(l.id, layers.length)
    const grouping = l.grouping !== undefined && groupKeys.has(l.grouping) ? l.grouping : firstGrouping
    const name = textIn(l.name, locale) ?? l.id
    layers.push(grouping !== undefined ? { id: l.id, name, grouping } : { id: l.id, name })
  }

  // ── 节点 ──
  const nodes: NormalNode[] = []
  for (const n of accepted.nodes.values()) {
    const li = layerAt.get(n.layer)!
    const grouping = layers[li].grouping
    // 用户给的字符串当键时只认自己的属性：id 叫 constructor、toString、__proto__ 也是合法的，不能读到原型上去
    const style = n.type !== undefined && Object.hasOwn(styles, n.type) ? styles[n.type] : undefined
    const node: NormalNode = { id: n.id, layer: li, label: textIn(n.label, locale) ?? n.id }
    // 每个分组里各在哪个组：换着色的分组（colorBy）时用，布局只看 group
    let all: Record<string, string> | undefined
    if (n.groups) for (const dim in n.groups) {
      if (!Object.hasOwn(n.groups, dim)) continue
      const key = groupFor(dim, n.groups[dim])
      if (key !== undefined) (all ??= Object.create(null) as Record<string, string>)[dim] = key
    }
    if (grouping !== undefined && n.groups && Object.hasOwn(n.groups, grouping)) {
      const gid = n.groups[grouping]
      const key = all?.[grouping] ?? (gid !== undefined ? groupFor(grouping, gid) : undefined)
      if (key !== undefined) node.group = key
    }
    if (all) node.groups = all
    if (n.type !== undefined) node.type = n.type
    if (style?.shape !== undefined) node.shape = style.shape
    if (style?.mono !== undefined) node.mono = style.mono
    if (n.parent !== undefined && !badParents.has(n.id)) node.parent = n.parent
    // 重要度：importance 优先，旧名 weight 兜底；两个字段都填上同一个值（读 ResolvedNode.weight 的老代码照常）
    const imp = typeof n.importance === 'number' && Number.isFinite(n.importance) ? n.importance : typeof n.weight === 'number' && Number.isFinite(n.weight) ? n.weight : undefined
    if (imp !== undefined) {
      node.importance = imp
      node.weight = imp
    }
    if (n.attrs) node.attrs = n.attrs
    if (n.ports) node.ports = n.ports
    nodes.push(node)
  }

  const out: Normalized = { groups, layers, nodes, relations: accepted.relations }
  if (data.title !== undefined) out.title = data.title
  return { data: out, issues }
}

/** How many children an expanded node draws at most, by default (`ProjectOptions.childLimit`). */
export const CHILD_LIMIT = 40

/** Options of `project`. */
export interface ProjectOptions {
  /**
   * Most children drawn per expanded node. Children that carry a relation (they or a descendant) are
   * always drawn; children without any fill up to this number in data order, the rest stay folded
   * (counted in the parent's `more`). Default `CHILD_LIMIT` (40); `Infinity` draws all.
   */
  childLimit?: number
  /** The children to leave folded although their parent is expanded, instead of working it out from `childLimit` (see `foldBeyondLimit`). */
  fold?: ReadonlySet<string>
}

/**
 * The children of expanded nodes that stay folded because of `childLimit`. With several versions of
 * the same data (comparing), the choice is made once over all of them, so a child is drawn in every
 * version or in none: per parent, the children of all versions (in the order they first appear), and
 * a child counts as related when it or a descendant carries a relation in any version.
 */
export function foldBeyondLimit(versions: readonly Normalized[], expanded: Iterable<string>, limit: number = CHILD_LIMIT): Set<string> {
  const open = expanded instanceof Set ? (expanded as Set<string>) : new Set(expanded)
  const capped = new Set<string>()
  if (open.size === 0 || !(limit < Infinity)) return capped
  const kids = new Map<string, Set<string>>()
  for (const v of versions) {
    for (const n of v.nodes) {
      if (n.parent === undefined || !open.has(n.parent)) continue
      const set = kids.get(n.parent)
      if (set) set.add(n.id)
      else kids.set(n.parent, new Set([n.id]))
    }
  }
  if (![...kids.values()].some((k) => k.size > limit)) return capped
  // 自己或者子孙连着关系的节点（哪一版里连着都算）
  const related = new Set<string>()
  for (const v of versions) {
    const byId = new Map(v.nodes.map((n) => [n.id, n]))
    const mark = (id: string) => {
      for (let cur: string | undefined = id; cur !== undefined && !related.has(cur); cur = byId.get(cur)?.parent) related.add(cur)
    }
    for (const r of v.relations) {
      mark(r.source)
      mark(r.target)
    }
  }
  for (const ids of kids.values()) {
    if (ids.size <= limit) continue
    let room = Math.max(0, limit - [...ids].filter((id) => related.has(id)).length)
    for (const id of ids) {
      if (related.has(id)) continue
      if (room > 0) room--
      else capped.add(id)
    }
  }
  return capped
}

/** Builds the graph to draw for the expanded nodes (ids). Top-level nodes are drawn; a child is drawn when its parent is drawn and expanded, unless it is one of the children without relations beyond `childLimit` (or in `fold`). Hidden nodes count as their nearest drawn ancestor: their relations roll up to it, merged per node pair and type with weights added; relations whose ends fold into the same node are dropped. Relations within a layer become its edges, between layers mappings. */
export function project(data: Normalized, expanded: Iterable<string> = [], opts: ProjectOptions = {}): Resolved {
  const open = expanded instanceof Set ? (expanded as Set<string>) : new Set(expanded)
  // 按关系端点直接查层号，只有存在包含关系时才需要查父节点。
  const layerOf = new Map<string, number>()
  const parentOf = new Map<string, string>()
  for (const n of data.nodes) {
    layerOf.set(n.id, n.layer)
    if (n.parent !== undefined) parentOf.set(n.id, n.parent)
  }
  const nested = parentOf.size > 0
  // 展开的节点孩子太多：带关系的孩子都画，不带的按数据顺序补到上限，其余的仍收着
  const capped = opts.fold ?? foldBeyondLimit([data], open, opts.childLimit ?? CHILD_LIMIT)
  const more = new Map<string, number>()
  if (capped.size) for (const n of data.nodes) if (n.parent !== undefined && open.has(n.parent) && capped.has(n.id)) more.set(n.parent, (more.get(n.parent) ?? 0) + 1)
  // 先向上找到已知祖先，再从上往下决定每个孩子是否可见。子节点排在父节点之前也不用递归。
  const shown = new Map<string, string>()
  const trail: string[] = []
  for (const id of parentOf.keys()) {
    if (shown.has(id)) continue
    let parent = id
    while (parentOf.has(parent) && !shown.has(parent)) {
      trail.push(parent)
      if (trail.length > parentOf.size) throw new RangeError('Parent cycle: ' + parent)
      parent = parentOf.get(parent)!
    }
    if (!layerOf.has(parent)) throw new TypeError('Unknown parent: ' + parent)
    let top = shown.get(parent) ?? parent
    while (trail.length) {
      const child = trail.pop()!
      if (top === parent && open.has(parent) && !capped.has(child)) top = child
      shown.set(child, top)
      parent = child
    }
  }
  const layers: ResolvedLayer[] = data.layers.map((l) => ({ ...l, nodes: [], edges: [] }))
  // 没有原型的对象：节点 id 叫 constructor、__proto__ 时也只是普通的键
  const folded: Record<string, string> = Object.create(null)
  const nodeOf = new Map<string, ResolvedNode>()
  for (const n of data.nodes) {
    const top = nested ? shown.get(n.id) ?? n.id : n.id
    if (top !== n.id) {
      folded[n.id] = top
      continue
    }
    const { layer, parent, ...rest } = n
    const node: ResolvedNode = rest
    if (parent !== undefined) node.parent = parent
    const hidden = more.get(n.id)
    if (hidden !== undefined) node.more = hidden
    layers[layer].nodes.push(node)
    if (nested) nodeOf.set(n.id, node)
  }
  if (nested) for (const n of data.nodes) {
    const top = folded[n.id]
    if (top === undefined) continue
    const host = nodeOf.get(top)!
    ;(host.folds ??= []).push(n.id)
  }

  const links: ResolvedLink[] = []
  /** 上卷后合在一起的：起点 + 类型 + 终点 → 那一条 */
  const rolled = new Map<string, ResolvedEdge | ResolvedLink>()
  for (const r of data.relations) {
    const s = nested ? shown.get(r.source) ?? r.source : r.source
    const t = nested ? shown.get(r.target) ?? r.target : r.target
    // 两端收进了同一个节点（同一张表的两个字段之间）：平时画不出来
    if (s === t) continue
    const ls = layerOf.get(s)
    const lt = layerOf.get(t)
    if (ls === undefined || lt === undefined) throw new TypeError('Unknown relation endpoint: ' + (ls === undefined ? s : t))
    const lifted = s !== r.source || t !== r.target
    const key = lifted ? `${s}|${r.type ?? ''}|${t}` : r.id
    if (lifted) {
      const hit = rolled.get(key)
      if (hit) {
        hit.weight = (hit.weight ?? 1) + r.weight
        hit.members!.push(r.id)
        if (r.primary && ls !== lt) (hit as ResolvedLink).primary = true
        continue
      }
    }
    const item: ResolvedEdge & ResolvedLink = { id: key, source: s, target: t, weight: r.weight }
    if (r.type !== undefined) item.type = r.type
    if (lifted) item.members = [r.id]
    else if (r.attrs) item.attrs = r.attrs
    if (ls === lt) {
      if (r.label ?? r.type) item.label = r.label ?? r.type
      layers[ls].edges!.push(item)
    } else {
      if (r.label !== undefined) item.label = r.label
      if (r.primary) item.primary = true
      links.push(item)
    }
    if (lifted) rolled.set(key, item)
  }

  const resolved: Resolved = { groups: data.groups, layers, links, folded }
  if (data.title !== undefined) resolved.title = data.title
  return resolved
}

/** Normalizes and projects with everything collapsed, in one step. */
export function resolve(data: StrataData, opts: ResolveOptions = {}): { resolved: Resolved; issues: DataIssue[] } {
  const n = normalize(data, opts)
  return { resolved: project(n.data), issues: n.issues }
}
