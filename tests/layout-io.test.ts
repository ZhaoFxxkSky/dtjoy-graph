import { describe, expect, it } from 'vitest'
import { layoutStrata } from '../packages/core/src/layout'
import { checkLayout, layoutFromJSON, layoutToJSON } from '../packages/core/src/layout-io'
import { resolve } from '../packages/core/src/resolve'
import type { Resolved, StrataLayout, StrataLayoutJSON } from '../packages/core/src/types'
import { small } from './fixtures/small'

const data = resolve(small(2)).resolved
const force = layoutStrata(data)
const grouped = layoutStrata(data, {
  spec: { scope: 'groups', grouping: 'domain', algorithm: 'hierarchy', alignment: 'none', arrangement: 'side-by-side' },
})

// 模拟绕过 JSON 入口、由调用方直接注入同一份坏布局。
function injected(j: StrataLayoutJSON): StrataLayout {
  return { ...j, nodes: new Map(j.nodes.map((p) => [p.id, p])), linkClass: new Map(j.linkClass) }
}

describe('布局缓存校验', () => {
  it('旧缓存允许省略 frames 和节点 blocks，空图保留 anchor = -1', () => {
    const old = layoutToJSON(force)
    const id = old.nodes[0].id
    Reflect.deleteProperty(old.nodes[0], 'blocks')
    const back = layoutFromJSON(old)
    expect(back.frames).toBeUndefined()
    expect(back.nodes.get(id)?.blocks).toEqual([])
    expect(checkLayout(data, back)).toBeNull()
    const empty: Resolved = { groups: [], layers: [], links: [] }
    const layout = layoutFromJSON(layoutToJSON(layoutStrata(empty)))
    expect(layout.anchor).toBe(-1)
    expect(checkLayout(empty, layout)).toBeNull()
  })

  it('同一组可出现在不同层，JSON 往返不共享可变引用', () => {
    const json = layoutToJSON(grouped)
    const back = layoutFromJSON(json)
    json.groupFrames![0].offset.x = NaN
    json.frames![0].bounds.minZ = NaN
    json.nodes[0].blocks.push(9)
    json.groups[0].centroid[0] = NaN
    expect(back).toEqual(grouped)
    expect(checkLayout(data, back)).toBeNull()
  })

  const broken: [string, (j: StrataLayoutJSON) => void][] = [
    ['基准层越界', (j) => { j.anchor = j.radii.length }],
    ['负层号', (j) => { j.nodes[0].layer = -1 }],
    ['分数层号', (j) => { j.nodes[0].layer = 0.5 }],
    ['节点组越界', (j) => { j.nodes[0].group = j.groups.length }],
    ['节点映射块越界', (j) => { j.nodes[0].blocks.push(j.blocks.length) }],
    ['缺节点坐标', (j) => { Reflect.deleteProperty(j.nodes[0], 'x') }],
    ['非有限节点坐标', (j) => { j.nodes[0].z = Infinity }],
    ['负节点半径', (j) => { j.nodes[0].r = -1 }],
    ['节点重要度 NaN', (j) => { j.nodes[0].importance = NaN }],
    ['缺层半径', (j) => { Reflect.deleteProperty(j.radii, 0) }],
    ['层半径不能隐式转换', (j) => { Object.assign(j.radii, { 0: '20' }) }],
    ['负层半径', (j) => { j.radii[0] = -4 }],
    ['组重心缺坐标', (j) => { j.groups[0].centroid.pop() }],
    ['组 id 重复', (j) => { j.groups[1].id = j.groups[0].id }],
    ['组索引错位', (j) => { j.groups[0].index = 1 }],
    ['映射块中心缺坐标', (j) => { j.blocks[0].center.pop() }],
    ['映射块层号越界', (j) => { j.blocks[0].alignedLayer = 5 }],
    ['映射块缺节点列表', (j) => { Reflect.deleteProperty(j.blocks[0], 'aligned') }],
    ['映射分类损坏', (j) => { Object.assign(j.linkClass[0], { 1: 'bad' }) }],
    ['回边 id 损坏', (j) => { Object.assign(j, { hierarchy: { reversed: [null] } }) }],
  ]
  it.each(broken)('%s 时拒绝坏 JSON，注入时返回警告', (_, corrupt) => {
    const json = layoutToJSON(force)
    corrupt(json)
    expect(() => layoutFromJSON(json)).toThrow(TypeError)
    expect(checkLayout(data, injected(json))).toMatchObject({ level: 'warning', code: 'layout-incomplete' })
  })

  const frames: [string, (j: StrataLayoutJSON) => void][] = [
    ['层数不一致', (j) => { j.frames!.pop() }],
    ['层框为空', (j) => { Object.assign(j.frames!, { 0: null }) }],
    ['层框缺边界', (j) => { Reflect.deleteProperty(j.frames![0], 'bounds') }],
    ['层框空边界', (j) => { Object.assign(j.frames![0], { bounds: {} }) }],
    ['层框倒置', (j) => { j.frames![0].bounds.minZ = j.frames![0].bounds.maxZ + 1 }],
    ['层框偏移缺坐标', (j) => { Reflect.deleteProperty(j.frames![0].offset!, 'x') }],
    ['分组框非数组', (j) => { Object.assign(j, { groupFrames: {} }) }],
    ['分组框层号越界', (j) => { j.groupFrames![0].layer = 12 }],
    ['分组框边界缺坐标', (j) => { Reflect.deleteProperty(j.groupFrames![0].bounds, 'maxX') }],
    ['分组框偏移损坏', (j) => { j.groupFrames![0].offset.z = Infinity }],
    ['分组框重复', (j) => { j.groupFrames!.push(j.groupFrames![0]) }],
    ['分组框父组不存在', (j) => { j.groupFrames![0].parent = 'missing' }],
    ['分组框父链循环', (j) => { j.groupFrames![0].parent = j.groupFrames![0].group }],
  ]
  it.each(frames)('%s 时保留既有错误信息，直接注入也不会崩溃', (_, corrupt) => {
    const json = layoutToJSON(grouped)
    corrupt(json)
    expect(() => layoutFromJSON(json)).toThrow(/dtjoy-graph: layout JSON has an invalid (layer|group) frame/)
    expect(checkLayout(data, injected(json))?.code).toBe('layout-incomplete')
  })

  it('重复节点和映射 id 不能被 Map 静默覆盖', () => {
    const json = layoutToJSON(force)
    expect(() => layoutFromJSON({ ...json, nodes: [...json.nodes, json.nodes[0]] })).toThrow(/duplicate node id/)
    expect(() => layoutFromJSON({ ...json, linkClass: [...json.linkClass, json.linkClass[0]] })).toThrow(/duplicate link class/)
  })

  it('注入节点的键必须与 id 一致，多余的损坏节点也会触发回退', () => {
    const nodes = new Map(force.nodes)
    const [id, first] = [...nodes][0]
    nodes.set(id, { ...first, id: 'wrong' })
    expect(checkLayout(data, { ...force, nodes })).toMatchObject({ code: 'layout-incomplete', id })
    nodes.set(id, first)
    nodes.set('stale', { ...first, id: 'stale', x: NaN })
    expect(checkLayout(data, { ...force, nodes })).toMatchObject({ code: 'layout-incomplete', id: 'stale' })
  })
})
