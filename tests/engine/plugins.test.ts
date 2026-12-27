import { describe, expect, it } from 'vitest'
import { Strata, calls, canvasOf, host, primeLooks, setPicked, userMoves } from './fixture'
import { small } from '../fixtures/small'
import type { Core } from '../../packages/core/src/engine/core'
import { registerLocale } from '../../packages/core/src/locale'

describe('看变化插件的接口', async () => {
  const { diffPlugin } = await import('../../packages/core/src/diff')
  const { pathPlugin } = await import('../../packages/core/src/path')
  const before = small(2)
  const after = small(2)
  after.nodes.push({ id: 'tbl:refunds', layer: 'table', label: 'refunds', type: 'table', groups: { domain: 'sales' } })
  after.relations.push({ source: 'tbl:refunds', target: 'tbl:orders', type: 'fk' })
  after.nodes = after.nodes.filter((n) => n.id !== 'c:product')
  after.relations = after.relations.filter((r) => r.source !== 'c:product' && r.target !== 'c:product')

  it('收组后对比仍用原始节点，恢复全景分组不抢走对比画面', async () => {
    const s = new Strata(host, { layoutMode: 'grid' })
    const diff = s.use(diffPlugin())
    s.setData(after)
    s.setGroupCollapsed('sales', true)
    const result = (await diff.show(before, after))!
    const added = result.hunks.find((h) => h.nodes.includes('tbl:refunds'))!
    diff.selectHunk(added.id)
    const c = (s as unknown as { core: Core }).core
    expect(c.active!.mode.model.index.has('tbl:refunds')).toBe(true)
    expect(c.active!.mode.model.index.has('c:product')).toBe(true)
    calls.length = 0
    s.setView({ collapsedGroups: [] })
    expect(diff.view?.selectedHunk).toBe(added.id)
    expect(calls.some((call) => call.name === 'setBase')).toBe(false)
    diff.exit()
    expect(c.model!.index.has('tbl:refunds')).toBe(true)
  })

  it('变化只用 id；视图只露三项；update、selectHunk 认 id；视图状态在看的时候登记', async () => {
    const s = new Strata(host, { follow: true })
    const diff = s.use(diffPlugin())
    s.setData(after)
    expect(s.view.diff).toBe(null)
    const d = (await diff.show(before, after))!
    expect(d.hunks.length).toBeGreaterThan(0)
    const layers = new Set(s.layers.map((l) => l.id))
    for (const h of d.hunks) {
      expect(layers.has(h.layer)).toBe(true)
      for (const id of [...h.nodes, ...h.context]) expect(typeof id).toBe('string')
      expect('index' in h).toBe(false)
    }
    expect(diff.view).toEqual({ layer: 'union', t: 0, selectedHunk: null })
    const added = d.hunks.find((h) => h.nodes.includes('tbl:refunds'))!
    diff.selectHunk(added.id)
    expect(diff.view!.selectedHunk).toBe(added.id)
    // 跟随：这处变化落在哪一层，哪一层当主角
    expect(s.hero.id).toBe(added.layer)
    diff.update({ selectedHunk: 'nope', layer: 'after' })
    expect(diff.view).toEqual({ layer: 'after', t: 0, selectedHunk: null })
    diff.update({ layer: 'replay', t: 1e9 })
    expect(diff.view!.t).toBe(d.duration)
    expect(s.view.diff).toEqual({ layer: 'replay', t: d.duration, selectedHunk: null })
    // setView 正在看的时候恢复看的版本和选中的变化
    s.setView({ diff: { layer: 'before', t: 0, selectedHunk: added.id } })
    expect(diff.view!.selectedHunk).toBe(added.id)
    diff.exit()
    expect(s.view.diff).toBe(null)
    // 没在看时 setView 里的 diff 不管
    s.setView({ diff: { layer: 'before', t: 0, selectedHunk: added.id } })
    expect(diff.active).toBe(false)
  })

  it('换语言：没指定语言时按新语言重新比；登记的语言 kgdiff 不认，落到内置的那一种', async () => {
    registerLocale('engine-test-fr', { 'label.related': 'lié à' })
    const s = new Strata(host)
    const diff = s.use(diffPlugin())
    s.setData(after)
    const en = (await diff.show(before, after))!
    const entered = new Promise((ok) => diff.on('enter', ok))
    s.setLocale('zh-CN')
    const zh = (await entered) as typeof en
    expect(zh.hunks.map((h) => h.id)).toEqual(en.hunks.map((h) => h.id))
    expect(zh.hunks.some((h) => /\p{Script=Han}/u.test(h.title))).toBe(true)
    const again = new Promise((ok) => diff.on('enter', ok))
    s.setLocale('engine-test-fr')
    const fr = (await again) as typeof en
    expect(fr.hunks.map((h) => h.title)).toEqual(en.hunks.map((h) => h.title))
  })

  it('换主题时重新比一遍；模式期间插件也收到 theme', async () => {
    const s = new Strata(host)
    const diff = s.use(diffPlugin())
    s.setData(after)
    await diff.show(before, after)
    const entered = new Promise((ok) => diff.on('enter', ok))
    s.setTheme({ diffScheme: 'light' })
    await entered
    expect(diff.active).toBe(true)
  })

  it('路径：程序清掉选中不会停下这一趟，点在空白处才停', () => {
    const s = new Strata(host)
    const path = s.use(pathPlugin())
    s.setData(small(2))
    primeLooks(s)
    path.play(['c:order', 'tbl:orders'])
    s.select(null)
    expect(path.progress.ids).toEqual(['c:order', 'tbl:orders'])
    setPicked(-1)
    canvasOf(s).fire('pointerdown')
    canvasOf(s).fire('pointerup')
    expect(path.progress.ids).toEqual([])
    expect(path.ids).toEqual(['c:order', 'tbl:orders'])
  })
})

describe('插件框过的镜头交还给总览', async () => {
  const { diffPlugin } = await import('../../packages/core/src/diff')
  const { pathPlugin } = await import('../../packages/core/src/path')
  const before = small(2)
  const after = small(2)
  after.nodes = after.nodes.filter((n) => n.id !== 'c:product')
  after.relations = after.relations.filter((r) => r.source !== 'c:product' && r.target !== 'c:product')
  const overviews = () => calls.filter((c) => c.name === 'frame').length

  it('路径：clear 以后回到总览；用户动过镜头就不动', () => {
    const s = new Strata(host)
    const path = s.use(pathPlugin())
    s.setData(small(2))
    path.play(['c:order', 'tbl:orders'])
    expect(calls.some((c) => c.name === 'fit')).toBe(true)
    calls.length = 0
    path.clear()
    expect(overviews()).toBe(1)
    // 没有路径时 clear 不动镜头
    path.clear()
    expect(overviews()).toBe(1)

    path.play(['c:order', 'tbl:orders'])
    userMoves(s)
    calls.length = 0
    path.clear()
    expect(overviews()).toBe(0)
  })

  it('路径：插件框完以后用户又选了别的机位，clear 不抢镜头', () => {
    const s = new Strata(host)
    const path = s.use(pathPlugin())
    s.setData(small(2))
    path.play(['c:order', 'tbl:orders'])
    s.shot('top')
    calls.length = 0
    path.clear()
    expect(overviews()).toBe(0)
  })

  it('看变化：选中一处变化（镜头框住它）以后 exit 回到总览；用户动过镜头就不动', async () => {
    const s = new Strata(host)
    const diff = s.use(diffPlugin())
    s.setData(after)
    const d = (await diff.show(before, after))!
    diff.selectHunk(d.hunks[0].id)
    expect(calls.some((c) => c.name === 'fit')).toBe(true)
    calls.length = 0
    diff.exit()
    expect(overviews()).toBe(1)

    await diff.show(before, after)
    diff.selectHunk(d.hunks[0].id)
    userMoves(s)
    calls.length = 0
    diff.exit()
    expect(overviews()).toBe(0)
  })

  it('看变化：一直停在总览时，exit 按全景的层重新取景', async () => {
    const s = new Strata(host)
    const diff = s.use(diffPlugin())
    s.setData(after)
    await diff.show(before, after)
    calls.length = 0
    diff.exit()
    expect(overviews()).toBe(1)
  })
})

describe('模式交接', async () => {
  const { auditPlugin } = await import('../../packages/core/src/audit')
  const { diffPlugin } = await import('../../packages/core/src/diff')
  type Inner = { model: { index: Map<string, number> }; active: unknown }
  const inner = (s: InstanceType<typeof Strata>) => (s as unknown as { core: Inner }).core
  const setup = () => {
    const s = new Strata(host)
    const audit = s.use(auditPlugin())
    const diff = s.use(diffPlugin())
    s.setData(small(2))
    return { s, audit, diff }
  }

  it('看变化时展开、审计接过去再交还：全景按现在的展开状态重建', async () => {
    const { s, audit, diff } = setup()
    await diff.show(small(2), small(2))
    s.expand('tbl:orders')
    await new Promise((r) => setTimeout(r, 0))
    expect(s.mode).toBe('diff')
    audit.show()
    audit.exit()
    expect(s.mode).toBeNull()
    expect(s.expanded).toEqual(['tbl:orders'])
    expect(inner(s).model.index.has('fld:orders.id')).toBe(true)
  })

  it('审计时展开过，换了数据以后再审计、交还：不白白重建，选中留着', () => {
    const { s, audit } = setup()
    audit.show()
    s.expand('tbl:orders')
    s.setData(small(2))
    s.select('c:order')
    audit.show()
    audit.exit()
    expect(s.view.selected).toBe('c:order')
  })

  it('还没回来的 diff.show 不把画面从之后的审计手里抢回去', async () => {
    const { s, audit, diff } = setup()
    const p = diff.show(small(2), small(2))
    audit.show()
    expect(await p).toBeNull()
    expect(s.mode).toBe('audit')
    expect(audit.active).toBe(true)
    // 之后的展开也不会让看变化重新比、抢回画面
    s.expand('tbl:orders')
    await new Promise((r) => setTimeout(r, 0))
    expect(s.mode).toBe('audit')
  })

  it('销毁时接管着的模式被收回：插件不再以为自己在接管，发 exit', () => {
    const { s, audit } = setup()
    const seen: string[] = []
    audit.on('exit', () => seen.push('exit'))
    audit.show()
    s.dispose()
    expect(audit.active).toBe(false)
    expect(s.mode).toBeNull()
    expect(seen).toEqual(['exit'])
  })
})
