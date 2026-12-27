import { describe, expect, it } from 'vitest'
import { isFatal, normalize, validate, type StrataData } from '../packages/core/src/headless'

const base = { version: 2, layers: [], nodes: [], relations: [] }
describe('parsed graph input', () => {
  const cases: [unknown, string][] = [
    [null, '$'], [[], '$'], [{ ...base, layers: {} }, 'layers'],
    [{ ...base, nodes: [null] }, 'nodes[0]'],
    [{ ...base, nodes: [{ id: 'n', layer: 'l', groups: null }] }, 'nodes[0].groups'],
    [{ ...base, groupings: [{ id: 'g', groups: [null] }] }, 'groupings[0].groups[0]'],
    [{ ...base, relations: [{ source: 'n', target: {} }] }, 'relations[0].target'],
    [{ ...base, version: { toString: null } }, 'version'],
  ]
  it.each(cases)('rejects %j at %s without throwing', (input, path) => {
    const [issue] = validate(input, { locale: 'zh-CN' })
    expect(issue).toMatchObject({ code: 'invalid-shape', path })
    expect(issue.message).toContain(path)
    expect(isFatal(issue)).toBe(true)
    expect(normalize(input as StrataData).data.nodes).toEqual([])
  })
})
