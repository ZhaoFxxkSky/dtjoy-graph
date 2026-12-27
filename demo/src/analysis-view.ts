import {
  impactPath, pickText, relationId, type AnalysisImpactQuery, type GraphAnalysisIndex, type GraphCycle,
  type GraphPath, type ImpactResult, type ShortestPathQuery, type StrataData,
} from 'dtjoy-graph/headless'
import { exportGraph } from './explorer-data'

export type Analysis =
  | { mode: 'path'; query: ShortestPathQuery; result: GraphPath | null }
  | { mode: 'impact'; query: AnalysisImpactQuery; result: ImpactResult }
  | { mode: 'cycles'; query: { types?: string[] }; result: GraphCycle[] }

export interface Settings {
  mode: Analysis['mode']
  root: string
  target: string
  type: string
  pathDirection: 'outgoing' | 'incoming' | 'both'
  impactDirection: 'incoming' | 'outgoing'
  depth: number
}

export function analyze(index: GraphAnalysisIndex, settings: Settings): Analysis {
  const { mode, root, target, type, pathDirection, impactDirection, depth } = settings
  const types = type ? [type] : undefined
  if (mode === 'path') {
    const query = { source: root, target, direction: pathDirection, types }
    return { mode, query, result: index.shortestPath(query) }
  }
  if (mode === 'impact') {
    const query = { root, direction: impactDirection, types, maxHops: depth || undefined }
    return { mode, query, result: index.impact(query) }
  }
  return { mode, query: { types }, result: index.cycles({ types }) }
}

// 只在点击某条证据时还原这一条路径。深链不为每个命中保存一份完整路径。
export function proof(a: Analysis, selected?: string): GraphPath | undefined {
  if (a.mode === 'path') return a.result ?? undefined
  if (a.mode === 'cycles') return (a.result.find(group => group.members[0] === selected) ?? a.result[0])?.witness
  const hits = new Map(a.result.hits.map(hit => [hit.id, hit]))
  const hit = (selected !== undefined && hits.get(selected)) || a.result.hits[0]
  if (!hit) return
  const nodes = impactPath(a.result, hit.id)
  return { nodes, relations: nodes.slice(1).map(id => hits.get(id)!.relation) }
}

function subset(data: StrataData, ids: Set<string>, edges: Set<string>): StrataData {
  const layers = new Set<string>()
  const nodes = data.nodes.filter(n => ids.has(n.id)).map(node => {
    layers.add(node.layer)
    if (node.parent === undefined || ids.has(node.parent)) return node
    const copy = { ...node }
    delete copy.parent
    return copy
  })
  return {
    version: 2,
    layers: data.layers.filter(layer => layers.has(layer.id)), nodes,
    relations: data.relations.filter(r => edges.has(relationId(r))), groupings: data.groupings,
  }
}

/** Evidence includes only the chosen edges, preserving the source direction even for incoming traversal. */
export function evidenceGraph(data: StrataData, a: Analysis, cycle?: GraphCycle): StrataData {
  if (a.mode === 'path') return subset(data,
    new Set(a.result?.nodes ?? [a.query.source, a.query.target]), new Set(a.result?.relations))
  if (a.mode === 'impact') return subset(data, new Set([a.query.root, ...a.result.hits.map(h => h.id)]),
    new Set(a.result.hits.map(h => h.relation)))
  const components = new Map<string, number>()
  for (const [i, group] of (cycle ? [cycle] : a.result).entries()) {
    for (const member of group.members) components.set(member, i)
  }
  const edges = new Set<string>()
  for (const edge of data.relations) {
    if (a.query.types && (edge.type === undefined || !a.query.types.includes(edge.type))) continue
    if (components.has(edge.source) && components.get(edge.source) === components.get(edge.target)) edges.add(relationId(edge))
  }
  return subset(data, new Set(components.keys()), edges)
}

export function drawing(data: StrataData, a: Analysis, route?: GraphPath) {
  const small = (g: StrataData) => g.nodes.length <= 60 && g.relations.length <= 800
  if (a.mode === 'path' && small(data)) {
    const filter = a.query.types
    return { graph: filter ? { ...data, relations: data.relations.filter(r => r.type !== undefined && filter.includes(r.type)) } : data, scope: 'context' as const }
  }
  const cycle = a.mode === 'cycles' ? a.result.find(c => c.witness === route) : undefined
  const graph = evidenceGraph(data, a, cycle)
  if (small(graph) || !route) return { graph, scope: 'result' as const }
  return { graph: subset(data, new Set(route.nodes), new Set(route.relations)), scope: 'route' as const }
}

export function analysisReport(data: StrataData, a: Analysis, locale: 'zh-CN' | 'en') {
  const graph = exportGraph(evidenceGraph(data, a), locale)
  // 显式输出生成的关系 ID，让报告中的每一步都能回查到一条原始方向的边。
  for (const edge of graph.relations) edge.id = relationId(edge)
  return { schema: 'dtjoy-graph/analysis-v1', ...a, graph }
}

const escapeHTML = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;')

/** Self-contained report. All user-supplied values go into escaped text, never markup or attributes. */
export function printable(report: ReturnType<typeof analysisReport>, zh: boolean) {
  const { graph, mode } = report
  const locale = zh ? 'zh-CN' : 'en'
  const title = { path: zh ? '最短路径' : 'Shortest path', impact: zh ? '影响分析' : 'Impact analysis', cycles: zh ? '环路检测' : 'Directed cycles' }[mode]
  const names = new Map(graph.nodes.map(n => [n.id, pickText(n.label, locale) ?? n.id]))
  const label = (id: string) => names.get(id) === id ? id : names.get(id) + ' (' + id + ')'
  const row = (cells: string[], tag = 'td') => '<tr>' + cells.map(s => '<' + tag + '>' + escapeHTML(s) + '</' + tag + '>').join('') + '</tr>'
  const table = (header: string[], rows: string[][]) => '<table><thead>' + row(header, 'th') + '</thead><tbody>' + rows.map(r => row(r)).join('') + '</tbody></table>'
  const list = (p: GraphPath) => p.nodes.map(label).join(' → ')
  const parts = [`<!doctype html><html lang="${locale}"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${title} · dtjoy-graph</title>
    <style>body{margin:auto;padding:32px 4%;max-width:1100px;font:15px/1.6 system-ui;color:#173448;overflow-wrap:anywhere}
    small,h2{color:#07665c}table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:14px}th,td{padding:9px;border-bottom:1px solid #dce4ec;text-align:left;vertical-align:top}
    th{background:#edf6f5}tr{break-inside:avoid}h2{margin-top:28px;font-size:17px}</style>
    <body><small>dtjoy-graph · 0.17</small><h1>${title}</h1>`]
  const p = (s: string) => parts.push('<p>' + escapeHTML(s) + '</p>')
  const type = report.query.types?.join(', ') ?? (zh ? '所有关系' : 'All relations')
  const direction = 'direction' in report.query ? report.query.direction : null
  p([type, direction && ({ incoming: zh ? '逆箭头' : 'Incoming', outgoing: zh ? '顺箭头' : 'Outgoing', both: zh ? '双向' : 'Both' })[direction]].filter(Boolean).join(' · '))
  if (report.mode === 'path') {
    p(report.result ? list(report.result) + ' · ' + report.result.relations.length + (zh ? ' 跳' : ' hops') :
      label(report.query.source) + ' → ' + label(report.query.target) + (zh ? ' · 不可达' : ' · Unreachable'))
    if (report.result) p(report.result.relations.join(' → '))
  } else if (report.mode === 'impact') {
    p(label(report.query.root) + ' · ' + report.result.hits.length + (zh ? ' 个可达节点' : ' reachable nodes') +
      ' · ' + (report.query.maxHops ? report.query.maxHops + (zh ? ' 跳以内' : ' hops') : zh ? '不限跳数' : 'All hops'))
    if (report.result.truncated) p(zh ? '限定范围之外仍有可达节点。' : 'There are reachable nodes beyond the limit.')
    parts.push(table(zh ? ['节点', '跳数', '前驱节点', '关系 ID'] : ['Node', 'Hops', 'Predecessor', 'Relation ID'],
      report.result.hits.map(hit => [label(hit.id), String(hit.distance), label(hit.via), hit.relation])))
  } else {
    p(report.result.length + (zh ? ' 个循环依赖组，每组展示一条闭环。' : ' cyclic components, one witness per component.'))
    parts.push(table(zh ? ['组内节点', '闭环示例', '关系 ID'] : ['Members', 'Cycle witness', 'Relation IDs'],
      report.result.map(c => [c.members.map(label).join(', '), list(c.witness), c.witness.relations.join(' → ')])))
  }
  parts.push('<h2>' + (zh ? '原始方向的关系证据' : 'Evidence in original edge direction') + '</h2>')
  parts.push(table(zh ? ['关系 ID', '起点', '终点', '类型'] : ['Relation ID', 'Source', 'Target', 'Type'],
    graph.relations.map(r => [relationId(r), label(r.source), label(r.target), r.type ?? '—'])))
  return parts.join('') + '</body></html>'
}
