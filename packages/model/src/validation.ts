import { validWorkspacePorts } from './workspace-ports.js'
import { DEFAULT_LOCALE, isLocalizedText, message, pickText, type Locale, type MessageKey } from './locale.js'
import type { DataIssue, LocalizedText, NodeSpec, NormalRelation, RelationSpec, StrataData } from './types.js'

export interface ValidateOptions {
  /** Language of issue messages (`DataIssue.message`); default `'en'`. Codes do not change. */
  locale?: Locale
}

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
export function textIn(value: unknown, locale: Locale | undefined): string | undefined {
  if (value === undefined || typeof value === 'string') return value
  return pickText(value as LocalizedText, locale) ?? undefined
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
export interface Accepted {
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

export function inspect(input: unknown, opts: ValidateOptions, accepted?: Accepted): DataIssue[] {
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
