import { describe, expect, it } from 'vitest'
import { Strata, calls, host } from './fixture'
import { small } from '../fixtures/small'
import { DARK } from '../../packages/core/src/theme'
import type { Resolved, StrataLayout } from '../../packages/core/src/types'

describe('setTheme', () => {
  it('换主题：渲染器重建，组的颜色按新色板，布局和选中不动', () => {
    const s = new Strata(host)
    s.setData(small(2))
    s.select('tbl:products')
    const model = () => (s as unknown as { core: { model: { layout: StrataLayout; data: Resolved } } }).core.model
    const before = model().layout
    const themes: unknown[] = []
    s.on('theme', (t) => themes.push(t))
    calls.length = 0
    s.setTheme({ background: '#ffffff', palette: ['#111111', '#222222'] })
    expect(s.theme.background).toBe('#ffffff')
    expect(themes).toEqual([s.theme])
    expect(calls.some((c) => c.name === 'setTheme')).toBe(true)
    expect(calls.some((c) => c.name === 'setBase')).toBe(true)
    // 没写颜色的组从新色板里取；写了颜色的不变
    expect(model().data.groups.map((g) => g.color)).toEqual(['#58c6ff', '#222222'])
    // 不重新布局：顶层节点的位置原样
    for (const [id, p] of before.nodes) expect(model().layout.nodes.get(id)).toMatchObject({ x: p.x, z: p.z })
    expect(s.view.selected).toBe('tbl:products')
    // 盖在 DARK 上，不是盖在现在的主题上
    s.setTheme({})
    expect(s.theme).toEqual(DARK)
  })
})

describe('按另一个分组着色（colorBy）', () => {
  /** 小图再加一个分组：状态。表按状态分成在用、停用；本体只有一个写了状态 */
  const twoGroupings = () => {
    const d = small(2)
    d.groupings!.push({ id: 'status', groups: [{ id: 'live', name: '在用', color: '#00ff00' }, { id: 'retired', name: '停用', color: '#ff0000' }] })
    for (const n of d.nodes) if (n.layer === 'table' && !n.parent) n.groups = { ...n.groups, status: n.id === 'tbl:orders' ? 'retired' : 'live' }
    d.nodes.find((n) => n.id === 'c:order')!.groups!.status = 'live'
    return d
  }
  type Inner = { model: { base: { nodes: { id: string; group: number }[] }; layout: { nodes: Map<string, { x: number; z: number }> }; renderer: { plates: { greyNames?: boolean; territories?: number[] } }; data: { groups: { id: string }[] } }; state: { group: number } }
  const inner = (s: InstanceType<typeof Strata>) => (s as unknown as { core: Inner }).core
  const groupOf = (s: InstanceType<typeof Strata>, id: string) => {
    const m = inner(s).model
    const g = m.base.nodes.find((n) => n.id === id)!.group
    return g >= 0 ? m.data.groups[g].id : null
  }

  it('换着色的分组：颜色、NodeInfo 跟着换，位置、选中不动；getter、事件、视图', () => {
    const s = new Strata(host)
    const seen: Record<string, string>[] = []
    s.on('colorBy', (v) => seen.push(v))
    s.setData(twoGroupings())
    expect(s.colorBy).toEqual({ onto: 'domain', table: 'domain' })
    expect(seen).toEqual([{ onto: 'domain', table: 'domain' }])
    s.select('tbl:orders')
    const layout = inner(s).model.layout
    const before = structuredClone([...layout.nodes].map(([id, p]) => [id, p.x, p.z]))
    calls.length = 0
    s.setColorBy({ table: 'status' })
    expect(s.colorBy).toEqual({ onto: 'domain', table: 'status' })
    expect(seen.at(-1)).toEqual({ onto: 'domain', table: 'status' })
    expect(groupOf(s, 'tbl:orders')).toBe('status/retired')
    expect(groupOf(s, 'tbl:customers')).toBe('status/live')
    // 别的层照旧
    expect(groupOf(s, 'c:customer')).toBe('domain/people')
    // 布局是同一份：没有重新布局
    expect(inner(s).model.layout).toBe(layout)
    expect([...inner(s).model.layout.nodes].map(([id, p]) => [id, p.x, p.z])).toEqual(before)
    expect(calls.filter((c) => c.name === 'setBase')).toHaveLength(1)
    expect(s.selected).toBe('tbl:orders')
    expect(s.view.colorBy).toEqual({ onto: 'domain', table: 'status' })
    // 一样的再给一次：不重建、不发事件
    calls.length = 0
    const n = seen.length
    s.setColorBy({ table: 'status', onto: 'domain' })
    expect(calls.filter((c) => c.name === 'setBase')).toHaveLength(0)
    expect(seen).toHaveLength(n)
  })

  it('基准层换了分组：疆域照布局，领域名变灰；节点在那个分组里没有组就是无组的颜色', () => {
    const s = new Strata(host, { anchor: 'onto', colorBy: { onto: 'status' } })
    s.setData(twoGroupings())
    const plates = inner(s).model.renderer.plates
    expect(plates.greyNames).toBe(true)
    expect(plates.territories!.map((g) => inner(s).model.data.groups[g].id).sort()).toEqual(['domain/people', 'domain/sales'])
    expect(groupOf(s, 'c:order')).toBe('status/live')
    expect(groupOf(s, 'c:customer')).toBe(null)
    s.setColorBy({})
    expect(inner(s).model.renderer.plates.greyNames).toBe(false)
    expect(groupOf(s, 'c:customer')).toBe('domain/people')
  })

  it('不认得的层、分组忽略；setData 之后还在；setView 恢复', () => {
    const s = new Strata(host, { colorBy: { table: 'nope', ghost: 'status' } })
    s.setData(twoGroupings())
    expect(s.colorBy).toEqual({ onto: 'domain', table: 'domain' })
    s.setColorBy({ table: 'status' })
    s.setData(twoGroupings())
    expect(s.colorBy.table).toBe('status')
    s.setView({ colorBy: { table: 'domain' } })
    expect(s.colorBy.table).toBe('domain')
    expect(groupOf(s, 'tbl:orders')).toBe('domain/sales')
  })

  it('展开出来的子节点在着色分组里没有自己的组：按卡片的规则，映射出去的取它映射到的节点现在的颜色', () => {
    const s = new Strata(host)
    s.setData(twoGroupings())
    s.setExpanded(['tbl:orders'])
    s.setColorBy({ table: 'status' })
    expect(groupOf(s, 'tbl:orders')).toBe('status/retired')
    // 两个字段都映射到 c:order：跟着它（本体层还按领域着色），和不换着色分组时一样
    expect(groupOf(s, 'c:order')).not.toBeNull()
    expect(groupOf(s, 'fld:orders.id')).toBe(groupOf(s, 'c:order'))
    expect(groupOf(s, 'fld:orders.customer_id')).toBe(groupOf(s, 'c:order'))
    s.setColorBy({ table: 'status', onto: 'status' })
    expect(groupOf(s, 'fld:orders.id')).toBe(groupOf(s, 'c:order'))
  })

  it('换了着色分组后，强调着的组不再有哪层用：清掉；还在用的留着；setView 先换颜色再强调', () => {
    const s = new Strata(host)
    s.setData(twoGroupings())
    s.highlightGroup('domain/sales')
    // 本体层还按领域着色：留着
    s.setColorBy({ table: 'status' })
    expect(s.group).toBe('domain/sales')
    s.setColorBy({ table: 'status', onto: 'status' })
    expect(s.group).toBe(null)
    expect(inner(s).state.group).toBe(-1)
    s.setView({ colorBy: { onto: 'domain', table: 'domain' }, group: 'domain/sales' })
    expect(s.group).toBe('domain/sales')
    s.setView({ colorBy: { onto: 'status', table: 'status' }, group: 'status/live' })
    expect(s.group).toBe('status/live')
  })

  it('highlightGroup 的裸 id 先找着色的分组', () => {
    const d = twoGroupings()
    // 两个分组里都有叫 live 的组
    d.groupings![0].groups.push({ id: 'live', name: '直播' })
    const s = new Strata(host)
    s.setData(d)
    s.highlightGroup('live')
    expect(s.group).toBe('domain/live')
    s.setColorBy({ table: 'status' })
    s.highlightGroup('live')
    expect(s.group).toBe('status/live')
    s.highlightGroup('domain/live')
    expect(s.group).toBe('domain/live')
  })
})

describe('关系显示策略', () => {
  it('选中模式压低无关节点关系，切回全部后恢复', () => {
    const s = new Strata(host)
    s.setData(small(2))
    const c = (s as unknown as { core: { model: { base: { nodes: { id: string }[] } }; styler: { resolve(state: unknown): { edges: { alpha: number }[] } }; state: unknown } }).core
    s.setRelationVisibility('selected')
    s.select(c.model.base.nodes[0].id)
    const selected = c.styler.resolve(c.state)
    expect(selected.edges.some((e) => e.alpha < 0.1)).toBe(true)
    s.setRelationVisibility('all')
    const all = c.styler.resolve(c.state)
    expect(all.edges.some((e) => e.alpha >= 0.1)).toBe(true)
  })
})
