import { describe, it, expect } from 'vitest'
import { extractNeighborhood, validate } from '../packages/core/src/headless'
import { exampleJSON, exportGraph } from '../demo/src/explorer-data'
import { parseGraph } from '../demo/src/import-graph'

describe('局部探索数据', () => {
  it.each(['zh-CN', 'en'] as const)('在 %s 下下载的简表可直接导入，方向和跳数取自原始边', locale => {
    const { data, warnings } = parseGraph(exampleJSON(locale === 'zh-CN'), locale)
    expect(warnings).toEqual([])
    expect(data.nodes).toHaveLength(13)
    expect(data.relations).toHaveLength(13)
    const query = { root: 'payment', maxHops: 2 } as const
    const all = extractNeighborhood(data, { ...query, direction: 'both' })
    expect(all.nodes).toHaveLength(11)
    expect(all.truncated).toBe(true)
    const incoming = extractNeighborhood(data, { ...query, direction: 'incoming' })
    expect(incoming.nodes.map(n => n.id)).toEqual(['payment', 'order', 'refund', 'console', 'mobile'])
    expect(incoming.truncated).toBe(false)
    const saved = exportGraph(incoming.data, locale)
    expect(validate(saved)).toEqual([])
    const replay = parseGraph(JSON.stringify(saved), locale).data
    expect(replay.nodes[0].id).toBe('payment')
    expect(replay.relations).toEqual(incoming.data.relations)
  })

  it('导出列出当前语言下的结构，不带属性、其他翻译、分组、扩展字段或图标题', () => {
    const localized = { 'zh-CN': '可见', en: 'hidden' }
    const extra = { attrs: { hidden: true }, detail: 'hidden' }
    const graph = {
      version: 2, title: 'hidden',
      layers: [{ id: 'L', name: localized, grouping: 'hidden' }],
      groupings: [{ id: 'hidden', groups: [{ id: 'team', name: 'hidden' }] }],
      nodes: [
        { id: 'x', layer: 'L', label: localized, groups: { hidden: 'team' }, ...extra },
        { id: 'y', layer: 'L', label: { en: ' ', 'zh-CN': '' }, parent: 'x', ...extra },
      ],
      relations: [{ id: 'r', label: localized, source: 'y', target: 'x', type: 'read', ...extra }],
    }
    const { data } = parseGraph(JSON.stringify(graph))
    const file = JSON.stringify(exportGraph(data, 'zh-CN'))
    expect(file).not.toContain('hidden')
    expect(parseGraph(file).data).toEqual({
      version: 2, layers: [{ id: 'L', name: '可见' }],
      nodes: [{ id: 'x', layer: 'L', label: '可见' }, { id: 'y', layer: 'L', label: 'y', parent: 'x' }],
      relations: [{ id: 'r', label: '可见', source: 'y', target: 'x', type: 'read' }],
    })
    expect(data.nodes[0].attrs).toEqual({ hidden: true })
  })
})
