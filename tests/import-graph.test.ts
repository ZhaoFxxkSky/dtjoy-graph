import { describe, expect, it } from 'vitest'
import { graphFields, MAX_GRAPH_BYTES, parseGraph } from '../demo/src/import-graph.js'
import { exportGraph } from '../demo/src/explorer-data.js'

const simple = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }] }
const a = { id: 'a', label: 'A', layer: 'L' }
const b = { id: 'b', label: 'B', layer: 'L' }
const edge = { source: 'a', target: 'b' }
const v2 = { version: 2, layers: [{ id: 'L', name: 'Layer' }], nodes: [a, b], relations: [edge] }
const groups = (...items: unknown[]) => [{ id: 'domain', groups: items }]
const parse = (data: unknown) => parseGraph(JSON.stringify(data))

describe('业务字段映射', () => {
  const input = {
    nodes: [{ sku: 0, product: '茶叶', store: '商品', internal: 'private' }, { sku: '01', product: '仓库', store: '物流', role: 'warehouse' }],
    edges: [{ shipment: 7, item: '0', depot: '01', action: '库存', internal: 'private' }],
  }
  const text = JSON.stringify(input)
  const mapping = {
    nodeId: 'sku', nodeName: 'product', nodeLayer: 'store', nodeType: 'role',
    edgeFrom: 'item', edgeTo: 'depot', edgeId: 'shipment', edgeType: 'action',
  }
  it('识别多行字段、仅导入指定列并能原样回读导出数据', () => {
    expect(graphFields(text)).toEqual({
      nodes: ['sku', 'product', 'store', 'internal', 'role'], nodeCount: 2,
      edges: ['shipment', 'item', 'depot', 'action', 'internal'], edgeCount: 1,
    })
    const { data } = parseGraph(text, 'zh-CN', mapping)
    expect(data.nodes).toEqual([
      { id: '0', label: '茶叶', layer: '商品' }, { id: '01', label: '仓库', layer: '物流', type: 'warehouse' },
    ])
    expect(data.relations).toEqual([{ id: '7', source: '0', target: '01', type: '库存' }])
    expect(JSON.stringify(data)).not.toContain('private')
    expect(parse(exportGraph(data, 'zh-CN')).data).toEqual(data)
  })

  it('可省略同名业务列，按原始键名映射，数字和原型键都可作 id', () => {
    const raw = {
      nodes: [{ ['__proto__']: -1, 'asset.title': 'Pump', name: 12 }, { ['__proto__']: 'constructor', name: 15 }],
      edges: [{ supplier: -1, consumer: 'constructor', type: 32, id: false }],
    }
    const { data } = parseGraph(JSON.stringify(raw), 'en', {
      nodeId: '__proto__', nodeName: 'asset.title', edgeFrom: 'supplier', edgeTo: 'consumer', edgeType: '', edgeId: '',
    })
    expect(data.nodes.map(n => n.label)).toEqual(['Pump', 'constructor'])
    expect(data.relations).toEqual([{ source: '-1', target: 'constructor' }])
    expect(() => parseGraph(JSON.stringify(simple), 'en', { nodeId: 'constructor' })).toThrow('nodes[0].constructor')
  })

  it('映射值、未知端点和重边均指向原始记录的源字段', () => {
    const badEdge = (edge: object) => () => parseGraph(JSON.stringify({ ...input, edges: [...input.edges, edge] }), 'en', mapping)
    expect(badEdge({ item: 0, depot: null })).toThrow('edges[1].depot')
    expect(badEdge({ item: 0, depot: 'absent', shipment: 7 })).toThrow(/edges\[1\]\.depot.*absent/)
    expect(badEdge({ item: 'missing', depot: '01' })).toThrow('edges[1].item')
    expect(badEdge(input.edges[0])).toThrow('edges[1].shipment')
    const badNode = (node: object) => () => parseGraph(JSON.stringify({ ...input, nodes: [...input.nodes, node] }), 'zh-CN', mapping)
    expect(badNode({ sku: '0' })).toThrow('nodes[2].sku')
    expect(badNode({ sku: '2', store: [] })).toThrow('nodes[2].store')
    expect(badNode({ sku: '2', product: 1 })).toThrow('nodes[2].product')
    expect(badNode({})).toThrow('nodes[2].sku')
    expect(() => parseGraph(text, 'zh-CN', { ...mapping, edgeTo: '' })).toThrow('mapping.edgeTo')
    expect(() => parseGraph(text, 'en', { ...mapping, nodeType: 'typo' })).toThrow('nodes[0].typo')
    expect(() => parseGraph(JSON.stringify(v2), 'en', mapping)).toThrow('v2')
    expect(() => graphFields(JSON.stringify(v2))).toThrow('v2')
  })

  it('无关系时可只映射节点，字段检查同样执行数量和 UTF-8 上限', () => {
    expect(parseGraph(JSON.stringify({ nodes: [{ asset: 0 }], edges: [] }), 'en', {
      nodeId: 'asset', edgeFrom: '', edgeTo: '',
    }).data.nodes).toEqual([{ id: '0', label: '0', layer: 'default' }])
    expect(() => graphFields(JSON.stringify({ nodes: Array(10_001).fill({ sku: 0 }), edges: [] }))).toThrow('10000')
    expect(() => graphFields('图'.repeat(MAX_GRAPH_BYTES / 2))).toThrow('2 MiB')
  })

  it('隐式关系重号和自环提示保留自定义源列名和原始行号', () => {
    const columns = { nodeId: 'node.code', edgeFrom: 'src[0]', edgeTo: 'dst.id', edgeId: '' }
    const edge = { 'src[0]': 'A', 'dst.id': 'B' }
    const parseRows = (last: object) => parseGraph(JSON.stringify({
      nodes: [{ 'node.code': 'A' }, { 'node.code': 'B' }],
      edges: [edge, last],
    }), 'en', columns)
    expect(() => parseRows(edge)).toThrow(/^edges\[1\]\.src\[0\] \/ dst\.id — /)
    expect(() => parseRows({ ...edge, 'dst.id': 'missing' })).toThrow(/^edges\[1\]\.dst\.id — .*missing/)
    expect(parseRows({ ...edge, 'dst.id': 'A' }).warnings).toEqual([
      expect.stringMatching(/^edges\[1\]\.dst\.id — .*itself/),
    ])
  })
})

describe('本地 JSON 导入', () => {
  it('只取简表的公开字段，保留层的出现次序，统一整数与字符串引用', () => {
    const input = {
      title: '支付',
      internal: 'ignore',
      nodes: [
        { id: 0, name: '支付', type: 'table', layer: '9', attrs: { hidden: true }, parent: 1 },
        { id: '001', name: ' ', type: '', label: 'ignore' },
        { id: -7, layer: '1', extra: true },
        { id: 'constructor', layer: '9' },
      ],
      edges: [
        { id: 0, from: '0', to: '001', type: 'feeds', weight: 5, attrs: { hidden: true } },
        { from: '001', to: -7, type: '  ' },
      ],
    }
    expect(parseGraph('\uFEFF' + JSON.stringify(input))).toEqual({
      format: 'edges',
      warnings: [],
      data: {
        version: 2,
        title: '支付',
        layers: ['9', 'default', '1'].map(id => ({ id, name: id })),
        nodes: [
          { id: '0', label: '支付', layer: '9', type: 'table' },
          { id: '001', label: '001', layer: 'default' },
          { id: '-7', label: '-7', layer: '1' },
          { id: 'constructor', label: 'constructor', layer: '9' },
        ],
        relations: [{ id: '0', source: '0', target: '001', type: 'feeds' }, { source: '001', target: '-7' }],
      },
    })
  })

  it('保留 v2 的多语言标签、父子层级、分组、样式和属性', () => {
    const attrs = { value: [null, true, { count: 5 }] }
    const graph = {
      ...v2,
      layers: [{ id: 'L', name: 'Layer', grouping: 'domain' }],
      nodes: [{ ...a, label: { en: 'Payment', 'zh-CN': '支付' }, importance: 1, groups: { domain: 'part' }, attrs }, { ...b, parent: 'a' }],
      groupings: groups({ id: 'all', name: 'All' }, { id: 'part', name: 'Part', parent: 'all', color: '#00abCD' }),
      relations: [{ ...edge, id: 'r', label: 'Belongs to', primary: true, weight: 2, attrs }],
    }
    expect(parse(graph)).toEqual({ data: graph, format: 'v2', warnings: [] })
    expect(parse({ ...v2, nodes: [{ id: 'a', layer: 'L' }, b] }).data.nodes[0].label).toBe('a')
  })

  it('中英文错误和提示都能直接展示，不回显非法 JSON 原文', () => {
    const text = JSON.stringify({ ...simple, edges: [{ from: 'a', to: 'a' }] })
    expect(parseGraph(text).warnings[0]).toContain('同一个节点')
    expect(parseGraph(text, 'en').warnings[0]).toContain('itself')
    expect(() => parseGraph('{"secret"')).toThrow(/^\$，JSON 格式不正确$/)
    expect(() => parseGraph('{"secret"', 'en')).toThrow('Invalid JSON')
    expect(() => parseGraph('{"nodes":[],"edges":[]}', 'en')).toThrow('at least one node')
    expect(() => parseGraph(JSON.stringify({ ...v2, nodes: [a] }), 'en')).toThrow(/does not exist.*b/)
  })

  it('v2 引用、端口和显式或隐式关系重号指向实际出错字段', () => {
    expect(() => parse({ ...v2, layers: [...v2.layers, ...v2.layers] })).toThrow(/^layers\[1\]\.id，/)
    expect(() => parse({ ...v2, nodes: [a, b, a] })).toThrow(/^nodes\[2\]\.id，/)
    expect(() => parse({ ...v2, nodes: [a, { ...b, layer: 'none' }] })).toThrow(/^nodes\[1\]\.layer，/)
    expect(() => parse({ ...v2, nodes: [a, { ...b, ports: 1 }] })).toThrow(/^nodes\[1\]\.ports，/)
    const last = (row: object) => () => parse({ ...v2, relations: [edge, { ...edge, ...row }] })
    expect(last({ id: 'a||b', target: 'missing' })).toThrow(/^relations\[1\]\.target，/)
    expect(last({ source: 'missing' })).toThrow(/^relations\[1\]\.source，/)
    expect(last({ targetPort: 'missing' })).toThrow(/^relations\[1\]\.targetPort，/)
    expect(last({ id: 'a||b' })).toThrow(/^relations\[1\]\.id，/)
    expect(last({})).toThrow(/^relations\[1\]\.source \/ target，/)
  })

  it('v2 引用提示带路径，仍保留可用图数据', () => {
    const input = {
      ...v2,
      layers: [{ ...v2.layers[0], grouping: 'missing' }],
      nodes: [a, { ...b, groups: { 'a.b': 'missing' } }],
      relations: [edge, { source: 'a', target: 'a' }],
    }
    const result = parse(input)
    expect(result.data).toEqual(input)
    expect(result.warnings.map(warning => warning.split('，')[0])).toEqual([
      'layers[0].grouping', 'nodes[1].groups["a.b"]', 'relations[1].target',
    ])
  })

  it.each<[unknown, string]>([
    [null, '$'],
    [[], '$'],
    [{}, 'version'],
    [{ ...v2, version: '2' }, 'version'],
    [{ ...v2, edges: [] }, 'edges'],
    [{ ...simple, relations: [] }, 'relations'],
    [{ ...simple, layers: [] }, 'layers'],
    [{ ...simple, nodes: [] }, 'nodes'],
    [{ ...v2, nodes: [] }, 'nodes'],
    [{ ...simple, title: 3 }, 'title'],
    [{ ...simple, nodes: [null] }, 'nodes[0]'],
    [{ ...simple, nodes: [{ id: '  ' }] }, 'nodes[0].id'],
    [{ ...simple, nodes: [{ id: false }] }, 'nodes[0].id'],
    [{ ...simple, nodes: [{ id: 1.5 }] }, 'nodes[0].id'],
    [{ ...simple, nodes: [{ id: Number.MAX_SAFE_INTEGER + 1 }] }, 'nodes[0].id'],
    [{ ...simple, nodes: [{ id: 0, layer: '' }] }, 'nodes[0].layer'],
    [{ ...simple, nodes: [{ id: 0, name: {} }] }, 'nodes[0].name'],
    [{ ...simple, nodes: [{ id: 0, type: null }] }, 'nodes[0].type'],
    [{ ...simple, edges: {} }, 'edges'],
    [{ ...simple, edges: [[]] }, 'edges[0]'],
    [{ ...simple, edges: [{ from: false, to: 'b' }] }, 'edges[0].from'],
    [{ ...simple, edges: [{ from: 'a' }] }, 'edges[0].to'],
    [{ ...simple, edges: [{ ...simple.edges[0], id: '' }] }, 'edges[0].id'],
    [{ ...simple, edges: [{ ...simple.edges[0], type: [] }] }, 'edges[0].type'],
    [{ ...v2, layers: [{ id: '' }] }, 'layers[0].id'],
    [{ ...v2, nodes: [{ ...a, id: 1 }] }, 'nodes[0].id'],
    [{ ...v2, nodes: [{ ...a, label: { en: false } }] }, 'nodes[0].label'],
    [{ ...v2, nodes: [{ ...a, type: [] }] }, 'nodes[0].type'],
    [{ ...v2, nodes: [{ ...a, parent: ' ' }] }, 'nodes[0].parent'],
    [{ ...v2, nodes: [{ ...a, groups: { dim: null } }] }, 'nodes[0].groups.dim'],
    [{ ...v2, nodes: [{ ...a, attrs: [] }] }, 'nodes[0].attrs'],
    [{ ...v2, nodes: [{ ...a, importance: 1.1 }] }, 'nodes[0].importance'],
    [{ ...v2, relations: [{ ...edge, id: '' }] }, 'relations[0].id'],
    [{ ...v2, relations: [{ ...edge, primary: 'false' }] }, 'relations[0].primary'],
    [{ ...v2, relations: [{ ...edge, weight: 0 }] }, 'relations[0].weight'],
    [{ ...v2, relations: [{ ...edge, attrs: 'bad' }] }, 'relations[0].attrs'],
    [{ ...v2, groupings: groups(null) }, 'groupings[0].groups[0]'],
    [{ ...v2, groupings: groups({ id: 'g', parent: {} }) }, 'groups[0].parent'],
    [{ ...v2, groupings: groups({ id: 'g', color: '#abc' }) }, 'groups[0].color'],
    [{ ...v2, groupings: groups({ id: 'g', color: 42 }) }, 'groups[0].color'],
    [{ ...v2, groupings: groups({ id: 'g', parent: 'missing' }) }, 'missing'],
    [{ ...v2, groupings: groups({ id: 'g', parent: 'g' }) }, 'parent'],
    [{ ...v2, groupings: groups({ id: 'g' }, { id: 'g' }) }, 'domain/g'],
    [{ ...v2, groupings: [...groups({ id: 'a/b' }), { id: 'domain/a', groups: [{ id: 'b' }] }] }, 'domain/a/b'],
  ])('拒绝格式不明确或字段非法的输入 #%#', (data, path) => {
    expect(() => parse(data)).toThrow(path)
  })

  it('拒绝 JSON 数值溢出以及会被整理阶段丢弃的节点与关系', () => {
    const text = JSON.stringify({ ...v2, nodes: [{ ...a, attrs: { info: [111] } }, b] })
    expect(() => parseGraph(text.replace('111', '1e999'))).toThrow('nodes[0].attrs')
    expect(() => parse({ nodes: [{ id: 1 }, { id: '1' }], edges: [] })).toThrow(/1.*重复/)
    expect(() => parse({ ...v2, nodes: [{ ...a, layer: 'ghost' }, b] })).toThrow('ghost')
    expect(() => parse({ ...v2, nodes: [{ ...a, parent: 'b' }, { ...b, parent: 'a' }] })).toThrow('parent')
    expect(() => parse({ ...simple, edges: [...simple.edges, ...simple.edges] })).toThrow('a||b')
    expect(() => parse({ ...v2, relations: [edge, edge] })).toThrow('a||b')
    expect(() => parse({ ...v2, relations: [{ ...edge, id: 'a||b' }, edge] })).toThrow('a||b')
    expect(() => parse({ ...v2, relations: [{ ...edge, id: 'r' }, { ...edge, id: 'r' }] })).toThrow('r')
    expect(parse({ ...simple, edges: [0, 1].map(id => ({ id, ...simple.edges[0] })) }).data.relations).toHaveLength(2)
  })

  it('分别限制节点和组的 parent 深度，逆序输入也按完整链判断', () => {
    const chain = Array.from({ length: 65 }, (_, i) => ({ id: String(i), layer: 'L', parent: i ? String(i - 1) : undefined }))
    expect(parse({ ...v2, nodes: chain.slice(0, 64), relations: [] }).data.nodes).toHaveLength(64)
    expect(() => parse({ ...v2, nodes: chain, relations: [] })).toThrow('64')
    expect(() => parse({ ...v2, groupings: groups(...chain.reverse()) })).toThrow('64')
  })

  it('按 UTF-8 字节判断文件大小，边界包含 2 MiB', () => {
    const text = JSON.stringify({ ...simple, title: '图' })
    const limit = text + ' '.repeat(MAX_GRAPH_BYTES - new TextEncoder().encode(text).length)
    expect(parseGraph(limit).data.title).toBe('图')
    expect(() => parseGraph(limit + ' ')).toThrow('2 MiB')
  })

  it('限制节点和关系条数，达到上限时仍允许导入', () => {
    const nodes = Array.from({ length: 10_000 }, (_, id) => ({ id }))
    const edges = Array.from({ length: 30_000 }, (_, id) => ({ id, from: 0, to: 1 }))
    expect(parse({ nodes, edges }).data.relations).toHaveLength(30_000)
    expect(() => parse({ nodes: [...nodes, { id: 10_000 }], edges: [] })).toThrow('10000')
    expect(() => parse({ ...v2, relations: [...edges, edge] })).toThrow('30000')
  })
})
