import { describe, expect, it } from 'vitest'
import {
  resolveWorkspaceOverlaps, type WorkspaceBox, type WorkspaceOverlapOptions, type WorkspaceOverlapResult,
} from '../packages/core/src/headless'
import { resolveWorkspaceOverlaps as binding } from '../packages/core/src/bindings/workspace'

const box = (x: number, y: number, w = 10, h = 10): WorkspaceBox => Object.freeze({ x, y, w, h })
const boxes = (entries: Record<string, WorkspaceBox>) => new Map(Object.entries(entries))

function apply(cards: Map<string, WorkspaceBox>, result: WorkspaceOverlapResult) {
  return new Map([...cards].map(([id, card]) => [id, { ...card, ...result.positions.get(id) }]))
}

describe('resolveWorkspaceOverlaps', () => {
  it('moves only colliding cards, choosing the nearest side using the real dimensions', () => {
    const cards = boxes({ compact: box(2, -11, 146, 40), detail: box(0, 0, 146, 74), other: box(500, 0) })
    const options: WorkspaceOverlapOptions = { lockedIds: ['detail'] }
    const result = binding(cards, options)
    expect(result).toStrictEqual({
      positions: new Map([
        ['compact', { x: 2, y: -69 }], ['detail', { x: 0, y: 0 }], ['other', { x: 500, y: 0 }],
      ]),
      movedIds: ['compact'], overlaps: 1, remaining: 0,
    })
    expect([...result.positions.keys()]).toEqual([...cards.keys()])
    expect(resolveWorkspaceOverlaps(apply(cards, result), options).movedIds).toEqual([])
    result.positions.get('detail')!.x = 80
    expect(cards.get('detail')!.x).toBe(0)
    expect(cards.get('compact')!.y).toBe(-11)
  })

  it('leaves touching and nearby cards alone regardless of clearance and returns fresh positions', () => {
    const cards = boxes({ a: box(0, 0), b: box(10, 0), c: box(10, 10), d: box(20.01, 10) })
    const result = resolveWorkspaceOverlaps(cards, { gap: 500 })
    expect(result).toStrictEqual({
      positions: new Map([...cards].map(([id, { x, y }]) => [id, { x, y }])),
      overlaps: 0, remaining: 0, movedIds: [],
    })
    expect(resolveWorkspaceOverlaps(new Map())).toStrictEqual({
      positions: new Map(), overlaps: 0, remaining: 0, movedIds: [],
    })
  })

  it('keeps both ends of an overlap chain and leaves already separated pairs in place', () => {
    const cards = boxes({ a: box(0, 0), b: box(-8, 0), c: box(8, 0), d: box(0, 19) })
    const result = resolveWorkspaceOverlaps(cards, { gap: 0 })
    expect(result).toMatchObject({ overlaps: 2, remaining: 0, movedIds: ['a'] })
    expect(result.positions.get('a')).toEqual({ x: 0, y: -10 })
    expect(result.positions.get('d')).toEqual({ x: 0, y: 19 })
  })

  it('combines locked and out-of-scope obstacles, reporting only the fixed residual pairs', () => {
    const cards = boxes({ z: box(0, 0), ['__proto__']: box(0, 0), '': box(0, 0), a: box(0, 0) })
    const options = { ids: ['z', 'z', 'hidden', ''], lockedIds: ['', '', 'missing'] }
    const result = resolveWorkspaceOverlaps(cards, options)
    expect(result).toMatchObject({ movedIds: ['z'], overlaps: 6, remaining: 3, firstRemaining: ['', '__proto__'] })
    expect(result.positions.get('z')).toEqual({ x: 22, y: 0 })
    const again = resolveWorkspaceOverlaps(apply(cards, result), options)
    expect(again).toMatchObject({ movedIds: [], overlaps: 3, remaining: 3, firstRemaining: ['', '__proto__'] })
    expect(again.positions).toEqual(result.positions)
    expect(resolveWorkspaceOverlaps(cards, { ids: [] })).toMatchObject({ overlaps: 6, remaining: 6, movedIds: [] })
  })

  it('allows an exact fit between two obstacles but skips an interval with insufficient clearance', () => {
    const cards = boxes({ left: box(0, 0, 10, 80), right: box(24, 0, 10, 80), item: box(1, 0, 10, 80) })
    const place = (gap: number) => resolveWorkspaceOverlaps(cards, { ids: ['item'], gap }).positions.get('item')
    expect(place(2)).toEqual({ x: 12, y: 0 })
    expect(place(3)).toEqual({ x: -13, y: 0 })
  })

  it.each([-1, 1])('rounds outward at a fractional contact point, direction %s', sign => {
    const cards = boxes({ a: box(sign * 2.1, 0, 0.3, 4), b: box(sign * 2.2, 0, 0.3, 4) })
    const result = resolveWorkspaceOverlaps(cards, { gap: 0 })
    const x = result.positions.get('b')!.x
    expect(x).toBeCloseTo(sign * 2.4, 13)
    expect(Math.abs(x - sign * 2.1)).toBeGreaterThanOrEqual(0.3)
    expect(resolveWorkspaceOverlaps(apply(cards, result), { gap: 0 }).overlaps).toBe(0)
  })

  it('separates a dense stack deterministically, preserving requested gaps and avoiding repeat moves', () => {
    const cards = new Map(Array.from({ length: 200 }, (_, i) =>
      [String(i), box(-5.7, 0.1, 40 + (i % 11) * .3, 30 + (i % 7) * .2)] as const))
    const gap = 1.7
    const result = resolveWorkspaceOverlaps(cards, { gap })
    expect(result.overlaps).toBe(19900)
    expect(result.remaining).toBe(0)
    expect(result.movedIds).toHaveLength(199)
    expect(result.positions.get('0')).toEqual({ x: -5.7, y: .1 })
    expect(resolveWorkspaceOverlaps(new Map([...cards].reverse()), { gap })).toEqual(result)
    const output = apply(cards, result)
    const list = [...output.values()]
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      const valid = list.slice(i + 1).every(b => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 + gap ||
        Math.abs(a.y - b.y) >= (a.h + b.h) / 2 + gap)
      expect(valid).toBe(true)
    }
    expect(resolveWorkspaceOverlaps(output, { gap })).toMatchObject({ overlaps: 0, movedIds: [] })
  })

  it('rejects malformed boxes, invalid ids, invalid gaps and unrepresentable coordinates', () => {
    const cards = boxes({ a: box(0, 0), b: box(0, 0) })
    for (const bad of [null, {}, new Map([[1, box(0, 0)]]), new Map([['a', null]])]) {
      expect(() => resolveWorkspaceOverlaps(bad as never)).toThrow(TypeError)
    }
    for (const bad of [box(NaN, 0), box(0, Infinity), box(0, 0, 0), box(0, 0, 1, -1), box(0, 0, Infinity),
      box(Number.MAX_VALUE, 0), box(0, Number.MAX_VALUE, 10, Number.MAX_VALUE)]) {
      expect(() => resolveWorkspaceOverlaps(boxes({ bad }), { ids: [] })).toThrow(RangeError)
    }
    for (const invalid of [null, [], { ids: 'a' }, { ids: [1] }, { lockedIds: [null] }, { lockedIds: new Array(1) }]) {
      expect(() => resolveWorkspaceOverlaps(cards, invalid as never)).toThrow(TypeError)
    }
    for (const gap of [-1, NaN, Infinity, Number.MAX_VALUE]) {
      expect(() => resolveWorkspaceOverlaps(cards, { gap })).toThrow(RangeError)
    }
  })
})
