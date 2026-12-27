import { describe, expect, it } from 'vitest'
import { impactPath, traceImpact, type ImpactQuery, type StrataData } from '../packages/core/src/headless'
import { diffAfter, layered } from '../demo/src/dependency'

const query: ImpactQuery = { root: 'payments', direction: 'incoming', types: ['maps-to', 'reads', 'depends'] }
const before = layered(3)
const after = diffAfter(before)
const toy: StrataData = {
  version: 2, layers: [{ id: 'L', name: 'Layer' }],
  nodes: ['a', 'b', 'c', 'd'].map(id => ({id, layer:'L', label:id, parent: id === 'c' ? 'b' : undefined})),
  relations: [
    {source:'a', target:'c', type:'r'},
    {source:'a', target:'b', type:'r', id:'parallel2'},
    {source:'a', target:'b', type:'r', id:'parallel1'},
    {source:'b', target:'d', type:'r'},
    {source:'c', target:'d', type:'r'},
    {source:'d', target:'a', type:'r'},
    {source:'a', target:'d', type:'ignore'},
  ],
}
const out: ImpactQuery = {root:'a', direction:'outgoing', types:['r']}

describe('typed impact tracing', () => {
  it('keeps original relations and explains the new dependent', () => {
    const a = traceImpact(before, query)
    const b = traceImpact(after, query)
    expect(a.hits).toHaveLength(5)
    expect(b.hits).toHaveLength(6)
    expect(b.hits.filter(hit => !a.hits.some(x => x.id === hit.id))).toEqual([
      {id:'invoice', via:'payments', distance:1, relation:'invoice|maps-to|payments'},
    ])
    expect(impactPath(a,'sales_dashboard')).toEqual(['payments','billing','sales_dashboard'])
    expect(impactPath(a,'invoice')).toEqual([])
    expect(impactPath(a,'payments')).toEqual(['payments'])
  })
  it('resolves ties deterministically for parallel edges, folded nodes and cycles', () => {
    const result = traceImpact(toy, out)
    expect(result).toEqual(traceImpact({...toy,relations:[...toy.relations].reverse()},out))
    expect(result.hits.map(h => h.id)).toEqual(['b','c','d'])
    expect(result.hits[0].relation).toBe('parallel1')
    expect(impactPath(result,'d')).toEqual(['a','b','d'])
    expect(impactPath(traceImpact(toy,{...out,direction:'incoming'}),'b')).toEqual(['a','d','b'])
    result.hits[0].via = 'd'
    expect(impactPath(result, 'd')).toEqual([])
  })
  it('only marks actual omissions as truncated', () => {
    expect(traceImpact(toy,{...out,maxResults:0})).toMatchObject({truncated:true,hits:[]})
    expect(traceImpact(toy,{...out,maxHops:1})).toMatchObject({truncated:true})
    expect(traceImpact(toy,{...out,maxHops:2,maxResults:3}).truncated).toBe(false)
    expect(traceImpact(toy,{...out,types:['absent'],maxResults:0}).truncated).toBe(false)
  })
  it('rejects invalid input rather than showing a misleading empty report', () => {
    expect(() => traceImpact(toy,{...out,types:[]})).toThrow(TypeError)
    expect(() => traceImpact(toy,{...out,maxHops:-1})).toThrow(RangeError)
    expect(() => traceImpact(toy,{...out,root:'missing'})).toThrow(RangeError)
    expect(() => traceImpact({...toy,nodes:[]},out)).toThrow(TypeError)
  })
})
