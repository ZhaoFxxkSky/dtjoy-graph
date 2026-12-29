import { describe, expect, it, vi } from 'vitest'
import { Strata, calls, host, userMoves } from './fixture'
import { small } from '../fixtures/small'
import { mixHex } from '../../packages/core/src/color'
import type { Core } from '../../packages/core/src/engine/core'
import { layoutStrata } from '@dtjoy-graph/layout'
import * as layoutEngine from '../../packages/layout/src/strata/strata'
import { nodeColor } from '../../packages/core/src/model'
import { resolve, DARK } from '@dtjoy-graph/model'
import type { Resolved, StrataLayout } from '../../packages/core/src/types'

describe('增量布局', () => {
  const coreOf = (s: InstanceType<typeof Strata>) => (s as unknown as { core: Core }).core
  const added = (count = 1) => {
    const data = small(2)
    for (let i = 0; i < count; i++) {
      data.nodes.push({ id: 'new-' + i, layer: 'onto', label: 'new', groups: { domain: 'people' } })
      data.relations.push({ source: 'new-' + i, target: 'c:customer', type: 'depends' })
    }
    return data
  }

  it('仅节点改名沿用盘面，层名、组名、组色、重要度或成员变化重建盘面', () => {
    const s = new Strata(host)
    const plates = () => coreOf(s).model!.renderer.plates
    const data = small(2)
    s.setData(data)
    const original = plates()
    data.nodes[0].label = 'Renamed'
    s.setData(data)
    expect(plates()).toBe(original)
    expect(coreOf(s).model!.specs[0].label).toBe('Renamed')
    for (const change of [
      () => { data.layers[0].name = 'Layer' },
      () => { data.groupings![0].groups[0].name = 'Group' },
      () => { data.groupings![0].groups[0].color = '#aa4400' },
      () => { data.nodes[0].importance = 0.123 },
    ]) {
      const before = plates()
      change()
      s.setData(data)
      expect(s.layoutInfo?.strategy).toBe('reuse')
      expect(plates()).not.toBe(before)
      expect(plates()).not.toEqual(before)
    }
    const before = plates()
    data.nodes.push({ id: 'extra', layer: 'onto', label: 'Extra' })
    data.relations.push({ source: 'extra', target: 'c:customer' })
    s.setData(data)
    expect(s.layoutInfo?.strategy).toBe('insert')
    expect(plates()).not.toBe(before)
    expect(plates().plates[0].count).toBe(before.plates[0].count + 1)
  })

  it('插入只重绘变化层的底色，旧盘面释放后新盘面的几何和纹理仍可独立使用', async () => {
    const { Plates } = await import('../../packages/core/src/renderer/plates')
    const { createInk } = await import('../../packages/core/src/renderer/ink')
    const { createFog } = await import('../../packages/core/src/renderer/fog')
    const gradient = vi.fn(() => ({ addColorStop() {} }))
    const ctx = { measureText: () => ({ width: 12 }), fillRect() {}, fillText() {}, createRadialGradient: gradient }
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
    const s = new Strata(host)
    const plates = new Plates(DARK, createFog(70, 190), createInk(DARK))
    type Layer = { dots: { geometry: import('three').BufferGeometry }; washMat: { uniforms: { uMap: { value: import('three').CanvasTexture } } } }
    const current = () => (plates as unknown as { plates: Layer[] }).plates
    const input = () => coreOf(s).model!.renderer.plates
    s.setData(small(2))
    plates.build(input(), 1)
    const before = input()
    const original = current()[1]
    const oldTexture = original.washMat.uniforms.uMap.value
    const freed = vi.fn()
    oldTexture.addEventListener('dispose', freed)
    gradient.mockClear()
    s.setData(added())
    const next = input()
    expect(next.plates[0]).not.toBe(before.plates[0])
    expect(next.plates[1]).toBe(before.plates[1])
    plates.build(next, 1)
    expect(gradient).toHaveBeenCalledTimes(next.plates[0].nodes.length)
    const reused = current()[1]
    const texture = reused.washMat.uniforms.uMap.value
    const released = vi.fn()
    texture.addEventListener('dispose', released)
    expect(texture).not.toBe(oldTexture)
    expect(texture.image).toBe(oldTexture.image)
    expect(reused.dots.geometry).not.toBe(original.dots.geometry)
    expect(reused.dots.geometry.getAttribute('aDot').array).toEqual(original.dots.geometry.getAttribute('aDot').array)
    // 只换配色时，即使传入相同的单层对象，旧画布也不能继续沿用。
    gradient.mockClear()
    plates.build({ ...next, groups: next.groups.map((g) => ({ ...g, color: '#ff5533' })) }, 1)
    expect(gradient).toHaveBeenCalledTimes(next.plates[0].nodes.length + next.plates[1].nodes.length)
    expect(current()[1].washMat.uniforms.uMap.value.image).not.toBe(texture.image)
    expect(freed).toHaveBeenCalledTimes(1)
    expect(released).not.toHaveBeenCalled()
    plates.build(next, 1)
    expect(current()[1]).toBe(reused)
    const version = texture.version
    plates.touch()
    expect(texture.version).toBeGreaterThan(version)
    plates.dispose()
    expect(released).toHaveBeenCalledTimes(1)
    s.dispose()
  })

  it('校验与整理接受同一批关系，悬空项不占用 id，重复项保留第一条有效关系', () => {
    const data = small(2)
    data.relations = [
      { id: 'same', source: 'missing', target: 'c:order' },
      { id: 'same', source: 'c:customer', target: 'c:order' },
      { id: 'same', source: 'tbl:orders', target: 'tbl:customers' },
      { source: 'c:customer', target: 'tbl:customers' },
      { source: 'c:customer', target: 'tbl:customers' },
      { id: '', source: 'c:product', target: 'tbl:products' },
      { id: 'bad', source: 'c:customer', target: 'absent' },
    ]
    const s = new Strata(host)
    const issues = s.setData(data)
    expect(issues.map(({ code, level }) => [code, level])).toEqual([
      ['dangling-relation', 'error'], ['duplicate-relation', 'error'],
      ['duplicate-relation', 'warning'], ['dangling-relation', 'error'],
    ])
    expect(coreOf(s).model!.edgeId).toEqual(['same', 'c:customer||tbl:customers', ''])
    const updated = structuredClone(data)
    updated.nodes[0].label = 'Renamed'
    expect(s.setData(updated)).toEqual(issues)
    expect(s.layoutInfo?.strategy).toBe('reuse')
    expect(coreOf(s).model!.edgeId).toEqual(['same', 'c:customer||tbl:customers', ''])
  })

  it('按组调色与逐点计算一致，未分组、跨实例及换主题互不影响', () => {
    const a = new Strata(host)
    const b = new Strata(host, { theme: { scheme: 'light', starWhite: 0.37, ungrouped: '#62aaad' } })
    const check = (s: InstanceType<typeof Strata>) => {
      const c = coreOf(s)
      const m = c.model!
      const { theme } = m
      const { rest } = c.styler as unknown as { rest: unknown[] }
      m.base.nodes.forEach((node, i) => {
        const color = nodeColor(m, i)
        const group = node.group < 0 ? color : m.groupColors[node.group]
        expect(rest[i]).toMatchObject({
          color,
          edge: mixHex(theme.line, color, theme.lineTint),
          map: mixHex(theme.line, color, 0.55),
          glow: mixHex(group, color, 0.25),
          ringColor: mixHex(color, theme.highlight, 0.4),
          litColor: mixHex(color, theme.highlight, 0.18),
        })
      })
    }
    const data = small(2)
    delete data.nodes[0].groups
    a.setData(data)
    b.setData(data)
    check(a)
    check(b)
    a.setTheme({ highlight: '#ff6600', line: '#11af72', lineTint: 0.24 })
    check(a)
    check(b)
  })

  it('重复提交、改名、换序和重要度更新都不调用整图布局，展示与插件状态同步刷新', async () => {
    const { pathPlugin } = await import('../../packages/core/src/path')
    const s = new Strata(host, { layoutMode: 'grid' })
    const path = s.use(pathPlugin())
    const d = small(2)
    s.setData(d)
    const c = coreOf(s)
    const before = c.expansion.baseLayout!
    const full = vi.spyOn(layoutEngine, 'layoutStrata')
    try {
      s.setData(structuredClone(d))
      expect(c.expansion.baseLayout).toBe(before)
      expect(s.layoutInfo).toMatchObject({ strategy: 'reuse', pending: false })
      path.play(['c:order'])
      userMoves(s)
      calls.length = 0
      d.nodes[0].label = 'Renamed'
      d.nodes[0].importance = 0.123
      d.nodes.reverse()
      s.setData(d)
      expect(s.layoutInfo?.strategy).toBe('reuse')
      expect(full).not.toHaveBeenCalled()
      expect(c.model!.data.layers[0].nodes.find((n) => n.id === 'c:customer')?.label).toBe('Renamed')
      expect(c.model!.layout.nodes.get('c:customer')).toEqual({ ...before.nodes.get('c:customer'), importance: 0.123 })
      expect(path.ids).toBeNull()
      expect(c.morph).toBeNull()
      expect(calls.some(({ name }) => ['fit', 'fly', 'frame'].includes(name))).toBe(false)
    } finally {
      full.mockRestore()
      s.dispose()
    }
  })

  it('并排入场尚未完成时，复用原定的偏移，不锁在动画的中间帧', async () => {
    const { applyMorph } = await import('../../packages/core/src/engine/morph')
    const s = new Strata(host, { layoutSpec: { scope: 'layers', algorithm: 'grid', arrangement: 'side-by-side', alignment: 'none' } })
    s.setData(small(2))
    const c = coreOf(s)
    const target = structuredClone(c.model!.renderer.frames)
    applyMorph(c, c.styler!.resolve(c.state))
    expect(c.model!.renderer.frames).not.toEqual(target)
    s.setData(small(2))
    expect(s.layoutInfo?.strategy).toBe('reuse')
    expect(c.model!.renderer.frames).toEqual(target)
  })

  it('插件读取同一次提交的数据和模型，回调内再次提交不会被旧请求覆盖', () => {
    const s = new Strata(host)
    s.setData(small(2))
    const update = added()
    const latest = added(2)
    const seen: boolean[] = []
    s.use({
      name: 'observer',
      install(ctx) {
        ctx.onChange((change) => {
          if (change !== 'data') return
          seen.push(ctx.data === update ? !!ctx.model?.index.has('new-0') : !!ctx.model?.index.has('new-1'))
          if (ctx.data === update) s.setData(latest)
        })
      },
    })
    s.setData(update)
    expect(seen).toEqual([true, true])
    expect(s.data).toBe(latest)
    expect(coreOf(s).model!.index.has('new-1')).toBe(true)
    expect(s.layoutInfo?.strategy).toBe('insert')
  })

  it('全图平面避让其他层固定节点，并排、独立分组和已有折叠分组时重排', () => {
    const s = new Strata(host, { layoutSpec: { scope: 'global', algorithm: 'force', arrangement: 'flat', alignment: 'none' } })
    s.setData(small(2))
    s.setData(added())
    expect(s.layoutInfo?.strategy).toBe('insert')
    const first = coreOf(s).expansion.baseLayout!.nodes.get('new-0')!
    s.setData(small(2))
    s.pinNode('tbl:customers', first)
    s.setData(added())
    const second = coreOf(s).expansion.baseLayout!.nodes.get('new-0')!
    expect(s.layoutInfo?.strategy).toBe('insert')
    expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThan(1)
    s.setData(small(2))
    s.setLayoutSpec({ scope: 'layers', algorithm: 'force', arrangement: 'side-by-side', alignment: 'none' })
    s.setData(added())
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'mode' })
    s.setData(small(2))
    s.setLayoutSpec({ scope: 'groups', algorithm: 'force', arrangement: 'stack', alignment: 'none' })
    s.setData(added())
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'mode' })
    s.setData(small(2))
    s.setLayoutMode('force')
    s.setGroupCollapsed('sales', true)
    s.setData(added())
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'mode' })
  })

  it('新点已固定或无法放入原扇区时安全回退，不改变旧布局对象', () => {
    const s = new Strata(host, { pins: { 'new-0': { x: 45, z: 0 } } })
    s.setData(small(2))
    s.setData(added())
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'pinned' })
    expect(coreOf(s).model!.layout.nodes.get('new-0')).toMatchObject({ x: 45, z: 0 })
    s.setData(small(2))
    s.setPins({})
    const group = coreOf(s).expansion.baseLayout!.groups.find((g) => g.id === 'domain/people')!
    s.pinNode('c:customer', { x: -100 * Math.cos(group.angle), z: -100 * Math.sin(group.angle) })
    const old = coreOf(s).expansion.baseLayout!
    const saved = structuredClone(old)
    s.setData(added())
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'no-space' })
    expect(old).toEqual(saved)
  })

  it('多点插入保持原坐标、分区和边界，度数、尺寸和重要度与整图布局一致', () => {
    const s = new Strata(host)
    s.setData(small(2))
    s.pinNode('tbl:customers', { x: 80, z: 80 })
    s.expand('tbl:orders', true)
    s.select('c:customer')
    const c = coreOf(s)
    const before = structuredClone(c.expansion.baseLayout!)
    const data = added(4)
    data.relations.push({ source: 'new-0', target: 'new-1' })
    data.relations.push({ source: 'new-1', target: 'c:customer', type: 'second-edge' })
    const full = vi.spyOn(layoutEngine, 'layoutStrata')
    try {
      s.setData(data)
      expect(full).not.toHaveBeenCalled()
      expect(s.layoutInfo).toMatchObject({ strategy: 'insert', worker: false, pending: false })
    } finally {
      full.mockRestore()
    }
    expect(s.view.selected).toBeNull()
    expect(s.expanded).toContain('tbl:orders')
    expect(c.model!.layout.nodes.has('fld:orders.id')).toBe(true)
    expect(s.pinned['tbl:customers']).toEqual({ x: 80, z: 80 })
    const next = c.expansion.baseLayout!
    const expected = layoutStrata(resolve(data).resolved)
    expect(next.nodes.size).toBe(expected.nodes.size)
    expect(next.blocks).toEqual(before.blocks)
    expect(next.linkClass).toEqual(before.linkClass)
    for (const [id, p] of next.nodes) {
      const { r, degree, importance, group } = expected.nodes.get(id)!
      expect(p).toMatchObject({ r, degree, importance, group })
      expect(next.radii[p.layer]).toBeGreaterThanOrEqual(before.radii[p.layer])
      expect(next.radii[p.layer]).toBeGreaterThanOrEqual(Math.hypot(p.x, p.z) + p.r + 2.5)
      const old = before.nodes.get(id)
      if (old) expect(p).toMatchObject({ x: old.x, z: old.z })
      else for (const q of next.nodes.values()) if (p.layer === q.layer && p.id !== q.id) {
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(p.r + q.r + 0.8)
      }
    }
    const people = next.groups.find((g) => g.id === 'domain/people')!
    expect(people.span).toBe(before.groups[people.index].span)
    expect(people.spread).toBeGreaterThan(0)
    expect(people.centroid).not.toEqual(before.groups[people.index].centroid)
    s.setData(structuredClone(data))
    expect(s.layoutInfo?.strategy).toBe('reuse')
    expect(c.expansion.baseLayout).toEqual(next)
  })

  it.each(['grid', 'tree', 'concentric', 'hierarchy'] as const)('%s 新增节点重排，遵守算法原本的约束', (layoutMode) => {
    const s = new Strata(host, { layoutMode })
    s.setData(small(2))
    const data = added()
    s.setData(data)
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'mode' })
    expect(coreOf(s).expansion.baseLayout).toEqual(layoutStrata(resolve(data).resolved, { mode: layoutMode }))
  })

  it('区分拓扑变化、无旧邻居和批量新增导致的重排，原地修改也可识别', () => {
    const s = new Strata(host)
    const data = small(2)
    s.setData(data)
    data.relations.push({ source: 'c:customer', target: 'c:product' })
    s.setData(data)
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'relations' })
    s.setData(small(2))
    const isolated = added()
    isolated.relations.pop()
    s.setData(isolated)
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'no-neighbour' })
    s.setData(small(2))
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'nodes' })
    s.setData(added(5))
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'batch' })
  })

  it('空委托允许沿用内置布局，小批量新增节点沿用原中心并播放过渡', () => {
    const s = new Strata(host, { layout: () => null })
    s.setData(small(2))
    const center = coreOf(s).model!.layout.nodes.get('c:customer')!
    s.setData(added(), { reuseFallback: true })
    expect(s.layoutInfo?.strategy).toBe('insert')
    expect(coreOf(s).model!.layout.nodes.get('c:customer')).toMatchObject({ x: center.x, z: center.z })
    expect(s.transitioning).toBe(true)
    s.setData(added(), { reuseFallback: true })
    expect(s.layoutInfo?.strategy).toBe('reuse')
    s.setData(added())
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'provider' })
  })

  it('未提交的请求不会让内置规划器误用外部坐标', () => {
    const provide = vi.fn((data: Resolved): StrataLayout | null => layoutStrata(data))
    const s = new Strata(host, { layout: provide })
    s.setData(small(2), { reuseFallback: true })
    expect(s.layoutInfo?.strategy).toBe('injected')
    provide.mockReturnValue(null)
    s.setData(added(), { cooperative: true, reuseFallback: true })
    expect(s.layoutInfo?.pending).toBe(true)
    s.setData(added(), { reuseFallback: true })
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'provider' })
  })

  it('切换算法时采用的外部布局也不能作为后续增量更新的基准', () => {
    const provide = vi.fn((_data: Resolved): StrataLayout | null => null)
    const s = new Strata(host, { layout: provide })
    s.setData(small(2))
    provide.mockImplementationOnce(data => layoutStrata(data))
    s.setLayoutMode('grid')
    s.setData(small(2), { reuseFallback: true })
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'provider' })
  })

  it('外部布局提供方优先，即使相同输入和临时无返回值也不复用旧坐标', () => {
    const provide = vi.fn((data: Resolved): StrataLayout | null => layoutStrata(data))
    const s = new Strata(host, { layout: provide })
    s.setData(small(2))
    expect(s.layoutInfo?.strategy).toBe('injected')
    provide.mockReturnValueOnce(null)
    s.setData(small(2))
    expect(provide).toHaveBeenCalledTimes(2)
    expect(s.layoutInfo).toMatchObject({ strategy: 'full', reason: 'provider' })
  })

  it('数据更新保留相同 id 的位置，新节点按关系就近插入', () => {
    const s = new Strata(host)
    s.setData(small(2))
    const c = (s as unknown as { core: { model: { layout: StrataLayout; base: { nodes: { id: string; layer: string }[] } } } }).core
    const id = c.model.base.nodes[0].id
    const before = { ...c.model.layout.nodes.get(id)! }
    const data = structuredClone(s.data!)
    data.nodes.push({ id: 'new-node', layer: s.data!.layers[0].id, label: 'new node' })
    data.relations.push({ source: 'new-node', target: id, type: 'depends' })
    s.setData(data)
    expect(c.model.layout.nodes.get(id)).toMatchObject({ x: before.x, z: before.z })
    const inserted = c.model.layout.nodes.get('new-node')!
    expect(Number.isFinite(inserted.x)).toBe(true)
    expect(Number.isFinite(inserted.z)).toBe(true)
    expect(Math.hypot(inserted.x - before.x, inserted.z - before.z)).toBeLessThan(10)
  })
})
