import {
  compareImpact, groupImpact, traceImpact, type ImpactQuery, type Strata, type StrataData,
} from 'dtjoy-graph'

export const RULE: ImpactQuery = { root: 'payments', direction: 'incoming', types: ['depends', 'reads', 'maps-to'] }
export type Preview = { version: 0 | 1; id: string; changesOnly?: boolean }

export function analyzePayments(graphs: readonly [StrataData, StrataData]) {
  const results = [traceImpact(graphs[0], RULE), traceImpact(graphs[1], RULE)] as const
  const diff = compareImpact(results[0], results[1])
  const modified = new Set([...diff.added, ...diff.removed, ...diff.changed])
  const views = results.map((result, version) => {
    const all = result.hits.map(hit => hit.id)
    const changes = all.filter(id => modified.has(id))
    const groups = groupImpact(graphs[version], result, 'domain')
    return { all, changes, groups }
  })
  return { results, views, diff }
}

// The dependency fixture has one grouping. Only open ancestors and layers that carry a path step.
export function revealPaymentPath(strata: Strata, graph: StrataData, ids: string[]) {
  const dim = graph.groupings!.find(grouping => grouping.id === 'domain')!
  const parent = new Map(dim.groups.map(group => [group.id, group.parent]))
  const open = new Set<string>()
  const layers = new Set<string>()
  for (const node of graph.nodes) {
    if (!ids.includes(node.id)) continue
    layers.add(node.layer)
    let group = node.groups?.domain
    while (group && !open.has(group)) {
      open.add(group)
      open.add(`domain/${group}`)
      group = parent.get(group)
    }
  }
  const before = strata.collapsedGroups
  const hidden = strata.layers.filter(layer => !layer.visible).map(layer => layer.id)
  if (before.some(group => open.has(group)) || hidden.some(layer => layers.has(layer))) {
    strata.setView({
      collapsedGroups: before.filter(group => !open.has(group)),
      hidden: hidden.filter(layer => !layers.has(layer)),
    })
  }
}
