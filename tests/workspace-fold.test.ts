import { describe, expect, it } from 'vitest'
import { foldWorkspace, relationId, validate, type StrataData } from '../packages/core/src/headless'
import { foldControl, visiblePositions } from '../packages/core/src/bindings/workspace-fold'
import { restoreHidden } from '../packages/core/src/bindings/workspace-subtree'

function graph(): StrataData {
  return {
    version:2, layers:[{ id:'api', name:'API' }, { id:'db', name:'Storage' }],
    nodes:[
      { id:'refund', parent:'pay', label:'Refund', layer:'api', ports:{outputs:['send']} },
      { id:'pay', parent:'order', label:'Pay', layer:'api' },
      { id:'order', label:'Order', layer:'api' },
      { id:'ledger', label:'DB', layer:'db', ports:{inputs:['in']} },
      { id:'stock', parent:'order', label:'Stock', layer:'api' },
    ],
    relations:[
      { source:'refund', target:'ledger', type:'writes', sourcePort:'send', targetPort:'in', weight:3, attrs:{team:'billing'} },
      { source:'order', target:'ledger', type:'writes' },
      { id:'audit', source:'ledger', target:'stock' },
      { source:'stock', target:'refund' },
      { source:'pay', target:'order' },
      { source:'order', target:'order' },
    ],
  }
}

describe('foldWorkspace', () => {
  it('counts descendants independent of input order and remembers nested folds', () => {
    const data = graph()
    const copy = structuredClone(data)
    const folded = foldWorkspace(data, ['pay','gone','order','stock','pay'])
    expect(folded.collapsedIds).toEqual(['pay','order'])
    expect(folded.counts).toEqual(new Map([['order',3],['pay',1]]))
    expect(folded.hiddenBy).toEqual(new Map([['pay','order'],['stock','order'],['refund','order']]))
    expect(folded.data.nodes.map(n => n.id)).toEqual(['order','ledger'])
    const toggle = foldControl(folded, 'order','订单',true)!
    expect(toggle.text).toBe('+3')
    expect(toggle.next).toEqual(['pay'])
    const nested = foldWorkspace(data,toggle.next)
    expect(nested.hiddenBy).toEqual(new Map([['refund','pay']]))
    expect(foldControl(nested,'order','Order',false)?.next).toEqual(['pay','order'])
    expect(foldWorkspace(data,[]).data).toBe(data)
    expect(data).toEqual(copy)
  })

  it('retains original ids, labels and port names only on endpoints that did not move', () => {
    const data = graph()
    const { data:visible } = foldWorkspace(data,['order'])
    expect(visible.relations.map(relationId)).toEqual([0,1,2,5].map(i => relationId(data.relations[i])))
    expect(visible.relations[0]).toEqual({ id:relationId(data.relations[0]), source:'order',target:'ledger',
      type:'writes',targetPort:'in',weight:3,attrs:{team:'billing'} })
    expect(visible.relations[1]).toBe(data.relations[1])
    expect(visible.relations[2]).toEqual({id:'audit', source:'ledger', target:'order'})
    expect(validate(visible).filter(issue => issue.level === 'error')).toEqual([])
    expect(data.relations[0].sourcePort).toBe('send')
  })

  it('projects both ends and drops redundant implicit links', () => {
    const data = graph()
    data.nodes.push({id:'db',label:'Root',layer:'db'})
    data.nodes[3].parent = 'db'
    data.relations.push({...data.relations[0]})
    const folded = foldWorkspace(data,['order','db'])
    expect(folded.data.relations).toHaveLength(4)
    expect(folded.data.relations[0]).toMatchObject({source:'order',target:'db'})
    expect(folded.data.relations[0]).not.toHaveProperty('targetPort')
    expect(validate(folded.data).filter(i => i.level === 'error')).toEqual([])
  })

  it('restores hidden coordinates without overwriting edits or mutating either input', () => {
    const data = graph(), fold = foldWorkspace(data,['order'])
    const all = new Map(data.nodes.map(({id},i) => [id,{x:i*100,y:-150}]))
    const visible = visiblePositions(all,fold)
    expect(visible.size).toBe(2)
    visible.set('order',{x:10,y:20})
    const saved = restoreHidden(visible,all,fold)
    expect(saved.size).toBe(5)
    expect(saved.get('order')).toEqual({x:10,y:20})
    expect(saved.get('pay')).toEqual(all.get('pay'))
    expect(all.get('order')).toEqual({x:200,y:-150})
    expect(visible.size).toBe(2)
  })

  it('rejects parent cycles, cross-layer containment and malformed selections', () => {
    const data = graph()
    expect(() => foldWorkspace(data,'order' as never)).toThrow(TypeError)
    expect(() => foldWorkspace(data,[42] as never)).toThrow(TypeError)
    data.nodes[2].parent = 'refund'
    expect(() => foldWorkspace(data,['pay'])).toThrow(TypeError)
    data.nodes[2].parent = 'ledger'
    expect(() => foldWorkspace(data,['pay'])).toThrow(TypeError)
  })

  it('handles 10,000 nested nodes including ids that are object keys', () => {
    const data = graph()
    const name = (i:number) => i ? String(i) : '__proto__'
    data.nodes = Array.from({length:10000},(_,i) => ({
      id:name(i), label:'Step', layer:'api', ...(i && {parent:name(i-1)}),
    })).reverse()
    data.relations = []
    const fold = foldWorkspace(data,['__proto__'])
    expect(fold.data.nodes).toHaveLength(1)
    expect(fold.counts.get('__proto__')).toBe(9999)
    expect(fold.hiddenBy.get('9999')).toBe('__proto__')
  })
})
