import { describe, expect, it } from 'vitest'
import { alignWorkspace, snapWorkspace, type WorkspaceAlignment, type WorkspaceBox, type WorkspaceSnapResult } from '../packages/core/src/headless'

const box = (x: number, y: number, w = 40, h = 20): WorkspaceBox => ({ x, y, w, h })
const boxes = (values: Record<string, WorkspaceBox>) => new Map(Object.entries(values))
const point = (x: number, y: number) => ({ x, y })

describe('snapWorkspace', () => {
  it('matches two centres independently and computes both guide extents after the final move', () => {
    const cards = boxes({ a: box(0, 0), x: box(100, 300, 60, 50), y: box(-200, 50, 70, 100) })
    const delta = Object.freeze(point(95, 54))
    const result: WorkspaceSnapResult = snapWorkspace(cards, ['a'], delta)
    expect(result).toEqual({
      delta: point(100, 50),
      guides: [
        { axis: 'x', value: 100, from: 40, to: 325 },
        { axis: 'y', value: 50, from: -235, to: 120 },
      ],
    })
    expect(delta).toEqual(point(95, 54))
    expect(cards.get('a')).toEqual(box(0, 0))
  })

  it('matches the tops of different height cards and opposing horizontal edges', () => {
    const cards = boxes({ detail: box(0, 0, 146, 74), compact: box(410, 100, 96, 48) })
    expect(snapWorkspace(cards, ['detail'], point(0, 110))).toEqual({
      delta: point(0, 113), guides: [{ axis: 'y', value: 76, from: -73, to: 458 }],
    })
    const side = boxes({ a: box(0, 0, 100, 50), b: box(200, 100, 80, 50) })
    expect(snapWorkspace(side, ['a'], point(106, 0))).toEqual({
      delta: point(110, 0), guides: [{ axis: 'x', value: 160, from: -25, to: 125 }],
    })
  })

  it('uses one bounding box for all selected cards and ignores duplicates and missing ids', () => {
    const cards = boxes({ a: box(0, 0, 20, 30), b: box(100, 100, 40, 50), target: box(200, 300, 60, 60) })
    const result = snapWorkspace(cards, ['b', 'missing', 'a', 'a'], point(143, 4))
    expect(result).toEqual({ delta: point(145, 4), guides: [{ axis: 'x', value: 200, from: -11, to: 330 }] })
    const delta = point(3, 1)
    for (const ids of [[], ['missing'], ['a', 'b', 'target']]) {
      const untouched = snapWorkspace(cards, ids, delta)
      expect(untouched).toEqual({ delta, guides: [] })
      expect(untouched.delta).not.toBe(delta)
    }
  })

  it('resolves ties by coordinate and merges collinear guides regardless of insertion order', () => {
    const cards = boxes({ a: box(0, 0), r: box(103, 300), l: box(97, 200), l2: box(97, -100) })
    for (const map of [cards, new Map([...cards].reverse())]) {
      expect(snapWorkspace(map, ['a'], point(100, 0))).toEqual({
        delta: point(97, 0), guides: [{ axis: 'x', value: 97, from: -110, to: 210 }],
      })
    }
  })

  it('uses inclusive canvas tolerance, including fractional zoom and exact matches at zero', () => {
    const cards = boxes({ a: box(0, 0), b: box(80, 120) })
    expect(snapWorkspace(cards, ['a'], point(74, 60)).delta.x).toBe(80)
    expect(snapWorkspace(cards, ['a'], point(73.99, 60)).guides).toEqual([])
    expect(snapWorkspace(cards, ['a'], point(78.5, 60), 6 / 4).delta.x).toBe(80)
    expect(snapWorkspace(cards, ['a'], point(79.99, 60), 0).guides).toEqual([])
    expect(snapWorkspace(cards, ['a'], point(80, 60), 0).guides).toHaveLength(1)
  })
})

describe('alignWorkspace', () => {
  const cards = boxes({ '': box(0, 0, 40, 60), b: box(100, 120, 80, 74), outside: box(-500, -600) })
  const cases: [WorkspaceAlignment, number, number, number, number][] = [
    ['left', 0, 0, 20, 120], ['center', 60, 0, 60, 120], ['right', 120, 0, 100, 120],
    ['top', 0, 0, 100, 7], ['middle', 0, 63.5, 100, 63.5], ['bottom', 0, 127, 100, 120],
  ]
  it.each(cases)('aligns %s to selection bounds, preserving visible order and unselected values', (command, x, y, u, v) => {
    const out = alignWorkspace(cards, ['b', 'b', '', 'hidden'], command)
    expect([...out]).toEqual([['', point(x, y)], ['b', point(u, v)], ['outside', point(-500, -600)]])
    out.get('')!.x++
    out.get('outside')!.x++
    expect(cards.get('')).toEqual(box(0, 0, 40, 60))
    expect(cards.get('outside')).toEqual(box(-500, -600))
  })

  const anchored: typeof cases = [
    ['left', 60, 120, 35, 0], ['center', 40, 120, 40, 0], ['right', 20, 120, 45, 0],
    ['top', 100, 67, 0, 55], ['middle', 100, 60, 0, 60], ['bottom', 100, 53, 0, 65],
  ]
  it.each(anchored)('aligns %s to a fixed selected card with its own dimensions', (command, x, y, u, v) => {
    const map = boxes({ b: box(100, 120, 80, 74), '': box(40, 60, 40, 60), c: box(0, 0, 30, 50), other: box(-50, -60) })
    const out = alignWorkspace(map, ['', 'c', 'hidden', 'b', ''], command, '')
    expect([...out]).toEqual([['b', point(x, y)], ['', point(40, 60)], ['c', point(u, v)], ['other', point(-50, -60)]])
    expect(map.get('b')).toEqual(box(100, 120, 80, 74))
  })

  it('preserves fractional anchor coordinates exactly and ignores stale or unselected anchors', () => {
    const map = boxes({ a: box(0.1, -0.2), b: box(20, 30), c: box(0, 0) })
    const ids = ['a', 'b', 'hidden']
    expect(alignWorkspace(map, ids, 'left', 'a').get('b')).toEqual(point(0.1, 30))
    expect(alignWorkspace(map, ids, 'bottom', 'a').get('b')).toEqual(point(20, -0.2))
    for (const anchor of ['hidden', 'c']) {
      const out = alignWorkspace(map, ids, 'right', anchor)
      expect([...out.values()]).toEqual([point(0.1, -0.2), point(20, 30), point(0, 0)])
    }
  })

  it('spaces variable widths with equal gaps, breaking tied centres by id', () => {
    const row = boxes({ a: box(0, 7), c: box(40, 9, 60), b: box(40, 8, 10), d: box(220, 10, 20) })
    const expected = boxes({ a: box(0, 7), b: box(65, 8, 10), c: box(140, 9, 60), d: box(220, 10, 20) })
    for (const map of [row, new Map([...row].reverse())]) {
      const out = alignWorkspace(map, [...map.keys(), 'a'], 'distributeX')
      expect(alignWorkspace(map, [...map.keys()], 'distributeX', 'b')).toEqual(out)
      expect([...out.keys()]).toEqual([...map.keys()])
      for (const [id, { x, y }] of expected) expect(out.get(id)).toEqual(point(x, y))
    }
  })

  it('uses exact contact when all space is used, leaves insufficient space and short selections unchanged', () => {
    const column = boxes({ a: box(1, 0, 40, 40), b: box(2, 30, 40, 60), c: box(3, 100, 40, 40) })
    const ids = [...column.keys()]
    expect(alignWorkspace(column, ids, 'distributeY').get('b')).toEqual(point(2, 50))
    expect(alignWorkspace(column, ids, 'distributeY', 'hidden').get('b')).toEqual(point(2, 50))
    column.get('b')!.h = 61
    for (const selection of [ids, ['a', 'b', 'b'], ['b', 'hidden'], []]) {
      expect([...alignWorkspace(column, selection, 'distributeY').values()]).toEqual([point(1, 0), point(2, 30), point(3, 100)])
    }
    expect(alignWorkspace(new Map(), [], 'top').size).toBe(0)
  })

  it('keeps equal non-negative gaps and original endpoints for varied widths and heights', () => {
    for (const axis of ['x', 'y'] as const) {
      const dimension = axis === 'x' ? 'w' : 'h'
      const map = new Map(Array.from({ length: 500 }, (_, i) =>
        [String(i), box(120 * i, 130 * i, 40 + i * 19 % 90, 35 + i * 31 % 60)] as const))
      const ids = [...map.keys()]
      const out = alignWorkspace(map, ids, axis === 'x' ? 'distributeX' : 'distributeY')
      const expected = (map.get('499')![axis] - map.get('0')![axis] -
        (map.get('0')![dimension] + map.get('499')![dimension]) / 2 -
        ids.slice(1, -1).reduce((sum, id) => sum + map.get(id)![dimension], 0)) / 499
      expect(out.get('0')![axis]).toBe(map.get('0')![axis])
      expect(out.get('499')![axis]).toBe(map.get('499')![axis])
      for (let i = 1; i < ids.length; i++) {
        const a = ids[i - 1], b = ids[i]
        const gap = out.get(b)![axis] - out.get(a)![axis] - (map.get(a)![dimension] + map.get(b)![dimension]) / 2
        expect(gap).toBeGreaterThanOrEqual(0)
        expect(gap).toBeCloseTo(expected, 7)
      }
    }
  })
})

it('rejects malformed inputs, invalid dimensions and non-finite results', () => {
  for (const bad of [box(NaN, 10), box(0, Infinity), box(0, 0, 0), box(0, 0, 10, -1), box(0, 0, Infinity)]) {
    expect(() => alignWorkspace(boxes({ bad }), [], 'left')).toThrow(RangeError)
    expect(() => snapWorkspace(boxes({ bad }), [], point(0, 0))).toThrow(RangeError)
  }
  const cards = boxes({ a: box(Number.MAX_VALUE / 2, 0, Number.MAX_VALUE / 2) })
  for (const tolerance of [-1, NaN, Infinity]) expect(() => snapWorkspace(cards, [], point(0, 0), tolerance)).toThrow(RangeError)
  expect(() => snapWorkspace(cards, ['a'], point(Number.MAX_VALUE, 0))).toThrow(RangeError)
  expect(() => snapWorkspace(cards, [], point(NaN, 0))).toThrow(RangeError)
  expect(() => snapWorkspace(cards, [1] as never, point(0, 0))).toThrow(TypeError)
  expect(() => alignWorkspace(cards, ['a'], 'unknown' as never)).toThrow(TypeError)
  expect(() => alignWorkspace(cards, ['a'], 'left', 1 as never)).toThrow(TypeError)
  expect(() => alignWorkspace(null as never, [], 'left')).toThrow(TypeError)
})
