import { validWorkspacePorts } from './workspace-ports.js'
// 输入 → 要画的图，分三步：
// validate 查（有问题的项不会悄悄消失，都记在 issues 里）；
// normalize 整理（补缺省、丢掉出错的项，别的什么都不丢）；
// project 按“展开了哪些节点”收起、上卷，按层装好。

import { DEFAULT_LOCALE, isLocalizedText, message, pickText, type Locale, type MessageKey } from './locale.js'
import { DARK } from './theme.js'
import type {
  DataIssue,
  LocalizedText,
  NodeSpec,
  NodeStyle,
  NormalNode,
  NormalRelation,
  Normalized,
  RelationSpec,
  Resolved,
  ResolvedEdge,
  ResolvedGroup,
  ResolvedLayer,
  ResolvedLink,
  ResolvedNode,
  StrataData,
} from './types.js'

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

export interface ValidateOptions {
  /** Language of issue messages (`DataIssue.message`); default `'en'`. Codes do not change. */
  locale?: Locale
}

const groupKey = (grouping: string, group: string) => `${grouping}/${group}`

/** Whether an issue makes the whole input unusable: an `error` without `id`. */
export function isFatal(issue: DataIssue): boolean {
  return issue.level === 'error' && issue.id === undefined
}

/** The id of a relation: its own, or generated as `source|type|target`. */
export function relationId(r: RelationSpec): string {
  return r.id ?? `${r.source}|${r.type ?? ''}|${r.target}`
}

/** 名字给了、但给得不对（没给不算：没给就用 id，和 0.3 一样不报） */
const badText = (value: unknown) => value !== undefined && !isLocalizedText(value)

/** 按语言挑出名字；没给或给得不对是 undefined（调用的地方用缺省的：id、关系的类型）。面板也用 pickText，挑法一样 */
function textIn(value: unknown, locale: Locale | undefined): string | undefined {
  if (value === undefined || typeof value === 'string') return value
  return pickText(value as LocalizedText, locale) ?? undefined
}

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

// 路径始终引用输入数组中的原始下标。维度名可以含有点、引号和方括号。
const nodePath = (i: number, field: string) => `nodes[${i}].${field}`
const membership = (dim: string) => `groups[${JSON.stringify(dim)}]`
const groupPath = (i: number, j: number) => `groupings[${i}].groups[${j}]`

// 外部 JSON 可能根本不是图。先检查后续会遍历或用作键的结构，标签错误仍由原有降级规则处理。
function invalidPath(value: unknown): string | null {
  const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  const optionalString = (v: unknown) => v === undefined || typeof v === 'string'
  if (!record(value)) return '$'
  if (value.version !== undefined && !['number', 'string'].includes(typeof value.version)) return 'version'
  for (const key of ['layers', 'nodes', 'relations', 'groupings']) {
    const rows = value[key]
    if (key === 'groupings' && rows === undefined) continue
    if (!Array.isArray(rows)) return key
    for (let i = 0; i < rows.length; i++) {
      const row: unknown = rows[i]
      if (!record(row)) return key + '[' + i + ']'
      const path = (field: string) => key + '[' + i + '].' + field
      if (key === 'relations') {
        if (!optionalString(row.id)) return path('id')
        if (typeof row.source !== 'string') return path('source')
        if (typeof row.target !== 'string') return path('target')
      } else if (typeof row.id !== 'string') return path('id')
      if (key === 'layers' && !optionalString(row.grouping)) return path('grouping')
      if ((key === 'relations' || key === 'nodes') && !optionalString(row.type)) return path('type')
      if (key === 'nodes') {
        if (typeof row.layer !== 'string') return path('layer')
        if (!optionalString(row.parent)) return path('parent')
        if (row.groups !== undefined) {
          const groups = row.groups
          if (!record(groups)) return path('groups')
          for (const dim in groups) if (Object.hasOwn(groups, dim) && typeof groups[dim] !== 'string') return path(membership(dim))
        }
      }
      if (key === 'groupings') {
        if (!Array.isArray(row.groups)) return path('groups')
        for (let j = 0; j < row.groups.length; j++) {
          const group: unknown = row.groups[j]
          if (!record(group)) return groupPath(i, j)
          if (typeof group.id !== 'string') return groupPath(i, j) + '.id'
          if (!optionalString(group.parent)) return groupPath(i, j) + '.parent'
          if (!optionalString(group.color)) return groupPath(i, j) + '.color'
        }
      }
    }
  }
  return null
}

/** Checks the data and lists the issues. An `error` with `id` makes that item unusable (it is dropped); an `error` without `id` (wrong contract version or malformed structure) makes the whole input unusable; a `warning` is usable but probably a mistake. Never throws. */
export function validate(input: unknown, opts: ValidateOptions = {}): DataIssue[] {
  return inspect(input, opts)
}

// 单次 normalize 内复用校验时的节点表。关系通过端点和去重检查即可写入结果。
interface Accepted {
  nodes: Map<string, NodeSpec>
  relations: NormalRelation[]
}

// 每个节点只有一个父级。记住首次经过它的起点，链尾遇到本次走过的节点才有环。
// 只标记环上的成员，指向环的子节点仍保留自己的 parent。
function parentCycles(nodes: Map<string, NodeSpec>): Set<string> {
  const origin = new Map<string, string>()
  const cycles = new Set<string>()
  for (const [id, node] of nodes) {
    if (node.parent === undefined || origin.has(id) || nodes.get(node.parent)?.parent === undefined) continue
    let cur: string | undefined = id
    while (cur !== undefined && !origin.has(cur)) {
      origin.set(cur, id)
      cur = nodes.get(cur)?.parent
    }
    if (cur === undefined || origin.get(cur) !== id) continue
    let member = cur
    do {
      cycles.add(member)
      member = nodes.get(member)!.parent!
    } while (member !== cur)
  }
  return cycles
}

function inspect(input: unknown, opts: ValidateOptions, accepted?: Accepted): DataIssue[] {
  const locale = opts.locale ?? DEFAULT_LOCALE
  const path = invalidPath(input)
  if (path !== null) return [{ level: 'error', code: 'invalid-shape', path, message: message(locale, 'issue.invalid-shape', { path }) }]
  const data = input as StrataData
  const issues: DataIssue[] = []
  // 消息键缺省就是 issue.<code>；同一个 code 有几种说法的（bad-weight、duplicate-relation）单独给键
  type Vars = Record<string, string | number>
  const text = (code: string, vars: Vars, key?: MessageKey) => message(locale, key ?? (`issue.${code}` as MessageKey), vars)
  const err = (code: string, vars: Vars, path: string, id?: string) => issues.push({ level: 'error', code, message: text(code, vars), id, path })
  const warn = (code: string, vars: Vars, path: string, id: string, key?: MessageKey) => issues.push({ level: 'warning', code, message: text(code, vars, key), id, path })
  if ((data as { version?: unknown }).version !== 2) {
    err('version', { got: String((data as { version?: unknown }).version) }, 'version')
    accepted = undefined
  }

  const groupings = new Map<string, Set<string>>()
  for (const [i, g] of (data.groupings ?? []).entries()) {
    if (groupings.has(g.id)) {
      warn('duplicate-grouping', { grouping: g.id }, `groupings[${i}].id`, g.id)
      continue
    }
    if (badText(g.name)) warn('bad-label', { item: g.id }, `groupings[${i}].name`, g.id)
    const ids = new Set<string>()
    for (const [j, x] of g.groups.entries()) {
      if (ids.has(x.id)) warn('duplicate-group', { grouping: g.id, group: x.id }, groupPath(i, j) + '.id', x.id)
      else if (badText(x.name)) warn('bad-label', { item: x.id }, groupPath(i, j) + '.name', x.id)
      ids.add(x.id)
    }
    groupings.set(g.id, ids)
  }

  const layers = new Set<string>()
  for (const [i, l] of data.layers.entries()) {
    if (layers.has(l.id)) {
      err('duplicate-layer', { layer: l.id }, `layers[${i}].id`, l.id)
      continue
    }
    if (l.grouping !== undefined && !groupings.has(l.grouping)) warn('unknown-grouping', { layer: l.id, grouping: l.grouping }, `layers[${i}].grouping`, l.id)
    if (badText(l.name)) warn('bad-label', { item: l.id }, `layers[${i}].name`, l.id)
    layers.add(l.id)
  }

  const nodes = accepted?.nodes ?? new Map<string, NodeSpec>()
  // 父级检查要等节点表完整后再做，保留被接受节点的原始下标。
  const nested: number[] = []
  // 还在用旧名 weight 的节点：最后合成一条提醒，不逐个报
  let oldWeightCount = 0, firstWeight = 0
  for (let i = 0; i < data.nodes.length; i++) {
    const n = data.nodes[i]
    if (nodes.has(n.id)) {
      err('duplicate-node', { node: n.id }, nodePath(i, 'id'), n.id)
      continue
    }
    if (!layers.has(n.layer)) {
      err('unknown-layer', { node: n.id, layer: n.layer }, nodePath(i, 'layer'), n.id)
      continue
    }
    if (n.ports !== undefined && !validWorkspacePorts(n.ports)) {
      err('bad-ports', { node: n.id }, nodePath(i, 'ports'), n.id)
      nodes.set(n.id, { ...n, ports: undefined })
    } else nodes.set(n.id, n)
    if (n.parent !== undefined) nested.push(i)
    if (badText(n.label)) warn('bad-label', { item: n.id }, nodePath(i, 'label'), n.id)
    if (n.groups) for (const dim in n.groups) {
      if (!Object.hasOwn(n.groups, dim)) continue
      const gid = n.groups[dim]
      if (!groupings.get(dim)?.has(gid)) warn('unknown-group', { node: n.id, grouping: dim, group: gid }, nodePath(i, membership(dim)), n.id)
    }
    if (typeof n.importance === 'number') {
      if (!(n.importance >= 0 && n.importance <= 1)) warn('bad-importance', { node: n.id }, nodePath(i, 'importance'), n.id)
    } else if (typeof n.weight === 'number' && !(n.weight >= 0 && n.weight <= 1)) warn('bad-weight', { node: n.id }, nodePath(i, 'weight'), n.id, 'issue.bad-node-weight')
    if (n.weight !== undefined) {
      if (!oldWeightCount) firstWeight = i
      oldWeightCount++
    }
  }
  if (oldWeightCount) {
    const id = data.nodes[firstWeight].id
    warn('deprecated-weight', { node: id, count: oldWeightCount }, nodePath(firstWeight, 'weight'), id)
  }
  if (nested.length) {
    const cycles = parentCycles(nodes)
    for (const i of nested) {
      const { id, layer } = data.nodes[i]
      const parent = data.nodes[i].parent!
      const p = nodes.get(parent)
      if (!p) err('unknown-parent', { node: id, parent }, nodePath(i, 'parent'), id)
      else if (p.layer !== layer) err('parent-layer', { node: id, parent }, nodePath(i, 'parent'), id)
      else if (cycles.has(id)) err('parent-cycle', { node: id }, nodePath(i, 'parent'), id)
    }
  }

  const rels = new Set<string>()
  for (let i = 0; i < data.relations.length; i++) {
    const r = data.relations[i]
    const id = relationId(r)
    const from = nodes.get(r.source), to = nodes.get(r.target)
    if (!from || !to) {
      const field = !from ? 'source' : 'target'
      err('dangling-relation', { relation: id, node: r[field] }, `relations[${i}].${field}`, id)
      continue
    }
    const badSource = r.sourcePort !== undefined && !from.ports?.outputs?.includes(r.sourcePort)
    if (badSource || (r.targetPort !== undefined && !to.ports?.inputs?.includes(r.targetPort))) {
      err('bad-port-reference', { relation: id }, `relations[${i}].${badSource ? 'sourcePort' : 'targetPort'}`, id)
      continue
    }
    // 一次插入就能区分新关系与重边，避免对每条关系先查再写。
    const before = rels.size
    rels.add(id)
    if (rels.size === before) {
      if (r.id !== undefined) err('duplicate-relation', { relation: id }, `relations[${i}].id`, id)
      else warn('duplicate-relation', { relation: id }, `relations[${i}]`, id, 'issue.duplicate-relation-implicit')
      continue
    }
    if (badText(r.label)) warn('bad-label', { item: id }, `relations[${i}].label`, id)
    if (r.source === r.target) warn('self-relation', { relation: id }, `relations[${i}].target`, id)
    let weight = r.weight
    if (weight !== undefined && !(Number.isFinite(weight) && weight > 0)) {
      warn('bad-weight', { relation: id }, `relations[${i}].weight`, id, 'issue.bad-relation-weight')
      weight = undefined
    }
    if (accepted) {
      const rel: NormalRelation = { id, source: r.source, target: r.target, weight: weight ?? 1 }
      if (r.type !== undefined) rel.type = r.type
      const label = textIn(r.label, opts.locale)
      if (label !== undefined) rel.label = label
      if (r.primary) rel.primary = true
      if (r.attrs) rel.attrs = r.attrs
      if (r.sourcePort !== undefined) rel.sourcePort = r.sourcePort
      if (r.targetPort !== undefined) rel.targetPort = r.targetPort
      accepted.relations.push(rel)
    }
  }
  return issues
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
