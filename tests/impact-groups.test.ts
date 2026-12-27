import { describe, expect, it } from 'vitest'
import { panorama } from '../demo/src/data'
import { diffAfter, layered } from '../demo/src/dependency'
import { traceImpact, type ImpactResult } from '../packages/core/src/impact'
import { groupImpact } from '../packages/core/src/impact-groups'
import { resolve } from '../packages/core/src/resolve'
import type { StrataData } from '../packages/core/src/types'

const payments = { root: 'payments', direction: 'incoming', types: ['depends', 'reads', 'maps-to'] } as const

describe('groupImpact', () => {
  it('支付表变更前后按配置顺序汇总服务、看板和祖先组，保留原遍历顺序', () => {
    const before = layered(3)
    const after = diffAfter(before)
    for (const data of [before, after]) {
      const result = traceImpact(data, payments)
      const commerce = data === before ? ['billing', 'payment', 'order'] : ['billing', 'invoice', 'payment', 'order']
      expect(groupImpact(data, result, 'domain')).toEqual([
        { id: 'all', hits: [...commerce, 'sales_dashboard', 'gateway'], direct: [] },
        { id: 'operations', hits: [...commerce, 'gateway'], direct: [] },
        { id: 'core', hits: ['gateway'], direct: ['gateway'] },
        { id: 'commerce', hits: commerce, direct: commerce },
        { id: 'data', hits: ['sales_dashboard'], direct: ['sales_dashboard'] },
      ])
    }
  })

  it('仅统计返回的命中，截断时不补算其余节点且保留空组', () => {
    const data = layered(3)
    const result = traceImpact(data, { ...payments, maxResults: 1 })
    expect(result.truncated).toBe(true)
    expect(groupImpact(data, result, 'domain').map(g => g.hits)).toEqual([['billing'], ['billing'], [], ['billing'], []])
    expect(groupImpact(data, traceImpact(data, { ...payments, maxHops: 0 }), 'domain')).toEqual(
      data.groupings![0].groups.map(({ id }) => ({ id, hits: [], direct: [] })),
    )
  })

  it('收起的订单字段按原始字段 id 计数，继承表的领域和非布局分组维度', () => {
    const data = panorama()
    const result = traceImpact(data, { root: 'c:order', direction: 'outgoing', types: ['maps-to'] })
    const fields = result.hits.map(h => h.id)
    const { resolved } = resolve(data)
    expect(fields).toHaveLength(11)
    expect(fields.every(id => resolved.folded?.[id] === 'tbl:orders')).toBe(true)
    for (const [grouping, id] of [['domain', 'order'], ['system', 'trade']]) {
      expect(groupImpact(data, result, grouping).filter(g => g.hits.length)).toEqual([{ id, hits: fields, direct: fields }])
    }
  })

  it('显式归属优先，容器仍覆盖其子树，多个包含层与重复命中不会重复计数', () => {
    const data: StrataData = {
      version: 2, layers: [{ id: 'l', name: 'L' }],
      groupings: [{ id: 'g', groups: [
        { id: 'top', name: 'Top' },
        { id: 'first', name: 'First', parent: 'top' },
        { id: 'nested/second', name: 'Second', parent: 'top' },
      ] }],
      nodes: [
        { id: 'a', label: 'A', layer: 'l', groups: { g: 'first' } },
        { id: 'b', label: 'B', layer: 'l', groups: { g: 'nested/second' }, parent: 'a' },
        { id: 'c', label: 'C', layer: 'l', parent: 'b' },
        { id: 'd', label: 'D', layer: 'l' },
      ],
      relations: ['c', 'd'].map(target => ({ source: 'a', target, type: 'link' })),
    }
    const result = traceImpact(data, { root: 'a', direction: 'outgoing', types: ['link'] })
    result.hits.push(result.hits[0])
    const copy = structuredClone({ data, result })
    expect(groupImpact(data, result, 'g')).toEqual([
      { id: 'top', hits: ['c'], direct: [] },
      { id: 'first', hits: ['c'], direct: [] },
      { id: 'nested/second', hits: ['c'], direct: ['c'] },
    ])
    expect({ data, result }).toEqual(copy)
  })

  it('分组环和重复组定义不导致死循环或重复项，缺失父组不会生成新分组', () => {
    const data = layered(3)
    const groups = data.groupings![0].groups
    groups[0].parent = 'operations'
    groups[4].parent = 'missing'
    groups.push({ id: 'all', name: 'Duplicate' })
    const result = traceImpact(data, payments)
    const out = groupImpact(data, result, 'domain')
    expect(out.map(g => g.id)).toEqual(['all', 'operations', 'core', 'commerce', 'data'])
    expect(out[0].hits).toEqual(['billing', 'payment', 'order', 'gateway'])
    expect(out[1].hits).toEqual(out[0].hits)
    expect(out[4].hits).toEqual(['sales_dashboard'])
  })

  it('按维度解析同名组，原型属性不会被当作节点的分组信息', () => {
    const data = layered(3)
    data.groupings!.push({ id: 'constructor', groups: [{ id: 'commerce', name: 'Commerce' }, { id: '__proto__', name: 'Other' }] })
    const billing = data.nodes.find(n => n.id === 'billing')!
    billing.groups = { ...billing.groups, ['constructor']: '__proto__' }
    const out = groupImpact(data, traceImpact(data, payments), 'constructor')
    expect(out).toEqual([
      { id: 'commerce', hits: [], direct: [] },
      { id: '__proto__', hits: ['billing'], direct: ['billing'] },
    ])
  })

  it('拒绝不存在的维度、错误版本、错误结果结构和来自其他版本的节点', () => {
    const data = layered(3)
    const result = traceImpact(data, payments)
    expect(() => groupImpact(data, result, 'other')).toThrow(/grouping: other/)
    expect(() => groupImpact(data, result, null as never)).toThrow(TypeError)
    expect(() => groupImpact(null as never, result, 'domain')).toThrow(TypeError)
    expect(() => groupImpact({ ...data, version: 1 as never }, result, 'domain')).toThrow(TypeError)
    expect(() => groupImpact(data, null as never, 'domain')).toThrow(/impact result/)
    expect(() => groupImpact(data, { ...result, hits: [null] } as unknown as ImpactResult, 'domain')).toThrow(/hits\[0\]/)
    expect(() => groupImpact(data, { ...result, root: 'gone' }, 'domain')).toThrow(/root: gone/)
    expect(() => groupImpact(data, traceImpact(diffAfter(data), payments), 'domain')).toThrow(/hit: invoice/)
    data.nodes[0].parent = data.nodes[0].id
    expect(() => groupImpact(data, result, 'domain')).toThrow(TypeError)
  })
})
