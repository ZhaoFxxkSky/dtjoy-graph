import { describe, expect, it, vi } from 'vitest'
import { Strata, calls, host } from './fixture'
import { small } from '../fixtures/small'
import type { Core } from '../../packages/core/src/engine/core'
import { layoutStrata } from '../../packages/core/src/layout'
import { groupNodeId } from '../../packages/core/src/layout/group-collapse'
import type { StrataLayout } from '../../packages/core/src/types'

describe('可中断的图谱动效', () => {
  const core = (s: InstanceType<typeof Strata>) => (s as unknown as { core: Core }).core

  it('重播只影响绘制，选择和固定位置保留，展开沿父节点开始', () => {
    const s = new Strata(host)
    expect(s.replayEntrance()).toBe(false)
    s.setData(small(2))
    s.pinNode('tbl:orders', { x: 4, z: 3 })
    s.select('tbl:orders')
    const view = s.view
    const model = core(s).model
    const before = calls.length
    expect(s.replayEntrance(1.8)).toBe(true)
    expect(core(s).morph?.duration).toBe(1.8)
    expect(s.transitioning).toBe(true)
    expect(s.view).toEqual(view)
    expect(core(s).model).toBe(model)
    expect(calls).toHaveLength(before)
    for (const duration of [0, -1, NaN, Infinity]) expect(() => s.replayEntrance(duration)).toThrow(RangeError)
    s.expand('tbl:orders')
    expect(core(s).morph?.from.get('fld:orders.id')).toEqual({ x: 4, z: 3 })
    expect(s.selected).toBe('tbl:orders')
    s.dispose()
    expect(s.transitioning).toBe(false)
    expect(s.replayEntrance()).toBe(false)
  })

  it('运行时系统偏好优先，插件实时感知，销毁后注销监听', () => {
    const media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
    vi.stubGlobal('matchMedia', () => media)
    const s = new Strata(host, { motion: false })
    const reduced = s.use({ name: 'probe', install: ctx => () => ctx.reducedMotion })
    const events: boolean[] = []
    s.on('motion', enabled => events.push(enabled))
    const change = media.addEventListener.mock.calls[0][1]
    s.setData(small(2))
    expect(s.replayEntrance()).toBe(false)
    s.setMotion(true)
    expect(reduced()).toBe(false)
    expect(s.replayEntrance()).toBe(true)
    media.matches = true
    change()
    expect(s.transitioning).toBe(false)
    expect(calls.some(call => call.name === 'finishFlight')).toBe(true)
    s.setMotion(true)
    expect(reduced()).toBe(true)
    expect(s.replayEntrance()).toBe(false)
    s.setMotion(false)
    media.matches = false
    change()
    expect(s.reducedMotion).toBe(true)
    s.setMotion(true)
    expect(events).toEqual([true, false, true])
    s.dispose()
    expect(media.removeEventListener).toHaveBeenCalledWith('change', change)
  })

  it('等待新模型时不重播旧图，提交后仅为新增节点建立局部过渡', async () => {
    const s = new Strata(host, { layoutMode: 'force' })
    const data = small(2)
    s.setData(data)
    s.setMotion(false)
    s.setMotion(true)
    const updated = structuredClone(data)
    updated.nodes.push({ id: 'new', layer: 'table', label: 'new' })
    updated.relations.push({ source: 'tbl:orders', target: 'new' })
    s.setData(updated, { cooperative: true })
    expect(s.replayEntrance()).toBe(false)
    await s.ready()
    expect(core(s).morph?.from.has('new')).toBe(true)
    expect(core(s).morph?.stagger).toBeNull()
    s.setMotion(false)
    expect(core(s).morph).toBeNull()
    s.dispose()
  })
})

describe('快照与布局生命周期', () => {
  const coreOf = (s: InstanceType<typeof Strata>) => (s as unknown as { core: Core }).core

  it('完整快照能清空旧值及反向还原，局部更新不改变缺省字段', () => {
    const s = new Strata(host, { layoutMode: 'grid' })
    s.setData(small(2))
    const empty = JSON.parse(JSON.stringify(s.view))
    expect(empty).toMatchObject({ pins: {}, collapsedGroups: [], expandedLayer: null })
    s.pinNode('c:customer', { x: 15, z: 8 })
    s.setGroupCollapsed('sales', true)
    s.focusLayer('table')
    const full = JSON.parse(JSON.stringify(s.view))
    expect(full).toMatchObject({ pins: { 'c:customer': { x: 15, z: 8 } }, collapsedGroups: ['sales'], expandedLayer: 'table' })
    s.setView({ selected: 'c:customer' })
    expect(s.view).toEqual({ ...full, selected: 'c:customer' })
    s.setView(empty)
    expect(s.view).toEqual(empty)
    s.setView(full)
    expect(s.view).toEqual(full)
  })

  it('恢复和直接切换分组都按 id 重绑回放，下一帧不读旧下标', async () => {
    const { pathPlugin } = await import('../../packages/core/src/path')
    const s = new Strata(host, { layoutMode: 'grid' })
    const path = s.use(pathPlugin())
    s.setData(small(2))
    path.play(['tbl:products'])
    const events: unknown[] = []
    s.on('groupCollapsed', (e) => events.push(e))
    s.setView({ collapsedGroups: ['sales', 'domain/sales', 'missing'] })
    expect(path.ids).toEqual(['tbl:products'])
    expect(path.progress.ids).toEqual([groupNodeId('table', 'domain/sales')])
    const plugins = (s as unknown as { plugins: import('../../packages/core/src/engine/plugins').PluginHost }).plugins
    expect(plugins.frame(0.016)).toBeTruthy()
    s.toggleGroup('domain/sales')
    expect(path.progress.ids).toEqual(['tbl:products'])
    expect(plugins.frame(0.016)).toBeTruthy()
    expect(events).toEqual([{ id: 'sales', collapsed: true }, { id: 'sales', collapsed: false }])
  })

  it.each(['all', 'selected', 'adjacent'] as const)('关系显示 %s 保持至下一份数据', (mode) => {
    const s = new Strata(host, { relationVisibility: mode })
    s.setData(small(2))
    expect(coreOf(s).state.relationVisibility).toBe(mode)
    const next = mode === 'all' ? 'selected' : 'all'
    s.setRelationVisibility(next)
    s.setData(small(3))
    expect(coreOf(s).state.relationVisibility).toBe(next)
  })

  it('两个实例共用冻结的 options，切换只改本实例', () => {
    const options = Object.freeze({ layoutMode: 'grid' } as const)
    const a = new Strata(host, options)
    const b = new Strata(host, options)
    a.setData(small(2))
    b.setData(small(2))
    a.setLayoutMode('tree')
    a.setLayoutSpec({ scope: 'layers', algorithm: 'grid', arrangement: 'stack', alignment: 'none' })
    expect(coreOf(a).model!.layout.flat).toBeFalsy()
    expect(coreOf(b).model!.layout.flat).toBe(true)
    expect(options).toEqual({ layoutMode: 'grid' })
  })

  it('后台布局切换采用最后请求，折叠操作和等待者跟到新数据；销毁后丢弃迟到结果', async () => {
    const finish: (() => void)[] = []
    vi.stubGlobal('Worker', class {
      onmessage!: (event: { data: import('../../packages/core/src/layout/worker').LayoutReply }) => void
      postMessage(request: import('../../packages/core/src/layout/worker').LayoutRequest) {
        finish.push(() => this.onmessage({ data: { id: request.id, layout: layoutStrata(request.data, request.opts) } }))
      }
      terminate() {}
    })
    const s = new Strata(host, { layoutWorker: 0 })
    const seen: boolean[] = []
    s.on('layout', (info) => seen.push(info.pending))
    s.setData(small(2))
    const ready = s.ready()
    s.setLayoutMode('tree')
    s.setGroupCollapsed('sales', true)
    s.setLayoutSpec({ algorithm: 'grid', scope: 'layers', arrangement: 'side-by-side', alignment: 'none' })
    expect(finish).toHaveLength(4)
    for (const reply of [...finish].reverse()) reply()
    await ready
    expect(seen).toEqual([true, true, true, true, false])
    expect(calls.filter((call) => call.name === 'setBase')).toHaveLength(1)
    expect(coreOf(s).model!.layout.frames?.[0].offset).toBeDefined()
    expect(s.collapsedGroups).toEqual(['sales'])
    expect(coreOf(s).model!.index.has(groupNodeId('table', 'domain/sales'))).toBe(true)
    s.setData(small(3))
    s.setLayoutMode('concentric')
    s.toggleGroup('sales')
    const pending = s.ready()
    s.dispose()
    calls.length = 0
    finish.at(-1)!()
    await pending
    expect(calls).toEqual([])
    expect(s.layoutInfo?.error).toBe('disposed')
  })

  it('固定展开子节点，收起不污染基础布局，再次展开保持位置', () => {
    const s = new Strata(host, { layoutMode: 'grid' })
    s.setData(small(2))
    const id = 'fld:orders.id'
    const pos = { x: 40, z: 80 }
    s.expand('tbl:orders')
    expect(s.pinNode(id, pos)).toBe(true)
    const position = () => coreOf(s).model!.layout.nodes.get(id)
    expect(position()).toMatchObject(pos)
    s.setExpanded([])
    expect(position()).toBeUndefined()
    s.setLayoutMode('tree')
    s.expand('tbl:orders')
    expect(position()).toMatchObject(pos)
    expect(s.unpinNode(id)).toBe(true)
    expect(position()).not.toMatchObject(pos)
  })

  it('销毁后所有固定、分组和布局方法不再改状态或重建渲染器', () => {
    const s = new Strata(host)
    s.setData(small(2))
    s.pinNode('c:order', { x: 4, z: 12 })
    const before = s.view
    s.dispose()
    calls.length = 0
    expect(s.pinNode('c:customer')).toBe(false)
    expect(s.unpinNode('c:order')).toBe(false)
    s.setPins({})
    s.toggleGroup('sales')
    s.setLayoutMode('grid')
    s.setView({ collapsedGroups: ['sales'], pins: {} })
    expect(s.view).toEqual(before)
    expect(calls).toEqual([])
  })
})

describe('固定节点与位置持久化', () => {
  it('固定位置在换布局、换数据和视图恢复时保持', () => {
    const s = new Strata(host)
    s.setData(small(2))
    const c = (s as unknown as { core: { model: { layout: StrataLayout; base: { nodes: { id: string }[] } } } }).core
    const id = c.model.base.nodes[0].id
    expect(s.pinNode(id, { x: 123, z: -45 })).toBe(true)
    expect(c.model.layout.nodes.get(id)).toMatchObject({ x: 123, z: -45 })
    s.setLayoutSpec({ scope: 'layers', algorithm: 'grid', arrangement: 'stack', alignment: 'none' })
    expect(c.model.layout.nodes.get(id)).toMatchObject({ x: 123, z: -45 })
    s.setData(s.data!)
    expect(c.model.layout.nodes.get(id)).toMatchObject({ x: 123, z: -45 })
    const view = s.view
    s.unpinNode(id)
    expect(s.pinned[id]).toBeUndefined()
    s.setView(view)
    expect(s.pinned[id]).toEqual({ x: 123, z: -45 })
  })

  it('创建时 pins 选项也参与布局', () => {
    const s = new Strata(host)
    s.setData(small(2))
    const id = (s as unknown as { core: { model: { layout: StrataLayout; base: { nodes: { id: string }[] } } } }).core.model.base.nodes[0].id
    const withPin = new Strata(host, { pins: { [id]: { x: 7, z: 8 } } })
    withPin.setData(small(2))
    const c = (withPin as unknown as { core: { model: { layout: StrataLayout } } }).core
    expect(c.model.layout.nodes.get(id)).toMatchObject({ x: 7, z: 8 })
  })
})
