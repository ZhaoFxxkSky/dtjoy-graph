import { describe, expect, it, vi } from 'vitest'
import {
  createWorkspaceNodeCatalog, validateWorkspaceConnection as validate, workspaceNodeTemplates,
  type StrataData, type WorkspaceConnectionRules, type WorkspaceNodeTemplate,
} from '../packages/core/src/headless.js'

function graph(): StrataData {
  return {
    version: 2,
    layers: [{ id: 'a', name: 'A' }],
    nodes: ['a', 'b', 'c', 'd', 'e', 'z'].map(id => ({ id, label: id, layer: 'a' })),
    relations: [['a', 'b'], ['a', 'b'], ['b', 'c'], ['d', 'e'], ['e', 'd']]
      .map(([source, target], i) => ({ id: 'id' + i, source, target })),
  }
}
describe('workspace connection constraints', () => {
  it('allows loops and parallel edges unless restricted, validates endpoints first', () => {
    const data = graph()
    expect(validate(data, 'a', 'a')).toBeUndefined()
    expect(validate(data, 'a', 'b')).toBeUndefined()
    expect(validate(data, 'x', 'x', { allowSelf:false })?.code).toBe('missing-source')
    expect(validate(data, 'a', 'x')?.code).toBe('missing-target')
    expect(validate(data, 'a', 'a', { allowSelf:false })?.code).toBe('self')
    const rules = { allowParallel: false, locale: 'zh-CN' } as const
    expect(validate(data, 'a', 'b', rules)).toEqual({
      code: 'parallel', from: 'a', to: 'b', message: '这两个节点已有同向连线。',
    })
    expect(validate(data, 'b', 'a', rules)).toBeUndefined()
  })
  it('checks reachability only on the proposed path and terminates on existing cycles', () => {
    const data = graph(), acyclic = { acyclic:true }
    expect(validate(data, 'c', 'a', acyclic)?.code).toBe('cycle')
    expect(validate(data, 'a', 'a', acyclic)?.code).toBe('cycle')
    expect(validate(data, 'a', 'c', acyclic)).toBeUndefined()
    expect(validate(data, 'c', 'd', acyclic)).toBeUndefined()
    expect(validate(data, 'z', 'c', acyclic)).toBeUndefined()
    expect(data).toEqual(graph())
  })
  it('traverses long dependency chains without recursive calls', () => {
    const data = graph()
    data.nodes = Array.from({ length:15000 }, (_, i) => ({ id:String(i), label:'', layer:'a' }))
    data.relations = data.nodes.slice(1).map(({ id }, i) => ({ source:String(i), target:id }))
    expect(validate(data, '14999', '0', { acyclic:true })?.code).toBe('cycle')
  })
  it('counts all original edges for limits and reports configuration problems', () => {
    const data = graph()
    expect(validate(data, 'a', 'b', { maxOutgoing: 2 })?.code).toBe('outgoing-limit')
    expect(validate(data, 'a', 'b', { maxIncoming: 2 })?.code).toBe('incoming-limit')
    expect(validate(data, 'a', 'b', { maxOutgoing: 3, maxIncoming: 3, maxRelations:6 })).toBeUndefined()
    expect(validate(data, 'z', 'a', { maxOutgoing: 0 })?.code).toBe('outgoing-limit')
    expect(validate(data, 'z', 'a', { maxRelations:5 })?.code).toBe('relation-limit')
    for (const limit of [-1, .25, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(validate(data, 'z', 'a', { maxIncoming:limit })?.code).toBe('invalid-limit')
    }
  })
  it('passes original endpoints to ordered host checks and stops on the first rejection', () => {
    const data = graph(), after = vi.fn()
    const rules: WorkspaceConnectionRules = { allowParallel:false, checks:[
      ({ source, target, data: input, locale }) => {
        expect(input).toBe(data)
        expect(source).toBe(data.nodes[2])
        expect(target).toBe(data.nodes[0])
        expect(locale).toBe('en')
        return undefined
      },
      () => 'Forbidden direction', after,
    ] }
    expect(validate(data, 'a', 'b', rules)?.code).toBe('parallel')
    expect(validate(data, 'c', 'a', rules)).toEqual({ code:'custom', from:'c', to:'a', message:'Forbidden direction' })
    expect(after).not.toHaveBeenCalled()
    expect(validate(data, 'a', 'a', { checks:[() => { throw new Error('internal') }] })?.code).toBe('check-failed')
    expect(validate(data, 'a', 'a', { checks:[() => ' '] })?.code).toBe('check-failed')
  })
})

describe('business node catalog', () => {
  const template = (): WorkspaceNodeTemplate => ({
    type:'risk.check', label:'  风控  ', style:{ icon:'cloud', shape:'rect', color:'#123456' },
    attrs:{ version:1, rules:[{ amount:5 }] },
  })
  it('uses the eight defaults and makes independent copies of nested values', () => {
    const host = template()
    const catalog = createWorkspaceNodeCatalog([host], 'zh-CN')
    expect(catalog.slice(0,8)).toEqual(workspaceNodeTemplates('zh-CN'))
    const entry = catalog[8]
    expect(entry.label).toBe('风控')
    expect(entry.attrs.rules).not.toBe(host.attrs.rules)
    expect(entry.style).not.toBe(host.style)
    entry.style.color = '#556677'
    expect(createWorkspaceNodeCatalog([host])[8].style.color).toBe('#123456')
    expect(host).toEqual(template())
  })
  it('rejects duplicate ids and malformed names, styles and attributes', () => {
    const host = template()
    expect(() => createWorkspaceNodeCatalog([host,host], 'zh-CN')).toThrow(/已存在/)
    for (const patch of [
      { type:'app' }, { type:' ' }, { type:'my node' }, { type:'x'.repeat(65) }, { label:'' },
      { label:'x'.repeat(81) }, { style:{ color:'red' } }, { style:{ icon:'bad' } },
      { attrs:{ ok:NaN } }, { attrs:new Map() }, { attrs:[] }, { attrs:undefined },
    ]) expect(() => createWorkspaceNodeCatalog([{ ...host,...patch } as WorkspaceNodeTemplate])).toThrow()
  })
  it('does not execute getters or conversion hooks, handles arbitrary JSON keys', () => {
    const host = template(), getter = vi.fn(() => 'value')
    Object.defineProperty(host.attrs, 'value', { get:getter, enumerable:true })
    expect(() => createWorkspaceNodeCatalog([host])).toThrow()
    expect(getter).not.toHaveBeenCalled()
    const attrs = JSON.parse('{"__proto__":{"data":true},"constructor":"ok"}')
    const entry = createWorkspaceNodeCatalog([{ ...template(), type:'__proto__', attrs }])[8]
    expect(entry.attrs).toEqual(attrs)
    expect(Object.getPrototypeOf(entry.attrs)).toBe(Object.prototype)
  })
})
