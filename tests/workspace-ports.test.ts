import { describe, expect, it } from 'vitest'
import {
  createGraphWorkspace, createWorkspaceNodeCatalog, normalize, readGraphWorkspace, reconnectWorkspaceRelation,
  relationId, validate, validateWorkspaceConnection, validWorkspacePorts, workspacePortOffset, workspacePortRoute,
  type StrataData, type WorkspaceBox,
} from '../packages/core/src/headless.js'

function sample():StrataData {
  return {
    version:2,
    layers:[{ id:'0', name:'Payments' }],
    nodes:[
      { id:'a', label:'Orders', layer:'0', ports:{ outputs:['charge','retry'] } },
      { id:'b', label:'Bank', layer:'0', ports:{ inputs:['credit','debit'], outputs:['receipt'] } },
      { id:'c', label:'Log', layer:'0' },
    ],
    relations:[{ source:'a', target:'b', type:'payment', sourcePort:'charge', targetPort:'credit',
      attrs:{ currency:'CNY' }, label:'transfer' }],
  }
}

describe('named ports and reconnection', () => {
  it('keeps names through normalization, save, read and independent template copies', () => {
    const graph = sample(), {data} = normalize(graph)
    expect(data.nodes[1].ports).toEqual(graph.nodes[1].ports)
    expect(data.relations[0]).toMatchObject({sourcePort:'charge',targetPort:'credit'})
    const encoded = JSON.stringify(createGraphWorkspace(graph))
    expect(readGraphWorkspace(JSON.parse(encoded)).data).toEqual(graph)
    const template = { type:'payment', label:'Payment', style:{}, attrs:{}, ports:graph.nodes[1].ports }
    const result = createWorkspaceNodeCatalog([template]).at(-1)!
    expect(result.ports).toEqual(template.ports)
    expect(result.ports?.inputs).not.toBe(template.ports?.inputs)
    expect(validWorkspacePorts({ outputs:['ok'], inputs:undefined })).toBe(true)
  })

  it('rejects invalid port definitions and references at the graph boundary', () => {
    for (const ports of [null, {}, {inputs:undefined}, {inputs:[]}, {outputs:['same','same']},
      { inputs:['name\t'] }, { inputs:['A','B','C','D'] }, {outputs:['x'.repeat(25)]},
      {outputs:{includes:'not a function'}}, {inputs:['ok'], unknown:[]}]) {
      const graph = sample()
      Object.assign(graph.nodes[0], {ports})
      expect(validate(graph).some(i=>i.code==='bad-ports' && i.level==='error')).toBe(true)
      expect(() => createGraphWorkspace(graph)).toThrow()
    }
    const graph = sample()
    graph.relations[0].targetPort = 'receipt'
    expect(validate(graph)[0].code).toBe('bad-port-reference')
    expect(() => createGraphWorkspace(graph)).toThrow()
    expect(normalize(graph).data.relations).toHaveLength(0)
  })

  it('checks the resolved port pair, including implicit defaults and host constraints', () => {
    const data = sample(), rules = {allowParallel:false}
    expect(validateWorkspaceConnection(data,'a','b',rules)?.code).toBe('parallel')
    expect(validateWorkspaceConnection(data,'a','b',rules,{sourcePort:'retry'})).toBeUndefined()
    expect(validateWorkspaceConnection(data,'a','b',rules,{targetPort:'debit'})).toBeUndefined()
    expect(validateWorkspaceConnection(data,'a','b',rules,{targetPort:'receipt'})?.code).toBe('target-port')
    expect(validateWorkspaceConnection(data,'c','b',rules,{sourcePort:'charge'})?.code).toBe('source-port')
    expect(validateWorkspaceConnection(data,'a','b',{ checks:[({ports})=>ports.sourcePort+'-'+ports.targetPort] })?.message).toBe('charge-credit')
    expect(validateWorkspaceConnection(data,'b','a',{acyclic:true})?.code).toBe('cycle')
  })

  it('replaces exactly one edge at capacity, keeping its implicit identity, attributes and order', () => {
    const data = sample(), id = relationId(data.relations[0])
    const next = reconnectWorkspaceRelation(data,id,'a','b',
      {maxIncoming:1,maxOutgoing:1,maxRelations:1,allowParallel:false}, {sourcePort:'retry'})
    if (!next.ok) throw new Error(next.issue.message)
    expect(next.data.relations).toEqual([{...data.relations[0],id,sourcePort:'retry'}])
    const reverse = reconnectWorkspaceRelation(next.data,id,'b','a',{acyclic:true})
    if (!reverse.ok) throw new Error(reverse.issue.message)
    expect(reverse.data.relations[0]).toEqual({id,source:'b',target:'a',type:'payment',sourcePort:'receipt',attrs:{currency:'CNY'},label:'transfer'})
    expect(validate(reverse.data)).toEqual([])
    expect(data).toEqual(sample())
  })

  it('does not ignore other links or change data on unsuccessful reconnect', () => {
    const data = sample(), id = relationId(data.relations[0])
    data.relations.push({id:'copy',source:'a',target:'b',sourcePort:'retry'})
    const original = structuredClone(data)
    expect(reconnectWorkspaceRelation(data,id,'a','b',{allowParallel:false},{sourcePort:'retry'}))
      .toMatchObject({ok:false,issue:{code:'parallel'}})
    expect(reconnectWorkspaceRelation(data,id,'b','a',{acyclic:true})).toMatchObject({ok:false,issue:{code:'cycle'}})
    expect(reconnectWorkspaceRelation(data,'bad','b','a')).toMatchObject({ok:false,issue:{code:'missing-relation'}})
    expect(data).toEqual(original)
  })
})

describe('named port routes', () => {
  const card = (x:number,y=0) => ({x,y,w:146,h:60})
  const boxes = (x:number) => new Map<string,WorkspaceBox>([['a',card(0)],['b',card(x)]])
  it('uses exact port positions in both directions and rounds only curved turns', () => {
    const graph = sample(), edge = {...graph.relations[0],targetPort:'debit'}
    const orthogonal = workspacePortRoute(graph,edge,boxes(232),0,true)!
    expect(orthogonal.points[0]).toEqual({x:73,y:workspacePortOffset(0,2,60)})
    expect(orthogonal.end).toEqual({x:152,y:workspacePortOffset(1,2,60)})
    expect(orthogonal.d).not.toContain('Q')
    expect(workspacePortRoute(graph,edge,boxes(232))!.d).toContain('Q')
    expect(workspacePortRoute(graph,edge,boxes(-232))!.blocked).toBe(false)
    expect(workspacePortRoute(graph,{source:'b',target:'b'},boxes(232))!.blocked).toBe(false)
    expect(workspacePortRoute(graph,{source:'c',target:'a'},boxes(232))).toBeUndefined()
  })
  it('avoids crossed leads in narrow gaps and separates parallel edges', () => {
    const graph = sample(), edge = graph.relations[0]
    const narrow = workspacePortRoute(graph,edge,boxes(166))!
    expect(narrow.points.every((p,i)=>!i || p.x>=narrow.points[i-1].x)).toBe(true)
    const lanes = [-24,-12,0,12,24].map(lane=>workspacePortRoute(graph,edge,boxes(232),lane)!.d)
    expect(new Set(lanes).size).toBe(5)
    const obstacles = boxes(464)
    obstacles.set('c', card(232))
    const detour = workspacePortRoute(graph,edge,obstacles)!
    expect(detour.blocked).toBe(false)
    expect(detour.points.some(p => Math.abs(p.y)>30)).toBe(true)
  })
})
