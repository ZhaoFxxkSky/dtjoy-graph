import { describe, expect, it } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { renderToStaticMarkup } from 'react-dom/server'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { GraphCanvas as ReactGraph } from 'dtjoy-graph/react/graph'
import { GraphCanvas as VueGraph } from 'dtjoy-graph/vue/graph'
import type { BaseNode, StrataData } from '../packages/core/src/types'
import { advance, flight } from '../packages/core/src/bindings/graph/flight'
import { supportsGraph } from '../packages/core/src/bindings/graph'

const data: StrataData = {
  version:2, layers:[{ id:'api', name:'API' }, { id:'db', name:'DB' }],
  nodes:[{ id:'a', layer:'api', label:'Order' }, { id:'b', layer:'db', label:'Stock' }],
  relations:[{ source:'a', target:'b' }],
}
const nodes: BaseNode[] = ['b', 'a'].map((id, layer) => ({ id, layer, shape:'bead', r:1, group:0, mono:false, mag:1 }))
const base = { nodes, edges:[{ s:1, t:0, kind:'cross' as const }] }
const points = new Map([['a', { x:-.25, y:.1 }], ['b', { x:.32, y:-.21 }]])

describe('GraphCanvas', () => {
  it.each([.5, 1, 1.8])('starts on the measured SVG centers at aspect %s and ends at the orbit camera', aspect => {
    const camera = new PerspectiveCamera(38, aspect, .1, 900)
    const pos = new Vector3(-28, 70, -12)
    const target = new Vector3(10, -3, 2)
    camera.position.copy(pos)
    const apply = flight(camera, target)
    const goal = [6, 9, 12, 0, -8, 4]
    const draw = (progress: number) => {
      const world = new Float32Array(goal), ends = new Float32Array(6)
      apply(progress, points, base, world, ends)
      camera.updateMatrixWorld()
      expect(Array.from(ends)).toEqual([...world.slice(3), ...world.slice(0, 3)])
      return Array.from(world)
    }
    const start = draw(0)
    for (const [i, node] of nodes.entries()) {
      const projected = new Vector3().fromArray(start, i*3).project(camera)
      expect(projected.x / 2).toBeCloseTo(points.get(node.id)!.x, 5)
      expect(-projected.y / 2).toBeCloseTo(points.get(node.id)!.y, 5)
    }
    const middle = draw(.5)
    expect(middle[1]).toBeCloseTo((goal[1] + target.y) / 2)
    expect(middle[4]).toBeCloseTo((goal[4] + target.y) / 2)
    expect(draw(1)).toEqual(goal)
    expect(camera.position.distanceTo(pos)).toBeLessThan(1e-8)
    expect(draw(.5)).toEqual(middle)
    expect(draw(0)).toEqual(start)
  })
  it('reverses the same clock, bounds large frames and skips disabled animation', () => {
    const part = advance(0, 200, 600, true)
    expect(advance(part, 100, 600, false)).toBeCloseTo(1/6)
    expect(advance(part, 2000, 600, false)).toBe(0)
    expect(advance(part, 2000, 600, true)).toBe(1)
    for (const ms of [0, -1, NaN, Infinity]) {
      expect(advance(part, 0, ms, true)).toBe(1)
      expect(advance(part, 0, ms, false)).toBe(0)
    }
  })
  it('shares the limits of the SVG workspace', () => {
    expect(supportsGraph(data)).toBe(true)
    expect(supportsGraph({ ...data, nodes:[] })).toBe(false)
    expect(supportsGraph({ ...data, nodes:Array(61).fill(data.nodes[0]) })).toBe(false)
    expect(supportsGraph({ ...data, relations:Array(201).fill(data.relations[0]) })).toBe(false)
  })
  it('renders accessible 2D content without a DOM in both frameworks, including initial 3D requests', async () => {
    const props = { data, mode:'3d' as const, selectedIds:['a'], transition:{ duration:0 } }
    const react = renderToStaticMarkup(<ReactGraph {...props} onModeChange={() => {}} />)
    const vue = await renderToString(createSSRApp({ render: () => h(VueGraph, { ...props, 'onUpdate:mode': () => {} }) }))
    for (const html of [react, vue]) {
      expect(html).toContain('data-node-id="a"')
      expect(html).toContain('data-phase="2d"')
      expect(html).toContain('aria-label="3D layers"')
      expect(html).not.toContain('<canvas')
    }
  })
})
