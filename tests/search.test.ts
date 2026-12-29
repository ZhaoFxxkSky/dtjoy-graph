import { describe, expect, it } from 'vitest'
import { searchNodes, locateWorkspaceNode, foldWorkspace, type SearchHit, type SearchOptions, type SearchResult, type StrataData } from '../packages/core/src/headless'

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
  it('ranks full matches, prefixes, contiguous fragments and ordered abbreviations before limiting', () => {
    const nodes = ['Account Billing','A bill','Billing','BILL','Billable','Billing','B-i-l-l'].map((label,i) =>
      ({ label, id:String(i), layer:'api' }))
    const graph = {...data,nodes}
    const options = {query:'ＢｉＬｌ', fuzzy:true}
    const result = searchNodes(graph,options)
    expect(result.hits.map(h => h.id)).toEqual(['3','2','4','5','0','1','6'])
    expect(searchNodes(graph,{...options,limit:2})).toEqual({total:7,hits:result.hits.slice(0,2)})
    expect(searchNodes(graph,{...options,limit:0})).toEqual({total:7,hits:[]})
    expect(searchNodes(graph,{...options,fuzzy:false}).hits[0].id).toBe('0')
    expect(() => searchNodes(graph,{fuzzy:1 as never})).toThrow(TypeError)
  })

  it('matches within one translation per term and preserves all filters', () => {
    expect(searchNodes(data,{query:'账务'}).hits).toEqual([])
    expect(searchNodes(data,{query:'账务 bsv',fuzzy:true,locale:'en'}).hits[0].label).toBe('Billing Service')
    expect(searchNodes(data,{query:'务账',fuzzy:true}).total).toBe(0)
    expect(searchNodes(data,{query:'g账',fuzzy:true}).total).toBe(0)
    expect(searchNodes(data,{query:'bll',fuzzy:true,layers:['db'],types:['field']}).hits.map(h => h.id)).toEqual(['col:bill'])
    expect(searchNodes(data,{fuzzy:true,query:'private'}).total).toBe(0)
    expect(searchNodes(data,{fuzzy:true,query:'   '})).toEqual(searchNodes(data))
  })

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
    expect(searchNodes(graph,{query:'bll',fuzzy:true}).total).toBe(2)
    expect(searchNodes(graph, { query: '账单' }).total).toBe(2)
    graph.nodes[0].label = 'Updated'
    expect(searchNodes(graph, { query: '账单' }).total).toBe(1)
    expect(searchNodes(graph, { query: 'updated' }).hits[0].id).toBe('pay:service')
  })
})

describe('locateWorkspaceNode', () => {
  const graph:StrataData = {
    ...data,
    nodes:[
      ...data.nodes,
      { id:'total', layer:'db', label:'Total', parent:'col:bill' },
      { id:'log', layer:'api', label:'Log', parent:'new' },
      { id:'endpoint', layer:'api', label:'Endpoint', parent:'pay:service' },
    ],
    relations:[
      {id:'b',source:'new',target:'endpoint'},
      {id:'a',source:'new',target:'endpoint'},
      {id:'charge',source:'endpoint',target:'total'},
    ],
  }
  const collapsedIds = ['new','pay:service','tbl:orders','col:bill','gone']
  it('opens ancestors along the entire shortest route and keeps the other branches closed', () => {
    const original = structuredClone(graph)
    const plan = locateWorkspaceNode(graph,'total',{from:'new',collapsedIds})!
    expect(plan).toEqual({id:'total', expandedIds:['pay:service','tbl:orders','col:bill'],collapsedIds:['new'],
      path:{nodes:['new','endpoint','total'], relations:['a','charge']}})
    expect([...foldWorkspace(graph,plan.collapsedIds).hiddenBy.keys()]).toEqual(['log'])
    expect(graph).toEqual(original)
    expect(collapsedIds).toHaveLength(5)
  })
  it('handles stale ids, disconnected nodes and zero-step paths', () => {
    expect(locateWorkspaceNode(graph,'gone')).toBeNull()
    for (const from of [undefined,'gone','total']) {
      expect(locateWorkspaceNode(graph,'col:bill',{from,collapsedIds})).toEqual({
        id:'col:bill',path:null,expandedIds:['tbl:orders'],collapsedIds:['new','pay:service','col:bill'],
      })
    }
    expect(locateWorkspaceNode(graph,'log',{from:'log',collapsedIds})?.path).toEqual({nodes:['log'],relations:[]})
  })
})
