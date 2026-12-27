import { describe, expect, it } from 'vitest'
import { diffAfter, layered } from '../demo/src/dependency'
import { traceImpact, type ImpactHit, type ImpactQuery, type ImpactResult } from '../packages/core/src/impact'
import { compareImpact, type ImpactDiff } from '../packages/core/src/impact-diff'

const hit = (id: string, distance: number, via: string, relation = via + '->' + id): ImpactHit => ({ id, distance, via, relation })
const result = (...hits: ImpactHit[]): ImpactResult => ({ root: 'root', truncated: false, hits })
const base = result(hit('a', 1, 'root'), hit('b', 1, 'root'), hit('c', 2, 'a'), hit('d', 3, 'c'), hit('e', 4, 'd'))

describe('compareImpact', () => {
  it('支付表两版只新增发票服务，移除无关搜索依赖不影响证据', () => {
    const data = layered(3)
    const query: ImpactQuery = { root: 'payments', direction: 'incoming', types: ['maps-to', 'reads', 'depends'] }
    const before = traceImpact(data, query)
    const after = traceImpact(diffAfter(data), query)
    const diff: ImpactDiff = compareImpact(before, after)
    expect(diff).toEqual({
      added: ['invoice'], removed: [], changed: [],
      unchanged: ['billing', 'payment', 'order', 'sales_dashboard', 'gateway'],
    })
    expect(compareImpact(after, before)).toEqual({ ...diff, added: [], removed: ['invoice'] })
  })

  it('只替换上游平行边的关系 id，所有下游节点都应标为变化', () => {
    const after = structuredClone(base)
    after.hits[0].relation = 'parallel'
    expect(compareImpact(base, after)).toEqual({ added: [], removed: [], changed: ['a', 'c', 'd', 'e'], unchanged: ['b'] })
  })

  it('前驱变化但距离和末边 id 不变，也要传播到间接依赖', () => {
    const after = structuredClone(base)
    after.hits[2].via = 'b'
    expect(compareImpact(base, after)).toEqual({ added: [], removed: [], changed: ['c', 'd', 'e'], unchanged: ['a', 'b'] })
  })

  it('捷径改变距离，新增、移除与路径变化各自独立，按各版命中顺序返回', () => {
    const before = result(...base.hits, hit('gone', 1, 'root'))
    const after = result(hit('z', 1, 'root'), hit('b', 1, 'root'), hit('c', 1, 'root'), hit('x', 1, 'root'), hit('d', 2, 'c'), hit('e', 3, 'd'))
    expect(compareImpact(before, after)).toEqual({ added: ['z', 'x'], removed: ['a', 'gone'], changed: ['c', 'd', 'e'], unchanged: ['b'] })
    expect(compareImpact(result(), result())).toEqual({ added: [], removed: [], changed: [], unchanged: [] })
  })

  it('结果顺序本身不构成证据变化，输入保持不变', () => {
    const after = result(...base.hits.toReversed())
    const snapshot = structuredClone(after)
    expect(compareImpact(base, after)).toEqual({ added: [], removed: [], changed: [], unchanged: ['e', 'd', 'c', 'b', 'a'] })
    expect(after).toEqual(snapshot)
  })

  it('逆序长链无需递归或为每个结果重建路径', () => {
    const count = 20_000
    const chain = Array.from({ length: count }, (_, i) => hit(String(i), i + 1, i ? String(i - 1) : 'root'))
    const after = chain.toReversed()
    after[count - 1] = hit('0', 1, 'root', 'replacement')
    const diff = compareImpact(result(...chain), result(...after))
    expect(diff.changed).toHaveLength(count)
    expect(diff.changed[0]).toBe('19999')
    expect(diff.changed.at(-1)).toBe('0')
    expect(diff.unchanged).toEqual([])
  })

  it('不同起点和任一版截断时不推断增删', () => {
    expect(() => compareImpact(base, { ...result(), root: 'elsewhere' })).toThrow(/different roots/)
    expect(() => compareImpact(base, { ...base, root: 'elsewhere' })).toThrow(/different roots/)
    const partial = { ...base, truncated: true }
    expect(() => compareImpact(base, partial)).toThrow(/truncated/)
    expect(() => compareImpact(partial, base)).toThrow(/truncated/)
  })

  const broken: [string, unknown][] = [
    ['空输入', null],
    ['缺截断标记', { root: 'root', hits: [] }],
    ['缺命中列表', { root: 'root', truncated: false }],
    ['坏命中', { ...base, hits: [null] }],
    ['缺关系 id', result(hit('a', 1, 'root', ''))],
    ['重复节点', result(hit('a', 1, 'root'), hit('a', 1, 'root', 'other'))],
    ['重复关系', result(hit('a', 1, 'root', 'dup'), hit('b', 1, 'root', 'dup'))],
    ['起点混入结果', result(hit('root', 1, 'root'))],
    ['孤立前驱', result(hit('a', 2, 'unknown'))],
    ['自环', result(hit('a', 1, 'a'))],
    ['前驱成环', result(hit('a', 2, 'b'), hit('b', 1, 'a'))],
    ['不连续的距离', result(hit('a', 1, 'root'), hit('b', 3, 'a'))],
    ['非整数距离', result(hit('a', 1.5, 'root'))],
    ['非有限距离', result(hit('a', NaN, 'root'))],
  ]
  it.each(broken)('两版都检查%s，包括只在一侧出现的节点', (_, input) => {
    expect(() => compareImpact(input as ImpactResult, result())).toThrow(TypeError)
    expect(() => compareImpact(result(), input as ImpactResult)).toThrow(TypeError)
  })
})
