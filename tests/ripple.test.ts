import { describe, expect, it } from 'vitest'
import { layoutStrata } from '../packages/core/src/layout'
import { buildModel } from '../packages/core/src/model'
import { Emitter, type StrataChange, type StrataContext, type StrataEvents, type StrataOverlay } from '../packages/core/src/plugin'
import { resolve } from '../packages/core/src/resolve'
import { ripplePlugin } from '../packages/core/src/ripple'
import { Styler } from '../packages/core/src/styler'
import { DARK, LIGHT } from '../packages/core/src/theme'
import type { StrataData } from '../packages/core/src/types'

// 两列等长路径汇入 d，含平行边、反向边、父子节点及一条穿过隐藏层的支路。
const data: StrataData = {
  version: 2,
  layers: ['first', 'second', 'hidden'].map(id => ({ id, name: id })),
  nodes: [
    ...['a', 'b', 'c', 'isolated'].map(id => ({ id, layer: 'first', label: id })),
    { id: 'field', layer: 'first', label: 'field', parent: 'a' },
    ...['d', 'e'].map(id => ({ id, layer: 'second', label: id })),
    { id: 'h', layer: 'hidden', label: 'h' },
  ],
  relations: [
    ['a', 'b'], ['a', 'b'], ['c', 'a'], ['b', 'd'], ['d', 'b'], ['c', 'd'],
    ['d', 'e'], ['a', 'h'], ['h', 'isolated'],
  ].map(([source, target], i) => ({ id: String(i), source, target })),
}

// 使用真实的折叠、模型和逐帧样式，手动推进引擎时钟，不需要 WebGL。
function setup(theme = DARK) {
  const { resolved } = resolve(data)
  const model = buildModel(resolved, layoutStrata(resolved, { radius: 26 }), theme)
  const styler = new Styler(model)
  const events = new Emitter<StrataEvents>()
  const indexOf = (id: string) => model.index.get(resolved.folded?.[id] ?? id) ?? -1
  let overlay: StrataOverlay
  let change: (kind: StrataChange) => void
  let dispose: () => void
  const ctx = {
    model, theme, indexOf, hidden: new Set([2]), reducedMotion: false, time: 0, disposed: false, mode: null as string | null,
    on: events.on.bind(events),
    overlay: (o: StrataOverlay) => { overlay = o },
    onChange: (cb: typeof change) => { change = cb },
    onDispose: (cb: typeof dispose) => { dispose = cb },
  }
  const api = ripplePlugin().install(ctx as unknown as StrataContext)
  const paint = (time: number) => {
    ctx.time = time
    const looks = styler.resolve({ selected: indexOf('a'), hover: -1, spot: null, group: -1, stage: null, focusLayer: null, time })
    overlay.paint!(looks, { time, dt: 1 / 60 })
    return looks
  }
  return { api, ctx, events, paint, indexOf, notify: (kind: StrataChange) => change(kind), dispose: () => { ctx.disposed = true; dispose() } }
}

describe('关系传播动画', () => {
  it.each(['outgoing', 'incoming'] as const)('%s 方向的笔尖沿原弧线移动，保留选中、底线及其他插件的标记', direction => {
    const { api, paint, indexOf } = setup()
    const baseline = paint(0)
    const other = structuredClone(baseline.edges[0])
    baseline.extra.marks.push(other)
    baseline.extra.path.push(other)
    const styles = structuredClone(baseline)
    expect(api.play('field', { direction, maxHops: 1, duration: 2.3 })).toBe(true)
    const frame = paint(0.25)
    const origin = frame.nodes[indexOf('a')]
    expect(origin.ring).toEqual(styles.nodes[indexOf('a')].ring)
    expect(origin.label).toEqual(styles.nodes[indexOf('a')].label)
    expect(origin.scale).toBeGreaterThan(1)
    expect(origin.halo!.alpha).toBeGreaterThan(styles.nodes[indexOf('a')].halo!.alpha)
    expect(frame.ripples).toHaveLength(1)
    expect(frame.edges).toEqual(styles.edges)
    expect(frame.extra.marks).toHaveLength(2)
    const line = frame.extra.marks[1]
    const edge = frame.edges[direction === 'outgoing' ? 0 : 2]
    expect(line.fromTarget).toBe(direction === 'incoming')
    expect(line.arc).toEqual(edge.arc)
    expect(line.a).toBe(edge.a)
    expect(line.b).toBe(edge.b)
    const progress = line.progress
    expect(progress).toBeGreaterThan(0)
    expect(paint(0.65).extra.marks[1]).toBe(line)
    expect(line.progress).toBeGreaterThan(progress)
    expect(line.progress).toBeLessThan(1)
    const arrived = paint(1.15)
    expect(arrived.nodes[indexOf('b')].scale > 1).toBe(direction === 'outgoing')
    expect(arrived.nodes[indexOf('c')].scale > 1).toBe(direction === 'incoming')
    expect(arrived.nodes[indexOf('d')].scale).toBe(1)
    api.stop()
    expect(paint(1.3)).toEqual(styles)
    expect(api.playing).toBe(false)
  })

  it('浅色下同时沿两支传播，按最短跳数合流，不沿回边重复或穿过隐藏层', () => {
    const { api, paint, indexOf } = setup(LIGHT)
    expect(api.play('a', { duration: 4.3 })).toBe(true)
    expect(paint(0.5).extra.marks.map(line => line.fromTarget)).toEqual([false, true])
    const second = paint(1.9)
    expect(second.extra.marks).toHaveLength(2)
    expect(second.extra.marks.every(line => line.colorB === LIGHT.accent)).toBe(true)
    expect(second.nodes[indexOf('d')].scale).toBe(1)
    const third = paint(2.15)
    expect(third.nodes[indexOf('d')].scale).toBeGreaterThan(1)
    expect(third.nodes[indexOf('isolated')].scale).toBe(1)
    expect(paint(3.15).nodes[indexOf('e')].scale).toBeGreaterThan(1)
    expect(paint(4.3).extra.marks).toHaveLength(0)
    expect(api.playing).toBe(false)
  })

  it('默认 2.5 秒，支持零跳和重新播放，输入不可用时不启动', () => {
    const { api, ctx, paint } = setup()
    expect(api.play('absent')).toBe(false)
    expect(api.play('h')).toBe(false)
    expect(api.play('a', { maxHops: -1 })).toBe(false)
    expect(api.play('a', { duration: Infinity })).toBe(false)
    expect(api.play('a', { duration: 0 })).toBe(false)
    expect(api.play('a')).toBe(true)
    expect(paint(0.25).extra.marks.length).toBeGreaterThan(0)
    expect(api.play('c', { maxHops: 0 })).toBe(true)
    expect(paint(0.75).extra.marks).toHaveLength(0)
    expect(api.playing).toBe(true)
    paint(2.75)
    expect(api.playing).toBe(false)
    ctx.mode = 'audit'
    expect(api.play('a')).toBe(false)
  })

  it('关闭动效立即清除传播，重新启用后等下一次主动播放', () => {
    const { api, ctx, events, paint } = setup()
    expect(api.play('a')).toBe(true)
    const frame = paint(0.2)
    expect(frame.extra.marks.length).toBeGreaterThan(0)
    expect(frame.ripples).toHaveLength(1)
    ctx.reducedMotion = true
    events.emit('motion', false)
    expect(api.playing).toBe(false)
    expect(frame.extra.marks).toHaveLength(0)
    expect(frame.ripples).toHaveLength(0)
    expect(api.play('a')).toBe(false)
    ctx.reducedMotion = false
    events.emit('motion', true)
    expect(api.playing).toBe(false)
    expect(api.play('a')).toBe(true)
  })

  it('图、模式、可见层与减少动态效果变化时停止，销毁后不再启动', () => {
    const { api, ctx, paint, notify, dispose } = setup()
    for (const kind of ['data', 'mode', 'hidden', 'model'] as const) {
      api.play('a')
      const frame = paint(ctx.time + 0.2)
      notify(kind)
      expect(frame.extra.marks).toHaveLength(0)
      expect(api.playing).toBe(false)
    }
    api.play('a')
    ctx.reducedMotion = true
    paint(ctx.time + 0.1)
    expect(api.playing).toBe(false)
    expect(api.play('a')).toBe(false)
    ctx.reducedMotion = false
    expect(api.play('a')).toBe(true)
    dispose()
    expect(api.playing).toBe(false)
    expect(api.play('a')).toBe(false)
  })
})
