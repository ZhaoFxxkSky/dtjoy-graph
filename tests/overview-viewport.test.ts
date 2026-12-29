import { describe, expect, it, vi } from 'vitest'
import { drawScene, fitScene, makeScene, nearest, updateNames } from '../packages/core/src/bindings/overview-scene'
import type { WorkspaceOverviewProps } from '../packages/core/src/overview-types'

const size = { width: 600, height: 360 }
const camera = { x: 0, y: 0, zoom: 1 }
const id = String
function grid(count = 4096, columns = 64): WorkspaceOverviewProps {
  const nodes = Array.from({ length: count }, (_, i) => ({ id: id(i), label: 'N' + i, layer: 'a' }))
  const relations = nodes.slice(1).map((n, i) => ({ source: id(i), target: n.id }))
  const positions = new Map(nodes.map((n, i) => [n.id, { x: i % columns * 80, y: Math.floor(i / columns) * 80 }]))
  return { data: { version: 2, layers: [{ id: 'a', name: 'Layer' }], nodes, relations }, positions }
}

function canvas() {
  const noop = () => {}
  const labels = vi.fn<(text: string, x: number, y: number) => void>()
  const measure = vi.fn((s: string) => ({ width: s.length * 7 }))
  const ctx = {
    beginPath: noop, clearRect: noop, fill: noop, stroke: noop, arc: noop, moveTo: noop, lineTo: noop,
    rect: noop, fillText: labels, measureText: measure,
  } as unknown as CanvasRenderingContext2D
  return { ctx, labels, measure }
}

describe('overview spatial queries', () => {
  it('matches full scans across pans, offscreen selections, loops and long crossing edges', () => {
    const props = grid()
    props.data.relations.push(
      { source: '0', target: '4095' }, { source: '4032', target: '63' }, { source: '2080', target: '2080' },
    )
    const indexed = makeScene(props), reference = makeScene(props)
    reference.index = undefined
    const { ctx } = canvas()
    for (const zoom of [0.1, 0.25, 1, 2.75, 8]) {
      for (let i = 0; i <= 18; i++) {
        const x = 300 - zoom * (i - 1) * 320, y = 180 - zoom * (i - 1) * 320
        const view = { x, y, zoom }
        const settings = { ...props, selectedId: '2080', showLabels: false }
        const { visibleNodes, drawnEdges } = drawScene(ctx, reference, size, view, settings)
        const metrics = drawScene(ctx, indexed, size, view, settings)
        expect(metrics).toMatchObject({ visibleNodes, drawnEdges })
        expect(indexed.nodes[2080].visible).toBe(reference.nodes[2080].visible)
        for (const radius of [0, 10, 20, Infinity]) {
          expect(nearest(indexed, view, 305, 177, radius)).toBe(nearest(reference, view, 305, 177, radius))
        }
      }
    }
    const close = drawScene(ctx, indexed, size, { x: -2200, y: -2100, zoom: 1 }, props)
    expect(close.nodeCandidates).toBeLessThan(400)
    expect(close.edgeCandidates).toBeLessThan(550)
    expect(drawScene(ctx, indexed, size, camera, { ...props, showEdges: false })).toMatchObject({
      edgeCandidates: 0, drawnEdges: 0,
    })
    expect(drawScene(ctx, indexed, size, { ...camera, x: 5000 }, props)).toMatchObject({
      nodeCandidates: 0, edgeCandidates: 0, visibleNodes: 0, drawnEdges: 0,
    })
  })

  it('preserves last-in-source hit ties across cells, coincident nodes and zero-width bounds', () => {
    const props = grid(1024, 1)
    const positions = new Map(props.positions)
    positions.set('1023', { x: 0, y: 0 })
    const scene = makeScene({ ...props, positions })
    expect(nearest(scene, camera, 0, 0, 0)).toBe('1023')
    expect(nearest(scene, camera, 0, 40, 40)).toBe('1023')
    expect(nearest(scene, camera, 0, 40, 39)).toBeUndefined()
    expect(nearest(scene, camera, 0, 40, Infinity)).toBe('1023')
    const horizontal = makeScene(grid(1024, 1024))
    expect(nearest(horizontal, camera, 1023 * 80, 10, 10)).toBe('1023')
    const edge = { x: -3, y: 7, zoom: 0.17 }
    expect(nearest(horizontal, edge, 1023 * 80 * edge.zoom + edge.x, 7, 0)).toBe('1023')
  })

  it('keeps crossing links for a network dominated by distant endpoint pairs', () => {
    const props = grid()
    props.data.relations = Array.from({ length: 2048 }, (_, i) => ({ source: id(i), target: id(4095 - i) }))
    const scene = makeScene(props)
    const view = { x: 300 - 2520, y: 180 - 2520, zoom: 1 }
    const result = drawScene(canvas().ctx, scene, size, view, { ...props, showLabels: false })
    expect(result.nodeCandidates).toBeLessThan(400)
    expect(result.drawnEdges).toBe(2048)
  })
})

describe('overview level of detail', () => {
  it('samples ordinary edges, preserves selection and restores detail at the threshold', () => {
    const props = grid()
    const scene = makeScene(props)
    const { ctx, labels } = canvas()
    updateNames(scene, props)
    const fit = fitScene(scene, size)
    const lod = { detailZoom: 0.2, maxEdges: 10, maxLabels: 2 }
    expect(drawScene(ctx, scene, size, fit, props).drawnEdges).toBe(4095)
    expect(drawScene(ctx, scene, size, fit, { ...props, lod })).toMatchObject({
      drawnEdges: 10, level: 'overview', drawnLabels: 0, visibleNodes: 4096,
    })
    const options = { ...props, selectedId: '100', lod }
    expect(drawScene(ctx, scene, size, fit, options)).toMatchObject({ drawnEdges: 12, drawnLabels: 1 })
    expect(labels.mock.calls[0][0]).toBe('N100')
    expect(drawScene(ctx, scene, size, fit, { ...options, lod: { maxEdges: 0, maxLabels: 0 } }))
      .toMatchObject({ drawnEdges: 2, drawnLabels: 0 })
    expect(drawScene(ctx, scene, size, fit, { ...options, showEdges: false, showLabels: false }))
      .toMatchObject({ drawnEdges: 0, drawnLabels: 0 })
    const zoomed = { ...camera, zoom: lod.detailZoom }
    const detail = drawScene(ctx, scene, size, zoomed, options)
    expect(detail.level).toBe('detail')
    expect(detail.drawnEdges).toBeGreaterThan(12)
    expect(detail.drawnEdges).toBe(drawScene(ctx, scene, size, zoomed, props).drawnEdges)
    expect(drawScene(ctx, scene, size, fit, { ...props, lod: { maxEdges: NaN } }).drawnEdges).toBe(4095)
  })

  it('reserves node footprints and tries alternative positions before dropping a label', () => {
    const props = grid(3)
    const positions = new Map([['0', { x: 100, y: 100 }], ['1', { x: 100, y: 126 }], ['2', { x: 130, y: 100 }]])
    const scene = makeScene({ ...props, positions })
    updateNames(scene, props)
    const { ctx, labels } = canvas()
    const settings = { ...props, selectedId: '0', lod: { maxLabels: 2.9 } }
    expect(drawScene(ctx, scene, size, camera, settings).drawnLabels).toBe(2)
    const [[first, , y0], [second, , y1]] = labels.mock.calls
    expect([first, second]).toEqual(['N0', 'N1'])
    expect(y0).toBeLessThan(100)
    expect(y1).toBeGreaterThan(126)
    expect(drawScene(ctx, scene, { width: 10, height: 10 }, camera, settings).drawnLabels).toBe(0)
  })

  it('bounds text measurement even if every node overlaps', () => {
    const props = grid()
    const positions = new Map(props.data.nodes.map(n => [n.id, { x: 300, y: 180 }]))
    const scene = makeScene({ ...props, positions })
    updateNames(scene, props)
    const { ctx, measure } = canvas()
    const frame = drawScene(ctx, scene, size, camera, { ...props, selectedId: '23' })
    expect(frame.drawnLabels).toBeLessThanOrEqual(4)
    expect(measure).toHaveBeenCalledTimes(1200)
  })
})
