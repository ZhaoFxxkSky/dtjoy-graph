// 分组收起：把父组及其后代临时投影成聚合节点。每个层各有一个聚合节点，避免跨层 id 冲突。
import type { Resolved, ResolvedEdge, ResolvedGroup, ResolvedLink, ResolvedNode } from '../types.js'

/** 聚合节点的内部 id。层 id 必须在里面：同一个业务分组可以出现在好几层。 */
export const groupNodeId = (layerId: string, groupId: string) => `__group:${layerId}:${groupId}`

/** 双击聚合节点时找回它代表的分组；普通节点返回 null。 */
export function collapsedGroupOf(data: Resolved, nodeId: string): string | null {
  for (const layer of data.layers) {
    for (const group of data.groups) if (nodeId === groupNodeId(layer.id, group.id)) return group.id
  }
  return null
}

/** 完整 id 原样接受；兼容图例常用的短 id（在同一数据里按第一个匹配项解析）。 */
export function resolveGroupId(data: Resolved, raw: string): string | null {
  if (data.groups.some((g) => g.id === raw)) return raw
  return data.groups.find((g) => g.id.endsWith(`/${raw}`))?.id ?? null
}

function resolveIds(data: Resolved, collapsed: ReadonlySet<string>): Set<string> {
  const out = new Set<string>()
  for (const raw of collapsed) {
    const id = resolveGroupId(data, raw)
    if (id) out.add(id)
  }
  return out
}

/** 外层已收起时，内层的收起状态不再额外生成节点；展开外层后内层状态仍保留。 */
function outermost(ids: ReadonlySet<string>, groups: ReadonlyMap<string, ResolvedGroup>): Set<string> {
  const out = new Set<string>()
  for (const id of ids) {
    const seen = new Set<string>([id])
    let parent = groups.get(id)?.parent
    let covered = false
    while (parent && !seen.has(parent)) {
      if (ids.has(parent)) {
        covered = true
        break
      }
      seen.add(parent)
      parent = groups.get(parent)?.parent
    }
    if (!covered) out.add(id)
  }
  return out
}

type Relation = ResolvedEdge | ResolvedLink

/** 只合并端点真的被聚合的关系；没受影响的平行关系保留自己的 id 和语义。 */
function aggregate<T extends Relation>(relations: readonly T[], endpoint: (id: string) => string): T[] {
  const out: T[] = []
  const merged = new Map<string, T>()
  for (const relation of relations) {
    const source = endpoint(relation.source)
    const target = endpoint(relation.target)
    if (source === target) continue
    if (source === relation.source && target === relation.target) {
      out.push(relation)
      continue
    }
    const key = `${source}|${relation.type ?? ''}|${target}`
    const previous = merged.get(key)
    if (previous) {
      previous.weight = (previous.weight ?? 1) + (relation.weight ?? 1)
      previous.members = [...(previous.members ?? [previous.id]), ...(relation.members ?? [relation.id])]
      if ('primary' in relation && relation.primary) (previous as ResolvedLink).primary = true
      continue
    }
    const item = {
      ...relation,
      id: key,
      source,
      target,
      weight: relation.weight ?? 1,
      members: [...(relation.members ?? [relation.id])],
    }
    // 属性属于各条原始关系；聚合后不能猜测该保留哪一份，和节点上卷采用同一规则。
    delete item.attrs
    merged.set(key, item)
    out.push(item)
  }
  return out
}

/** 返回带聚合节点的 Resolved。重复调用不会重复累加权重；原始 Resolved 和关系对象不被修改。 */
export function collapseGroups(data: Resolved, collapsed: ReadonlySet<string>): Resolved {
  if (collapsed.size === 0) return data
  const definitions = new Map(data.groups.map((g) => [g.id, g]))
  const roots = outermost(resolveIds(data, collapsed), definitions)
  if (roots.size === 0) return data

  const nodeById = new Map<string, ResolvedNode>()
  const layerOf = new Map<string, number>()
  data.layers.forEach((layer, li) => {
    for (const node of layer.nodes) {
      nodeById.set(node.id, node)
      if (!layerOf.has(node.id)) layerOf.set(node.id, li)
    }
  })

  /** 节点自己、所属组的祖先、包含它的节点祖先，任何一个被收起都归到最近的那个聚合节点。 */
  const rootOf = (id: string): string | undefined => {
    let node = nodeById.get(id)
    const seen = new Set<string>()
    while (node && !seen.has(node.id)) {
      seen.add(node.id)
      const memberships = [node.group, ...Object.values(node.groups ?? {})].filter((id): id is string => id !== undefined)
      for (const membership of memberships) {
        let group: string | undefined = membership
        const groupsSeen = new Set<string>()
        while (group && !groupsSeen.has(group)) {
          if (roots.has(group)) return group
          groupsSeen.add(group)
          group = definitions.get(group)?.parent
        }
      }
      node = node.parent === undefined ? undefined : nodeById.get(node.parent)
    }
    return undefined
  }

  const aggregateIds = new Set<string>()
  for (const layer of data.layers) for (const root of roots) aggregateIds.add(groupNodeId(layer.id, root))
  const hasRemaining = data.layers.some((layer) => layer.nodes.some((n) => !aggregateIds.has(n.id) && rootOf(n.id) !== undefined))
  const allPresent = [...roots].every((root) => data.layers.some((layer) => layer.nodes.some((n) => n.id === groupNodeId(layer.id, root))))
  if (!hasRemaining && allPresent) return data

  const endpoint = (id: string): string => {
    const root = rootOf(id)
    if (!root) return id
    const layer = data.layers[layerOf.get(id) ?? -1]
    return layer ? groupNodeId(layer.id, root) : id
  }

  const folded: Record<string, string> = Object.create(null) as Record<string, string>
  for (const [child, host] of Object.entries(data.folded ?? {})) {
    const next = endpoint(host)
    if (next !== child) folded[child] = next
  }

  const layers = data.layers.map((layer) => {
    const members = new Map<string, ResolvedNode[]>()
    const nodes: ResolvedNode[] = []
    for (const node of layer.nodes) {
      const root = rootOf(node.id)
      if (!root || aggregateIds.has(node.id)) {
        nodes.push(node)
        continue
      }
      folded[node.id] = groupNodeId(layer.id, root)
      const list = members.get(root)
      if (list) list.push(node)
      else members.set(root, [node])
    }
    for (const [root, list] of members) {
      const group = definitions.get(root)!
      const id = groupNodeId(layer.id, root)
      if (nodes.some((n) => n.id === id)) continue
      const folds = new Set<string>()
      let importance: number | undefined
      for (const node of list) {
        folds.add(node.id)
        for (const child of node.folds ?? []) folds.add(child)
        const value = node.importance ?? node.weight
        if (value !== undefined) importance = Math.max(importance ?? 0, value)
      }
      const groups = group.grouping ? { [group.grouping]: root } : undefined
      nodes.push({
        id,
        label: group.name,
        type: 'group',
        group: root,
        ...(groups ? { groups } : {}),
        ...(importance !== undefined ? { importance, weight: importance } : {}),
        folds: [...folds],
      })
    }
    return { ...layer, nodes, edges: aggregate(layer.edges ?? [], endpoint) }
  })

  // 已经被节点展开收起的后代，也要跟着宿主进入分组聚合节点。
  for (const layer of layers) {
    for (const node of layer.nodes) {
      if (!aggregateIds.has(node.id)) continue
      for (const child of node.folds ?? []) {
        if (folded[child] !== undefined) folded[child] = node.id
      }
    }
  }
  return { ...data, layers, links: aggregate(data.links, endpoint), folded }
}
