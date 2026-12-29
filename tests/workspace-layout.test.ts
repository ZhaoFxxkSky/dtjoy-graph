import { describe, expect, it } from 'vitest'
import {
  createGraphWorkspace, layoutWorkspace, readGraphWorkspace,
  type StrataData, type WorkspaceLayout, type WorkspaceLayoutOptions, type WorkspacePosition,
} from '../packages/core/src/headless'

const modes: WorkspaceLayout[] = ['grid', 'layered', 'radial', 'tree', 'force']
function graph(ids: string[], pairs: [string, string][] = []): StrataData {
  return {
    version: 2,
    layers: [{ id: 'l', name: 'All' }],
    nodes: ids.map(id => ({ id, layer: 'l', label: id })),
    relations: pairs.map(([source, target], i) => ({ id: 'r' + i, source, target })),
  }
}

// Only neighbouring buckets can contain a colliding 146 x 74 detail card.
function check(data: StrataData, positions: Map<string, WorkspacePosition>) {
  expect([...positions.keys()]).toEqual(data.nodes.map(n => n.id))
  const buckets = new Map<string, WorkspacePosition>()
  for (const p of positions.values()) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('Non-finite position')
    const x = Math.floor(p.x / 146), y = Math.floor(p.y / 74)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const q = buckets.get((x + i) + ':' + (y + j))
      if (q && Math.abs(p.x - q.x) < 146 && Math.abs(p.y - q.y) < 74) throw new Error('Overlapping cards')
    }
    buckets.set(x + ':' + y, p)
  }
}

describe('layoutWorkspace', () => {
  it.each(modes)('%s covers empty and singleton graphs, special ids and folded children without mutating inputs', mode => {
    expect(layoutWorkspace(graph([]), { mode }).size).toBe(0)
    expect(layoutWorkspace(graph(['']), { mode, root: '' }).get('')).toEqual({ x: 0, y: 0 })
    const data = graph(['', '__proto__', 'constructor', 'toString'], [['__proto__', ''], ['constructor', 'toString']])
    data.nodes[1].parent = ''
    const original = structuredClone(data)
    const options = Object.freeze({ mode })
    const a = layoutWorkspace(data, options), b = layoutWorkspace(data, options)
    check(data, a)
    expect(a).toEqual(b)
    expect(data).toEqual(original)
    const saved = createGraphWorkspace(data, { positions: a })
    a.get('')!.x = 999
    expect(b.get('')!.x).not.toBe(999)
    expect(readGraphWorkspace(saved).view.positions).toEqual(b)
  })

  it('fills a square grid in input order, transposes for TB and enforces minimum centre spacing', () => {
    const data = graph(['e', 'c', 'b', 'a', 'd'])
    expect([...layoutWorkspace(data, { mode: 'grid' }).values()]).toEqual([
      { x: 0, y: 0 }, { x: 232, y: 0 }, { x: 464, y: 0 }, { x: 0, y: 120 }, { x: 232, y: 120 },
    ])
    expect([...layoutWorkspace(data, { mode: 'grid', direction: 'TB', gapX: 1, gapY: 1 }).values()]).toEqual([
      { x: 0, y: 0 }, { x: 0, y: 86 }, { x: 0, y: 172 }, { x: 166, y: 0 }, { x: 166, y: 86 },
    ])
  })

  it('defaults to directed LR longest paths and keeps horizontal and vertical units independent', () => {
    const data = graph(['c', 'b', 'a'], [['a', 'c'], ['a', 'b'], ['b', 'c']])
    const lr = layoutWorkspace(data)
    expect(lr).toEqual(layoutWorkspace(data, { mode: 'layered', direction: 'LR' }))
    expect([...lr.values()]).toEqual([{ x: 464, y: 0 }, { x: 232, y: 0 }, { x: 0, y: 0 }])
    const tb = layoutWorkspace(data, { direction: 'TB', gapX: 200, gapY: 135 })
    expect([...tb.values()]).toEqual([{ x: 0, y: 270 }, { x: 0, y: 135 }, { x: 0, y: 0 }])
  })

  it('orders matching branches to avoid crossing between successive ranks', () => {
    const data = graph(['a', 'b', 'c', 'd', 's', 't'], [['s', 'a'], ['s', 'b'], ['a', 'd'], ['b', 'c'], ['c', 't'], ['d', 't']])
    const layout = layoutWorkspace(data)
    const y = (id: string) => layout.get(id)!.y
    expect(y('a')).toBe(y('d'))
    expect(y('b')).toBe(y('c'))
    expect(Math.abs(y('a') - y('b'))).toBe(120)
    expect(y('s')).toBe(y('t'))
  })

  it('keeps the upstream and downstream of a cycle on opposite sides of its block', () => {
    const data = graph(['a', 'b', 'c', 's', 't'], [['s', 'a'], ['a', 'b'], ['b', 'c'], ['c', 'a'], ['b', 't']])
    const result = layoutWorkspace(data)
    check(data, result)
    for (const id of ['a', 'b', 'c']) {
      expect(result.get(id)!.x).toBeGreaterThan(result.get('s')!.x)
      expect(result.get(id)!.x).toBeLessThan(result.get('t')!.x)
    }
  })

  it.each(['layered', 'radial', 'tree', 'force'] as const)('%s ignores self loops, parallel multiplicity and relation order', mode => {
    const data = graph(['x', 'z', 'b', 'c', 'a', 'y'], [['x', 'b'], ['b', 'a'], ['a', 'x'], ['b', 'c'], ['z', 'y']])
    const before = layoutWorkspace(data, { mode })
    data.relations.push({ source: 'z', target: 'z' }, { source: 'x', target: 'b' }, { source: 'x', target: 'b' })
    data.relations.reverse()
    expect(layoutWorkspace(data, { mode })).toEqual(before)
    data.nodes.reverse()
    expect(layoutWorkspace(data, { mode })).toEqual(before)
  })

  it('uses the most connected radial centre by default, respects an explicit root and visits incoming links', () => {
    const data = graph(['a', 'b', 'c', 'd', 'e', 'isolated'], [['a', 'c'], ['b', 'c'], ['c', 'd'], ['d', 'e']])
    const auto = layoutWorkspace(data, { mode: 'radial' })
    expect(auto.get('c')).toEqual({ x: 0, y: 0 })
    expect(auto.get('a')).toEqual({ x: 232, y: 0 })
    const radius = ({ x, y }: WorkspacePosition) => Math.hypot(x / 232, y / 120)
    for (const id of ['a', 'b', 'd']) expect(radius(auto.get(id)!)).toBeCloseTo(1)
    expect(radius(auto.get('e')!)).toBeCloseTo(2)
    const reversed = layoutWorkspace(data, { mode: 'radial', direction: 'TB', root: 'e' })
    expect(reversed.get('e')).toEqual({ x: 0, y: 0 })
    expect(reversed.get('d')).toEqual({ x: 0, y: 120 })
    const isolated = layoutWorkspace(data, { mode: 'radial', root: 'isolated' })
    expect(isolated.get('isolated')).toEqual({ x: 0, y: 0 })
    check(data, isolated)
  })

  it.each(modes)('%s separates dense rings, disconnected components and isolates even with tiny gap requests', mode => {
    const ids = Array.from({ length: 1100 }, (_, i) => String(i))
    const data = graph(ids)
    for (let i = 1; i < 1000; i++) data.relations.push({ source: String(i < 500 ? 0 : i - 499), target: String(i) })
    for (let i = 1001; i < 1050; i++) data.relations.push({ source: '1000', target: String(i) })
    for (const direction of ['LR', 'TB'] as const) {
      check(data, layoutWorkspace(data, { mode, direction, gapX: 0.1, gapY: 2, root: '0' }))
    }
  })

  it('rejects malformed graphs, unknown roots, invalid options and coordinate overflow', () => {
    const data = graph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c']])
    expect(() => layoutWorkspace(graph(['a', 'a']))).toThrow(TypeError)
    expect(() => layoutWorkspace(graph(['a'], [['a', 'missing']]))).toThrow(TypeError)
    expect(() => layoutWorkspace(null as never)).toThrow(TypeError)
    for (const options of [null, [], 42, { mode: 'free' }, { direction: 'up' }, { root: 1 }, { mode: null }, { previous:{} }]) {
      expect(() => layoutWorkspace(data, options as WorkspaceLayoutOptions)).toThrow(TypeError)
    }
    for (const options of [{ gapX: 0 }, { gapY: -1 }, { gapY: NaN }, { gapX: Infinity }, { root: 'missing' }, { gapX: Number.MAX_VALUE }]) {
      expect(() => layoutWorkspace(data, options)).toThrow(RangeError)
    }
  })

  it('reserves contiguous subtrees, prefers a directed source and supports re-rooting', () => {
    const data = graph(['r','a','b','x','y','z'], [['r','a'],['r','b'],['a','x'],['a','y'],['b','z']])
    const tree = layoutWorkspace(data, { mode:'tree' })
    expect(tree.get('r')).toEqual({ x:0, y:0 })
    expect(tree.get('x')!.x).toBe(464)
    expect(tree.get('a')!.y).toBe((tree.get('x')!.y + tree.get('y')!.y) / 2)
    expect(tree.get('y')!.y).toBeLessThan(tree.get('z')!.y)
    expect(tree.get('b')!.y).toBe(tree.get('z')!.y)
    const reverse = layoutWorkspace(data, { mode:'tree', direction:'BT', root:'z' })
    expect(reverse.get('z')).toEqual({ x:0, y:0 })
    expect(reverse.get('x')!.y).toBe(-480)
    expect(layoutWorkspace(data, {mode:'force', root:'z'}).get('z')).toEqual({x:0,y:0})
  })

  it.each(modes)('%s mirrors the requested primary axis without changing spacing', mode => {
    const data = graph(['r','a','b'], [['r','a'],['r','b']])
    for (const [a, b] of [['LR','RL'],['TB','BT']] as const) {
      const other = layoutWorkspace(data, {mode, direction:b})
      for (const [id,p] of layoutWorkspace(data, {mode, direction:a})) {
        expect(other.get(id)).toEqual({ x:a === 'LR' ? 0-p.x : p.x, y:a === 'TB' ? 0-p.y : p.y })
      }
    }
  })

  it.each(modes)('%s preserves exact centres, ignores removed ids, and packs new cards around occupied cells', mode => {
    const data = graph(['s','t','a','b','c','lone'], [['s','a'],['s','b'],['b','c'],['c','a']])
    const previous = new Map([['s',{x:.1,y:-3.14}],['t',{x:232.1,y:-3.14}],['removed',{x:NaN,y:NaN}]])
    const snapshot = structuredClone(previous)
    for (const direction of ['LR','RL','BT','TB'] as const) {
      const layout = layoutWorkspace(data, {mode, direction, previous})
      check(data, layout)
      expect(layout.get('s')).toEqual(previous.get('s'))
      expect(layout.get('t')).toEqual(previous.get('t'))
      expect(layout.get('s')).not.toBe(previous.get('s'))
      expect(layoutWorkspace(data, {mode, previous:layout})).toEqual(layout)
    }
    expect(previous).toEqual(snapshot)
  })

  it('fits a new downstream chain against a moved anchor without disturbing coincident pins', () => {
    const data = graph(['s','a','b','c'], [['s','a'],['a','b'],['b','c']])
    const previous = new Map([['s',{x:2000,y:600}], ['a',{x:2000,y:600}]])
    const result = layoutWorkspace(data, {direction:'RL', previous})
    expect(result.get('a')).toEqual(previous.get('a'))
    expect(result.get('s')).toEqual(previous.get('s'))
    expect(result.get('b')!.x).toBeCloseTo(1768, 9)
    expect(result.get('c')!.x).toBeCloseTo(1536, 9)
    expect(result.get('c')!.y).toBe(600)
    previous.set('a', {x:Infinity,y:0})
    expect(() => layoutWorkspace(data, {previous})).toThrow(RangeError)
  })

  it('handles a 10,000-node chain and a 30,000-link cyclic graph without recursion or collisions', () => {
    const ids = Array.from({ length: 10_000 }, (_, i) => 'n' + i)
    const data = graph(ids)
    for (let i = 1; i < ids.length; i++) data.relations.push({ source: ids[i - 1], target: ids[i] })
    const chain = layoutWorkspace(data)
    expect(chain.get(ids.at(-1)!)!.x).toBe(9999 * 232)
    expect(layoutWorkspace(data, {mode:'tree'})).toEqual(chain)
    data.relations.push({ source: ids.at(-1)!, target: ids[0] })
    let seed = 144
    for (const source of ids) for (let k = 0; k < 2; k++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      data.relations.push({ id: source + ':' + k, source, target: ids[seed % ids.length] })
    }
    for (const mode of modes) {
      const result = layoutWorkspace(data, { mode })
      check(data, result)
      if (mode === 'layered') expect(new Set([...result.values()].map(p => p.x)).size).toBe(100)
    }
  })
})
