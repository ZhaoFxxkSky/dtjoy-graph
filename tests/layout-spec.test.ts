import { describe, expect, it } from 'vitest'
import { small } from './fixtures/small'
import { layoutStrata } from '../packages/core/src/layout'
import { layoutSpecOf } from '../packages/core/src/layout/spec'
import { layoutWithSpec } from '../packages/core/src/layout/strata'
import { layoutFromJSON, layoutToJSON } from '../packages/core/src/layout-io'
import { normalize, project } from '../packages/core/src/resolve'
import type { LayoutMode, LayoutSpec } from '../packages/core/src/types'

const MODES: LayoutMode[] = ['force', 'grid', 'concentric', 'tree']

describe('LayoutSpec：旧布局模式的统一内部表达', () => {
  it('四种旧模式分别映射到正确的范围、算法、编排和对齐方式', () => {
    expect(layoutSpecOf('force')).toEqual({ scope: 'layers', algorithm: 'force', arrangement: 'stack', alignment: 'mapping' })
    for (const mode of MODES.slice(1)) {
      expect(layoutSpecOf(mode)).toEqual({ scope: 'global', algorithm: mode, arrangement: 'flat', alignment: 'none' })
    }
  })

  it('缺省和未知旧值都回退到 force；每次返回独立对象', () => {
    expect(layoutSpecOf()).toEqual(layoutSpecOf('force'))
    expect(layoutSpecOf('unknown' as LayoutMode)).toEqual(layoutSpecOf('force'))
    const a = layoutSpecOf('force')
    const b = layoutSpecOf('force')
    expect(a).not.toBe(b)
    a.arrangement = 'flat'
    expect(b.arrangement).toBe('stack')
  })

  it('四种兼容入口保持确定性，flat 标记由编排决定', () => {
    const data = project(normalize(small(3)).data)
    for (const mode of MODES) {
      const spec = layoutSpecOf(mode)
      const a = layoutStrata(data, { mode, radius: 30 })
      const b = layoutStrata(data, { mode, radius: 30 })
      expect(a).toEqual(b)
      expect(a.flat === true).toBe(spec.arrangement === 'flat')
      expect(a.nodes.size).toBe(data.layers.reduce((n, l) => n + l.nodes.filter((x) => x.parent === undefined).length, 0))
    }
  })

  it('同一模型支持分层网格、同心圆和树：每层独立计算、保持叠放、跨层关系保留主映射', () => {
    const data = project(normalize(small(3)).data)
    for (const algorithm of ['grid', 'concentric', 'tree'] as const) {
      const spec = { scope: 'layers', algorithm, arrangement: 'stack', alignment: 'none' } as const
      const layered = layoutStrata(data, { spec, radius: 30 })
      expect(layered).toEqual(layoutWithSpec(data, spec, { radius: 30 }))
      expect(layered.flat).toBeUndefined()
      for (let li = 0; li < data.layers.length; li++) {
        const points = [...layered.nodes.values()].filter((n) => n.layer === li)
        expect(points.length).toBeGreaterThan(0)
        expect(new Set(points.map((p) => `${p.x}:${p.z}`)).size).toBeGreaterThan(1)
        for (const p of points) {
          expect(Number.isFinite(p.x)).toBe(true)
          expect(Number.isFinite(p.z)).toBe(true)
        }
      }
      for (const link of data.links) expect(layered.linkClass.get(link.id)).toBe('primary')
      const global = layoutStrata(data, { mode: algorithm, radius: 30 })
      expect(global.flat).toBe(true)
      expect([...layered.nodes.values()].some((p) => global.nodes.get(p.id)?.x !== p.x || global.nodes.get(p.id)?.z !== p.z)).toBe(true)
    }
  })

  it('分层树也接受 LR 等方向配置', () => {
    const data = project(normalize(small(3)).data)
    const spec = { scope: 'layers', algorithm: 'tree', arrangement: 'stack', alignment: 'none', tree: { orientation: 'left-right' } } as const
    const lay = layoutStrata(data, { spec })
    expect(lay).toEqual(layoutWithSpec(data, spec))
    expect(lay.flat).toBeUndefined()
    for (const link of data.links) expect(lay.linkClass.get(link.id)).toBe('primary')
  })

  it('并排编排：各层区域在场景中不重叠、整排居中，偏移随 JSON 保留', () => {
    const data = project(normalize(small(3)).data)
    for (const algorithm of ['force', 'grid', 'tree'] as const) {
      const spec: LayoutSpec = { scope: 'layers', algorithm, arrangement: 'side-by-side', alignment: 'none', ...(algorithm === 'tree' ? { tree: { orientation: 'left-right' } } : {}) }
      const lay = layoutStrata(data, { spec })
      expect(lay.flat).toBeUndefined()
      expect(lay.frames).toHaveLength(3)
      const regions = lay.frames!.map((f) => ({ left: f.bounds.minX + f.offset!.x, right: f.bounds.maxX + f.offset!.x })).sort((a, b) => a.left - b.left)
      for (let i = 1; i < regions.length; i++) expect(regions[i].left).toBeGreaterThanOrEqual(regions[i - 1].right)
      const allLeft = Math.min(...regions.map((r) => r.left))
      const allRight = Math.max(...regions.map((r) => r.right))
      expect((allLeft + allRight) / 2).toBeCloseTo(0, 9)
      const back = layoutFromJSON(JSON.parse(JSON.stringify(layoutToJSON(lay))))
      expect(back.frames).toEqual(lay.frames)
    }
  })

  it('spec 优先于旧 mode；未支持的组合明确报错', () => {
    const data = project(normalize(small(2)).data)
    const spec = { scope: 'layers', algorithm: 'grid', arrangement: 'stack', alignment: 'none' } as const
    expect(layoutStrata(data, { spec, mode: 'tree' })).toEqual(layoutStrata(data, { spec }))
    expect(() => layoutStrata(data, { spec: { ...spec, arrangement: 'flat' } })).toThrow(/Unsupported layoutSpec/)
    expect(() => layoutStrata(data, { spec: { ...spec, algorithm: 'force', alignment: 'mapping' } })).not.toThrow()
    expect(() => layoutStrata(data, { spec: { ...spec, algorithm: 'grid', alignment: 'mapping' } })).toThrow(/Unsupported layoutSpec/)
    expect(() => layoutStrata(data, { spec: { ...spec, tree: { orientation: 'left-right' } } })).toThrow(/Unsupported layoutSpec/)
  })
})
