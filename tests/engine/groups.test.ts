import { describe, expect, it } from 'vitest'
import { Strata, host, indexOfNode } from './fixture'
import { small } from '../fixtures/small'
import { impactBadgesPlugin } from '../../packages/core/src/impact-badges'
import { layoutStrata } from '../../packages/core/src/layout'
import { groupNodeId } from '../../packages/core/src/layout/group-collapse'
import type { Resolved, StrataLayout } from '../../packages/core/src/types'

describe('分组收起与展开', () => {
  it('父组跨层聚合，展开和视图恢复都能回到原结构', () => {
    const s = new Strata(host)
    const d = small(2)
    s.setData(d)
    const group = d.groupings![0].groups[0].id
    const full = `domain/${group}`
    const original = (s as unknown as { core: { model: { base: { nodes: { id: string }[] } } } }).core.model.base.nodes.map((n) => n.id)
    const events: { id: string; collapsed: boolean }[] = []
    s.on('groupCollapsed', (event) => events.push(event))

    s.setGroupCollapsed(group, true)
    const c = (s as unknown as { core: { model: { data: Resolved; base: { nodes: { id: string }[] } } } }).core
    const collapsed = c.model.base.nodes.map((n) => n.id)
    expect(collapsed).toEqual(expect.arrayContaining([groupNodeId('onto', full), groupNodeId('table', full), 'c:customer', 'tbl:customers']))
    expect(collapsed).not.toContain('c:order')
    expect(collapsed).not.toContain('tbl:orders')
    expect(new Set(collapsed).size).toBe(collapsed.length)
    expect(c.model.data.links.every((l) => !['c:order', 'tbl:orders'].includes(l.source) && !['c:order', 'tbl:orders'].includes(l.target))).toBe(true)
    expect(s.collapsedGroups).toContain(group)
    expect(events).toEqual([{ id: group, collapsed: true }])
    s.setGroupCollapsed(full, true)
    expect(s.collapsedGroups).toEqual([group])

    const view = s.view
    s.toggleGroup(full)
    expect(s.collapsedGroups).not.toContain(group)
    expect(s.collapsedGroups).not.toContain(full)
    expect(c.model.base.nodes.map((n) => n.id)).toEqual(original)
    s.setView(view)
    expect(s.collapsedGroups).toContain(group)
    expect(c.model.base.nodes.map((n) => n.id)).toEqual(collapsed)
  })

  it('聚合从成员重心开始，展开时成员从聚合节点散开', () => {
    const s = new Strata(host)
    s.setData(small(2))
    const c = (s as unknown as { core: { model: { data: Resolved; layout: StrataLayout }; morph: { from: Map<string, { x: number; z: number }> } | null } }).core
    const members = c.model.data.layers[0].nodes.filter((n) => n.group === 'domain/sales')
    const points = members.map((n) => c.model.layout.nodes.get(n.id)!)
    const expected = { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, z: points.reduce((sum, p) => sum + p.z, 0) / points.length }

    s.setGroupCollapsed('sales', true)
    const aggregate = groupNodeId('onto', 'domain/sales')
    expect(c.morph?.from.get(aggregate)?.x).toBeCloseTo(expected.x)
    expect(c.morph?.from.get(aggregate)?.z).toBeCloseTo(expected.z)
    const target = c.model.layout.nodes.get(aggregate)!
    s.setGroupCollapsed('sales', false)
    for (const member of members) expect(c.morph?.from.get(member.id)).toEqual({ x: target.x, z: target.z })
  })

  it('自定义布局收到的是已经聚合的图，不会丢掉聚合节点', () => {
    const seen: string[][] = []
    const s = new Strata(host, {
      layout: (data, defaults) => {
        seen.push(data.layers.flatMap((layer) => layer.nodes.map((n) => n.id)))
        return layoutStrata(data, defaults)
      },
    })
    s.setData(small(2))
    s.setGroupCollapsed('sales', true)
    expect(seen.at(-1)).toEqual(expect.arrayContaining([groupNodeId('onto', 'domain/sales'), groupNodeId('table', 'domain/sales')]))
    expect(seen.at(-1)).not.toContain('c:order')
  })
})

describe('影响分析的折叠命中标记', () => {
  function setup() {
    const s = new Strata(host, { layoutMode: 'grid' })
    const badges = s.use(impactBadgesPlugin())
    const plugins = (s as unknown as { plugins: import('../../packages/core/src/engine/plugins').PluginHost }).plugins
    const frame = () => plugins.frame(0.016)!.nodes
    const badge = (id: string) => frame()[indexOfNode(s, id)].badge
    s.setData(small(2))
    return { s, badges, frame, badge }
  }

  it('分层聚合去重，换语言刷新，展开后字段只在所属表上计数', () => {
    const { s, badges, badge } = setup()
    const hits = ['c:product', 'c:order', 'c:order', 'tbl:orders', 'fld:orders.id', 'missing']
    badges.show(hits)
    hits.length = 0
    expect(badge('tbl:orders')).toBe('1 hit')
    s.setGroupCollapsed('sales', true)
    expect(badge(groupNodeId('onto', 'domain/sales'))).toBe('2 hits')
    expect(badge(groupNodeId('table', 'domain/sales'))).toBe('2 hits')
    s.setLocale('zh-CN')
    expect(badge(groupNodeId('onto', 'domain/sales'))).toBe('命中 2')
    s.setGroupCollapsed('sales', false)
    expect(badge('tbl:orders')).toBe('命中 1')
    s.setExpanded(['tbl:orders'])
    expect(badge('fld:orders.id')).toBeNull()
    s.dispose()
  })

  it('清空、换图和销毁不泄露旧命中，隐藏层不附加命中标记', () => {
    const { s, badges, badge } = setup()
    const normal = badge('tbl:orders')
    badges.show(['fld:orders.id'])
    s.setLayerVisible('table', false)
    expect(badge('tbl:orders')).toBe(normal)
    s.setLayerVisible('table', true)
    expect(badge('tbl:orders')).toBe('1 hit')
    badges.clear()
    expect(badge('tbl:orders')).toBe(normal)
    badges.show(['fld:orders.id'])
    s.setData(small(2))
    expect(badge('tbl:orders')).toBe(normal)
    s.dispose()
    expect(() => badges.show(['missing'])).not.toThrow()
  })
})
