import { isLocalizedText, validate, type StrataData } from 'dtjoy-graph/headless'
import { syntaxOffset } from './json-location.ts'

export const graphByteLimit = 256 * 1024

export interface GraphDiagnostic {
  level: 'error' | 'warning'
  message: string
  path?: string
  offset?: number
}

export type GraphInspection =
  | { ok: false; issues: GraphDiagnostic[] }
  | { ok: true; issues: GraphDiagnostic[]; data: StrataData }

function failure(message: string, path?: string, offset?: number): GraphInspection {
  return { ok: false, issues: [{ level: 'error', message, path, offset }] }
}

function syntaxFailure(text: string, error: unknown): GraphInspection {
  const detail = error instanceof Error ? error.message : ''
  const position = /position (\d+)/i.exec(detail)
  const coords = /line (\d+) column (\d+)/i.exec(detail)
  let offset: number | undefined
  if (position) offset = Number(position[1]) + Number(text.startsWith('\uFEFF'))
  else if (coords) {
    const lines = text.split('\n')
    offset = lines.slice(0, +coords[1] - 1).reduce((n, line) => n + line.length + 1, 0) + +coords[2] - 1
    if (+coords[1] === 1 && text.startsWith('\uFEFF')) offset++
  } else offset = syntaxOffset(text)
  const where = offset === undefined ? '' : '，请检查第 ' + text.slice(0, offset).split('\n').length + ' 行'
  return failure('JSON 格式不正确' + where + '，请检查双引号、逗号和括号。', undefined, offset)
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// JSON.parse accepts 1e999. Reject values that would be silently changed on export.
function unsafeValue(value: unknown, depth = 0, path = ''): GraphInspection | undefined {
  if (typeof value === 'number' && !Number.isFinite(value)) return failure('JSON 中的数值必须有限，请检查指数或数值大小。', path)
  if (!value || typeof value !== 'object') return
  if (depth >= 64) return failure('JSON 嵌套不能超过 64 层，请简化自定义属性。', path)
  for (const [key, child] of Object.entries(value)) {
    const step = Array.isArray(value) ? '[' + key + ']'
      : /^[a-zA-Z_$][\w$]*$/.test(key) ? (path ? '.' : '') + key : '[' + JSON.stringify(key) + ']'
    const problem = unsafeValue(child, depth + 1, path + step)
    if (problem) return problem
  }
}

/** Inspect a private draft. Neither the active graph nor its undo stack is touched. */
export function inspectGraph(text: string): GraphInspection {
  if (typeof text !== 'string' || !text.trim()) return failure('请先粘贴 v2 图数据的 JSON 文本。')
  if (text.length > graphByteLimit || new TextEncoder().encode(text).length > graphByteLimit) {
    return failure('JSON 文本不能超过 256 KiB，请截取较小的局部图。')
  }
  let input: unknown
  try {
    input = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    return syntaxFailure(text, error)
  }
  if (!object(input)) return failure('图数据应为 JSON 对象，包含 version、layers、nodes 和 relations。', '$')
  if (input.version !== 2) return failure('图数据的 version 必须是数字 2。', 'version')
  if (!Array.isArray(input.nodes) || !input.nodes.length) return failure('nodes 应为数组，且至少需要一个节点。', 'nodes')
  if (input.nodes.length > 60) return failure('局部画布最多支持 60 个节点，请减少 nodes。', 'nodes')
  if (!Array.isArray(input.relations)) return failure('relations 应为数组，没有关系时请填写 []。', 'relations')
  if (input.relations.length > 200) return failure('局部画布最多支持 200 条关系，请减少 relations。', 'relations')
  if (!Array.isArray(input.layers) || !input.layers.length) return failure('layers 应为数组，且至少需要一个图层。', 'layers')
  const unsafe = unsafeValue(input)
  if (unsafe) return unsafe

  const errors: GraphDiagnostic[] = []
  const warnings: GraphDiagnostic[] = []
  const error = (path: string, message: string) => errors.push({ level: 'error', path, message })
  for (const issue of validate(input, { locale: 'zh-CN' })) {
    if (issue.code === 'invalid-shape') return failure(issue.message, issue.path)
    if (issue.level === 'error' || issue.code.startsWith('duplicate-')) {
      // Even implicit duplicates cannot be used as unique SVG keys.
      errors.push({ level: 'error', path: issue.path, message: issue.message })
    } else if (!issue.code.startsWith('bad-')) {
      warnings.push({ level: 'warning', path: issue.path, message: issue.code === 'self-relation'
        ? '关系 ' + issue.id + ' 两端是同一个节点，请确认是否需要自环。'
        : issue.message })
    }
  }

  // A structurally valid v2 graph can now be checked against the stricter editor rules.
  const data = input as unknown as StrataData
  const checkId = (value: string, path: string) => {
    if (!value.trim()) error(path, '需要非空 ID。')
  }
  const display = (value: unknown, fallback: string, path: string) => {
    if (value === undefined || (typeof value === 'string' && !value.trim())) return fallback
    if (isLocalizedText(value)) return value
    error(path, '应为字符串或按语言提供名称的对象。')
    return fallback
  }
  const checkAttrs = (attrs: unknown, path: string) => {
    if (attrs !== undefined && !object(attrs)) error(path + '.attrs', '应为 JSON 对象。')
  }
  if (input.title !== undefined && typeof input.title !== 'string') error('title', '应为字符串。')
  data.layers.forEach((layer, i) => {
    checkId(layer.id, `layers[${i}].id`)
    layer.name = display(layer.name, layer.id, `layers[${i}].name`)
  })
  data.nodes.forEach((node, i) => {
    const path = `nodes[${i}]`
    checkId(node.id, path + '.id')
    node.label = display(node.label, node.id, path + '.label')
    checkAttrs(node.attrs, path)
    for (const key of ['importance', 'weight'] as const) {
      const n = node[key]
      if (n !== undefined && !(typeof n === 'number' && n >= 0 && n <= 1)) {
        error(path + '.' + key, '应为 0 到 1 之间的数字。')
      }
    }
  })
  data.relations.forEach((edge, i) => {
    const path = `relations[${i}]`
    if (edge.id !== undefined) checkId(edge.id, path + '.id')
    if (edge.label !== undefined) display(edge.label, '', path + '.label')
    checkAttrs(edge.attrs, path)
    if (edge.weight !== undefined && !(typeof edge.weight === 'number' && edge.weight > 0)) {
      error(path + '.weight', '应为正数。')
    }
    if (edge.primary !== undefined && typeof edge.primary !== 'boolean') error(path + '.primary', '应为布尔值。')
  })
  data.groupings?.forEach((dim, i) => {
    const path = `groupings[${i}]`
    checkId(dim.id, path + '.id')
    if (dim.name !== undefined) display(dim.name, dim.id, path + '.name')
    const parents = new Map(dim.groups.map(group => [group.id, group.parent]))
    const checked = new Set<string>()
    const indices = new Map(dim.groups.map((group, j) => [group.id, j]))
    dim.groups.forEach((group, j) => {
      const at = path + '.groups[' + j + ']'
      checkId(group.id, at + '.id')
      group.name = display(group.name, group.id, at + '.name')
      if (group.color !== undefined && !/^#[0-9a-f]{6}$/i.test(group.color)) error(at + '.color', '应为 #rrggbb 颜色。')
      const chain = new Set<string>()
      for (let id: string | undefined = group.id; id !== undefined && !checked.has(id); id = parents.get(id)) {
        chain.add(id)
        const parent = parents.get(id)
        if (parent === undefined) break
        const field = path + '.groups[' + indices.get(id) + '].parent'
        if (!parents.has(parent)) { error(field, '找不到父组 ' + parent + '。'); break }
        if (chain.has(parent)) { error(field, '父组引用形成了循环。'); break }
      }
      for (const id of chain) checked.add(id)
    })
  })

  return errors.length ? { ok: false, issues: errors.concat(warnings) } : { ok: true, data, issues: warnings }
}

/** Preserve the original throwing API used by workspace files and template imports. */
export function parseGraph(text: string): { data: StrataData; warnings: string[] } {
  const result = inspectGraph(text)
  if (!result.ok) {
    const { path, message } = result.issues[0]
    throw new Error(path && !message.includes(path) ? path + ' ' + message : message)
  }
  return { data: result.data, warnings: result.issues.map(issue => issue.message) }
}
