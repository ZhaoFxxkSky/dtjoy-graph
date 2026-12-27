import { describe, expect, it } from 'vitest'
import { searchNodes, type SearchHit, type SearchOptions, type SearchResult, type StrataData } from '../packages/core/src/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'api', name: 'Services' }, { id: 'db', name: 'Tables' }],
  nodes: [
    { id: 'pay:service', label: { en: 'Billing Service', 'zh-CN': '账单服务' }, layer: 'api', type: 'service', attrs: { key: 'private' } },
    { id: 'tbl:orders', label: { en: 'Orders', 'zh-CN': '订单' }, layer: 'db', type: 'table' },
    { id: 'col:bill', label: { en: 'Billing code', 'zh-CN': '账单编码' }, layer: 'db', type: 'field', parent: 'tbl:orders' },
    { id: 'new', label: 'New Order', layer: 'api' },
  ],
  relations: [],
}

describe('searchNodes', () => {
  it('按输入顺序搜索所有语言，显示名按调用方的 locale 选择', () => {
    const options: SearchOptions = { query: '  ＢＩＬＬing  账单 ', locale: 'zh-CN' }
    const result: SearchResult = searchNodes(data, options)
    const expected: SearchHit[] = [
      { id: 'pay:service', label: '账单服务', layer: 'api', type: 'service' },
      { id: 'col:bill', label: '账单编码', layer: 'db', type: 'field' },
    ]
    expect(result).toEqual({ total: 2, hits: expected })
    expect(searchNodes(data, { query: 'pay: 账单' }).hits[0].label).toBe('Billing Service')
    expect(searchNodes(data, { query: '账单 new' }).total).toBe(0)
    expect(searchNodes(data, { query: 'service' }).total).toBe(1)
    expect(searchNodes(data, { query: 'private' }).total).toBe(0)
  })

  it('精确筛选层和类型，折叠子节点仍能找到', () => {
    expect(searchNodes(data, { layers: ['db'], types: ['field', 'service'] }).hits.map((h) => h.id)).toEqual(['col:bill'])
    expect(searchNodes(data, { layers: [] }).total).toBe(0)
    expect(searchNodes(data, { types: [] }).total).toBe(0)
    expect(searchNodes(data, { types: ['Table'] }).total).toBe(0)
    expect(searchNodes(data, { query: 'NEW' }).hits).toStrictEqual([{ id: 'new', label: 'New Order', layer: 'api' }])
  })

  it('limit 只限制返回条数，空查询可统计全部命中', () => {
    expect(searchNodes(data, { query: '   ', limit: 0 })).toEqual({ total: 4, hits: [] })
    expect(searchNodes(data, { query: 'bill', limit: 1 })).toEqual({ total: 2, hits: [searchNodes(data).hits[0]] })
    for (const limit of [-1, 0.5, NaN, Infinity]) expect(() => searchNodes(data, { limit })).toThrow(RangeError)
    expect(() => searchNodes(data, { layers: 'api' } as unknown as SearchOptions)).toThrow(TypeError)
  })

  it('只扫描节点，不读取关系和属性，不缓存可变的节点名', () => {
    const graph = structuredClone(data)
    Object.defineProperty(graph, 'relations', { get() { throw new Error('unexpected edge access') } })
    Object.defineProperty(graph.nodes[0], 'attrs', { get() { throw new Error('unexpected attribute access') } })
    expect(searchNodes(graph, { query: '账单' }).total).toBe(2)
    graph.nodes[0].label = 'Updated'
    expect(searchNodes(graph, { query: '账单' }).total).toBe(1)
    expect(searchNodes(graph, { query: 'updated' }).hits[0].id).toBe('pay:service')
  })
})
