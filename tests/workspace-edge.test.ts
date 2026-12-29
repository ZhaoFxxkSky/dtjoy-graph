import { describe, expect, it, vi } from 'vitest'
import {
  copyWorkspaceSelection, createGraphWorkspace, createWorkspaceHistory, editWorkspaceEdges, manualWorkspaceRoute,
  mergeGraphWorkspaces, readGraphWorkspace, relationId, WorkspaceReconnectError, type StrataData, type WorkspaceEdgeEdit,
  type WorkspaceEdgeStyle,
} from 'dtjoy-graph/headless'

const data: StrataData = {
  version:2, layers:[{id:'base',name:'Services'}],
  nodes:['a','b','c'].map(id => ({ id, label:id, layer:'base' })),
  relations:[{id:'call',source:'a',target:'b',label:'Write',type:'sync'}, {source:'b',target:'c'}],
}
const call = data.relations[0], other = relationId(data.relations[1])
const boxes = new Map([['a',{x:0,y:0,w:100,h:60}], ['b',{x:400,y:0,w:100,h:60}], ['c',{x:200,y:0,w:100,h:60}]])
const waypoints = [{x:200,y:-100}]
const styles = new Map<string, WorkspaceEdgeStyle>([['call',{width:3,pattern:'dashed',waypoints}]])

describe('controlled edge editing', () => {
  it('deduplicates ids, keeps unedited fields, and separates clearing paint from resetting routes', () => {
    const first = editWorkspaceEdges(data, styles, ['call',other,'call'], {style:{width:3}})
    expect(first.ids).toEqual(['call',other])
    expect(first.changedIds).toEqual([other])
    expect(first.data).toBe(data)
    expect(first.edgeStyles.get('call')).toBe(styles.get('call'))
    const second = editWorkspaceEdges(data, first.edgeStyles, first.ids, {style:null})
    expect(second.edgeStyles).toEqual(new Map([['call',{waypoints}]]))
    expect(editWorkspaceEdges(data,second.edgeStyles,['call'],{waypoints:null}).edgeStyles.size).toBe(0)
    expect(editWorkspaceEdges(data,undefined,[other],{waypoints:null}).changedIds).toEqual([])
    expect(styles.get('call')).toMatchObject({width:3,pattern:'dashed'})
  })

  it('can reconnect and restyle atomically, even with an implicit relation id', () => {
    const result = editWorkspaceEdges(data, styles, [other], {
      reconnect:{source:'b',target:'a'}, style:{color:'#083f52'}, waypoints,
    }, {maxRelations:2,maxOutgoing:1})
    expect(result.data.relations[1]).toEqual({id:other,source:'b',target:'a'})
    expect(result.edgeStyles.get(other)).toEqual({color:'#083f52',waypoints})
    expect(result.edgeStyles.get(other)!.waypoints![0]).not.toBe(waypoints[0])
    expect(data.relations[1]).toEqual({source:'b',target:'c'})
    expect(styles.has(other)).toBe(false)
    expect(editWorkspaceEdges(data,styles,['call'],{reconnect:{source:'a',target:'b'}}).changedIds).toEqual([])
  })

  it('checks named ports and cycles before publishing any paint or path', () => {
    const graph = structuredClone(data)
    graph.nodes[2].ports = {inputs:['primary','backup']}
    const edit = (targetPort:string) => editWorkspaceEdges(graph, styles, ['call'], {
      reconnect:{source:'a',target:'c',targetPort}, style:{pattern:null},
    }, {allowParallel:false,acyclic:true})
    expect(edit('backup').data.relations[0]).toEqual({...call,target:'c',targetPort:'backup'})
    expect(edit('backup').edgeStyles.get('call')).toEqual({width:3,waypoints})
    expect(() => edit('bogus')).toThrow(WorkspaceReconnectError)
    expect(() => editWorkspaceEdges(data,styles,['call'],{
      reconnect:{source:'c',target:'b'}, style:null,
    }, {acyclic:true})).toThrow(expect.objectContaining({issue:expect.objectContaining({code:'cycle'})}))
    expect(graph.relations).toEqual(data.relations)
    expect(styles.get('call')?.pattern).toBe('dashed')
  })

  it('rejects ambiguous selections, unknown keys, getters and malformed paint', () => {
    const run = (ids:string[], change:unknown) => editWorkspaceEdges(data,styles,ids,change as WorkspaceEdgeEdit)
    for (const ids of [[], ['call','missing'], ['call',other]]) expect(() => run(ids,{waypoints})).toThrow(TypeError)
    const get = vi.fn()
    for (const change of [new Date(), {foo:1}, {style:{width:7}}, {style:{waypoints}}, {style:{flow:'broken'}},
      {reconnect:{source:'a',target:'b',targetPort:null}}, Object.defineProperty({}, 'style', {get,enumerable:true})]) {
      expect(() => run(['call'],change)).toThrow(TypeError)
    }
    expect(get).not.toHaveBeenCalled()
  })

  it('bounds and validates control points on both edit and import without executing getters', () => {
    const get = vi.fn()
    const file = createGraphWorkspace(data)
    const valid = Array.from({length:16}, (_,i) => ({x:100000,y:-100000+i}))
    expect(editWorkspaceEdges(data,styles,['call'],{waypoints:valid}).edgeStyles.get('call')?.waypoints).toEqual(valid)
    for (const points of [[], [...valid,...waypoints], [null], [{x:1}], [{x:1,y:NaN}], [{x:100001,y:0}],
      [{x:'1',y:2}], new Array(1), [Object.defineProperty({y:2},'x',{get,enumerable:true})]]) {
      expect(() => editWorkspaceEdges(data,styles,['call'],{waypoints:points as typeof waypoints})).toThrow(TypeError)
      expect(() => readGraphWorkspace({...file,edgeStyles:[{id:'call',waypoints:points}]})).toThrow(TypeError)
    }
    expect(get).not.toHaveBeenCalled()
  })

  it('persists and undoes topology, color and route as one operation', () => {
    const before = createGraphWorkspace(data)
    const history = createWorkspaceHistory(before)
    const result = editWorkspaceEdges(data,undefined,['call'],{
      reconnect:{source:'a',target:'c'},style:{flow:'slow'},waypoints,
    })
    const file = createGraphWorkspace(result.data,{edgeStyles:result.edgeStyles})
    history.commit(file,0)
    const loaded = readGraphWorkspace(JSON.parse(JSON.stringify(history.snapshot())))
    expect(loaded.view.edgeStyles).toEqual(result.edgeStyles)
    expect(loaded.data.relations[0]).toMatchObject({...call,target:'c'})
    history.undo(1)
    expect(history.snapshot()).toEqual(before)
    history.redo(2)
    expect(history.snapshot()).toEqual(file)
  })

  it('translates copied bends with their nodes and leaves external edges alone', () => {
    const view = {positions:boxes,edgeStyles:styles,nodeStyles:new Map()}
    const copy = copyWorkspaceSelection(data,view,['a','b'])
    const p = copy.view.positions.get(copy.ids[0])!
    expect(copy.view.edgeStyles?.get('call-copy')?.waypoints).toEqual([{x:p.x+200,y:p.y-100}])
    expect(copy.view.edgeStyles?.size).toBe(2)
    expect(copyWorkspaceSelection(data,view,['a']).view.edgeStyles).toBe(styles)
    expect(waypoints).toEqual([{x:200,y:-100}])
  })

  it('merges independent changes but reports simultaneous edits to the same path', () => {
    const save = (style:WorkspaceEdgeStyle) => createGraphWorkspace(data,{edgeStyles:new Map([['call',style]])})
    const base = save({width:2}), local = save({width:2,waypoints})
    const merged = mergeGraphWorkspaces(base,local,save({width:4}))
    expect(merged.workspace).toEqual(save({width:4,waypoints}))
    expect(mergeGraphWorkspaces(base,local,save({width:2,waypoints:[{x:100,y:50}]})).conflicts).toHaveLength(1)
  })
})

describe('manual routing', () => {
  it('clips diagonal segments to card edges and reports crossings without rerouting them', () => {
    const clear = manualWorkspaceRoute(data,call,boxes,waypoints)!
    expect(clear.points).toEqual([{x:50,y:-25},...waypoints,{x:350,y:-25}])
    expect(clear.angle).toBeCloseTo(26.56505)
    expect(clear.blocked).toBe(false)
    expect(clear.obstacleIds).toEqual(['c'])
    expect(manualWorkspaceRoute(data,call,boxes,[{x:200,y:5}])?.blocked).toBe(true)
    expect(manualWorkspaceRoute(data,call,boxes,undefined)).toBeUndefined()
    expect(manualWorkspaceRoute(data,{...call,source:'c'},boxes,waypoints,structuredClone(data))).toBeUndefined()
  })

  it('keeps named endpoints horizontal through manual turns', () => {
    const graph = structuredClone(data)
    graph.nodes[0].ports = {outputs:['top','bottom']}
    graph.nodes[1].ports = {inputs:['entry']}
    const path = manualWorkspaceRoute(graph,{...call,sourcePort:'bottom'},boxes,waypoints)!
    expect(path.points).toEqual([{x:50,y:11},{x:66,y:11},...waypoints,{x:327,y:0},{x:343,y:0}])
    expect(path.angle).toBe(0)
    expect(path.blocked).toBe(false)
  })
})
