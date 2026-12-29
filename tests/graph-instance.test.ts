import { describe, expect, it, vi } from 'vitest'
import { createGraphInstance, type GraphChange, type GraphUpdate, type StrataData } from 'dtjoy-graph/headless'
import { bindGraphState } from '../packages/core/src/bindings/graph/state'

const data: StrataData = {
  version:2, layers:[{id:'app',name:'App'}],
  nodes:[
    {id:'a',label:'Order',layer:'app'}, {id:'b',label:'Stock',layer:'app'},
    {id:'c',label:'Refund',layer:'app',parent:'a'},
  ],
  relations:[{source:'a',target:'b',type:'reserve'}, {id:'retry',source:'c',target:'a'}],
}
const trimmed = { ...data, nodes:data.nodes.slice(0,1), relations:[] }

describe('headless graph instance', () => {
  it('checks membership in the current source independently of filters and folds', () => {
    const graph = createGraphInstance(data, { collapsedIds: ['a'], filter: { roots: ['a'], maxHops: 0 } })
    expect(graph.has('node', 'c')).toBe(true)
    expect(graph.has('edge', 'a|reserve|b')).toBe(true)
    expect(graph.has('edge', 'retry')).toBe(true)
    expect(graph.has('node', 'retry')).toBe(false)
    expect(() => graph.update({ data: { ...data, nodes: [] } })).toThrow()
    expect(graph.has('node', 'b')).toBe(true)
    graph.update({ data: trimmed })
    expect(graph.has('node', 'b')).toBe(false)
    expect(graph.has('edge', 'retry')).toBe(false)
  })

  it('detaches navigation inputs, shares source data and commits a batch exactly once', () => {
    const graph = createGraphInstance(data)
    const first = graph.getSnapshot()
    const events: GraphChange[] = []
    const unsubscribe = graph.subscribe(event => {
      expect(graph.getSnapshot()).toBe(event.current)
      events.push(event)
    })
    const selectedIds = ['a','b','b']
    const filter = {roots:['c'],types:['service']}
    const current = graph.update({selectedIds,filter,mode:'3d',collapsedIds:['a','b','a']})
    selectedIds.pop()
    selectedIds.pop()
    filter.roots[0] = 'b'
    filter.types.push('app')
    expect(current).toEqual({
      revision:1,data,selectedIds:['a','b'],edgeId:null,mode:'3d',collapsedIds:['a'],
      filter:{roots:['c'],types:['service']},
    })
    expect(current.data).toBe(data)
    expect(first.selectedIds).toEqual([])
    expect(events).toEqual([{previous:first,current,changed:['mode','selectedIds','filter','collapsedIds'],source:'api'}])
    expect([current,current.selectedIds,current.collapsedIds,current.filter,current.filter?.types,
      current.filter?.roots,events[0],events[0].changed].every(Object.isFrozen)).toBe(true)
    expect(graph.update({mode:'3d',selectedIds:['a','b'],filter:{types:['service'],roots:['c']}})).toBe(current)
    expect(graph.update({})).toBe(current)
    unsubscribe()
    const nodes = graph.update({selectedIds:[]})
    expect(nodes.filter).toBe(current.filter)
    expect(nodes.collapsedIds).toBe(current.collapsedIds)
    expect(events).toHaveLength(1)
  })

  it('switches between generated edge ids and nodes, and reconciles references on replacement', () => {
    const graph = createGraphInstance(data,{filter:{roots:['c']},selectedIds:['a'],collapsedIds:['a']})
    expect(graph.update({edgeId:'a|reserve|b'})).toMatchObject({edgeId:'a|reserve|b',selectedIds:[]})
    expect(graph.update({selectedIds:['missing','c']})).toMatchObject({selectedIds:['c'],edgeId:null})
    graph.update({edgeId:'retry'})
    const listen = vi.fn()
    graph.subscribe(listen)
    expect(graph.update({data:trimmed})).toMatchObject({
      data:trimmed,selectedIds:[],edgeId:null,filter:{roots:[]},collapsedIds:[],
    })
    expect(listen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      changed:['data','edgeId','filter','collapsedIds'],
    }))
    expect(graph.update({data,selectedIds:['b']})).toMatchObject({selectedIds:['b'],filter:{roots:[]}})
  })

  it('keeps state and indexes intact after a rejected update', () => {
    const graph = createGraphInstance(data)
    const previous = graph.getSnapshot()
    const listen = vi.fn()
    graph.subscribe(listen)
    for (const patch of [
      {data:trimmed,filter:{maxHops:-1}}, {data:{...data,nodes:[data.nodes[0],data.nodes[0]]}},
      {edgeId:'retry',selectedIds:['a']}, {mode:'flat'}, {selectedIds:[null]}, {collapsedIds:'a'},
    ]) expect(() => graph.update(patch as GraphUpdate)).toThrow()
    expect(listen).not.toHaveBeenCalled()
    expect(graph.getSnapshot()).toBe(previous)
    expect(graph.update({edgeId:'retry'}).edgeId).toBe('retry')
  })

  it('rejects recursive publication without interrupting other subscribers or rolling back', () => {
    const graph = createGraphInstance(data)
    const stop = graph.subscribe(() => graph.update({mode:'2d'}))
    const listen = vi.fn()
    graph.subscribe(listen)
    expect(() => graph.update({mode:'3d'})).toThrow(AggregateError)
    expect(listen).toHaveBeenCalledTimes(1)
    expect(graph.getSnapshot().mode).toBe('3d')
    stop()
    expect(graph.update({mode:'2d'}).revision).toBe(2)
  })
})

describe('shared GraphCanvas bindings', () => {
  it('does not leak controlled fields into a shared instance or emit updates for a rejected reveal', () => {
    const instance = createGraphInstance(data)
    const local = vi.fn(), notify = vi.fn()
    const props = {instance,selectedId:'a',filter:null,collapsedIds:['a']}
    const state = bindGraphState(props,instance.getSnapshot(),{},local,notify)
    expect(state.request({mode:'3d',collapsedIds:[]})).toBe(false)
    expect(instance.getSnapshot().revision).toBe(0)
    expect(notify).not.toHaveBeenCalled()
    const change = {selectedIds:['b'],filter:{query:'test'},mode:'3d' as const}
    state.request(change)
    expect(notify).toHaveBeenCalledWith(change)
    expect(instance.getSnapshot()).toMatchObject({mode:'3d',selectedIds:[],filter:null})
    expect(local).not.toHaveBeenCalled()
    expect(() => bindGraphState({...props,data},instance.getSnapshot(),{},local,notify)).toThrow()
  })

  it('retains the legacy uncontrolled data API and reports existing callbacks', () => {
    const local = vi.fn(), notify = vi.fn(), onCollapse = vi.fn()
    const state = bindGraphState({data},undefined,{},local,notify,onCollapse)
    expect(state.collapsedIds).toBeUndefined()
    state.request({edgeId:'retry'})
    expect(local).toHaveBeenCalledWith({selectedIds:[],edgeId:'retry'})
    state.onCollapse!(['a'])
    expect(onCollapse).toHaveBeenCalledWith(['a'])
    expect(local).toHaveBeenCalledTimes(1)
  })
})
