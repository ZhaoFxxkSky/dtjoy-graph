import { describe, expect, it } from 'vitest'
import { Strata, calls, host } from './fixture'
import { small } from '../fixtures/small'
import { layoutStrata } from '../../packages/core/src/layout'
import { layoutFromJSON, layoutToJSON } from '../../packages/core/src/layout-io'
import { resolve } from '../../packages/core/src/resolve'
import type { StrataLayout } from '../../packages/core/src/types'

describe('注入布局', () => {
  it('用注入的布局；headless 算好、存成 JSON、拿回来的也行', () => {
    const json = JSON.parse(JSON.stringify(layoutToJSON(layoutStrata(resolvedOf(small(2)), { radius: 26, anchor: 'onto' }))))
    const cached = layoutFromJSON(json)
    const seen: { radius?: number; anchor?: string }[] = []
    const s = new Strata(host, { anchor: 'onto', layout: (_data, defaults) => (seen.push(defaults), cached) })
    expect(s.setData(small(2))).toEqual([])
    expect(seen[0]).toEqual({ radius: 26, anchor: 'onto' })
    const lay = (s as unknown as { core: { expansion: { baseLayout: StrataLayout } } }).core.expansion.baseLayout
    expect(lay).toBe(cached)
    // 展开仍然在注入的布局上添子节点
    s.expand('tbl:orders')
    const m = (s as unknown as { core: { model: { layout: StrataLayout } } }).core.model
    expect(m.layout.nodes.get('fld:orders.id')).toBeDefined()
    expect(m.layout.nodes.get('tbl:orders')).toMatchObject({ x: cached.nodes.get('tbl:orders')!.x })
  })

  it('缺节点：给一条带 code 的问题，改为自己算；返回 null 就安静地自己算', () => {
    const full = layoutStrata(resolvedOf(small(2)))
    const nodes = new Map(full.nodes)
    nodes.delete('tbl:products')
    const s = new Strata(host, { layout: () => ({ ...full, nodes }) })
    const issues = s.setData(small(2))
    expect(issues).toEqual([expect.objectContaining({ level: 'warning', code: 'layout-incomplete', id: 'tbl:products' })])
    const lay = (s as unknown as { core: { expansion: { baseLayout: StrataLayout } } }).core.expansion.baseLayout
    expect(lay.nodes.has('tbl:products')).toBe(true)
    expect(new Strata(host, { layout: () => null }).setData(small(2))).toEqual([])
  })
})

function resolvedOf(d: ReturnType<typeof small>) {
  return resolve(d).resolved
}

describe('layoutMode：平面布局', () => {
  const stageCalls = () => calls.filter((c) => c.name === 'setLayout')
  const stateOf = (s: InstanceType<typeof Strata>) => (s as unknown as { core: { state: { stage: unknown } } }).core.state

  it('平面布局：层高归零、不缩不放、不分主次；力导照旧分层', () => {
    const s = new Strata(host, { layoutMode: 'grid' })
    s.setData(small(3))
    // arrange 交给渲染器的是全 0 的高度、全 1 的缩放（small(3) 三层）
    expect(stageCalls().at(-1)!.args[2]).toEqual({ heights: [0, 0, 0], scales: [1, 1, 1] })
    expect(stateOf(s).stage).toBe(null)

    // 力导：按主次算出来的层距，不是全 0
    const f = new Strata(host)
    f.setData(small(3))
    const stage = stageCalls().at(-1)!.args[2] as { heights: number[] } | null
    expect(stage === null || stage.heights.some((y) => y !== 0)).toBe(true)
  })

  it('布局带 flat 标记，setData 不报警告', () => {
    const s = new Strata(host, { layoutMode: 'tree' })
    const issues = s.setData(small(2))
    expect(issues).toEqual([])
    expect((s as unknown as { core: { model: { layout: StrataLayout } } }).core.model.layout.flat).toBe(true)
  })
})

describe('setLayoutMode 与位置 morph', () => {
  type MorphState = { start: number; duration: number; from: Map<string, { x: number; z: number }>; stagger: { maxRho: number } | null; offsetFrom?: Map<number, { x: number; z: number }>; offsetTo?: Map<number, { x: number; z: number }> } | null
  type Inner = {
    time: number
    active: unknown
    looks: { nodes: { x: number; z: number }[] } | null
    morph: MorphState
    options: { layoutMode?: string; layoutSpec?: unknown }
    model: { layout: StrataLayout; base: { nodes: { id: string }[]; edges: { s: number; t: number }[] }; renderer: { frames?: { offset?: { x: number; z: number } }[] } }
  }
  const coreOf = (s: InstanceType<typeof Strata>) => (s as unknown as { core: Inner }).core

  it('同一数据重算布局：options 更新、旧位置记进 morph、数据不换；同 mode 再调不动', () => {
    const s = new Strata(host)
    s.setData(small(2))
    const data = s.data
    const c = coreOf(s)
    s.setLayoutMode('grid')
    expect(c.options.layoutMode).toBe('grid')
    expect(c.model.layout.flat).toBe(true)
    expect(c.morph).not.toBe(null)
    expect(c.morph!.from.size).toBeGreaterThan(0)
    expect(s.data).toBe(data)
    // arrange 交给渲染器的还是全 0 的高度
    expect(calls.filter((x) => x.name === 'setLayout').at(-1)!.args[2]).toEqual({ heights: [0, 0], scales: [1, 1] })
    const m = c.morph
    s.setLayoutMode('grid')
    expect(c.morph).toBe(m)
    // 切回力导：flat 标记没了
    s.setLayoutMode('force')
    expect(c.model.layout.flat).toBeUndefined()
  })

  it('创建时 layoutSpec 优先；旧 setLayoutMode 即使模式名相同也会覆盖它', () => {
    const spec = { scope: 'layers', algorithm: 'grid', arrangement: 'stack', alignment: 'none' } as const
    const s = new Strata(host, { layoutMode: 'tree', layoutSpec: spec })
    s.setData(small(2))
    const c = coreOf(s)
    expect(c.options.layoutSpec).toEqual(spec)
    expect(c.model.layout.flat).toBeUndefined()
    s.setLayoutMode('tree')
    expect(c.options.layoutSpec).toBeUndefined()
    expect(c.model.layout.flat).toBe(true)
  })

  it('setLayoutSpec 运行时可切换分层和全图组合，并复用同一过渡生命周期', () => {
    const s = new Strata(host)
    s.setData(small(2))
    const c = coreOf(s)
    const layered = { scope: 'layers', algorithm: 'grid', arrangement: 'stack', alignment: 'none' } as const
    s.setLayoutSpec(layered)
    expect(c.options.layoutSpec).toEqual(layered)
    expect(c.model.layout.flat).toBeUndefined()
    expect(c.morph).not.toBe(null)
    s.setLayoutSpec({ scope: 'global', algorithm: 'concentric', arrangement: 'flat', alignment: 'none' })
    expect(c.model.layout.flat).toBe(true)
    s.setLayoutSpec({ scope: 'layers', algorithm: 'grid', arrangement: 'side-by-side', alignment: 'none' })
    expect(c.model.layout.frames?.every((f) => f.offset && Number.isFinite(f.offset.x))).toBe(true)
  })

  it('并排切换时层偏移随 morph 从旧位置连续插值', async () => {
    const { applyMorph } = await import('../../packages/core/src/engine/morph')
    const s = new Strata(host)
    s.setData(small(2))
    s.setLayoutSpec({ scope: 'layers', algorithm: 'grid', arrangement: 'side-by-side', alignment: 'none' })
    const c = coreOf(s)
    const m = c.morph!
    const target = c.model.renderer.frames!.map((f) => ({ ...f.offset! }))
    const looks = { nodes: c.model.base.nodes.map((n) => ({ ...c.model.layout.nodes.get(n.id)! })), edges: [], extra: { bridges: [], path: [], marks: [] } }
    c.time = m.start
    applyMorph(c as never, looks as never)
    expect(c.model.renderer.frames![0].offset).toEqual({ x: 0, z: 0 })
    c.model.base.nodes.forEach((n, i) => {
      const p = c.model.layout.nodes.get(n.id)!
      looks.nodes[i].x = p.x
      looks.nodes[i].z = p.z
    })
    c.time = m.start + m.duration
    applyMorph(c as never, looks as never)
    expect(c.model.renderer.frames!.map((f) => f.offset)).toEqual(target)
  })

  it('并排时切换主角层使用单层取景，而不是退回整排总览', () => {
    const s = new Strata(host)
    s.setData(small(3))
    s.setLayoutSpec({ scope: 'layers', algorithm: 'grid', arrangement: 'side-by-side', alignment: 'none' })
    calls.length = 0
    s.focusLayer('table')
    expect(calls.some((x) => x.name === 'fit')).toBe(true)
    expect(calls.some((x) => x.name === 'frame')).toBe(false)
  })

  it('连续切换布局：从屏幕上的插值位置继续，不跳回上一次目标点', () => {
    const s = new Strata(host)
    s.setData(small(2))
    s.setLayoutMode('grid')
    const c = coreOf(s)
    c.looks = { nodes: c.model.base.nodes.map((_, i) => ({ x: 40 + i, z: -20 - i })) }
    const expected = c.model.base.nodes.map((n) => ({ id: n.id, ...c.looks!.nodes[c.model.base.nodes.indexOf(n)] }))
    s.setLayoutMode('tree')
    for (const p of expected) expect(c.morph!.from.get(p.id)).toEqual({ x: p.x, z: p.z })
  })

  it('applyMorph：t=0 在旧位置，t=1 在新位置，边端点始终跟着节点', async () => {
    const { applyMorph } = await import('../../packages/core/src/engine/morph')
    const s = new Strata(host)
    s.setData(small(2))
    s.setLayoutMode('concentric')
    const c = coreOf(s)
    const id0 = c.model.base.nodes[0].id
    const from = c.morph!.from.get(id0)!
    const target = c.model.layout.nodes.get(id0)!
    const point = (i: number) => c.model.layout.nodes.get(c.model.base.nodes[i].id)!
    const looks = {
      nodes: c.model.base.nodes.map((n) => ({ ...c.model.layout.nodes.get(n.id)! })),
      edges: c.model.base.edges.map((e) => ({ a: { ...point(e.s) }, b: { ...point(e.t) } })),
      extra: { bridges: [], path: [], marks: [] },
    }
    c.time = c.morph!.start
    applyMorph(c as never, looks as never)
    expect(looks.nodes[0].x).toBeCloseTo(from.x, 9)
    expect(looks.nodes[0].z).toBeCloseTo(from.z, 9)
    const first = c.model.base.edges[0]
    expect(looks.edges[0].a.x).toBeCloseTo(looks.nodes[first.s].x, 9)
    expect(looks.edges[0].b.x).toBeCloseTo(looks.nodes[first.t].x, 9)
    c.time = c.morph!.start + 1
    // 真实场景里 styler 每帧都重算目标位置：第二次调用前把 looks 重置回目标
    c.model.base.nodes.forEach((n, i) => {
      const p = c.model.layout.nodes.get(n.id)!
      looks.nodes[i].x = p.x
      looks.nodes[i].z = p.z
    })
    applyMorph(c as never, looks as never)
    expect(looks.nodes[0].x).toBeCloseTo(target.x, 9)
    expect(looks.edges[0].a.x).toBeCloseTo(point(first.s).x, 9)
    expect(looks.edges[0].b.x).toBeCloseTo(point(first.t).x, 9)
    expect(c.morph).toBe(null)
  })

  it('首屏入场：平面和力导布局都错峰展开，起始帧不在盘心叠加高亮节点', async () => {
    const s = new Strata(host, { layoutMode: 'tree' })
    s.setData(small(2))
    expect(coreOf(s).morph?.stagger).not.toBe(null)
    const f = new Strata(host)
    f.setData(small(2))
    const c = coreOf(f)
    expect(c.morph?.stagger).not.toBe(null)
    const { applyMorph } = await import('../../packages/core/src/engine/morph')
    const looks = { nodes: c.model.base.nodes.map((n) => ({ ...c.model.layout.nodes.get(n.id)!, alpha: 1 })), edges: [], extra: { bridges: [], path: [], marks: [] } }
    c.time = c.morph!.start
    applyMorph(c as never, looks as never)
    expect(looks.nodes.every((n) => n.alpha === 0)).toBe(true)
  })
})
