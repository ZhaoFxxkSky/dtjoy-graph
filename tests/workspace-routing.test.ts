import { describe, expect, it } from 'vitest'
import { createWorkspaceRouter, type WorkspaceBox, type WorkspaceRoute } from '../packages/core/src/workspace-routing'

const box = (x: number, y: number, w = 100, h = 50) => ({ x, y, w, h })
const boxes = (cards: Record<string, WorkspaceBox>) => new Map(Object.entries(cards))

// Check complete segments, including very narrow crossings between sampling points.
function check(line: WorkspaceRoute, cards: Map<string, WorkspaceBox>, source: string, target: string) {
  const { points, x, y, end, d, angle } = line
  const start = points[0], before = points[points.length - 2]
  const a = cards.get(source)!, b = cards.get(target)!
  expect(points.length).toBeGreaterThanOrEqual(2)
  expect(d).toBe(points.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join(' '))
  expect(end).toEqual(points.at(-1))
  expect([x, y, angle, ...points.flatMap(p => [p.x, p.y])].every(Number.isFinite)).toBe(true)
  expect(Math.max(Math.abs(start.x - a.x) - a.w / 2, Math.abs(start.y - a.y) - a.h / 2)).toBeCloseTo(0)
  expect(Math.max(Math.abs(end.x - b.x) - b.w / 2, Math.abs(end.y - b.y) - b.h / 2)).toBeCloseTo(3)
  expect(angle).toBe(end.x === before.x ? (end.y > before.y ? 90 : -90) : end.x > before.x ? 0 : 180)
  expect((end.x - before.x) * (b.x - end.x) + (end.y - before.y) * (b.y - end.y)).toBeGreaterThan(0)
  let labelOnLine = false
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i]
    expect(p.x === q.x).not.toBe(p.y === q.y)
    if (i >= 2) expect(points[i - 2].x === p.x).not.toBe(p.x === q.x)
    const left = Math.min(p.x, q.x), right = Math.max(p.x, q.x)
    const top = Math.min(p.y, q.y), bottom = Math.max(p.y, q.y)
    if (x >= left && x <= right && y >= top && y <= bottom) labelOnLine = true
    if (line.blocked) continue
    for (const [id, c] of cards) {
      if (right > c.x - c.w / 2 && left < c.x + c.w / 2 && bottom > c.y - c.h / 2 && top < c.y + c.h / 2) {
        throw new Error('Route through ' + id + ' on ' + d)
      }
    }
  }
  expect(labelOnLine).toBe(true)
}

describe('createWorkspaceRouter', () => {
  it('uses straight paths between facing sides, puts the arrow outside and centres the label', () => {
    const cards = boxes({ a: box(0, 0), b: box(300, 0), c: box(0, -200, 146, 74) })
    const route = createWorkspaceRouter(cards)
    expect(route('a', 'b')).toEqual({
      points: [{ x: 50, y: 0 }, { x: 247, y: 0 }], d: 'M50 0 L247 0',
      end: { x: 247, y: 0 }, angle: 0, x: 148.5, y: 0, blocked: false,
    })
    expect(route('b', 'a').angle).toBe(180)
    expect(route('a', 'c').angle).toBe(-90)
    expect(route('c', 'a').angle).toBe(90)
    check(route('a', 'c'), cards, 'a', 'c')
  })

  it('separates parallel and opposite lanes on fixed world axes without clipping narrow cards', () => {
    const cards = boxes({ a: box(0, 0), b: box(300, 0), c: box(0, 200) })
    const route = createWorkspaceRouter(cards)
    expect(route('a', 'b', -6).y).toBe(-6)
    expect(route('b', 'a', 6).y).toBe(6)
    expect(route('a', 'c', -6).x).toBe(-6)
    expect(route('c', 'a', 6).x).toBe(6)
    const lanes = [-1194, -30, -18, -6, 6, 18, 30, 1194, Number.MAX_VALUE].map(lane => route('a', 'b', lane))
    expect(new Set(lanes.map(l => l.y)).size).toBe(lanes.length)
    lanes.forEach(line => check(line, cards, 'a', 'b'))
  })

  it('routes around a tall, thin blocker and keeps opposite detours and their labels apart', () => {
    const cards = boxes({ a: box(0, 0), b: box(300, 0), barrier: box(161.7, 0, 0.3, 150) })
    const route = createWorkspaceRouter(cards)
    const up = route('a', 'b', -6), down = route('b', 'a', 6)
    expect(up.blocked || down.blocked).toBe(false)
    expect(up.y).toBeLessThan(-84)
    expect(down.y).toBeGreaterThan(84)
    check(up, cards, 'a', 'b')
    check(down, cards, 'b', 'a')
  })

  it('finds a winding corridor with alternating walls and remains deterministic after other queries', () => {
    const cards = boxes({
      a: box(0, 0), b: box(680, 0), c: box(145, 35, 50, 250),
      d: box(307, -50, 55, 310), e: box(500, 65, 150, 250),
      top: box(340, -250, 900, 70), bottom: box(340, 232, 900, 70),
    })
    const route = createWorkspaceRouter(cards)
    const line = route('a', 'b')
    expect(line.blocked).toBe(false)
    expect(line.points.length).toBeGreaterThan(5)
    check(line, cards, 'a', 'b')
    for (const lane of [-18, -6, 6, 18]) check(route('a', 'b', lane), cards, 'a', 'b')
    expect(route('a', 'b')).toEqual(line)
    expect(createWorkspaceRouter(new Map([...cards].reverse()))('a', 'b')).toEqual(line)
  })

  it('uses a single exposed side for a self loop when all corners are blocked', () => {
    const cards = boxes({ a: box(0, 0), top: box(0, -60, 210, 40), right: box(80, 0, 40, 140), left: box(-80, 0, 40, 140) })
    const route = createWorkspaceRouter(cards)
    for (const lane of [-6, 0, 6]) {
      const line = route('a', 'a', lane)
      expect(line.blocked).toBe(false)
      expect(line.points.every(p => p.y >= 25)).toBe(true)
      check(line, cards, 'a', 'a')
    }
    expect(route('a', 'a', -6).d).not.toBe(route('a', 'a', 6).d)
  })

  it('marks an enclosed port, a covered self loop and coincident cards as blocked', () => {
    const enclosed = boxes({
      a: box(0, 0), b: box(500, 0), left: box(-120, 0, 40, 360), right: box(120, 0, 40, 360),
      top: box(0, -160, 300, 40), bottom: box(0, 160, 300, 40),
    })
    for (const cards of [enclosed, boxes({ a: box(0, 0), b: box(0, 0) }), boxes({ a: box(0, 0), b: box(103, 0), c: box(0, 0, 200, 100) })]) {
      const route = createWorkspaceRouter(cards)
      const line = route('a', 'b')
      expect(line.blocked).toBe(true)
      check(line, cards, 'a', 'b')
    }
    const covered = boxes({ a: box(0, 0), b: box(0, 0, 200, 120) })
    const self = createWorkspaceRouter(covered)('a', 'a')
    expect(self.blocked).toBe(true)
    check(self, covered, 'a', 'a')
  })

  it('captures input geometry, returns independent point arrays and accepts arbitrary ids', () => {
    const cards = new Map([['', box(0, 0)], ['__proto__', box(300, 48)]])
    const route = createWorkspaceRouter(cards)
    const first = route('', '__proto__')
    check(first, cards, '', '__proto__')
    const d = first.d
    first.points[0].x = 888
    cards.get('')!.x = 999
    cards.clear()
    expect(route('', '__proto__').d).toBe(d)
    expect(route('', '__proto__').points[0].x).toBe(50)
  })

  it('rejects invalid geometry, missing endpoints and non-finite lanes', () => {
    for (const card of [box(Infinity, 0), box(0, NaN), box(0, 0, -1), box(0, 0, 10, 0), box(1e200, 0)]) {
      expect(() => createWorkspaceRouter(boxes({ a: card }))).toThrow(RangeError)
    }
    const route = createWorkspaceRouter(boxes({ a: box(0, 0) }))
    expect(() => route('a', 'missing')).toThrow(RangeError)
    expect(() => route('a', 'a', NaN)).toThrow(RangeError)
  })

  it('checks every full segment of 200 routes in a 60-card scene', () => {
    let seed = 777
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
    const cards = new Map<string, WorkspaceBox>()
    for (let i = 0; i < 60; i++) {
      cards.set(String(i), box(i % 10 * 232 + 28 * random(), Math.floor(i / 10) * 120 + 28 * random(), 146, i % 6 ? 60 : 74))
    }
    const route = createWorkspaceRouter(cards)
    for (let i = 0; i < 200; i++) {
      const a = String(Math.floor(random() * 60)), b = String(Math.floor(random() * 60))
      const line = route(a, b, i % 14 === 0 ? -6 : i % 14 === 1 ? 6 : 0)
      expect(line.blocked).toBe(false)
      check(line, cards, a, b)
    }
  })
})
