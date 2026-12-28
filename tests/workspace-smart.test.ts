import { describe, expect, it } from 'vitest'
import {
  createSmartWorkspaceRouter, createWorkspaceRouter, workspacePortRoute,
  type StrataData, type WorkspaceBox, type WorkspaceSmartRoute, type WorkspaceSmartRouter,
} from '../packages/core/src/headless'
import { createSmartWorkspaceRouter as createBinding, type WorkspaceRouting } from '../packages/core/src/bindings/workspace'

const box = (x: number, y: number, w = 100, h = 60) => ({ x, y, w, h })
const boxes = (cards: Record<string, WorkspaceBox>) => new Map(Object.entries(cards))
const graph = (cards: Map<string, WorkspaceBox>, named = false): StrataData => ({
  version: 2, layers: [{ id: 'app', name: 'Services' }], relations: [],
  nodes: [...cards.keys()].map(id => ({
    id, layer: 'app', label: id,
    ports: named && (id === 'a' || id === 'b') ? { outputs: ['ok', 'error', 'retry'], inputs: ['in', 'ack', 'log'] } : undefined,
  })),
})
const edge = { source: 'a', target: 'b' }
const named = { ...edge, sourcePort: 'retry', targetPort: 'in' }

// Every line and the entire control hull of every rounded turn must stay clear.
function clear(route: WorkspaceSmartRoute, cards: Map<string, WorkspaceBox>) {
  expect(route.blocked).toBe(false)
  let [x, y] = [route.points[0].x, route.points[0].y]
  for (const part of route.d.split(/ (?=[LQ])/).slice(1)) {
    const [u, v, p = u, q = v] = part.slice(1).split(' ').map(Number)
    if (![u, v, p, q].every(Number.isFinite)) throw new Error('Invalid point in ' + route.d)
    for (const [id, card] of cards) {
      if (Math.max(x, u, p) > card.x - card.w / 2 && Math.min(x, u, p) < card.x + card.w / 2 &&
          Math.max(y, v, q) > card.y - card.h / 2 && Math.min(y, v, q) < card.y + card.h / 2) {
        throw new Error('Bend or segment through ' + id + ' on ' + route.d)
      }
    }
    x = p
    y = q
  }
  expect(route.end).toEqual({ x, y })
  expect(route.points.at(-1)).toEqual(route.end)
  const before = route.points.at(-2)!
  expect(route.angle).toBe(x === before.x ? (y > before.y ? 90 : -90) : x > before.x ? 0 : 180)
}

function checkSockets(line: WorkspaceSmartRoute, source: WorkspaceBox, target: WorkspaceBox) {
  expect(line.points[0]).toEqual({ x: source.x + source.w / 2, y: source.y + 20 })
  expect(line.end).toEqual({ x: target.x - target.w / 2 - 7, y: target.y - 20 })
  expect(line.points[1].y).toBe(line.points[0].y)
  expect(line.points[1].x).toBeGreaterThan(line.points[0].x)
  expect(line.angle).toBe(0)
}

describe('createSmartWorkspaceRouter', () => {
  it('uses straight paths when clear, keeping distinct lanes, directions and the original label anchors', () => {
    const cards = boxes({ a: box(0, 0), b: box(300, 0), c: box(0, -200) })
    const route: WorkspaceSmartRouter = createBinding(graph(cards), cards)
    const mode: WorkspaceRouting = 'smart'
    expect(mode).toBe('smart')
    expect(route(edge)).toStrictEqual({ ...createWorkspaceRouter(cards)('a', 'b'), obstacleIds: [] })
    expect(route({ source: 'b', target: 'a' }).angle).toBe(180)
    expect(route({ source: 'a', target: 'c' }).angle).toBe(-90)
    expect(route({ source: 'c', target: 'a' }).angle).toBe(90)
    expect(route(edge, -6).y).toBe(-6)
    expect(route(edge, 6).y).toBe(6)
  })

  it('counts only strictly crossed cards in sorted order, independent of the detour and lane', () => {
    const cards = boxes({
      a: box(0, 0), b: box(600, 0), thin: box(167.1, 0, 0.02, 130),
      margin: box(300, 40, 120, 80), first: box(460, 0), behind: box(-120, 0),
    })
    const route = createSmartWorkspaceRouter(graph(cards), cards)
    for (const lane of [-6, 0, 6]) {
      const line = route(edge, lane)
      expect(line.obstacleIds).toEqual(['first', 'thin'])
      expect(line.d).toContain(' Q')
      const original = createWorkspaceRouter(cards)('a', 'b', lane)
      expect(line).toMatchObject({ points: original.points, x: original.x, y: original.y })
      clear(line, cards)
    }
    const diagonal = boxes({ a: box(0, 0), b: box(500, 500), corner: box(200, 300, 100, 100), inside: box(390, 390) })
    const other = createSmartWorkspaceRouter(graph(diagonal), diagonal)
    expect(other(edge).obstacleIds).toEqual(['inside'])
    expect(other({ source: 'b', target: 'a' }).obstacleIds).toEqual(['inside'])
  })

  it('finds a multi-turn path between fixed sockets when no simple horizontal rail is clear', () => {
    const cards = boxes({
      a: box(0, 0), b: box(680, 0), c: box(145, 35, 50, 250), d: box(307, -50, 55, 310),
      e: box(500, 65, 150, 250), top: box(340, -250, 900, 70), bottom: box(340, 232, 900, 70),
    })
    const data = graph(cards, true)
    expect(workspacePortRoute(data, named, cards, 0, true)!.blocked).toBe(true)
    const route = createSmartWorkspaceRouter(data, cards)
    const line = route(named)
    expect(line.obstacleIds).toEqual(['c', 'd', 'e'])
    expect(line.points.length).toBeGreaterThan(6)
    expect(line.d).toContain(' Q')
    checkSockets(line, cards.get('a')!, cards.get('b')!)
    clear(line, cards)
    for (const lane of [-8, 8]) clear(route(named, lane), cards)
    expect(route(named, -8).d).not.toEqual(route(named, 8).d)
    expect(createSmartWorkspaceRouter(data, new Map([...cards].reverse()))(named)).toEqual(line)
    expect(route(named)).toEqual(line)
  })

  it('shrinks round corners in the narrow grid and approaches the named input from the left', () => {
    const cards = boxes({ a: box(0, 0), b: box(400, 0), wall: box(73, 0, 20, 100) })
    const data = graph(cards, true)
    expect(workspacePortRoute(data, named, cards, 0, true)!.blocked).toBe(true)
    const line = createSmartWorkspaceRouter(data, cards)(named)
    expect(line.d).toContain(' Q')
    checkSockets(line, cards.get('a')!, cards.get('b')!)
    clear(line, cards)
  })

  it('keeps reverse, self and parallel connections horizontal at both sockets', () => {
    const cards = boxes({ a: box(0, 0), b: box(340, 0), below: box(170, 140) })
    const route = createSmartWorkspaceRouter(graph(cards, true), cards)
    for (const line of [named, { ...named, target: 'a' }, { ...named, source: 'b', target: 'a' }]) {
      const pair = [-6, 6].map(lane => route(line, lane))
      expect(pair[0].d).not.toBe(pair[1].d)
      for (const result of pair) {
        checkSockets(result, cards.get(line.source)!, cards.get(line.target)!)
        expect(result.obstacleIds).toEqual([])
        clear(result, cards)
      }
    }
    const straight = route({ ...named, sourcePort: 'ok' })
    expect(straight.d).toBe('M50 -20 L283 -20')
  })

  it('keeps a visible fallback when a socket is covered or an endpoint is surrounded', () => {
    const cards = boxes({ a: box(0, 0), b: box(300, 0), wall: box(50, 0, 20, 150) })
    const line = createSmartWorkspaceRouter(graph(cards, true), cards)(named)
    expect(line.blocked).toBe(true)
    expect(line.obstacleIds).toEqual(['wall'])
    checkSockets(line, cards.get('a')!, cards.get('b')!)
    expect(line.d).toMatch(/^M50 20 L/)
    cards.set('wall', box(0, 0, 180, 100))
    const route = createSmartWorkspaceRouter(graph(cards), cards)
    expect(route(edge).blocked).toBe(true)
    expect(route({ source: 'a', target: 'a' })).toMatchObject({ blocked: true, obstacleIds: [] })
  })

  it('snapshots geometry and port names and never shares mutable results', () => {
    const cards = boxes({ a: box(0, 0), b: box(400, 0), ['__proto__']: box(225, 0) })
    const data = graph(cards, true), original = ['ok', 'error', 'retry']
    data.nodes[0].ports!.outputs = original
    const route = createSmartWorkspaceRouter(data, cards)
    const line = route(named), saved = structuredClone(line)
    expect(line.obstacleIds).toEqual(['__proto__'])
    line.points[0].y = 123
    line.end.x = 42
    line.obstacleIds.pop()
    original.pop()
    cards.get('a')!.x = 200
    cards.clear()
    expect(route(named)).toEqual(saved)
  })

  it('rejects invalid dimensions, lane, node and port references', () => {
    const cards = boxes({ a: box(0, 0), b: box(400, 0) })
    const data = graph(cards, true)
    const route = createSmartWorkspaceRouter(data, cards)
    expect(() => route(named, NaN)).toThrow(RangeError)
    expect(() => route({ ...named, source: 'unknown' })).toThrow(RangeError)
    expect(() => route({ ...named, targetPort: 'lost' })).toThrow(RangeError)
    expect(() => route({ ...edge, target: 'unknown' })).toThrow(RangeError)
    expect(() => createSmartWorkspaceRouter(data, boxes({ a: box(0, 0, 0) }))).toThrow(RangeError)
    data.nodes[0].ports!.outputs = ['bad', 'bad']
    expect(() => createSmartWorkspaceRouter(data, cards)).toThrow(TypeError)
  })
})
