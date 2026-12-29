import { Spherical, Vector3, type PerspectiveCamera } from 'three'
import type { RendererBase } from '../../renderer/index.js'

export type ScreenPoints = Map<string, { x: number; y: number }>

// Measure the card's local origin, including SVG viewBox, nested transforms, zoom and pan.
// Store offsets in fractions of the viewport, independent of the GPU pixel ratio.
export function cardCenters(root: HTMLElement, viewport = root): ScreenPoints {
  const bounds = viewport.getBoundingClientRect()
  const points: ScreenPoints = new Map()
  if (!bounds.width || !bounds.height) return points
  for (const g of root.querySelectorAll<SVGGElement>('.ec-node[data-node-id]')) {
    const m = g.getScreenCTM()
    if (m) points.set(g.dataset.nodeId!, {
      x: (m.e - bounds.left) / bounds.width - .5,
      y: (m.f - bounds.top) / bounds.height - .5,
    })
  }
  return points
}

// Both directions sample the same curve. Interruption changes only the sign of the clock.
export function advance(progress: number, elapsed: number, duration: number, opening: boolean) {
  if (duration <= 0 || !Number.isFinite(duration)) return opening ? 1 : 0
  const next = progress + Math.max(0, elapsed) / duration * (opening ? 1 : -1)
  return Math.min(1, Math.max(0, next))
}

export function flight(camera: PerspectiveCamera, target: Vector3) {
  const center = target.clone()
  const end = new Spherical().setFromVector3(camera.position.clone().sub(center))
  const sin = Math.sin(end.theta), cos = Math.cos(end.theta)
  const distance = end.radius * 1.16
  // Invert the initial top-down perspective projection on the horizontal plane through target.
  const height = 2 * distance * Math.tan(camera.getEffectiveFOV() * Math.PI / 360)
  return (progress: number, points: ScreenPoints, base: Pick<RendererBase, 'nodes' | 'edges'>, world: Float32Array, ends: Float32Array) => {
    const k = progress * progress * (3 - 2 * progress)
    const inv = 1 - k
    camera.position.setFromSphericalCoords(distance * inv + end.radius * k,
      Math.max(1e-6, end.phi * k), end.theta).add(center)
    camera.lookAt(center)
    for (let i = 0; i < base.nodes.length; ++i) {
      const point = points.get(base.nodes[i].id)
      if (!point) continue
      const dx = point.x * height * camera.aspect
      const dz = point.y * height
      world[3*i] = (center.x + dx*cos + dz*sin) * inv + world[3*i] * k
      world[3*i+1] = center.y * inv + world[3*i+1] * k
      world[3*i+2] = (center.z - dx*sin + dz*cos) * inv + world[3*i+2] * k
    }
    // Read both endpoints from this frame's node buffer, even for cross-layer edges.
    for (let i = 0; i < base.edges.length; ++i) {
      const { s, t } = base.edges[i]
      for (let axis = 0; axis < 3; ++axis) {
        ends[6*i+axis] = world[3*s+axis]
        ends[6*i+axis+3] = world[3*t+axis]
      }
    }
  }
}
