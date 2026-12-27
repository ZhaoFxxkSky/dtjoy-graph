import type { ImpactResult } from './impact.js'
import { validate } from './resolve.js'
import type { StrataData } from './types.js'

export interface ImpactGroup {
  /** Original group id within the requested grouping. */
  id: string
  /** Unique hits in result order, including hits in nested groups and contained nodes. */
  hits: string[]
  /** Hits assigned to this group, inheriting the closest containing node's assignment if needed. */
  direct: string[]
}

/**
 * Summarize the returned hits in group declaration order, including empty groups.
 * A node has at most one direct group. Its containing nodes' groups and all group
 * ancestors also cover it, as when collapsing a group in the viewer. Totals can overlap.
 * A truncated result summarizes only the hits present in that result.
 */
export function groupImpact(data: StrataData, result: ImpactResult, grouping: string): ImpactGroup[] {
  if (typeof grouping !== 'string') throw new TypeError('Impact grouping must be a string')
  if (typeof result?.root !== 'string' || !Array.isArray(result.hits) || typeof result.truncated !== 'boolean') {
    throw new TypeError('Invalid impact result: expected root, hits and truncated')
  }
  const error = validate(data).find(issue => issue.level === 'error')
  if (error) throw new TypeError(error.message)
  const dimension = data.groupings?.find(g => g.id === grouping)
  if (!dimension) throw new RangeError('Unknown impact grouping: ' + grouping)
  const nodes = new Map(data.nodes.map(node => [node.id, node]))
  if (!nodes.has(result.root)) throw new RangeError('Unknown impact root: ' + result.root)

  // 使用原始 id，避免把含斜杠的 id 拆错。重复组定义沿用 normalize 的首项。
  const groups = new Map<string, ImpactGroup>()
  const parents = new Map<string, string>()
  for (const { id, parent } of dimension.groups) {
    if (groups.has(id)) continue
    groups.set(id, { id, hits: [], direct: [] })
    if (parent !== undefined) parents.set(id, parent)
  }

  const seen = new Set<string>()
  for (const [i, hit] of result.hits.entries()) {
    if (typeof hit?.id !== 'string' || typeof hit.via !== 'string' || typeof hit.relation !== 'string' ||
        !Number.isSafeInteger(hit.distance) || hit.distance < 1 || hit.id === result.root) {
      throw new TypeError(`Invalid impact hit at hits[${i}]`)
    }
    if (seen.has(hit.id)) continue
    seen.add(hit.id)
    let node = nodes.get(hit.id)
    if (!node) throw new RangeError('Unknown impact hit: ' + hit.id)

    // 节点 parent 环已经由 validate 拒绝。每个命中只访问同一组一次，兼顾共享祖先和分组环。
    const covered = new Set<string>()
    while (node) {
      const key = node.groups && Object.hasOwn(node.groups, grouping) ? node.groups[grouping] : undefined
      let group = key === undefined ? undefined : groups.get(key)
      if (group && !covered.size) group.direct.push(hit.id)
      while (group && !covered.has(group.id)) {
        covered.add(group.id)
        group.hits.push(hit.id)
        const parent = parents.get(group.id)
        group = parent === undefined ? undefined : groups.get(parent)
      }
      node = node.parent === undefined ? undefined : nodes.get(node.parent)
    }
  }
  return [...groups.values()]
}
