import { describe, expect, it } from 'vitest'
import type { Core } from '../packages/core/src/engine/core'
import { planLayout } from '../packages/core/src/engine/incremental'
import { layoutSpecOf } from '../packages/layout/src/strata/spec'
import { nodeRadius } from '../packages/layout/src/strata/strata'
import { hash01, TAU } from '../packages/layout/src/strata/util'
import type { PlacedNode, Resolved, StrataLayout } from '../packages/core/src/types'

// 从已提交的坐标开始测局部规划，避免每条用例都重复执行整图力导。
function fixture(count = 160) {
  const nodes = Array.from({ length: count }, (_, i) => ({ id: 't' + i, label: 'Table ' + i }))
  const data: Resolved = { groups: [], layers: [{ id: 'tables', name: 'Tables', nodes, edges: [] }], links: [] }
  const points = new Map<string, PlacedNode>()
  for (const [i, { id }] of nodes.entries()) {
    points.set(id, {
      id, layer: 0, group: -1, x: (i % 100) * 40, z: Math.floor(i / 100) * 40,
      degree: 0, importance: 0.5, r: nodeRadius(0), depth: 0, blocks: [],
    })
  }
  const layout: StrataLayout = { nodes: points, anchor: 0, radii: [6000], groups: [], blocks: [], linkClass: new Map() }
  const core = {
    options: {}, pins: new Map(), collapsedGroups: new Set(),
    expansion: { collapsed: data, baseLayout: layout, layoutSpec: JSON.stringify(layoutSpecOf('force')) },
  } as unknown as Core
  function add(ids: string[], pairs: [string, string][]): Resolved {
    const layer = data.layers[0]
    return {
      ...data,
      layers: [{
        ...layer,
        nodes: [...layer.nodes, ...ids.map(id => ({ id, label: id }))],
        edges: pairs.map(([source, target], i) => ({ id: 'fk-' + i, source, target, type: 'fk' })),
      }],
    }
  }
  function insert(next: Resolved) {
    const result = planLayout(core, next)
    expect(result.strategy).toBe('insert')
    return result.layout!
  }
  return { core, data, layout, add, insert }
}

function checkPositions(before: StrataLayout, after: StrataLayout, ids: string[]) {
  expect(after.nodes.size).toBe(before.nodes.size + ids.length)
  let moved = 0
  for (const [id, p] of before.nodes) {
    const q = after.nodes.get(id)!
    if (q.x !== p.x || q.z !== p.z) moved++
  }
  expect(moved).toBe(0)
  for (const id of ids) {
    const p = after.nodes.get(id)!
    let margin = Infinity
    for (const q of after.nodes.values()) {
      if (q.id === id) continue
      margin = Math.min(margin, Math.hypot(q.x - p.x, q.z - p.z) - q.r - p.r)
    }
    expect(margin).toBeGreaterThanOrEqual(0.8 - 1e-12)
    expect(after.radii[p.layer]).toBeGreaterThanOrEqual(Math.hypot(p.x, p.z) + p.r + 2.5)
  }
}

describe('逐轮插入同层连通分量', () => {
  it('单个新点沿用原来按 id 取向、按度数定半径的第一个空位', () => {
    const { add, insert } = fixture()
    const p = insert(add(['entry'], [['entry', 't0']])).nodes.get('entry')!
    const angle = hash01('entry') * TAU
    const distance = 2.5 + nodeRadius(1)
    expect(p).toMatchObject({ x: Math.cos(angle) * distance, z: Math.sin(angle) * distance, degree: 1 })
  })

  it.each(['chain', 'scatter'] as const)('万点底图批量接入 16 个表，%s 不移动旧坐标或发生碰撞', mode => {
    const { layout, add, insert } = fixture(10_000)
    const ids = Array.from({ length: 16 }, (_, i) => 'extra-' + i)
    const pairs: [string, string][] = ids.map((id, i) => [id, mode === 'chain' ? ids[i - 1] ?? 't0' : 't' + i * 97])
    const next = insert(add([...ids].reverse(), pairs))
    checkPositions(layout, next, ids)
    for (const [id, via] of pairs) {
      const p = next.nodes.get(id)!
      const q = next.nodes.get(via)!
      expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(10)
    }
    if (mode === 'chain') expect([...next.nodes.keys()].slice(-16)).toEqual(ids)
  })

  it('分支和环只参考上一轮最短路径，保留平行边次数，自环不增加度数，换序不影响坐标', () => {
    const { add, insert, layout } = fixture()
    const ids = ['leaf', 'left', 'right', 'branch', 'join']
    const pairs: [string, string][] = [
      ['left', 't0'], ['t2', 'right'], ['left', 'join'], ['left', 'join'], ['right', 'join'],
      ['join', 'join'], ['branch', 'right'], ['join', 'branch'], ['leaf', 'join'], ['branch', 'leaf'],
    ]
    const next = insert(add(ids, pairs))
    const reversed = insert(add([...ids].reverse(), [...pairs].reverse()))
    expect([...next.nodes.keys()].slice(-5)).toEqual(['left', 'right', 'branch', 'join', 'leaf'])
    expect([...reversed.nodes]).toEqual([...next.nodes])
    checkPositions(layout, next, ids)
    const left = next.nodes.get('left')!
    const right = next.nodes.get('right')!
    const join = next.nodes.get('join')!
    expect(join.degree).toBe(5)
    const x = (2 * left.x + right.x) / 3
    const z = (2 * left.z + right.z) / 3
    expect(Math.hypot(join.x - x, join.z - z)).toBeCloseTo(2.5 + nodeRadius(5), 10)
  })

  it('独立组件各自需要旧锚点；孤立点、自环和无锚环都让整批退回，旧布局保持原样', () => {
    const { add, core, layout, insert } = fixture()
    const saved = structuredClone(layout)
    const ids = ['a', 'b', 'c', 'd', 'e']
    const base: [string, string][] = [['a', 't0'], ['b', 'a']]
    const cycle: [string, string][] = [['c', 'd'], ['d', 'e'], ['e', 'c']]
    for (const extra of [[], [['c', 'c']], cycle] as [string, string][][]) {
      expect(planLayout(core, add(ids, [...base, ...extra]))).toEqual({ strategy: 'full', reason: 'no-neighbour' })
    }
    const next = insert(add(ids, [...base, ...cycle, ['d', 't3']]))
    checkPositions(layout, next, ids)
    expect(layout).toEqual(saved)
  })

  it('第一轮成功、后续没有符合扇区要求的空位，也不留下一部分新点', () => {
    const { add, core, data, layout } = fixture()
    data.groups.push({ id: 'west', name: 'West', color: '#2255cc' })
    layout.groups.push({ id: 'west', index: 0, angle: Math.PI, span: 0.4, centroid: [-20, 0], spread: 0 })
    const update = add(['first', 'second'], [['t2', 'first'], ['first', 'second']])
    update.layers[0].nodes.at(-1)!.group = 'west'
    const saved = structuredClone(layout)
    expect(planLayout(core, update)).toEqual({ strategy: 'full', reason: 'no-space' })
    expect(layout).toEqual(saved)
  })

  it('链式导入同样受 10% 批量限制、64 点硬上限、固定位置和原图改边约束', () => {
    const ids = Array.from({ length: 65 }, (_, i) => 'x' + i)
    const pairs: [string, string][] = ids.map((id, i) => [id, ids[i - 1] ?? 't0'])
    for (const [size, limit] of [[160, 16], [800, 64]]) {
      const { core, add, insert, layout } = fixture(size)
      const accepted = ids.slice(0, limit)
      const edges = pairs.slice(0, limit)
      const next = add(accepted, edges)
      checkPositions(layout, insert(next), accepted)
      const over = add(ids.slice(0, limit + 1), pairs.slice(0, limit + 1))
      expect(planLayout(core, over)).toEqual({ strategy: 'full', reason: 'batch' })
      expect(planLayout(core, add(accepted, [...edges, ['t0', 't1']]))).toEqual({ strategy: 'full', reason: 'relations' })
      core.pins.set(accepted.at(-1)!, { x: 7, z: 8 })
      expect(planLayout(core, next)).toEqual({ strategy: 'full', reason: 'pinned' })
    }
  })
})
