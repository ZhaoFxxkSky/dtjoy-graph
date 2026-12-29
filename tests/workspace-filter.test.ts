import { describe, expect, it } from 'vitest'
import { filterWorkspace, validate, type StrataData, type WorkspaceFilter } from '../packages/core/src/headless'

const data: StrataData = {
  version:2,
  layers:[{id:'app',name:'App'},{id:'service',name:'Services'},{id:'db',name:'DB'}],
  groupings:[{id:'owner',name:'Owner',groups:[{id:'team',name:'Team'}]}],
  nodes:[
    {id:'archive',label:'Archive',layer:'db'},
    {id:'checkout',label:'Checkout',layer:'app',type:'page'},
    {id:'billing',label:'Billing',layer:'service',type:'api',groups:{owner:'team'}},
    {id:'settle',label:'Settle',layer:'service',type:'api',parent:'billing'},
    {id:'refund',label:{en:'Refund','zh-CN':'退款处理'},layer:'service',type:'job',parent:'settle',ports:{outputs:['out']}},
    {id:'store',label:'Ledger',layer:'db',type:'table'},
  ],
  relations:[
    {id:'start',source:'checkout',target:'billing',type:'call'},
    {id:'call',source:'billing',target:'settle',type:'call'},
    {id:'retry',source:'billing',target:'settle',type:'retry'},
    {id:'return',source:'settle',target:'refund',type:'call'},
    {id:'write',source:'refund',sourcePort:'out',target:'store',type:'write'},
    {id:'sync',source:'store',target:'billing',type:'sync'},
    {id:'audit',source:'store',target:'archive'},
  ],
}

const ids = (f:WorkspaceFilter) => filterWorkspace(data,f).data.nodes.map(n => n.id)
describe('filterWorkspace', () => {
  it('intersects conditions, unions each dimension and keeps source order, port names and group inheritance', () => {
    const original = structuredClone(data)
    const result = filterWorkspace(data,{layers:['service','db'],types:['table','job']})
    expect(result.data.nodes.map(n => n.id)).toEqual(['refund','store'])
    expect(result.data.nodes[0]).toMatchObject({groups:{owner:'team'}})
    expect(result.data.nodes[0]).not.toHaveProperty('parent')
    expect(result.data.relations).toEqual([data.relations[4]])
    expect(result.data.layers).toEqual(data.layers)
    expect(result.hiddenIds).toEqual(['archive','checkout','billing','settle'])
    expect(result.distances.size).toBe(0)
    expect(validate(result.data).filter(i => i.level === 'error')).toEqual([])
    expect(data).toEqual(original)
    expect(ids({query:'退处',fuzzy:true})).toEqual(['refund'])
    expect(ids({query:'rfnd'})).toEqual([])
  })
  it('uses shortest distances from all eligible roots and stops on cycles', () => {
    const result = filterWorkspace(data,{roots:['store','checkout','store','missing'],direction:'outgoing',maxHops:5})
    expect(Object.fromEntries(result.distances)).toEqual({store:0,checkout:0,archive:1,billing:1,settle:2,refund:3})
    expect(result.hiddenIds).toEqual([])
    expect(result.data).toEqual(data)
    expect(ids({roots:['billing'],direction:'incoming'})).toEqual(['checkout','billing','store'])
    expect(ids({roots:['billing'],maxHops:0})).toEqual(['billing'])
    expect(ids({roots:['billing']})).toEqual(['checkout','billing','settle','store'])
  })
  it('does not traverse excluded edges or invent shortcuts through a hidden node', () => {
    const f = {roots:['checkout'],direction:'outgoing',maxHops:5} as const
    expect(ids({...f,types:['page','job','table']})).toEqual(['checkout'])
    expect(ids({...f,relationTypes:['call']})).toEqual(['checkout','billing','settle','refund'])
    expect(ids({...f,relationTypes:[]})).toEqual(['checkout'])
    expect(ids({...f,layers:['service']})).toEqual([])
    expect(filterWorkspace(data,{relationTypes:['call','retry'],types:['api']}).data.relations.map(r=>r.id))
      .toEqual(['call','retry'])
    expect(filterWorkspace(data,{relationTypes:[]}).data.relations).toEqual([])
  })
  it('keeps absent and empty lists distinct and handles expired selections', () => {
    expect(ids({})).toHaveLength(6)
    for (const f of [{roots:['removed']},{roots:[]},{layers:[]},{types:[]}]) expect(ids(f)).toEqual([])
    expect(ids({roots:['removed','checkout']})).toEqual(['checkout','billing'])
  })
  it('rejects invalid conditions and malformed graphs before filtering', () => {
    for (const maxHops of [NaN,Infinity,-1,0.5]) expect(() => filterWorkspace(data,{maxHops})).toThrow(RangeError)
    for (const f of [{direction:'in'},{roots:'checkout'},{relationTypes:[1]},{layers:[3]}]) {
      expect(() => filterWorkspace(data,f as WorkspaceFilter)).toThrow(TypeError)
    }
    expect(() => filterWorkspace({...data,nodes:data.nodes.slice(1)},{roots:[]})).toThrow(TypeError)
  })
})
