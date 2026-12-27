import { describe, expect, it } from 'vitest'
import { createAnalysisIndex, relationId, validate, type StrataData } from '../packages/core/src/headless'
import { analysisReport, analyze, drawing, evidenceGraph, printable, proof, type Settings } from '../demo/src/analysis-view'
import { parseGraph } from '../demo/src/import-graph'

const data: StrataData = {
  version: 2, title: 'private-title', layers: [{ id: 'L', name: 'Layer' }],
  nodes: [
    { id: 'a', layer: 'L', label: { en: '<script>gone()</script>', 'zh-CN': 'private-alt' }, attrs: { note: 'private-value' } },
    { id: 'b', layer: 'L', parent: 'other', label: 'B' }, { id: 'c', layer: 'L', label: 'C' }, { id: 'other', layer: 'L', label: 'Other' },
  ],
  relations: [
    { id: 'a-b', source: 'a', target: 'b', type: 'calls' },
    { id: 'private-edge', source: 'a', target: 'b', type: 'calls' },
    { source: 'b', target: 'a', type: 'calls' },
    { source: 'b', target: 'c' }, { source: 'c', target: 'c', type: 'loop' },
  ],
}
const index = createAnalysisIndex(data)
const query: Settings = { root: 'c', target: 'a', mode: 'path', type: '', impactDirection: 'incoming', pathDirection: 'incoming', depth: 0 }

describe('analysis views and exports', () => {
  it('preserves original directions, removes orphan parents and exports a reimportable v2 graph', () => {
    const a = analyze(index, query)
    expect(proof(a)).toEqual({ nodes: ['c', 'b', 'a'], relations: ['b||c', 'a-b'] })
    const r = analysisReport(data, a, 'en')
    expect(r.graph.relations.map(r => [r.source, r.target, r.id])).toEqual([['a', 'b', 'a-b'], ['b', 'c', 'b||c']])
    expect(r.graph.nodes[1].parent).toBeUndefined()
    expect(data.nodes[1].parent).toBe('other')
    expect(JSON.stringify(r)).not.toContain('private')
    const imported = parseGraph(JSON.stringify(r.graph), 'en')
    expect(proof(analyze(createAnalysisIndex(imported.data), query))).toEqual(proof(a))
    const html = printable(r, false)
    expect(html).toContain('&lt;script&gt;gone()&lt;/script&gt;')
    expect(html).not.toMatch(/private|<script>/)
  })

  it('counts impact on the original graph and limits only what is drawn', () => {
    const g: StrataData = { version: 2, layers: [{ id: 'L', name: 'Layer' }],
      nodes: Array.from({ length: 101 }, (_, i) => ({ id: String(i), label: String(i), layer: 'L' })),
      relations: Array.from({ length: 100 }, (_, i) => ({ source: String(i + 1), target: '0' })) }
    const a = analyze(createAnalysisIndex(g), { ...query, root: '0', mode: 'impact' })
    const last = proof(a, '100')
    expect(last).toEqual({ nodes: ['0', '100'], relations: ['100||0'] })
    expect(drawing(g, a, last).graph.nodes.map(n => n.id)).toEqual(['0', '100'])
    expect(analysisReport(g, a, 'en').graph.nodes).toHaveLength(101)
    expect(printable(analysisReport(g, a, 'en'), false)).toContain('100 reachable nodes')
  })

  it('keeps cyclic components separate and removes links between components', () => {
    const a = analyze(index, { ...query, mode: 'cycles' })
    expect(proof(a, 'c')).toEqual({ nodes: ['c', 'c'], relations: ['c|loop|c'] })
    const graph = evidenceGraph(data, a)
    expect(graph.nodes).toHaveLength(3)
    expect(graph.relations.map(relationId)).not.toContain('b||c')
    expect(validate(graph).some(i => i.level === 'error')).toBe(false)
    expect(drawing(data, a, proof(a, 'c')).graph.nodes.map(n => n.id)).toEqual(['c'])
    const filtered = analyze(index, { ...query, mode: 'cycles', type: 'calls' })
    expect(evidenceGraph(data, filtered).relations.map(relationId)).toEqual(['a-b', 'private-edge', 'b|calls|a'])
    expect(printable(analysisReport(data, a, 'zh-CN'), true)).toContain('2 个循环依赖组')
  })

  it('distinguishes a missing route, a zero-step route and an empty cycle report', () => {
    const none = analyze(index, { ...query, pathDirection: 'outgoing' })
    expect(proof(none)).toBeUndefined()
    expect(evidenceGraph(data, none).relations).toEqual([])
    expect(printable(analysisReport(data, none, 'en'), false)).toContain('Unreachable')
    const zero = analyze(index, { ...query, target: 'c' })
    expect(proof(zero)).toEqual({ nodes: ['c'], relations: [] })
    const empty = analyze(index, { ...query, mode: 'cycles', type: 'unused' })
    expect(evidenceGraph(data, empty).nodes).toEqual([])
    expect(proof(empty)).toBeUndefined()
  })
})
