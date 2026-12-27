import type { ImpactHit, ImpactResult } from './impact.js'

/** Changes in reachability and in the selected evidence path for each reachable node. */
export interface ImpactDiff {
  /** Newly reachable ids, in the order of the later result. */
  added: string[]
  /** No longer reachable ids, in the order of the earlier result. */
  removed: string[]
  /** Still reachable through a different path, in the order of the later result. */
  changed: string[]
  /** Still reachable through the same nodes and relations, in the order of the later result. */
  unchanged: string[]
}

const isId = (id: unknown) => typeof id === 'string' && id.length > 0

function indexHits(result: ImpactResult): Map<string, ImpactHit> {
  if (!result || !isId(result.root) || !Array.isArray(result.hits) || typeof result.truncated !== 'boolean')
    throw new TypeError('Invalid impact result')
  if (result.truncated) throw new RangeError('Cannot compare truncated impact results')
  const hits = new Map<string, ImpactHit>()
  const relations = new Set<string>()
  for (const hit of result.hits) {
    if (!hit || !isId(hit.id) || !isId(hit.via) || !isId(hit.relation) || !Number.isSafeInteger(hit.distance) || hit.distance < 1)
      throw new TypeError('Invalid impact evidence')
    if (hit.id === result.root || hits.has(hit.id) || relations.has(hit.relation))
      throw new TypeError('Duplicate impact node or relation id')
    hits.set(hit.id, hit)
    relations.add(hit.relation)
  }
  // 每一步都必须使正整数距离严格减一，且只有根距离为零。这同时排除了断链和循环。
  for (const hit of hits.values()) {
    const distance = hit.via === result.root ? 0 : hits.get(hit.via)?.distance
    if (distance !== hit.distance - 1) throw new TypeError('Invalid impact predecessor, distance or cycle')
  }
  return hits
}

/**
 * Compares complete results from the same root and traversal rules in linear time and space.
 * The caller supplies results from equivalent queries. Results alone do not encode the rules.
 * A change to any predecessor or relation affects every hit that relies on it. Throws for
 * different roots, truncated results, duplicate ids or malformed predecessor chains.
 */
export function compareImpact(before: ImpactResult, after: ImpactResult): ImpactDiff {
  if (isId(before?.root) && isId(after?.root) && before.root !== after.root)
    throw new RangeError('Cannot compare impact results with different roots')
  const previous = indexHits(before)
  const current = indexHits(after)

  const diff: ImpactDiff = { added: [], removed: [], changed: [], unchanged: [] }
  for (const id of previous.keys()) if (!current.has(id)) diff.removed.push(id)

  // 即使子节点先出现，也只沿同一段前驱链走一次。迭代回填，深链不占用调用栈。
  const samePath = new Map<string, boolean>([[after.root, true]])
  const pending: string[] = []
  for (const id of current.keys()) {
    let cursor = id
    while (!samePath.has(cursor)) {
      const old = previous.get(cursor)
      const hit = current.get(cursor)!
      if (!old || old.distance !== hit.distance || old.via !== hit.via || old.relation !== hit.relation) {
        samePath.set(cursor, false)
        break
      }
      pending.push(cursor)
      cursor = hit.via
    }
    const same = samePath.get(cursor)!
    for (const node of pending) samePath.set(node, same)
    pending.length = 0
    if (!previous.has(id)) diff.added.push(id)
    else if (same) diff.unchanged.push(id)
    else diff.changed.push(id)
  }
  return diff
}
