import { describe, expect, it } from 'vitest'
import { createGraphWorkspace, extractNeighborhood, type StrataData } from 'dtjoy-graph/headless'
import { MAX_BYTES, readOverviewInput } from '../examples/workspace/src/load'
import { network } from '../examples/workspace/src/network'

function sample(): StrataData {
  return {
    version: 2, title: '服务',
    layers: [{ id: 'l', name: { en: 'Layer', 'zh-CN': '图层' } }],
    nodes: [
      { id: '__proto__', label: { en: 'Order', zh: '订单' }, layer: 'l', attrs: { tags: ['新', '旧'] } },
      { id: 'child', label: '字段', layer: 'l', parent: '__proto__' },
      { id: 'other', label: '明细', layer: 'l' },
    ],
    relations: [
      { source: 'child', target: 'other', label: { zh: '读取' } },
      { id: 'parallel', source: 'child', target: 'other' },
      { source: 'other', target: 'other' },
    ],
  }
}

const load = (input: unknown) => readOverviewInput(JSON.stringify(input))

describe('大图示例的 JSON 导入', () => {
  it('原始 v2 保留多语言、属性、平行关系、自环、特殊标识和转义文字', () => {
    const data = sample()
    data.title = '"\\' + '[{'.repeat(200)
    const result = readOverviewInput('\ufeff' + JSON.stringify(data))
    expect(result).toEqual({ data, positions: new Map() })
  })

  it('工作区保留部分坐标，局部抽取移除未入选的父节点后也能读回', () => {
    const data = sample()
    const positions = new Map([['__proto__', { x: -2.5, y: 3 }], ['child', { x: 1, y: 0 }]])
    const full = createGraphWorkspace(data, { positions, theme: 'ocean', nodeStyles: new Map([['child', { icon: 'database' }]]) })
    const loaded = load(full)
    expect(loaded).toEqual({ data, positions })
    const local = extractNeighborhood(loaded.data, { root: 'child', direction: 'both', maxHops: 1 })
    expect(local.data.nodes).toHaveLength(2)
    expect(local.data.nodes.find(n => n.id === 'child')?.parent).toBeUndefined()
    const subset = new Map([['child', loaded.positions.get('child')!]])
    expect(load(createGraphWorkspace(local.data, { positions: subset }))).toEqual({ data: local.data, positions: subset })
  })

  it('文件字节数、嵌套层级、版本、数组与数量先于图校验', () => {
    expect(MAX_BYTES).toBe(16 * 1024 * 1024)
    expect(() => readOverviewInput('中'.repeat(Math.floor(MAX_BYTES / 3) + 1))).toThrow(/16 MiB/)
    expect(() => readOverviewInput('['.repeat(129) + ']'.repeat(129))).toThrow(/128 层/)
    expect(() => readOverviewInput('{')).toThrow(/JSON/)
    expect(() => load(null)).toThrow(/图谱/)
    expect(() => load({ schema: 'v2' })).toThrow(/工作区版本/)
    expect(() => load({ version: 1 })).toThrow(/图谱版本/)
    expect(() => load({ version: 2 })).toThrow(/数组/)
    expect(() => load({ ...sample(), nodes: [] })).toThrow(/不能为空/)
    expect(() => load({ ...sample(), nodes: Array(10001).fill(null) })).toThrow(/10,000/)
    expect(() => load({ ...createGraphWorkspace(sample()), data: { ...sample(), relations: Array(30001).fill(null) } })).toThrow(/30,000/)
  })

  it('拒绝空白或重复节点标识、错误的本地化名称、无效属性和悬空关系', () => {
    const data = sample()
    for (const id of ['', ' \t ', 123]) {
      expect(() => load({ ...data, nodes: [{ ...data.nodes[0], id }] })).toThrow(/非空白字符串/)
    }
    expect(() => load({ ...data, nodes: [...data.nodes, data.nodes[0]] })).toThrow(/重复/)
    expect(() => load({ ...data, layers: [{ id: 'l', name: {} }] })).toThrow(/多语言名称/)
    expect(() => load({ ...data, nodes: [{ ...data.nodes[0], label: { zh: 42 } }] })).toThrow(/多语言名称/)
    expect(() => load({ ...data, relations: [{ source: 'child', target: 'missing' }] })).toThrow(/missing/)
    expect(() => load({ ...data, relations: [{ source: 'child', target: 'other', attrs: [] }] })).toThrow(/属性/)
  })

  it('显式与隐式重复关系 ID 都报错，即使文件以工作区格式包装', () => {
    const data = sample()
    for (const edge of data.relations) {
      const bad = { ...data, relations: [...data.relations, edge] }
      for (const input of [bad, { ...createGraphWorkspace(data), data: bad }]) {
        expect(() => load(input)).toThrow(/关系/)
      }
    }
  })

  it('严格检查工作区坐标和不会展示的样式', () => {
    const snapshot = createGraphWorkspace(sample())
    const point = { id: 'child', x: 2, y: 5 }
    for (const positions of [[point, point], [{ ...point, x: null }], [{ ...point, id: 'gone' }]]) {
      expect(() => load({ ...snapshot, positions })).toThrow(/坐标/)
    }
    expect(() => load({ ...snapshot, theme: 'unknown' })).toThrow(/样式/)
    expect(() => load({ ...snapshot, nodeStyles: [{ id: 'child', color: 'blue' }] })).toThrow(/样式/)
  })

  it('实际生成的 10,000 个服务、30,000 条关系和全部坐标可读回', () => {
    const { data, positions } = network(10000)
    const raw = load(data)
    expect(raw.data.nodes).toHaveLength(10000)
    expect(raw.data.relations).toHaveLength(30000)
    expect(raw.positions.size).toBe(0)
    const saved = load(createGraphWorkspace(data, { positions }))
    expect(saved.positions).toEqual(positions)
    expect(saved.data.relations).toHaveLength(30000)
  })
})
