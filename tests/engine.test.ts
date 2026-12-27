import { describe, expect, it } from 'vitest'
import { Strata, calls, canvasOf, host, indexOfNode, primeLooks, setPicked } from './engine/fixture'
import { small } from './fixtures/small'
import type { SelectInfo, StrataView } from '../packages/core/src/engine'
import type { StrataLayout } from '../packages/core/src/types'

describe('基准层叫 anchor', () => {
  it('不写 hero 时主角是基准层（anchor 选项）', () => {
    const s = new Strata(host, { anchor: 'table' })
    s.setData(small(2))
    expect(s.hero.id).toBe('table')
    const t = new Strata(host, { anchor: 'table', hero: 'onto' })
    t.setData(small(2))
    expect(t.hero.id).toBe('onto')
  })
})

describe('契约版本不对是真正的 error', () => {
  it('setData 不画，返回问题；原来的数据和画面不动', () => {
    const s = new Strata(host)
    const good = small(2)
    expect(s.setData(good)).toEqual([])
    calls.length = 0
    const issues = s.setData({ ...small(2), version: 1 as 2 })
    expect(issues).toEqual([expect.objectContaining({ level: 'error', code: 'version' })])
    expect(issues[0].id).toBeUndefined()
    expect(s.data).toBe(good)
    expect(calls.filter((c) => c.name === 'setBase')).toHaveLength(0)
  })
})

describe('视图状态', () => {
  it('核心的那几项都用 id', () => {
    const s = new Strata(host)
    s.setData(small(3))
    s.setLayerVisible('onto', false)
    const v: StrataView = s.view
    expect(v.hidden).toEqual(['onto'])
    expect(Object.keys(v.heroMix)).toEqual(['metric', 'onto', 'table'])
  })
})

describe('0.2 收尾的几处接口', () => {
  const one = () => {
    const d = small(2)
    d.layers = d.layers.filter((l) => l.id === 'onto')
    d.nodes = d.nodes.filter((n) => n.layer === 'onto')
    return d
  }

  it('focusLayer：几张图并存时等于 setHero，不聚焦、不发 focus；事件和 view.focus 总是对得上', () => {
    const s = new Strata(host)
    s.setData(small(3))
    const focus: (string | null)[] = []
    const heroes: (string | null)[] = []
    s.on('focus', (f) => focus.push(f))
    s.on('hero', (h) => heroes.push(h.id))
    s.focusLayer('table')
    expect(s.hero.id).toBe('table')
    expect(s.view.focus).toBe(null)
    s.setHero('metric')
    s.focusLayer(null)
    // 回到主角的“家”（setHero 设的那层）
    expect(s.hero.id).toBe('metric')
    expect(focus).toEqual([])
    expect(heroes).toEqual(['table', 'metric'])
    // 一张图：聚焦，事件带的就是视图状态里的
    const t = new Strata(host)
    t.setData(one())
    const got: (string | null)[] = []
    t.on('focus', (f) => got.push(f))
    t.focusLayer('onto')
    expect(got).toEqual(['onto'])
    expect(t.view.focus).toBe('onto')
    t.focusLayer(null)
    expect(got).toEqual(['onto', null])
    expect(t.view.focus).toBe(null)
  })

  it('setHeroMix / setHero 返回实际的主次；隐藏的层分量是 0', () => {
    const s = new Strata(host)
    s.setData(small(3))
    s.setLayerVisible('metric', false)
    const r = s.setHeroMix({ metric: 1, onto: 0.4, table: 0.8 })
    expect(r).toEqual({ id: 'table', follow: false, mix: { metric: 0, onto: 0.4, table: 0.8 } })
    expect(r).toEqual(s.hero)
    // 分量全给了隐藏的层：等于没给，主角那层独当主角
    expect(s.setHeroMix({ metric: 1 }).mix).toEqual({ metric: 0, onto: 0, table: 1 })
    expect(s.setHero('metric').id).toBe('table')
    expect(s.setHero('nope').id).toBe('table')
    expect(s.setHero('onto').id).toBe('onto')
    // 一张图：不分主次
    const t = new Strata(host)
    t.setData(one())
    expect(t.setHeroMix({ onto: 1 })).toEqual({ id: null, follow: false, mix: {} })
  })

  it('setLayerVisible 返回这一层调用之后的样子；没有这层是 null', () => {
    const s = new Strata(host)
    s.setData(small(2))
    expect(s.setLayerVisible('onto', false)).toEqual({ id: 'onto', name: '本体', visible: false, count: 4 })
    // 最后一张可见的图藏不了：visible 还是 true
    expect(s.setLayerVisible('table', false)?.visible).toBe(true)
    expect(s.setLayerVisible('nope', false)).toBe(null)
    expect(s.setLayerVisible('onto', true)?.visible).toBe(true)
  })

  it('ctx.followTo 给层的 id，ctx.fit 给节点的 id（收起的算祖先），fitPoints 给盘面的点', () => {
    let ctx!: import('../packages/core/src/plugin').StrataContext
    const s = new Strata(host, { follow: true })
    s.use({ name: 'probe', install: (c) => void (ctx = c) })
    s.setData(small(2))
    ctx.followTo('table')
    expect(s.hero.id).toBe('table')
    ctx.followTo('nope')
    expect(s.hero.id).toBe('table')
    calls.length = 0
    ctx.fit(['fld:orders.id', 'nope', 'c:order'], { elevation: 0.5, margin: 1 })
    const fit = calls.find((c) => c.name === 'fit')!
    const m = (s as unknown as { core: { model: { layout: StrataLayout } } }).core.model
    const orders = m.layout.nodes.get('tbl:orders')!
    expect((fit.args[0] as number[][]).map((p) => [p[0], p[2]])).toEqual([
      [orders.x, orders.z],
      [m.layout.nodes.get('c:order')!.x, m.layout.nodes.get('c:order')!.z],
    ])
    calls.length = 0
    ctx.fitPoints([{ layer: 0, x: 1, z: 2 }], { elevation: 0.5, margin: 1 })
    expect(calls.find((c) => c.name === 'fit')!.args[0]).toEqual([[1, 0.45, 2]])
  })

  it('路径：再点一次选中的节点只是放开选中，不停回放；点空白才停。pointer.hit 分得清这两种', () => {
    return import('../packages/core/src/path').then(({ pathPlugin }) => {
      const s = new Strata(host)
      const path = s.use(pathPlugin())
      s.setData(small(2))
      primeLooks(s)
      const events: SelectInfo[] = []
      s.on('select', (e) => events.push(e))
      path.play(['c:order', 'tbl:orders'])
      const click = (i: number) => {
        setPicked(i)
        canvasOf(s).fire('pointerdown')
        canvasOf(s).fire('pointerup')
      }
      click(indexOfNode(s, 'c:order'))
      click(indexOfNode(s, 'c:order'))
      expect(events.slice(-2).map((e) => [e.node?.id ?? null, e.pointer?.hit])).toEqual([
        ['c:order', 'c:order'],
        [null, 'c:order'],
      ])
      expect(path.progress.ids).toEqual(['c:order', 'tbl:orders'])
      click(-1)
      expect(events.at(-1)!.pointer).toEqual({ x: 0, y: 0, hit: null })
      expect(path.progress.ids).toEqual([])
      expect('reached' in path).toBe(false)
    })
  })
})

describe('0.2 命名收尾', () => {
  it('状态都有 getter：selected、focus、group、view；展开的事件叫 expanded，和 getter 同名', () => {
    const s = new Strata(host)
    const expanded: string[][] = []
    s.on('expanded', (ids) => expanded.push(ids))
    s.setData(small(2))
    expect([s.selected, s.focus, s.group]).toEqual([null, null, null])
    s.select('fld:orders.id')
    expect(s.selected).toBe('tbl:orders')
    s.highlightGroup('sales')
    expect(s.group).toBe('domain/sales')
    s.expand('tbl:orders')
    expect(s.expanded).toEqual(['tbl:orders'])
    expect(expanded.at(-1)).toEqual(s.expanded)
    // view 每次给一份新的
    const v = s.view
    expect(v).toMatchObject({ selected: s.selected, group: s.group, focus: s.focus, expanded: s.expanded })
    expect(s.view).not.toBe(v)

    // focus 只在一张图时有，和 focus 事件带的一样
    const one = small(2)
    one.layers = one.layers.filter((l) => l.id === 'onto')
    one.nodes = one.nodes.filter((n) => n.layer === 'onto')
    const ids = new Set(one.nodes.map((n) => n.id))
    one.relations = one.relations.filter((r) => ids.has(r.source) && ids.has(r.target))
    const t = new Strata(host)
    t.setData(one)
    let got: string | null = 'unset'
    t.on('focus', (id) => (got = id))
    t.focusLayer('onto')
    expect(t.focus).toBe('onto')
    expect(got).toBe(t.focus)
    t.focusLayer(null)
    expect(t.focus).toBe(null)
  })

  it('shot 的选项：layer 和 duration 放在一个对象里', () => {
    const s = new Strata(host)
    s.setData(small(2))
    calls.length = 0
    s.shot('layer', { layer: 'table', duration: 0 })
    const fit = calls.find((c) => c.name === 'fit')!
    expect((fit.args[1] as { duration: number }).duration).toBe(0)
    calls.length = 0
    s.shot('overview', { duration: 0.2 })
    expect((calls.find((c) => c.name === 'frame')!.args[1] as { duration: number }).duration).toBe(0.2)
  })

  it('follow：选项、getter、setFollow（返回 HeroInfo，发 hero）', () => {
    const s = new Strata(host, { follow: true })
    s.setData(small(2))
    expect(s.follow).toBe(true)
    expect(s.hero.follow).toBe(true)
    const heroes: boolean[] = []
    s.on('hero', (h) => heroes.push(h.follow))
    expect(s.setFollow(false)).toEqual(s.hero)
    expect(s.follow).toBe(false)
    expect(heroes).toEqual([false])
    expect(s.view.follow).toBe(false)
    expect('setFollowHero' in s).toBe(false)
    expect('heroInfo' in s).toBe(false)
  })

  it('视图状态里主次的分量叫 heroMix；setView({ heroMix }) 恢复', () => {
    const s = new Strata(host)
    s.setData(small(2))
    expect(Object.keys(s.view)).toContain('heroMix')
    expect(Object.keys(s.view)).not.toContain('hero')
    s.setView({ heroMix: { table: 1 } })
    expect(s.hero.id).toBe('table')
  })

  it('setInset 四边；缺的边是 0；getter 给一份拷贝', () => {
    const s = new Strata(host)
    calls.length = 0
    s.setInset({ right: 300, top: 40 })
    expect(calls.find((c) => c.name === 'setInset')!.args[0]).toEqual({ top: 40, right: 300, bottom: 0, left: 0 })
    expect(s.inset).toEqual({ top: 40, right: 300, bottom: 0, left: 0 })
    s.setInset({ left: -5, bottom: Number.NaN })
    expect(s.inset).toEqual({ top: 0, right: 0, bottom: 0, left: 0 })
    s.inset.left = 9
    expect(s.inset.left).toBe(0)
  })

  it('spread 的 getter 和 setSpread 成对', () => {
    const s = new Strata(host)
    s.setData(small(2))
    s.setSpread(1.5)
    expect(s.spread).toBe(1.5)
    expect(s.view.spread).toBe(1.5)
  })

  it('插件拿不到 emit：不能伪造核心事件', () => {
    let ctx!: import('../packages/core/src/plugin').StrataContext
    const s = new Strata(host)
    s.use({ name: 'probe', install: (c) => void (ctx = c) })
    expect('emit' in ctx).toBe(false)
  })
})
