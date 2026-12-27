import { describe, expect, it, vi } from 'vitest'
import { createImpactReport, impactPath, readImpactReport, type ImpactQuery, type ImpactReport, type StrataData } from '../packages/core/src/headless'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'L', name: 'Internal layer' }],
  nodes: ['a', 'b', 'c'].map((id) => ({ id, layer: 'L', label: 'Private label', attrs: { secret: true } })),
  relations: [
    { source: 'a', target: 'b', type: 'reads', label: 'Private relation', attrs: { secret: true } },
    { source: 'b', target: 'c', type: 'reads', id: 'bc' },
  ],
}
const query: ImpactQuery = { root: 'c', direction: 'incoming', types: ['reads'] }
const revision = 'catalog-42'
const report = () => createImpactReport(data, query, revision, 'a')
const read = (value: unknown) => readImpactReport(value, data, revision)

describe('影响报告', () => {
  it('导出只保留标识、查询规则、命中证据与指定的焦点，支持 JSON 往返', () => {
    const types = ['reads']
    const extended = { ...query, types, attrs: { confidential: true } }
    const snapshot: ImpactReport = createImpactReport(data, extended, revision, 'a')
    types[0] = 'other'
    extended.root = 'a'
    expect(snapshot).toStrictEqual({
      format: 1, revision, selected: 'a', query,
      result: { root: 'c', truncated: false, hits: [
        { id: 'b', distance: 1, via: 'c', relation: 'bc' },
        { id: 'a', distance: 2, via: 'b', relation: 'a|reads|b' },
      ] },
    })
    const original = JSON.parse(JSON.stringify(snapshot))
    const parsed = read(original)
    expect(parsed).toEqual(snapshot)
    expect(impactPath(parsed.result, parsed.selected!)).toEqual(['c', 'b', 'a'])
    original.result.hits[0].via = 'bad'
    original.query.types.pop()
    expect(parsed).toStrictEqual(snapshot)
  })

  it('可省略选择，保留零上限与截断标记，拒绝起点和未返回的目标', () => {
    const limited = { ...query, maxHops: 0, maxResults: 0 }
    const snapshot = createImpactReport(data, limited, revision)
    expect(snapshot).not.toHaveProperty('selected')
    expect(snapshot.result).toEqual({ root: 'c', hits: [], truncated: true })
    expect(read(snapshot)).toEqual(snapshot)
    expect(() => createImpactReport(data, limited, revision, 'b')).toThrow(RangeError)
    expect(() => createImpactReport(data, query, revision, 'c')).toThrow(RangeError)
    expect(() => createImpactReport(data, query, '   ')).toThrow(TypeError)
    expect(() => read({ ...snapshot, selected: 'b' })).toThrow(RangeError)
  })

  it('检查数据版本并在当前数据上重算，忽略对象属性顺序', () => {
    const { result, selected, query, format } = report()
    const reordered = { result: { hits: result.hits, truncated: result.truncated, root: result.root }, query, revision, selected, format }
    expect(read(reordered)).toEqual(report())
    expect(() => readImpactReport(reordered, data, 'catalog-43')).toThrow(/revision/)
    const changed = { ...data, relations: data.relations.map((r) => ({ ...r, id: 'new-' + r.source })) }
    expect(() => readImpactReport(reordered, changed, revision)).toThrow(/does not match/)
  })

  const changes: [string, (r: ImpactReport) => void][] = [
    ['错误格式', (r) => { Object.assign(r, { format: '1' }) }],
    ['附加属性', (r) => { Object.assign(r, { attrs: {} }) }],
    ['查询附加属性', (r) => { Object.assign(r.query, { extra: true }) }],
    ['空类型列表', (r) => { r.query.types = [] }],
    ['稀疏类型列表', (r) => { r.query.types = Array(1) }],
    ['负上限', (r) => { r.query.maxHops = -1 }],
    ['非有限上限', (r) => { r.query.maxResults = NaN }],
    ['非字符串选择', (r) => { Object.assign(r, { selected: null }) }],
    ['未命中选择', (r) => { r.selected = 'absent' }],
    ['结果根节点', (r) => { r.result.root = 'other' }],
    ['截断标记伪造', (r) => { r.result.truncated = true }],
    ['隐藏结果字段', (r) => { Object.defineProperty(r.result, 'hidden', { value: true }) }],
    ['伪造前驱', (r) => { r.result.hits[0].via = 'a' }],
    ['伪造关系', (r) => { r.result.hits[0].relation = 'other' }],
    ['伪造距离', (r) => { r.result.hits[0].distance = 3 }],
    ['伪造命中', (r) => { r.result.hits[0].id = 'a' }],
    ['命中额外字段', (r) => { Object.assign(r.result.hits[0], { label: 'hidden' }) }],
    ['重复命中', (r) => { r.result.hits.push(r.result.hits[0]) }],
    ['顺序篡改', (r) => { r.result.hits.reverse() }],
    ['稀疏结果', (r) => { Reflect.deleteProperty(r.result.hits, 0) }],
  ]
  it.each(changes)('拒绝%s', (_, mutate) => {
    const input = report()
    mutate(input)
    expect(() => read(input)).toThrow()
  })

  it('拒绝非记录和访问器，不调用传入对象的 getter 或 toJSON', () => {
    const spy = vi.fn()
    const getter = Object.defineProperty(report(), 'query', { get: spy })
    for (const bad of [null, [], {}, 'text', Object.create(report()), getter, { ...report(), toJSON: spy }])
      expect(() => read(bad)).toThrow(TypeError)
    expect(spy).not.toHaveBeenCalled()
  })
})
