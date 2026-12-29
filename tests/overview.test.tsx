import { StrictMode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { StrataData } from '../packages/core/src/types'
import { WorkspaceOverview } from '../packages/react/src/overview'
import { attachOverview } from '../packages/core/src/bindings/overview-camera'
import { drawScene, fitScene, focusZoom, makeScene, nearest, sameGeometry, updateNames } from '../packages/core/src/bindings/overview-scene'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'l', name: 'API' }],
  nodes: [
    { id: 'a', layer: 'l', label: { en: 'Gateway', 'zh-CN': '网关' } },
    { id: 'b', layer: 'l', label: 'Orders' },
  ],
  relations: [{ source: 'a', target: 'b' }],
}
const size = { width: 900, height: 500 }

function context() {
  const noop = () => {}
  return {
    clearRect: noop, beginPath: noop, stroke: noop, fill: noop, rect: noop, setTransform: noop,
    moveTo: noop, lineTo: noop, arc: noop,
    measureText: (s: string) => ({ width: s.length * 7 }), fillText: vi.fn(),
  } as unknown as CanvasRenderingContext2D
}

describe('WorkspaceOverview', () => {
  it('renders accessible counts, controls and empty states on the server without creating a context', () => {
    const onMetrics = vi.fn()
    const html = renderToStaticMarkup(<StrictMode>
      <WorkspaceOverview data={data} onMetrics={onMetrics} />
      <WorkspaceOverview data={data} locale="zh-CN" light={false} className="hosts" style={{ height: 450 }} />
    </StrictMode>)
    expect(html).toContain('Graph overview · 2 nodes · 1 relation')
    expect(html).toContain('图谱总览 · 2 个节点 · 1 条关系')
    expect(html).toContain('class="eco-surface hosts"')
    expect(html).toContain('height:450px')
    expect(html).toContain('data-light="true"')
    expect(html).toContain('data-light="false"')
    expect(html).toContain('class="eco-fit"')
    expect(html).toContain('class="eco-canvas"')
    expect(onMetrics).not.toHaveBeenCalled()
    const empty = renderToStaticMarkup(<WorkspaceOverview data={{ ...data, nodes: [], relations: [] }} />)
    expect(empty).toContain('role="status"')
    expect(empty).not.toContain('<canvas')
  })

  it('overrides individual positions and hits nodes after a camera transform', () => {
    const options = { data, positions: new Map([['a', { x: -150, y: 20 }]]) }
    const scene = makeScene(options)
    const a = scene.byId.get('a')!
    expect(a).toMatchObject({ x: -150, y: 20 })
    const camera = fitScene(scene, size)
    expect(nearest(scene, camera, camera.x + a.x * camera.zoom, camera.y + a.y * camera.zoom, 5)).toBe('a')
    expect(nearest(scene, camera, -1, -1, 2)).toBeUndefined()
    expect(updateNames(scene, options)).toBe(true)
    expect(updateNames(scene, options)).toBe(false)
    expect(updateNames(scene, { ...options, locale: 'zh-CN' })).toBe(true)
    expect(a.text).toBe('网关')
    expect(sameGeometry(options, { data: structuredClone(data), positions: structuredClone(options.positions) })).toBe(true)
    expect(sameGeometry(options, { ...options, layout: { mode: 'grid' } })).toBe(false)
    expect(sameGeometry(options, { data })).toBe(false)
  })

  it('retains the camera for equivalent incremental layouts and detects a moved anchor', () => {
    const options = { data, layout: { previous: new Map([['a', { x:-70, y:30 }]]) } }
    const next = structuredClone(options)
    expect(makeScene(options).byId.get('a')).toMatchObject({ x:-70, y:30 })
    next.layout.previous.set('removed', { x:0, y:0 })
    expect(sameGeometry(options, next)).toBe(true)
    next.layout.previous.set('a', { x:150, y:30 })
    expect(sameGeometry(options, next)).toBe(false)
  })

  it('includes long edges passing through the viewport and culls offscreen geometry', () => {
    const scene = makeScene({ data, positions: new Map([['a', { x: -100, y: 25 }], ['b', { x: 1000, y: 25 }]]) })
    const ctx = context()
    const camera = { x: 0, y: 0, zoom: 1 }
    expect(drawScene(ctx, scene, size, camera, { data })).toMatchObject({ visibleNodes: 0, drawnEdges: 1 })
    expect(drawScene(ctx, scene, size, { ...camera, y: -100 }, { data })).toMatchObject({ visibleNodes: 0, drawnEdges: 0 })
    const fit = fitScene(scene, size)
    expect(drawScene(ctx, scene, size, fit, { data, showEdges: false, showLabels: false }))
      .toMatchObject({ visibleNodes: 2, drawnEdges: 0 })
    expect(ctx.fillText).not.toHaveBeenCalled()
    drawScene(ctx, scene, size, fit, { data, selectedId: 'b' })
    expect(ctx.fillText).toHaveBeenCalledTimes(2)
    expect(scene.byId.get('a')?.neighbor).toBe(true)
  })

  it('coalesces input, ignores equivalent parent rerenders and cancels scheduled work on disposal', () => {
    const queue = new Map<number, () => void>()
    let frame = 0
    function tick() {
      for (const [id, callback] of [...queue]) { queue.delete(id); callback() }
    }
    vi.stubGlobal('window', Object.assign(new EventTarget(), {
      requestAnimationFrame(fn: () => void) { queue.set(++frame, fn); return frame },
      cancelAnimationFrame(id: number) { queue.delete(id) },
    }))
    try {
      const canvas = Object.assign(new EventTarget(), { dataset: {}, getBoundingClientRect: () => size })
      const output = { textContent: '' }
      const controller = attachOverview(canvas as unknown as HTMLCanvasElement, context(), output as HTMLOutputElement)
      const report = vi.fn()
      const lod = { maxLabels: 8, detailZoom: NaN }
      const sync = (focusKey: number) => controller.update({
        data: structuredClone(data), focusId: 'a', focusKey, layerColors: ['#008899'],
        positions: new Map(), layout: { mode: 'grid' }, lod, onMetrics: m => report(m),
      })
      sync(1)
      tick()
      sync(1)
      expect(queue.size).toBe(0)
      expect(report).toHaveBeenCalledTimes(1)
      const first = output.textContent
      for (let i = 0; i < 10; i++) controller.zoom(0.95)
      expect(queue.size).toBe(1)
      tick()
      expect(output.textContent).not.toBe(first)
      const zoomed = output.textContent
      lod.maxLabels = 0
      sync(1)
      tick()
      expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ drawnLabels: 0 }))
      expect(output.textContent).toBe(zoomed)
      sync(1)
      expect(queue.size).toBe(0)
      sync(2)
      tick()
      expect(report).toHaveBeenCalledTimes(4)
      controller.fit()
      controller.dispose()
      expect(queue.size).toBe(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('counts every visible node and directed edge in a 10k-node overview without allocating DOM elements per node', () => {
    const graph = {
      ...data,
      nodes: Array.from({ length: 10000 }, (_, i) => ({ id: String(i), layer: 'l', label: String(i) })),
      relations: Array.from({ length: 30000 }, (_, i) => ({
        source: String(i % 10000), target: String((i + 1 + Math.floor(i / 10000)) % 10000),
      })),
    }
    const options = { data: graph, positions: new Map(graph.nodes.map(({ id }, i) =>
      [id, { x: i % 100 * 220, y: Math.floor(i / 100) * 120 }])) }
    const scene = makeScene(options)
    const fit = fitScene(scene, size)
    const ctx = context()
    expect(drawScene(ctx, scene, size, fit, options)).toMatchObject({ visibleNodes: 10000, drawnEdges: 30000 })
    expect(ctx.fillText).not.toHaveBeenCalled()
    expect(focusZoom(scene, size, scene.nodes[5050])).toBeGreaterThan(fit.zoom)
  })
})
