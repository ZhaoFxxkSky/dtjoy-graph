import { describe, expect, it, vi } from 'vitest'
import { spatialAppearance } from '../packages/core/src/bindings/graph/appearance'
import { graphFocus } from '../packages/core/src/bindings/graph/focus'
import type { GraphFrame, GraphPhase } from '../packages/core/src/bindings/graph/types'
import type { EdgeLook, NodeLook, StrataData } from '../packages/core/src/types'

const data: StrataData = {
  version: 2, layers: [{id:'service', name:'Service'}, {id:'store', name:'Store'}],
  nodes: [{id:'a', type:'api', layer:'service', label:{en:'Orders','zh-CN':'订单'}},
    {id:'b', layer:'store', label:'Stock'}],
  relations: [{id:'query', type:'calls', source:'a', target:'b'}],
}
const frame: GraphFrame = { mode:'3d', source:data, data, light:true, selectedIds:[], locale:'zh-CN' }

function render(props: Partial<GraphFrame>, reduced = false) {
  const appearance = spatialAppearance({...frame,...props})
  const node = {label:{text:'Orders'}} as NodeLook
  const edge = {arc:5} as EdgeLook
  const paint = () => {
    appearance.paintNode(node, 'a', true, '#123456')
    appearance.paintEdge(edge, 'query', 'a', 'b', true, reduced)
  }
  paint()
  return {node, edge, paint}
}

describe('GraphCanvas spatial projection', () => {
  it('resolves localized glyphs and styled arcs once per update without calling SVG functions', () => {
    const spatial = vi.fn(() => ({label:'Orders API', badge:'v2', color:'#884422', scale:2, ring:true}))
    const svg = vi.fn()
    const {node, edge, paint} = render({
      tokens:{layerColors:['#007766']},
      extensions:{
        nodes:new Map([['api',{render:svg, spatial}]]),
        edges:new Map([['calls',{overlay:svg, style:{color:'#554499', width:2, pattern:'dashed', flow:'normal'},
          spatial: () => ({arc:3, width:3})}]]),
      },
    })
    paint()
    expect(spatial).toHaveBeenCalledOnce()
    expect(spatial).toHaveBeenCalledWith(expect.objectContaining({name:'订单', color:'#007766', readOnly:true, selected:false}))
    expect(svg).not.toHaveBeenCalled()
    expect(node).toMatchObject({color:'#884422', scale:4.6, badge:'v2', label:{text:'Orders API'}, ring:{color:'#884422'}})
    expect(edge).toMatchObject({colorA:'#554499', colorB:'#554499', width:3, dash:true, arc:3, flow:1})
  })

  it('gives per-id colors and line styles priority, highlighting both ends of a selected relation', () => {
    const {node, edge} = render({
      edgeId:'query', selectedIds:['a'], nodeStyles:new Map([['a',{color:'#bb0088'}]]),
      edgeStyles:new Map([['query',{color:'#885544', width:5, flow:'off', pattern:'solid'}]]),
      extensions:{
        nodes:new Map([['api',{spatial: p => ({color:'#112233', label:p.highlighted && !p.selected ? 'endpoint' : ''})}]]),
        edges:new Map([['calls',{style:{pattern:'dashed'}, spatial: p => ({arc:p.selected ? 7 : 1, width:6})}]]),
      },
    })
    expect(node).toMatchObject({color:'#bb0088', label:{text:'endpoint'}, ring:{color:'#bb0088'}})
    expect(edge).toMatchObject({colorA:'#885544', width:5, dash:false, flow:0, arc:7, alpha:1})
  })

  it('keeps a selected node and its incident links visible without enabling motion against preferences', () => {
    const props = {selectedIds:['a'], tokens:{accent:'#445588'}}
    const {node, edge} = render(props)
    expect(node.color).toBe('#2462ae')
    expect(node.scale).toBeGreaterThan(2.3)
    expect(edge).toMatchObject({colorA:'#445588', width:2.6, flow:1})
    expect(render(props, true).edge.flow).toBe(0)
    expect(render({...props, motion:false}).edge.flow).toBe(0)
    expect(render({...props, motion:{flow:false}}).edge.flow).toBe(0)
    expect(render({...props, showEdges:false}).edge.alpha).toBe(0)
  })

  it('respects explicit path edges and rejects non-finite geometry or unresolved CSS color inputs', () => {
    const {node,edge} = render({
      pathIds:['a','b'], pathRelations:[], tokens:{layerColors:['var(--custom)']},
      extensions:{
        nodes:new Map([['api',{spatial: () => ({scale:NaN, color:'none'})}]]),
        edges:new Map([['calls',{spatial: () => ({arc:Infinity, width:NaN})}]]),
      },
    })
    expect(node).toMatchObject({color:'#2462ae', scale:2.3, ring:{alpha:1}})
    expect(edge).toMatchObject({width:1.4, arc:5, flow:0, alpha:.65})
  })

  it.each([['slow',3.8], ['normal',2.3], ['fast',1.2]] as const)('matches %s SVG traversal time on a dotted arc', (flow, seconds) => {
    const {edge} = render({edgeStyles:new Map([['query',{pattern:'dotted', flow}]])})
    expect(edge).toMatchObject({dash:true, dotted:true, flow:1})
    expect(edge.flowPeriod! / 3).toBeCloseTo(seconds)
  })
})

describe('cross-projection focus', () => {
  it('transfers the last successful request once, dropping it when the projected data changes', () => {
    const focus = graphFocus({current:() => frame, phase:() => '2d', flat:id => id !== 'absent', space:() => undefined})
    expect(focus.focusNode('a')).toBe(true)
    expect(focus.focusNode('b')).toBe(true)
    expect(focus.focusNode('absent')).toBe(false)
    expect(focus.takeDestination()).toBe('b')
    expect(focus.takeDestination()).toBeUndefined()
    focus.focusNode('a')
    focus.reconcile(frame, {...frame, collapsedIds:['a']})
    expect(focus.takeDestination()).toBeUndefined()
    focus.focusNode('b')
    focus.reconcile(frame, {...frame, data:{...data, nodes:[data.nodes[0]]}})
    expect(focus.takeDestination()).toBeUndefined()
  })

  it('focuses a visible 3D node and prepares the 2D endpoint only when accepted', () => {
    const flat = vi.fn(() => true), spatial = vi.fn((id: string) => id === 'a')
    let phase: GraphPhase = 'opening'
    const focus = graphFocus({current:() => frame, phase:() => phase, flat, space:() => ({focus:spatial})})
    expect(focus.focusNode('a')).toBe(false)
    expect(spatial).not.toHaveBeenCalled()
    phase = '3d'
    expect(focus.focusNode('absent')).toBe(false)
    expect(flat).not.toHaveBeenCalled()
    expect(focus.focusNode('a', 350)).toBe(true)
    expect(spatial).toHaveBeenLastCalledWith('a', 350)
    expect(flat).toHaveBeenCalledWith('a', 0)
    expect(() => focus.focusNode('a', -1)).toThrow(RangeError)
  })
})
