import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Camera, Color, type BufferAttribute, type BufferGeometry, type Points, type ShaderMaterial } from 'three'
import { small } from './fixtures/small'
import { layoutStrata } from '../packages/core/src/layout'
import { buildModel } from '../packages/core/src/model'
import { createFog } from '../packages/core/src/renderer/fog'
import { PLATE_CACHE, Plates, type PlatesInput } from '../packages/core/src/renderer/plates'
import { normalize, project } from '../packages/core/src/resolve'
import { DARK } from '../packages/core/src/theme'
import { createInk } from '../packages/core/src/renderer/ink'

// 盘面的缓存：每份输入建一次，只留最近的几份。换语言、展开都会出新的一份，不能一直攒着

const LOOKS = { neutral: 0, groups: [], layers: [1, 1, 1, 1], ripples: [], ground: 1 } as never
function settle(plates: Plates, dt = 1, reducedMotion = false) {
  plates.update(LOOKS, new Camera(), dt, reducedMotion)
}

beforeEach(() => {
  // 盘边的大字画在 canvas 上：node 里没有，给一个什么都不画的
  // 读什么都是一个空函数（返回自己，渐变的 addColorStop 也接得住），measureText 给个宽度
  const ctx: object = new Proxy(
    {},
    { get: (_t, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => ctx), set: () => true },
  )
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) })
})
afterEach(() => vi.unstubAllGlobals())

describe('大分组盘面', () => {
  const dotsOf = (plates: Plates) =>
    (plates as unknown as { plates: { dots: Points<BufferGeometry, ShaderMaterial> }[] }).plates[0].dots
  const update = (plates: Plates, groups: number[]) =>
    plates.update({ neutral: 0, groups, layers: [1], ripples: [], ground: 1 } as never, new Camera(), 1, true)
  const fixture = (): PlatesInput => ({
    anchor: 0,
    groups: Array.from({ length: 5000 }, (_, i) => ({ color: i % 2 ? '#ff1144' : '#0099ee', name: 'Group ' + i, angle: 0 })),
    plates: [{
      index: 0, radius: 20, name: 'Stores', count: 3, tone: '#fabcde',
      nodes: [
        { x: -6, z: 0, group: 4999, weight: 0.5 },
        { x: 6, z: 0, group: 42, weight: 0.7 },
        { x: 0, z: 6, group: -1, weight: 0.3 },
      ],
    }],
  })
  const rgbAt = (geometry: BufferGeometry, i: number) => {
    const color = geometry.getAttribute('aGroupColor')
    return [color.getX(i), color.getY(i), color.getZ(i)]
  }

  it('小子图保留大下标，过渡时强调独立，缓存命中后换色不会沿用旧色', () => {
    const data = fixture()
    const plates = new Plates(DARK, createFog(70, 190), createInk(DARK))
    plates.build(data, 1)
    const original = dotsOf(plates)
    const groups = data.groups.map(() => 0)
    groups[4999] = 0.37
    update(plates, groups)
    const ids = original.geometry.getAttribute('aDot')
    const emphasis = original.geometry.getAttribute('aGroupEmph') as BufferAttribute
    const index = (id: number) => Array.from({ length: ids.count }, (_, i) => i).find(i => ids.getX(i) === id)!
    const high = index(4999)
    expect(rgbAt(original.geometry, high)).toEqual(new Color(data.groups[4999].color).toArray().map(Math.fround))
    expect(emphasis.getX(high)).toBe(Math.fround(0.37))
    expect(emphasis.getX(index(42))).toBe(0)
    expect(emphasis.getX(index(-1))).toBe(0)
    const version = emphasis.version
    update(plates, groups)
    expect(emphasis.version).toBe(version)

    // 不变层复用点阵，但新旧两组材质和缓冲在过渡期间必须独立。
    plates.build({ ...data }, 1)
    const copy = dotsOf(plates)
    groups[4999] = 0
    groups[42] = 1
    plates.update({ neutral: 0, groups, layers: [1], ripples: [] } as never, new Camera(), 0.1)
    expect(copy.geometry.getAttribute('aGroupEmph').getX(high)).toBe(0)
    expect(copy.geometry.getAttribute('aGroupEmph').getX(index(42))).toBe(1)
    expect(emphasis.getX(high)).toBe(Math.fround(0.37))
    plates.build(data, 1)
    update(plates, groups)
    expect(dotsOf(plates)).toBe(original)
    expect(emphasis.getX(high)).toBe(0)
    const recolored = data.groups.slice()
    recolored[4999] = { ...recolored[4999], color: '#ff9900' }
    plates.build({ ...data, groups: recolored }, 1)
    expect(rgbAt(dotsOf(plates).geometry, high)).toEqual(new Color('#ff9900').toArray().map(Math.fround))
    plates.dispose()
  })

  it('单盘面 5000 个实际着色组与空盘使用同一着色器，颜色和强调逐点匹配原组', () => {
    const data = fixture()
    const plate = data.plates[0]
    plate.radius = 40
    plate.frame = { shape: 'rect', bounds: { minX: -48, maxX: 48, minZ: -48, maxZ: 48 } }
    // 96 个单位的边长对应 73 × 73 个点，将节点精确放在前 5000 个采样位置。
    plate.nodes = data.groups.map((_, group) => ({
      x: -48 + ((group % 73) / 72) * 96, z: -48 + (Math.floor(group / 73) / 72) * 96, group, weight: 0.7,
    }))
    plate.count = plate.nodes.length
    const plates = new Plates(DARK, createFog(70, 190), createInk(DARK))
    plates.build({ anchor: 0, groups: [], plates: [{ ...plate, nodes: [], count: 0 }] }, 1)
    const empty = dotsOf(plates).material
    plates.build(data, 1)
    const { geometry, material } = dotsOf(plates)
    expect(material.vertexShader).toBe(empty.vertexShader)
    expect(material.uniforms).not.toHaveProperty('uGroupColor')
    expect(material.uniforms).not.toHaveProperty('uGroupEmph')
    const groups = data.groups.map((_, i) => (i % 31) / 30)
    update(plates, groups)
    const dots = geometry.getAttribute('aDot')
    const emphasis = geometry.getAttribute('aGroupEmph')
    const found = new Set<number>()
    const colors = data.groups.map(g => new Color(g.color).toArray().map(Math.fround))
    for (let i = 0; i < dots.count; i++) {
      const group = dots.getX(i)
      if (group < 0) continue
      found.add(group)
      expect(rgbAt(geometry, i)).toEqual(colors[group])
      expect(emphasis.getX(i)).toBe(Math.fround(groups[group]))
    }
    expect(found.size).toBe(5000)
    plates.dispose()
  })
})

describe('盘面的缓存', () => {
  it(`只留最近 ${PLATE_CACHE} 份；挤出去的贴图释放掉；来回切的两份照样命中`, () => {
    const r = project(normalize(small(2)).data)
    const lay = layoutStrata(r, { radius: 26 })
    const inputs = Array.from({ length: 5 }, () => buildModel(r, lay).renderer.plates)
    const plates = new Plates(DARK, createFog(70, 190), createInk(DARK))
    plates.build(inputs[0], 1)
    const first = (plates as unknown as { textures: { dispose: () => void }[] }).textures
    const disposed = vi.fn()
    for (const t of first) t.dispose = disposed
    expect(first.length).toBeGreaterThan(0)
    for (const input of inputs.slice(1)) plates.build(input, 1)
    expect(plates.cached).toBe(PLATE_CACHE)
    expect(disposed).toHaveBeenCalledTimes(first.length)
    // 全景 ↔ 看变化：两份来回切不重建
    const a = (plates as unknown as { plates: unknown[] }).plates
    plates.build(inputs[3], 1)
    plates.build(inputs[4], 1)
    settle(plates)
    expect((plates as unknown as { plates: unknown[] }).plates).toBe(a)
    expect(plates.group.children).toHaveLength(a.length)
    plates.dispose()
    expect(plates.cached).toBe(0)
  })

  it('盘面交叉过渡：中新旧两组共存，结束后移除旧组；连续切换和减少动态效果都能直接结算', () => {
    const r = project(normalize(small(2)).data)
    const lay = layoutStrata(r, { radius: 26 })
    const inputs = Array.from({ length: 3 }, () => buildModel(r, lay).renderer.plates)
    const plates = new Plates(DARK, createFog(70, 190), createInk(DARK))
    plates.build(inputs[0], 1)
    settle(plates)
    const first = (plates as unknown as { plates: unknown[] }).plates.length
    plates.build(inputs[1], 1)
    const both = first + (plates as unknown as { plates: unknown[] }).plates.length
    expect(plates.group.children).toHaveLength(both)
    settle(plates, 0.225)
    expect(plates.group.children).toHaveLength(both)
    settle(plates, 0.225)
    expect(plates.group.children).toHaveLength(first)

    plates.build(inputs[0], 1)
    plates.build(inputs[2], 1)
    expect(plates.group.children).toHaveLength(both)
    settle(plates, 0.016, true)
    expect(plates.group.children).toHaveLength(first)
    plates.dispose()
    expect(plates.group.children).toHaveLength(0)
  })
})
