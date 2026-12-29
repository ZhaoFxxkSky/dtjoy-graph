import { isLocalizedText, pickText } from '@dtjoy-graph/model'
import type { LocalizedText, Resolved, StrataData } from '../types.js'
import type { Core } from './core.js'

// 多语言名称在找不到语言时退回首项，因此也要保留词条顺序。
function sameLabel(a: LocalizedText, b: LocalizedText) {
  if (a === b) return true
  if (!a || typeof a !== 'object' || typeof b === 'string') return false
  const keys = Object.keys(a)
  const next = Object.keys(b)
  return keys.length === next.length && keys.every((key, i) => key === next[i] && a[key] === b[key])
}

// 只复制改动行和它们所在的数组。布局提供方或插件可能仍然持有上一次的投影。
function relabel<T extends { id: string; label: string }>(rows: T[], labels: ReadonlyMap<string, string>): T[] {
  let out = rows
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const label = labels.get(row.id)
    if (label === undefined || label === row.label) continue
    if (out === rows) out = rows.slice()
    out[i] = { ...row, label }
  }
  return out
}

function projectLabels(data: Resolved, labels: ReadonlyMap<string, string>): Resolved {
  const layers = data.layers.map(layer => {
    const nodes = relabel(layer.nodes, labels)
    return nodes === layer.nodes ? layer : { ...layer, nodes }
  })
  return { ...data, layers }
}

// 验证整批后再一次性提交。既要更新全部收起时的缓存，也要更新已展开或已聚合的当前投影。
export function patchNodeLabels(c: Core, input: StrataData, patch: Readonly<Record<string, LocalizedText>>) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new TypeError('Expected a node id to label record')
  const requested = new Map(Object.entries(patch))
  if (!requested.size) return null
  const accepted = new Set<string>()
  const labels = new Map<string, string>()
  const expansion = c.expansion
  const normal = expansion.normal!
  const collapsed = expansion.collapsed!
  const model = c.model!
  let nodes = input.nodes
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (!requested.has(node.id)) continue
    if (accepted.has(node.id)) throw new RangeError('Ambiguous node id: ' + node.id)
    accepted.add(node.id)
    const label = requested.get(node.id)
    if (!isLocalizedText(label)) throw new TypeError('Invalid label for node: ' + node.id)
    if (sameLabel(node.label, label)) continue
    if (nodes === input.nodes) nodes = nodes.slice()
    nodes[i] = { ...node, label: typeof label === 'string' ? label : { ...label } }
    labels.set(node.id, pickText(label, c.locale) ?? node.id)
  }
  // normalize 会丢弃图层无效的行，不能仅根据原始数组认定它们可更新。
  if (normal.nodes.length !== input.nodes.length) {
    accepted.clear()
    for (const node of normal.nodes) if (requested.has(node.id)) accepted.add(node.id)
  }
  for (const id of requested.keys()) if (!accepted.has(id)) throw new RangeError('Unknown node id: ' + id)
  if (!labels.size) return null

  const next = projectLabels(collapsed, labels)
  const visible = model.data === collapsed ? next : projectLabels(model.data, labels)
  const specs = model.specs.slice()
  for (let i = 0; i < visible.layers.length; i++) {
    const layer = visible.layers[i]
    if (layer === model.data.layers[i]) continue
    for (const node of layer.nodes) {
      if (!labels.has(node.id)) continue
      const index = model.index.get(node.id)
      if (index !== undefined) specs[index] = node
    }
  }
  expansion.normal = { ...normal, nodes: relabel(normal.nodes, labels) }
  expansion.collapsed = next
  model.data = visible
  model.specs = specs
  return { data: { ...input, nodes }, labels }
}
