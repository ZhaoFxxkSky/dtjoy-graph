import { pickText, relationId, type Attrs, type LocalizedText, type NeighborhoodIndex, type RelationSpec, type StrataData } from 'dtjoy-graph/headless'
import { MAX_GRAPH_BYTES, parseGraph } from './import-graph'

export function readAttrs(text: string, zh: boolean): Attrs | undefined {
  if (!text.trim()) return
  try {
    const value = JSON.parse(text, (_, item) => {
      if (typeof item === 'number' && !Number.isFinite(item)) throw new TypeError()
      return item
    })
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* Give one actionable error in the active language. */ }
  throw new TypeError(zh ? '属性需要有效的 JSON 对象，数值必须有限。' : 'Use a valid JSON object with finite numbers for attributes.')
}

export function changeLabel(label: LocalizedText | undefined, text: string, zh: boolean) {
  const locale = zh ? 'zh-CN' : 'en'
  if ((pickText(label, locale) ?? '') === text) return label
  if (!label || typeof label === 'string') return text || undefined
  // An empty translation suppresses fallback to another language when an edge label is cleared.
  return { ...label, [locale]: text }
}

// A full v2 download must fit the same importer. Never silently drop attributes or edges.
export function fullJSON(data: StrataData, zh: boolean) {
  let text: string
  try { text = JSON.stringify(data) } catch {
    throw new Error(zh ? '数据嵌套过深，无法保存。' : 'The data is nested too deeply to save.')
  }
  if (new TextEncoder().encode(text).length > MAX_GRAPH_BYTES)
    throw new Error(zh ? '转换后的完整图谱超过 2 MiB，请减少数据后保存。' : 'Full graph exceeds 2 MiB. Reduce the data before saving.')
  return text
}

export function checkEdit(data: StrataData, zh: boolean) {
  parseGraph(fullJSON(data, zh), zh ? 'zh-CN' : 'en')
}

// For dense graphs, pin the selected edge and both endpoints even outside the first page.
export function editView(data: StrataData, index: NeighborhoodIndex, root: string, edge?: RelationSpec): StrataData {
  if (data.nodes.length <= 18 && data.relations.length <= 50) return data
  const ids = new Set(edge ? [edge.source, edge.target] : [root])
  if (data.nodes.length > 18) {
    for (const { id } of index.query({ root: edge?.source ?? root, direction: 'both', maxHops: 3, maxNodes: 18 }).nodes) {
      if (ids.size < 18) ids.add(id)
    }
  } else for (const n of data.nodes) ids.add(n.id)
  const nodes = data.nodes.filter(n => ids.has(n.id)).map(n => n.parent !== undefined && !ids.has(n.parent) ? { ...n, parent: undefined } : n)
  const layers = new Set(nodes.map(n => n.layer))
  const relations = data.relations.filter(r => ids.has(r.source) && ids.has(r.target)).slice(0, 50)
  if (edge && !relations.some(r => relationId(r) === relationId(edge))) relations[49] = edge
  return { ...data, nodes, layers: data.layers.filter(l => layers.has(l.id)), relations }
}
