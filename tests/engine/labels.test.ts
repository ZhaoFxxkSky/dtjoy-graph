import { describe, expect, it, vi } from 'vitest'
import { Strata, calls, canvasOf, host, indexOfNode, primeLooks, setPicked } from './fixture'
import { small } from '../fixtures/small'
import type { SelectInfo } from '../../packages/core/src/engine'
import type { Core } from '../../packages/core/src/engine/core'
import { registerLocale } from '../../packages/core/src/locale'
import type { LabelOptions } from '../../packages/core/src/types'

describe('按稳定 id 更新名称', () => {
  const core = (s: InstanceType<typeof Strata>) => (s as unknown as { core: Core }).core
  const label = (s: InstanceType<typeof Strata>, id: string) => core(s).model!.specs[indexOfNode(s, id)]?.label

  it('同步更新名称和事件，保留选中、原图、镜头及布局，下一帧读到新名称', () => {
    const s = new Strata(host, { locale: 'en' })
    const base = small(2)
    const before = structuredClone(base)
    const id = 'c:order'
    s.setData(base)
    s.pinNode(id, { x: 8, z: 2 })
    s.select(id)
    const view = s.view
    const original = s.layoutInfo
    const model = core(s).model!
    const graphics = model.renderer
    const projected = model.data
    const coords = model.layout
    const i = indexOfNode(s, id)
    primeLooks(s)
    setPicked(i)
    canvasOf(s).fire('pointermove', { clientX: 11, clientY: 12 })
    const events: unknown[] = []
    s.on('layout', () => events.push('layout'))
    s.on('layers', () => events.push('layers'))
    s.on('hover', e => events.push(e?.label))
    s.on('select', e => events.push([e.node?.label, e.source]))
    calls.length = 0
    const name = { en: 'Purchase', 'zh-CN': '进货' }
    expect(s.updateNodeLabels({ [id]: name, 'tbl:orders': 'orders' })).toBe(1)
    name.en = 'overwritten'
    expect(events).toEqual(['layers', 'Purchase', ['Purchase', 'api']])
    expect(calls).toEqual([])
    expect(s.view).toEqual(view)
    expect(s.layoutInfo).toEqual(original)
    expect(core(s).model!.renderer).toBe(graphics)
    expect(core(s).model!.layout).toBe(coords)
    expect(projected.layers[0].nodes.find(n => n.id === id)?.label).toBe('订单')
    expect(s.data).not.toBe(base)
    expect(s.data!.relations).toBe(base.relations)
    expect(s.data!.nodes[0]).toBe(base.nodes[0])
    expect(s.data!.nodes[1].label).toEqual({ en: 'Purchase', 'zh-CN': '进货' })
    expect(base).toEqual(before)
    const frame = (s as unknown as { plugins: import('../../packages/core/src/engine/plugins').PluginHost }).plugins.frame(0.016)
    expect(frame?.nodes[i].label?.text).toBe('Purchase')
    const renamed = s.data
    expect(s.updateNodeLabels({ [id]: { en: 'Purchase', 'zh-CN': '进货' } })).toBe(0)
    expect(s.data).toBe(renamed)
    s.setLocale('zh-CN')
    expect(label(s, id)).toBe('进货')
    s.setTheme({ scheme: 'light' })
    expect(label(s, id)).toBe('进货')
    s.dispose()
    expect(s.updateNodeLabels({ [id]: 'late' })).toBe(0)
  })

  it('保持展开、聚合和路径状态，重新展开时仍是新名称', async () => {
    const { pathPlugin } = await import('../../packages/core/src/path')
    const s = new Strata(host)
    const path = s.use(pathPlugin())
    s.setData(small(2))
    path.play(['tbl:products'])
    s.setGroupCollapsed('sales', true)
    const before = path.progress.ids
    expect(s.updateNodeLabels({ 'tbl:products': 'Inventory', 'fld:orders.id': 'Key' })).toBe(2)
    expect(path.progress.ids).toEqual(before)
    expect(s.collapsedGroups).toEqual(['sales'])
    s.setGroupCollapsed('sales', false)
    expect(label(s, 'tbl:products')).toBe('Inventory')
    s.expand('tbl:orders', true)
    expect(label(s, 'fld:orders.id')).toBe('Key')
    expect(s.updateNodeLabels({ 'fld:orders.id': 'Number', 'tbl:orders': 'Purchases' })).toBe(2)
    expect(s.expanded).toContain('tbl:orders')
    expect(label(s, 'fld:orders.id')).toBe('Number')
    s.expand('tbl:orders', false)
    expect(label(s, 'tbl:orders')).toBe('Purchases')
    s.expand('tbl:orders', true)
    expect(label(s, 'fld:orders.id')).toBe('Number')
    s.dispose()
  })

  it('拒绝不完整补丁且不部分写入，原型同名 id、无效图层和重复 id 分开处理', () => {
    const s = new Strata(host)
    expect(s.updateNodeLabels({ missing: 'x' })).toBe(0)
    const data = small(2)
    data.nodes.push({ id: '__proto__', label: 'X', layer: 'onto' }, { id: 'bad', label: 'X', layer: 'unknown' }, { ...data.nodes[0] })
    s.setData(data)
    for (const name of ['missing', 'bad', 'c:customer']) {
      expect(() => s.updateNodeLabels({ 'c:order': 'Y', [name]: 'X' })).toThrow(RangeError)
    }
    for (const bad of [1, null, [], {}, { en: true }]) {
      expect(() => s.updateNodeLabels({ 'c:order': 'Y', 'tbl:orders': bad as never })).toThrow(TypeError)
    }
    expect(s.data).toBe(data)
    expect(label(s, 'c:order')).toBe('订单')
    expect(s.updateNodeLabels({ ['__proto__']: 'system' })).toBe(1)
    expect(label(s, '__proto__')).toBe('system')
    s.dispose()
  })

  it('监听器中改其他节点不丢失选中事件，同一节点的后续改名保持顺序', () => {
    const s = new Strata(host)
    s.setData(small(2))
    s.select('c:order')
    const labels: string[] = []
    const off = s.on('layers', () => {
      off()
      s.updateNodeLabels({ 'tbl:orders': 'other' })
    })
    s.on('select', event => {
      if (event.node?.label === 'first') s.updateNodeLabels({ 'c:order': 'newest' })
    })
    s.on('select', event => { if (event.node) labels.push(event.node.label) })
    s.updateNodeLabels({ 'c:order': 'first' })
    expect(labels).toEqual(['first', 'newest'])
    expect(label(s, 'c:order')).toBe('newest')
    s.dispose()
  })

  it('回调里再次提交时，不再补发旧名称的选中事件', () => {
    const s = new Strata(host)
    s.setData(small(2))
    s.select('c:order')
    const labels: string[] = []
    s.on('select', event => { if (event.node) labels.push(event.node.label) })
    const off = s.on('layers', () => {
      off()
      s.updateNodeLabels({ 'c:order': 'latest' })
    })
    s.updateNodeLabels({ 'c:order': 'old' })
    expect(labels).toEqual(['latest'])
    s.dispose()
  })
})

describe('语言', () => {
  it('setLocale 换语言、发 locale 事件；messages 按实例覆盖个别文案', () => {
    const s = new Strata(host, { messages: { 'ui.layers': 'Strata' } })
    expect(s.text('ui.layers')).toBe('Strata')
    expect(s.text('ui.overview')).toBe('Overview')
    const got: string[] = []
    s.on('locale', (l) => got.push(l))
    s.setLocale('zh-CN')
    expect(s.locale).toBe('zh-CN')
    expect(got).toEqual(['zh-CN'])
    // 覆盖不随语言变；换语言时可以一起换掉
    expect(s.text('ui.layers')).toBe('Strata')
    expect(s.text('ui.overview')).toBe('总览')
    s.setLocale('zh-CN', {})
    expect(s.text('ui.layers')).toBe('层')
  })

  it('setLocale：按语言给的名字重新挑（悬停、层、盘面），布局不重算；只有字符串的数据不重建', () => {
    const d = small(2)
    d.layers[0].name = { en: 'Ontology', 'zh-CN': '本体' }
    d.nodes.find((n) => n.id === 'c:order')!.label = { en: 'Order', 'zh-CN': '订单' }
    d.groupings![0].groups[0].name = { en: 'Sales', 'zh-CN': '销售' }
    let layouts = 0
    const s = new Strata(host, { layout: () => (layouts++, null) })
    s.setData(d)
    primeLooks(s)
    const hovers: { label: string; type: string | null; layerName: string; groupName: string | null }[] = []
    s.on('hover', (h) => h && hovers.push(h))
    const layers: string[][] = []
    s.on('layers', (ls) => layers.push(ls.map((l) => l.name)))
    setPicked(indexOfNode(s, 'c:order'))
    canvasOf(s).fire('pointermove')
    expect(hovers[0]).toMatchObject({ label: 'Order', type: 'entity', layerName: 'Ontology', groupName: 'Sales' })
    s.select('c:order')
    const selects: SelectInfo[] = []
    s.on('select', (e) => selects.push(e))
    calls.length = 0
    s.setLocale('zh-CN')
    expect(layouts).toBe(1)
    // 指着的、选中的节点按新语言再发一次：面板里存着的名字跟着换，不用等指针动
    expect(hovers[1]).toMatchObject({ label: '订单', layerName: '本体', groupName: '销售' })
    expect(selects).toEqual([expect.objectContaining({ source: 'api', pointer: null, node: expect.objectContaining({ id: 'c:order', label: '订单' }) })])
    expect(layers).toEqual([['本体', '物理表']])
    const base = calls.find((c) => c.name === 'setBase')!.args[0] as { plates: { plates: { name: string }[]; groups: { name: string }[] } }
    expect(base.plates.plates.map((p) => p.name)).toEqual(['本体', '物理表'])
    expect(base.plates.groups[0].name).toBe('销售')
    canvasOf(s).fire('pointermove')
    expect(hovers[2]).toMatchObject({ label: '订单', type: 'entity', layerName: '本体', groupName: '销售' })
    // 只有字符串的数据：换语言不重建
    const plain = new Strata(host)
    plain.setData(small(2))
    calls.length = 0
    const quiet: unknown[] = []
    plain.on('hover', (h) => quiet.push(h))
    plain.setLocale('zh-CN')
    expect(calls.filter((c) => c.name === 'setBase')).toEqual([])
    expect(quiet).toEqual([])
  })

  it('登记的语言：缺的键回退；问题描述、悬停的名词跟着它', () => {
    registerLocale('engine-test', { 'issue.duplicate-layer': 'Couche {layer} en double' }, { fallback: 'zh-CN' })
    const s = new Strata(host, { locale: 'engine-test' })
    const d = small(2)
    d.layers.push({ ...d.layers[0] })
    expect(s.setData(d).find((i) => i.code === 'duplicate-layer')?.message).toBe('Couche onto en double')
    expect(s.text('ui.overview')).toBe('总览')
  })
})

describe('名字的规则', () => {
  type Inner = { styler: { resolve(st: unknown): { nodes: { label: { alpha: number } }[] } }; model: { index: Map<string, number> } }
  const rest = { hover: -1, selected: -1, focusLayer: null, stage: null, spot: null, group: -1, time: 0 }
  /** 平时（没指着东西、不分主次）这个节点的名字出多少 */
  const labelOf = (s: InstanceType<typeof Strata>, id: string) => {
    const c = (s as unknown as { core: Inner }).core
    return c.styler.resolve(rest).nodes[c.model.index.get(id)!].label.alpha
  }
  const limitOf = (s: InstanceType<typeof Strata>) => (s as unknown as { renderer: { labelLimit: number } }).renderer.labelLimit

  it('选项和 setLabels：样式按新规则出名字，上限交给渲染器；getter 给拷贝', () => {
    const given: LabelOptions = { mode: 'hover', nodes: { 'c:order': 'always' }, max: 12.7 }
    const s = new Strata(host, { labels: given })
    s.setData(small(2))
    expect(limitOf(s)).toBe(12)
    expect(labelOf(s, 'c:order')).toBe(1)
    expect(labelOf(s, 'tbl:orders')).toBe(0)
    // 改调用方给的对象不影响引擎；getter 给的也是拷贝
    given.nodes!['c:order'] = 'hover'
    expect(s.labels).toEqual({ mode: 'hover', nodes: { 'c:order': 'always' }, max: 12.7 })
    s.labels.nodes!['c:order'] = 'hover'
    expect(labelOf(s, 'c:order')).toBe(1)
    s.setLabels({ max: -3 })
    expect(s.labels).toEqual({ max: -3 })
    expect(limitOf(s)).toBe(160)
    expect(labelOf(s, 'tbl:orders')).toBe(1)
    // 展开、换主题重建样式时规则跟着
    s.setLabels({ layers: { table: 'hover' } })
    s.setTheme({ accent: '#ffffff' })
    expect(labelOf(s, 'tbl:orders')).toBe(0)
    s.expand('tbl:orders')
    expect(labelOf(s, 'tbl:orders')).toBe(0)
  })

  it('maxWidth：交给渲染器，缺省 160；0 和 Infinity 不截，不合法的按缺省', () => {
    const widthOf = (s: InstanceType<typeof Strata>) => (s as unknown as { renderer: { labelMaxWidth: number } }).renderer.labelMaxWidth
    const s = new Strata(host, { labels: { maxWidth: 220 } })
    expect(widthOf(s)).toBe(220)
    expect(s.labels).toEqual({ maxWidth: 220 })
    s.setLabels({})
    expect(widthOf(s)).toBe(160)
    s.setLabels({ maxWidth: 0 })
    expect(widthOf(s)).toBe(0)
    s.setLabels({ maxWidth: Infinity })
    expect(widthOf(s)).toBe(0)
    s.setLabels({ maxWidth: -1 })
    expect(widthOf(s)).toBe(160)
    s.setLabels({ maxWidth: NaN })
    expect(widthOf(s)).toBe(160)
  })

  it('没有数据时 setLabels 也收下，setData 之后生效', () => {
    const s = new Strata(host)
    s.setLabels({ mode: 'hover' })
    s.setData(small(2))
    expect(labelOf(s, 'c:order')).toBe(0)
  })
})

describe('回放路径的名称更新', () => {
  it('改名后下一帧的步骤序号配新名称，保持模型、进度，不重复发出 step', async () => {
    const { pathPlugin } = await import('../../packages/core/src/path')
    const s = new Strata(host, { locale: 'en' })
    const path = s.use(pathPlugin())
    s.setData(small(2))
    const { core, plugins } = s as unknown as { core: Core; plugins: import('../../packages/core/src/engine/plugins').PluginHost }
    const ids = ['c:order', 'tbl:orders']
    const model = core.model!
    const step = vi.fn()
    path.on('step', step)
    path.play(ids)
    core.time = 2
    const labels = () => {
      const frame = plugins.frame(0.016)!
      return ids.map(id => frame.nodes[model.index.get(id)!].label?.text)
    }
    expect(labels()).toEqual(['① 订单', '② orders'])
    const progress = path.progress
    expect(progress).toEqual({ ids, reached: 2 })
    s.updateNodeLabels({ 'c:order': { en: 'Purchase', 'zh-CN': '采购' }, 'tbl:orders': 'purchases' })
    expect(core.model).toBe(model)
    expect(labels()).toEqual(['① Purchase', '② purchases'])
    s.updateNodeLabels({ 'tbl:orders': 'purchase_records' })
    expect(labels()).toEqual(['① Purchase', '② purchase_records'])
    expect(path.progress).toEqual(progress)
    expect(step).toHaveBeenCalledTimes(1)
    s.dispose()
  })
})
