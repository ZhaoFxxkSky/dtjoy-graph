import { describe, expect, it } from 'vitest'
import { Strata, calls, canvasOf, host, indexOfNode, primeLooks, setPicked } from './fixture'
import { small } from '../fixtures/small'
import type { SelectInfo } from '../../packages/core/src/engine'

describe('只认 id', () => {
  it('fitNodes 按可见祖先取景并去重，不改选择、布局或隐藏状态', () => {
    const s = new Strata(host)
    s.fitNodes(['tbl:orders'])
    s.setData(small(2))
    s.setGroupCollapsed('sales', true)
    s.select('c:customer')
    calls.length = 0
    s.fitNodes(['fld:orders.id', 'tbl:orders', 'c:customer', 'missing'])
    expect(calls.map(({ name }) => name)).toEqual(['fit'])
    expect(calls[0].args[0]).toHaveLength(2)
    expect(s.selected).toBe('c:customer')
    expect(s.collapsedGroups).toEqual(['sales'])
    s.setLayerVisible('table', false)
    calls.length = 0
    s.fitNodes(['tbl:orders', 'missing'])
    s.fitNodes([])
    s.dispose()
    s.fitNodes(['c:customer'])
    expect(calls).toEqual([])
  })

  it("shot('layer', id) 框住那一层；不认得的层什么都不做", () => {
    const s = new Strata(host)
    s.setData(small(3))
    calls.length = 0
    s.shot('layer', { layer: 'table' })
    expect(calls.filter((c) => c.name === 'fit')).toHaveLength(1)
    calls.length = 0
    s.shot('layer', { layer: 'nope' })
    s.shot('layer')
    expect(calls.filter((c) => c.name === 'fit')).toHaveLength(0)
  })

  it('悬停：layer、group 是 id，名字另给；表收着的字段数和名词', () => {
    const s = new Strata(host, { locale: 'zh-CN' })
    s.setData(small(2))
    primeLooks(s)
    const hovers: unknown[] = []
    s.on('hover', (h) => hovers.push(h))
    setPicked(indexOfNode(s, 'tbl:orders'))
    canvasOf(s).fire('pointermove', { clientX: 30, clientY: 40 })
    expect(hovers[0]).toMatchObject({
      id: 'tbl:orders',
      layer: 'table',
      layerName: '物理表',
      group: 'domain/sales',
      groupName: '销售',
      folds: 2,
      childNoun: '字段',
      expanded: false,
      pointer: { x: 30, y: 40 },
    })
    expect(Object.keys(hovers[0] as object)).not.toContain('x')
    // 英文的名词；自己配的 nodeStyles 盖掉内置的
    const en = new Strata(host, { nodeStyles: { entity: { childNoun: 'attributes' } } })
    en.setData(small(2))
    primeLooks(en)
    const got: unknown[] = []
    en.on('hover', (h) => got.push(h))
    setPicked(indexOfNode(en, 'tbl:orders'))
    canvasOf(en).fire('pointermove')
    setPicked(indexOfNode(en, 'c:order'))
    canvasOf(en).fire('pointermove')
    expect(got.map((h) => (h as { childNoun: string | null }).childNoun)).toEqual(['fields', 'attributes'])
  })

  it('LayerInfo.count 是顶层节点数（收着的字段不算，展开以后也不算）', () => {
    const s = new Strata(host)
    s.setData(small(2))
    expect(s.layers.map((l) => [l.id, l.count])).toEqual([
      ['onto', 4],
      ['table', 4],
    ])
    s.expand('tbl:orders')
    expect(s.layers.find((l) => l.id === 'table')!.count).toBe(4)
  })
})

describe('程序选中和鼠标选中走同一条路', () => {
  it('select(id) 发 select 事件（source api），开着跟随时主角跟过去', () => {
    const s = new Strata(host, { follow: true })
    s.setData(small(2))
    const events: SelectInfo[] = []
    s.on('select', (e) => events.push(e))
    expect(s.hero.id).toBe('onto')
    s.select('tbl:products')
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ node: { id: 'tbl:products', layer: 'table' }, source: 'api', pointer: null })
    expect(s.hero.id).toBe('table')
    expect(s.view.selected).toBe('tbl:products')
    // 收在表里的字段算在表头上；null 清掉，也发事件
    s.select('fld:orders.id')
    expect(events[1].node?.id).toBe('tbl:orders')
    s.select(null)
    expect(events[2]).toEqual({ node: null, source: 'api', pointer: null })
  })

  it('不开跟随：主角不动', () => {
    const s = new Strata(host)
    s.setData(small(2))
    s.select('tbl:products')
    expect(s.hero.id).toBe('onto')
  })

  it('setView 恢复选中：事件照发（source api），但不跟随、不抢镜头', () => {
    const s = new Strata(host, { follow: true })
    s.setData(small(2))
    const events: SelectInfo[] = []
    s.on('select', (e) => events.push(e))
    calls.length = 0
    s.setView({ selected: 'tbl:products', camera: { position: [1, 2, 3], target: [0, 0, 0] } })
    expect(events).toEqual([expect.objectContaining({ node: expect.objectContaining({ id: 'tbl:products' }), source: 'api' })])
    expect(s.hero.id).toBe('onto')
    // 镜头只按给的 camera 飞一次，没有为了跟随重新取景
    expect(calls.filter((c) => c.name === 'frame' || c.name === 'fit')).toHaveLength(0)
    expect(calls.filter((c) => c.name === 'fly')).toHaveLength(1)
  })

  it('点一下：source pointer，带指针的位置；再点一次放开', () => {
    const s = new Strata(host, { follow: true })
    s.setData(small(2))
    primeLooks(s)
    const events: SelectInfo[] = []
    s.on('select', (e) => events.push(e))
    setPicked(indexOfNode(s, 'tbl:customers'))
    canvasOf(s).fire('pointerdown', { clientX: 5, clientY: 6 })
    canvasOf(s).fire('pointerup', { clientX: 5, clientY: 6 })
    expect(events[0]).toMatchObject({ node: { id: 'tbl:customers' }, source: 'pointer', pointer: { x: 5, y: 6 } })
    expect(s.hero.id).toBe('table')
    canvasOf(s).fire('pointerdown', { clientX: 5, clientY: 6 })
    canvasOf(s).fire('pointerup', { clientX: 5, clientY: 6 })
    expect(events[1]).toMatchObject({ node: null, source: 'pointer' })
  })
})

describe('空字符串节点 id', () => {
  const data = {
    version: 2 as const,
    layers: [{ id: 'L', name: 'Layer' }],
    nodes: [
      { id: '', layer: 'L', label: 'Root' },
      { id: 'child', layer: 'L', label: 'Child', parent: '' },
    ],
    relations: [],
  }

  it('直接选中、映射到收起的父节点和恢复选中时，区分空 id、未知 id 与 null', () => {
    const s = new Strata(host)
    expect(s.setData(data)).toEqual([])
    s.select('')
    expect(s.selected).toBe('')
    expect(s.updateNodeLabels({ '': { en: 'Updated', 'zh-CN': '新名称' } })).toBe(1)
    s.setLocale('zh-CN')
    expect(s.view.selected).toBe('')
    s.select('unknown')
    expect(s.selected).toBeNull()
    calls.length = 0
    s.fitNodes(['unknown'])
    expect(calls).toEqual([])
    s.select('child')
    expect(s.selected).toBe('')
    s.select(null)
    expect(s.selected).toBeNull()
    s.setView({ selected: '' })
    expect(s.selected).toBe('')
    s.dispose()
  })

  it('搜索命中空 id 时取景，命中其子节点时展开并定位', async () => {
    const { revealSearchHit } = await import('../../packages/react/src/search')
    const s = new Strata(host)
    s.setData(data)
    calls.length = 0
    revealSearchHit(s, data, data.nodes[0])
    expect(s.selected).toBe('')
    expect(calls.map(call => call.name)).toContain('fit')
    revealSearchHit(s, data, data.nodes[1])
    expect(s.expanded).toEqual([''])
    expect(s.selected).toBe('child')
    s.dispose()
  })
})
