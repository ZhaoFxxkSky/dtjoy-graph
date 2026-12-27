import { isLocalizedText, relationId, validate, type DataIssue, type StrataData } from 'dtjoy-graph/headless'

export const MAX_GRAPH_BYTES = 2 * 1024 * 1024
const MAX_NODES = 10_000
const MAX_RELATIONS = 30_000
const MAX_LEVELS = 64
type Row = Record<string, unknown>
type Language = 'zh-CN' | 'en'

export const DEFAULT_FIELDS = {
  nodeId: 'id', nodeName: 'name', nodeLayer: 'layer', nodeType: 'type',
  edgeFrom: 'from', edgeTo: 'to', edgeId: 'id', edgeType: 'type',
}
/** Exact source keys in nodes and edges. An empty optional field omits the column. */
export type GraphMapping = Partial<typeof DEFAULT_FIELDS>
export type ImportJob = { source: string | File; locale: Language; fields: boolean; mapping?: GraphMapping }
export type ImportResult = { fields: ReturnType<typeof graphFields> } | { graph: ReturnType<typeof parseGraph> } | { error: string }

export function checkImport(text: string, { locale, fields, mapping }: ImportJob): ImportResult {
  return fields ? { fields: graphFields(text, locale) } : { graph: parseGraph(text, locale, mapping) }
}

function readRows(text: string, locale: Language) {
  function fail(path: string, zh: string, en: string): never {
    throw new Error(path + (locale === 'en' ? ' — ' + en : '，' + zh))
  }

  function record(value: unknown, path: string): Row {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, '应为对象', 'Expected an object')
    return value as Row
  }

  function rows(value: unknown, path: string, limit?: number): Row[] {
    if (!Array.isArray(value)) fail(path, '应为数组', 'Expected an array')
    if (limit !== undefined && value.length > limit) fail(path, '最多允许 ' + limit + ' 项', 'Maximum of ' + limit + ' items')
    return value.map((item, i) => record(item, path + '[' + i + ']'))
  }

  function id(value: unknown, path: string, allowNumber = false): string {
    if (typeof value === 'string' && value.trim()) return value
    if (allowNumber && Number.isSafeInteger(value)) return String(value)
    if (allowNumber) fail(path, '应为非空字符串或安全整数', 'Expected a non-empty string or safe integer')
    fail(path, '应为非空字符串', 'Expected a non-empty string')
  }

  function optionalString(value: unknown, path: string) {
    if (value !== undefined && typeof value !== 'string') fail(path, '应为字符串', 'Expected a string')
    return value
  }

  if (typeof text !== 'string') fail('$', '请提供 JSON 文本', 'Expected JSON text')
  if (text.length > MAX_GRAPH_BYTES || new TextEncoder().encode(text).length > MAX_GRAPH_BYTES) {
    fail('$', '文件不能超过 2 MiB', 'File exceeds 2 MiB')
  }
  let input: unknown
  try {
    input = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    fail('$', 'JSON 格式不正确', 'Invalid JSON')
  }
  const graph = record(input, '$')
  const format = 'edges' in graph ? 'edges' as const : 'v2' as const
  if (format === 'edges') {
    const conflict = ['version', 'layers', 'relations', 'groupings'].find(key => key in graph)
    if (conflict) fail('edges + ' + conflict, '请只使用一种图格式', 'Use only one graph format')
  } else if (graph.version !== 2) {
    fail('version', '需要 version 为 2 的图或包含 nodes 和 edges 的简表', 'Expected version 2 or an object with nodes and edges')
  }
  const title = optionalString(graph.title, 'title')
  const nodes = rows(graph.nodes, 'nodes', MAX_NODES)
  if (!nodes.length) fail('nodes', '至少需要一个节点', 'Expected at least one node')
  const edgeKey = format === 'edges' ? 'edges' : 'relations'
  const edges = rows(graph[edgeKey], edgeKey, MAX_RELATIONS)
  return { graph, format, title, nodes, edges, fail, rows, record, id, optionalString }
}

/** Inspect column names without returning unselected values to the mapping controls. */
export function graphFields(text: string, locale: Language = 'zh-CN') {
  const { format, nodes, edges, fail } = readRows(text, locale)
  if (format !== 'edges') fail('version', '仅简表需要映射，v2 请直接导入', 'Import v2 directly. Mapping is for nodes and edges.')
  function columns(items: Row[]) {
    const fields = new Set<string>()
    for (const item of items) for (const key of Object.keys(item)) if (key) fields.add(key)
    return [...fields]
  }
  return { nodes: columns(nodes), edges: columns(edges), nodeCount: nodes.length, edgeCount: edges.length }
}

/** Parse a local graph for the demo without copying extra fields from a simple edge list. */
export function parseGraph(text: string, locale: Language = 'zh-CN', mapping?: GraphMapping): {
  data: StrataData
  format: 'v2' | 'edges'
  warnings: string[]
} {
  const { graph, format, title, nodes, edges, fail, rows, record, id, optionalString } = readRows(text, locale)
  const keys = { ...DEFAULT_FIELDS, ...mapping }
  if (mapping !== undefined) {
    if (format !== 'edges') fail('version', 'v2 数据不能应用字段映射', 'Field mapping cannot be applied to v2 data')
    record(mapping, 'mapping')
    for (const [key, value] of Object.entries(mapping)) {
      if (!Object.hasOwn(DEFAULT_FIELDS, key) || typeof value !== 'string') fail('mapping.' + key, '字段名无效', 'Invalid field name')
      const node = key.startsWith('node')
      const data = node ? nodes : edges
      if (!data.length) continue
      const path = node ? 'nodes' : 'edges'
      if (!value && (key === 'nodeId' || key === 'edgeFrom' || key === 'edgeTo')) {
        fail('mapping.' + key, '请选择必填字段', 'Choose a required field')
      }
      if (value && !data.some(row => Object.hasOwn(row, value))) {
        fail(path + '[0].' + value, '所有记录都缺少此字段', 'No record contains this field')
      }
    }
  }
  const field = (row: Row, key: string) => key && Object.hasOwn(row, key) ? row[key] : undefined

  function fromEdges(): StrataData {
    const layers = new Set<string>()
    const converted = nodes.map((node, i) => {
      const path = 'nodes[' + i + '].'
      const key = id(field(node, keys.nodeId), path + keys.nodeId, true)
      const name = optionalString(field(node, keys.nodeName), path + keys.nodeName)
      const rawLayer = field(node, keys.nodeLayer)
      const layer = rawLayer === undefined ? 'default' : id(rawLayer, path + keys.nodeLayer)
      const type = optionalString(field(node, keys.nodeType), path + keys.nodeType)
      layers.add(layer)
      return { id: key, label: name?.trim() ? name : key, layer, ...(type?.trim() && { type }) }
    })
    const relations = edges.map((edge, i) => {
      const path = 'edges[' + i + '].'
      const rawId = field(edge, keys.edgeId)
      const type = optionalString(field(edge, keys.edgeType), path + keys.edgeType)
      return {
        ...(rawId !== undefined && { id: id(rawId, path + keys.edgeId, true) }),
        source: id(field(edge, keys.edgeFrom), path + keys.edgeFrom, true),
        target: id(field(edge, keys.edgeTo), path + keys.edgeTo, true),
        ...(type?.trim() && { type }),
      }
    })
    return {
      version: 2,
      ...(title !== undefined && { title }),
      layers: Array.from(layers, key => ({ id: key, name: key })),
      nodes: converted,
      relations,
    }
  }

  function label(value: unknown, path: string) {
    if (value !== undefined && !isLocalizedText(value)) {
      fail(path, '应为字符串或分语言的名称', 'Expected a string or a map of translated names')
    }
  }

  // 空白名称也要可搜索、可辨认。每种语言独立回退，切换语言时保持同一个 ID。
  function display(row: Row, field: 'name' | 'label', path: string) {
    const value = row[field]
    label(value, path + field)
    if (value === undefined || (typeof value === 'string' && !value.trim())) row[field] = row.id
    else if (value && typeof value === 'object') {
      row[field] = Object.fromEntries(Object.entries(value).map(([lang, text]) => [lang, text.trim() ? text : row.id]))
    }
  }

  // 在 validate 遍历祖先前限制深度，避免超长父链。组的 parent 只能指向同一维度内的组。
  function checkParents(items: Row[], path: string) {
    const parents = new Map<string, string | undefined>()
    items.forEach((row, i) => {
      const prefix = path + '[' + i + '].'
      parents.set(id(row.id, prefix + 'id'), row.parent === undefined ? undefined : id(row.parent, prefix + 'parent'))
    })
    for (let i = 0; i < items.length; i++) {
      const key = items[i].id as string
      const parent = parents.get(key)
      if (parent === undefined) continue
      const at = path + '[' + i + '].parent (' + key + ')'
      const visited = new Set([key])
      let current: string | undefined = parent
      while (current !== undefined) {
        if (!parents.has(current)) fail(at, '找不到父级 ' + current, 'Missing parent ' + current)
        if (visited.has(current)) fail(at, '父级引用成环', 'Parent cycle')
        if (visited.size >= MAX_LEVELS) fail(at, '父级链最多 64 层', 'Maximum of 64 levels')
        visited.add(current)
        current = parents.get(current)
      }
    }
  }

  function checkDetails(row: Row, path: string) {
    optionalString(row.type, path + 'type')
    if (row.attrs === undefined) return
    // JSON.parse 会把 1e999 读成 Infinity。迭代检查，避免嵌套属性耗尽调用栈。
    const pending = Object.values(record(row.attrs, path + 'attrs'))
    while (pending.length) {
      const item = pending.pop()
      if (typeof item === 'number' && !Number.isFinite(item)) fail(path + 'attrs', '数值必须有限', 'Expected finite numbers')
      if (item && typeof item === 'object') for (const child of Object.values(item)) pending.push(child)
    }
  }

  function fromV2(): StrataData {
    rows(graph.layers, 'layers').forEach((row, i) => {
      const path = 'layers[' + i + '].'
      id(row.id, path + 'id')
      if (row.grouping !== undefined) id(row.grouping, path + 'grouping')
      display(row, 'name', path)
    })
    checkParents(nodes, 'nodes')
    nodes.forEach((node, i) => {
      const path = 'nodes[' + i + '].'
      id(node.layer, path + 'layer')
      checkDetails(node, path)
      display(node, 'label', path)
      if (node.groups !== undefined) {
        for (const [dim, group] of Object.entries(record(node.groups, path + 'groups'))) {
          id(dim, path + 'groups')
          id(group, path + 'groups.' + dim)
        }
      }
      for (const field of ['importance', 'weight']) {
        const value = node[field]
        if (value !== undefined && !(typeof value === 'number' && value >= 0 && value <= 1)) {
          fail(path + field, '应为 0 到 1 之间的数字', 'Expected a number between 0 and 1')
        }
      }
    })
    edges.forEach((edge, i) => {
      const path = 'relations[' + i + '].'
      if (edge.id !== undefined) id(edge.id, path + 'id')
      id(edge.source, path + 'source')
      id(edge.target, path + 'target')
      checkDetails(edge, path)
      label(edge.label, path + 'label')
      if (edge.weight !== undefined && !(typeof edge.weight === 'number' && Number.isFinite(edge.weight) && edge.weight > 0)) {
        fail(path + 'weight', '应为有限的正数', 'Expected a finite positive number')
      }
      if (edge.primary !== undefined && typeof edge.primary !== 'boolean') fail(path + 'primary', '应为布尔值', 'Expected a boolean')
    })
    // normalize 把维度和组 id 用斜杠拼成键，不同维度的组也可能撞键。
    const keys = new Set<string>()
    if (graph.groupings !== undefined) rows(graph.groupings, 'groupings').forEach((dimension, i) => {
      const path = 'groupings[' + i + '].'
      const dim = id(dimension.id, path + 'id')
      label(dimension.name, path + 'name')
      const groups = rows(dimension.groups, path + 'groups')
      checkParents(groups, path + 'groups')
      groups.forEach((group, j) => {
        const prefix = path + 'groups[' + j + '].'
        const key = dim + '/' + group.id
        if (keys.has(key)) fail(prefix + 'id', '分组键重复 ' + key, 'Duplicate group key ' + key)
        keys.add(key)
        display(group, 'name', prefix)
        const color = optionalString(group.color, prefix + 'color')
        if (color !== undefined && !/^#[0-9a-f]{6}$/i.test(color)) fail(prefix + 'color', '请使用 #rrggbb 颜色', 'Expected a #rrggbb color')
      })
    })
    return graph as unknown as StrataData
  }

  const data = format === 'edges' ? fromEdges() : fromV2()
  // 只有失败时才定位原始行。提示名使用用户选中的源列，避免让人去找不存在的 from 或 to。
  function issuePath(issue: DataIssue): string {
    const duplicate = (items: { id: string }[]) => {
      const first = items.findIndex(item => item.id === issue.id)
      return items.findIndex((item, i) => i > first && item.id === issue.id)
    }
    switch (issue.code) {
      case 'duplicate-node': return 'nodes[' + duplicate(data.nodes) + '].' + keys.nodeId
      case 'duplicate-layer': return 'layers[' + duplicate(data.layers) + '].id'
      case 'duplicate-grouping': return 'groupings[' + duplicate(data.groupings ?? []) + '].id'
      case 'unknown-layer':
      case 'parent-layer': return 'nodes[' + data.nodes.findIndex(n => n.id === issue.id) + '].' + (issue.code === 'unknown-layer' ? 'layer' : 'parent')
      case 'dangling-relation':
      case 'duplicate-relation': {
        const ids = new Set(data.nodes.map(n => n.id))
        let seen = false
        const i = data.relations.findIndex(edge => {
          if (relationId(edge) !== issue.id) return false
          if (issue.code === 'dangling-relation') return !ids.has(edge.source) || !ids.has(edge.target)
          if (seen) return true
          seen = true
          return false
        })
        const edge = data.relations[i]
        const path = (format === 'edges' ? 'edges' : 'relations') + '[' + i + '].'
        const from = format === 'edges' ? keys.edgeFrom : 'source'
        const to = format === 'edges' ? keys.edgeTo : 'target'
        if (issue.code === 'duplicate-relation') return path + (edge.id === undefined ? from + ' / ' + to : keys.edgeId)
        return path + (ids.has(edge.source) ? to : from)
      }
      default: return issue.path ?? '$'
    }
  }
  const warnings: string[] = []
  for (const issue of validate(data, { locale })) {
    // 重复的隐式关系和分组只是 warning，但继续整理会丢掉后出现的记录。
    if (issue.level === 'error' || issue.code.startsWith('duplicate-')) fail(issuePath(issue), issue.message, issue.message)
    warnings.push(issue.message)
  }
  return { data, format, warnings }
}
