import { describe, expect, it } from 'vitest'
import { isFatal, normalize, validate, type StrataData } from '../packages/core/src/headless'

const base = { version: 2, layers: [], nodes: [], relations: [] }
describe('parsed graph input', () => {
  const cases: [unknown, string][] = [
    [null, '$'], [[], '$'], [{ ...base, layers: {} }, 'layers'],
    [{ ...base, nodes: [null] }, 'nodes[0]'],
    [{ ...base, nodes: [{ id: 'n', layer: 'l', groups: null }] }, 'nodes[0].groups'],
    [{ ...base, nodes: [{ id: 'n', layer: 'l', groups: { 'x.y': 42 } }] }, 'nodes[0].groups["x.y"]'],
    [{ ...base, groupings: [{ id: 'g', groups: [null] }] }, 'groupings[0].groups[0]'],
    [{ ...base, groupings: [{ id: 'g', groups: [{}] }] }, 'groupings[0].groups[0].id'],
    [{ ...base, groupings: [{ id: 'g', groups: [{ id: 'x', parent: 0 }] }] }, 'groupings[0].groups[0].parent'],
    [{ ...base, groupings: [{ id: 'g', groups: [{ id: 'x', color: false }] }] }, 'groupings[0].groups[0].color'],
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

  it('reports original indices even after dropped rows, reused IDs and invalid ports', () => {
    const data = {
      version: 2,
      layers: [{ id: 'l' }],
      nodes: [
        { id: 'x', layer: 'missing', parent: 'other', weight: 2 },
        { id: 'x', layer: 'l', parent: 'ghost', weight: 0.5, ports: {} },
        { id: 'x', layer: 'l', parent: 'ignored' },
        { id: 'y', layer: 'l', weight: 0.5 },
      ],
      relations: [
        { id: 'r', source: 'missing', target: 'y' },
        { id: 'r', source: 'x', target: 'y', sourcePort: 'a', targetPort: 'b' },
        { id: 'r', source: 'x', target: 'y', targetPort: 'b' },
        { id: 'r', source: 'x', target: 'y' },
        { id: 'r', source: 'x', target: 'y' },
      ],
    }
    const issues = validate(data)
    expect(issues.map(({ code, path }) => [code, path])).toEqual([
      ['unknown-layer', 'nodes[0].layer'],
      ['bad-ports', 'nodes[1].ports'],
      ['duplicate-node', 'nodes[2].id'],
      ['deprecated-weight', 'nodes[1].weight'],
      ['unknown-parent', 'nodes[1].parent'],
      ['dangling-relation', 'relations[0].source'],
      ['bad-port-reference', 'relations[1].sourcePort'],
      ['bad-port-reference', 'relations[2].targetPort'],
      ['duplicate-relation', 'relations[4].id'],
    ])
  })

  it('distinguishes name and label fields and quotes arbitrary grouping keys', () => {
    const dim = 'region.a["b"]'
    const issues = validate({
      version: 2,
      groupings: [{ id: dim, name: false, groups: [{ id: 'g', name: 1 }] }],
      layers: [{ id: 'l', name: null }],
      nodes: [{ id: 'n', layer: 'l', label: [], importance: -1, groups: { [dim]: 'other' } }],
      relations: [{ source: 'n', target: 'n', label: 42 }],
    })
    expect(issues.map(issue => issue.path)).toEqual([
      'groupings[0].name', 'groupings[0].groups[0].name', 'layers[0].name',
      'nodes[0].label', 'nodes[0].groups[' + JSON.stringify(dim) + ']', 'nodes[0].importance',
      'relations[0].label', 'relations[0].target',
    ])
  })
})
