import { describe, expect, it } from 'vitest'
import type { Core } from '../packages/core/src/engine/core'
import { applyMorph, finishMorph, transitionMorph, type Morph } from '../packages/core/src/engine/morph'
import { buildModel, type Model } from '../packages/core/src/model'
import { Styler, type StyleState } from '../packages/core/src/styler'
import type { Resolved, StrataLayout } from '../packages/core/src/types'

function graph(points: [string, number][], links: [string, string, string][], offset?: number) {
  const data: Resolved = {
    groups: [], links: [],
    layers: [{
      id: 'layer', name: 'Layer',
      nodes: points.map(([id]) => ({ id, label: id })),
      edges: links.map(([id, source, target]) => ({ id, source, target })),
    }],
  }
  const layout: StrataLayout = {
    nodes: new Map(points.map(([id, x]) => [id, { id, x, z: -x, layer: 0, r: 1, group: -1, degree: 2, depth: 0, importance: 1, blocks: [] }])),
    radii: [20], groups: [], anchor: 0, blocks: [], linkClass: new Map(),
    frames: [{ shape: 'circle', bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 }, ...(offset === undefined ? {} : { offset: { x: offset, z: 0 } }) }],
  }
  return buildModel(data, layout)
}

const state: StyleState = { hover: -1, selected: -1, focusLayer: null, stage: null, spot: null, group: -1, time: 0 }
const core = (model: Model, morph: Morph | null) => ({ model, state, morph, time: 0, active: null }) as Core
const frame = (c: Core, time: number) => {
  const looks = new Styler(c.model!).resolve(c.state)
  c.time = time
  applyMorph(c, looks)
  return looks
}

describe('图版更替', () => {
  it('重排按 id 读取上一帧，关系换序不重播；新关系从端点渐长，终点完全一致', () => {
    const old = graph([['a', 1], ['', 2]], [['p', 'a', ''], ['q', '', 'a']])
    const live = new Styler(old).resolve(state)
    live.nodes[0].x = 4
    const next = graph([['', -1], ['a', 9.1]], [['q', '', 'a'], ['r', '', 'a'], ['p', 'a', '']])
    const c = core(next, transitionMorph(old, live, next, 1, 0.2, false))
    const first = frame(c, 1)
    expect(first.nodes.map(n => n.x)).toEqual([2, 4])
    expect(first.edges.map(e => e.progress)).toEqual([1, 0, 1])
    const mid = frame(c, 1.1)
    expect(mid.nodes[1].x).toBeCloseTo(6.55)
    expect(mid.edges[0].b.x).toBe(mid.nodes[1].x)
    expect(mid.edges[1].progress).toBeCloseTo(0.5)
    expect(frame(c, 1.2)).toEqual(new Styler(next).resolve(state))
    expect(c.morph).toBeNull()
    expect(transitionMorph(next, null, next, 2, 1, true)).toBeNull()
    expect(transitionMorph(old, null, next, 2, 0, true)).toBeNull()
  })

  it('新增点按最短图距离错峰，从更近的旧邻居出发；旧点和旧边不进入逐帧列表', () => {
    const old = graph([['a', 1], ['b', 10]], [['ab', 'a', 'b']])
    const next = graph([['z', 16], ['y', 14], ['b', 10], ['x', 11], ['a', 1]],
      [['zy', 'z', 'y'], ['yx', 'y', 'x'], ['xa', 'x', 'a'], ['xb', 'x', 'b'], ['ab', 'a', 'b']])
    const c = core(next, transitionMorph(old, null, next, 0, 1, true))
    expect(c.morph!.from.size).toBe(3)
    expect(c.morph!.change!.edges.map(e => e.index)).toEqual([0, 1, 2, 3])
    const start = frame(c, 0)
    expect(start.nodes.map(n => n.x)).toEqual([10, 10, 10, 10, 1])
    expect(start.nodes[0].alpha).toBe(0)
    expect(start.edges[3].fromTarget).toBe(true)
    expect(start.edges[3].progress).toBe(0)
    const early = frame(c, 0.2)
    expect(early.nodes[0].alpha).toBe(0)
    expect(early.nodes[1].alpha).toBeGreaterThan(0)
    expect(early.nodes[1].alpha).toBeLessThan(early.nodes[3].alpha)
    const mid = frame(c, 0.5)
    const final = new Styler(next).resolve(state)
    expect(mid.nodes[3].scale).toBeLessThan(1)
    expect(mid.nodes[3].halo!.alpha).toBeGreaterThan(final.nodes[3].halo!.alpha)
    expect(mid.nodes[4]).toEqual(final.nodes[4])
    expect(mid.edges[4]).toEqual(final.edges[4])
    expect(mid.edges[3].a.x).toEqual(mid.nodes[3].x)
    expect(mid.edges[3].progress).toBeGreaterThan(mid.edges[0].progress)
    expect(frame(c, 1)).toEqual(final)
  })

  it('连续换版接续正在出现的节点和反向增长中的旧边，即使下标改变', () => {
    const old = graph([['a', 1]], [])
    const first = graph([['a', 1], ['b', 5]], [['r', 'b', 'a']])
    const live = frame(core(first, transitionMorph(old, null, first, 0, 1, true)), 0.3)
    const next = graph([['b', 5], ['x', 11], ['a', 1]], [['new', 'x', 'b'], ['r', 'b', 'a']])
    const c = core(next, transitionMorph(first, live, next, 0.3, 1, true))
    const resume = frame(c, 0.3)
    expect(resume.nodes[0]).toMatchObject({ x: live.nodes[1].x, alpha: live.nodes[1].alpha, scale: live.nodes[1].scale })
    expect(resume.edges[1].progress).toBe(live.edges[0].progress)
    expect(resume.edges[1].fromTarget).toBe(true)
    expect(resume.nodes[1].x).toBe(live.nodes[1].x)
    expect(frame(c, 1.3)).toEqual(new Styler(next).resolve(state))
  })

  it('穿透线、跨帧绘制的路径、标记和波纹跟随移动节点', () => {
    const old = graph([['a', 1], ['b', 8]], [['r', 'a', 'b']])
    const next = graph([['a', 9], ['b', 8]], [['r', 'a', 'b']])
    const c = core(next, transitionMorph(old, null, next, 0, 1, false))
    c.state = { ...state, bridges: [{ s: 0, t: 1, weight: 1 }] }
    const looks = new Styler(next).resolve(c.state)
    looks.extra.path.push(structuredClone(looks.edges[0]))
    looks.extra.marks.push(structuredClone(looks.edges[0]))
    looks.ripples.push({ ...looks.edges[0].a, p: 0.5, color: '#ffffff' })
    c.time = 0.5
    applyMorph(c, looks)
    for (const list of Object.values(looks.extra)) expect(list[0].a.x).toBe(5)
    expect(looks.ripples[0].x).toBe(5)
  })

  it('并排布局中途切换从当前层偏移接续；中断后恢复精确目标和无偏移状态', () => {
    const old = graph([['n', 1]], [], 20)
    const next = graph([['n', 1]], [], 40)
    const c = core(next, transitionMorph(old, null, next, 0, 1, false))
    const live = frame(c, 0.5)
    expect(next.renderer.frames![0].offset?.x).toBe(30)
    const end = graph([['n', 1]], [])
    const d = core(end, transitionMorph(next, live, end, 0.5, 1, false))
    frame(d, 0.5)
    expect(end.renderer.frames![0].offset?.x).toBe(30)
    finishMorph(c)
    expect(next.renderer.frames![0].offset?.x).toBe(40)
    d.active = {} as Core['active']
    frame(d, 0.6)
    expect(end.renderer.frames![0].offset).toBeUndefined()
    expect(d.morph).toBeNull()
  })

  it('首次入场节点淡入缩放，线等到较晚的端点出发', () => {
    const model = graph([['a', 10], ['b', 1]], [['ab', 'a', 'b']])
    const c = core(model, { start: 0, duration: 1, stagger: { maxRho: 10 }, from: new Map() })
    const early = frame(c, 0.25)
    expect(early.nodes[0].alpha).toBe(0)
    expect(early.nodes[1].alpha).toBeGreaterThan(0)
    expect(early.nodes[1].scale).toBeLessThan(1)
    expect(early.edges[0].progress).toBe(0)
    const mid = frame(c, 0.55)
    expect(mid.edges[0].progress).toBeGreaterThan(0)
    expect(mid.edges[0].fromTarget).toBe(true)
    expect(frame(c, 1)).toEqual(new Styler(model).resolve(state))
  })
})
