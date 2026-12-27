import { isLocalizedText, readGraphWorkspace, validate, type StrataData, type WorkspacePosition } from 'dtjoy-graph/headless'

export const MAX_BYTES = 16 * 1024 * 1024

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function parse(text: string): unknown {
  if (typeof text !== 'string') throw new Error('请提供 JSON 文本。')
  if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('文件不能超过 16 MiB。')
  // Bound nesting before parsing, ignoring braces and escaped quotes inside strings.
  let quoted = false, depth = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted && ch === '\\') i++
    else if (ch === '"') quoted = !quoted
    else if (!quoted && (ch === '[' || ch === '{')) {
      if (++depth > 128) throw new Error('JSON 嵌套不能超过 128 层。')
    } else if (!quoted && (ch === ']' || ch === '}')) depth--
  }
  try {
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  } catch {
    throw new Error('无法解析 JSON，请检查文件格式。')
  }
}

export function readOverviewInput(text: string): { data: StrataData; positions: Map<string, WorkspacePosition> } {
  const input = parse(text)
  if (!record(input)) throw new Error('请选择 v2 图谱或 v1 工作区 JSON 文件。')
  const workspace = input.schema !== undefined
  if (workspace && input.schema !== 'dtjoy-graph/workspace-v1') throw new Error('工作区版本不受支持，请使用 v1 文件。')
  const data = workspace ? input.data : input
  if (!record(data) || data.version !== 2) throw new Error('图谱版本不受支持，请使用 version 为 2 的图谱。')
  const { layers, nodes, relations } = data
  if (!Array.isArray(layers) || !Array.isArray(nodes) || !Array.isArray(relations)) {
    throw new Error('图谱必须包含 layers、nodes 和 relations 数组。')
  }
  if (!nodes.length) throw new Error('图谱不能为空，请至少提供一个节点。')
  if (nodes.length > 10_000) throw new Error('图谱最多支持 10,000 个节点。')
  if (relations.length > 30_000) throw new Error('图谱最多支持 30,000 条关系。')
  for (const [i, layer] of layers.entries()) {
    if (!record(layer) || !isLocalizedText(layer.name)) throw new Error(`layers[${i}].name 应为字符串或多语言名称。`)
  }
  for (const [i, node] of nodes.entries()) {
    if (!record(node) || typeof node.id !== 'string' || !node.id.trim()) throw new Error(`本示例要求 nodes[${i}].id 为非空白字符串。`)
    if (!isLocalizedText(node.label)) throw new Error(`nodes[${i}].label 应为字符串或多语言名称。`)
  }
  // Apply the same graph, attribute and relation-id checks to both formats.
  const snapshot = workspace ? input : { schema: 'dtjoy-graph/workspace-v1', data, positions: [], nodeStyles: [] }
  try {
    const result = readGraphWorkspace(snapshot)
    return { data: result.data, positions: result.view.positions }
  } catch {
    const issue = validate(data, { locale: 'zh-CN' }).find(i => i.level === 'error' || i.code.startsWith('duplicate-') || i.code.startsWith('bad-'))
    if (issue) throw new Error(issue.message.slice(0, 240))
    throw new Error(workspace
      ? '工作区无效，请检查图谱属性、重复或未知的标识、坐标、样式和分组。'
      : '图谱属性无效，请检查标题、属性对象、数值和关系标记。')
  }
}
