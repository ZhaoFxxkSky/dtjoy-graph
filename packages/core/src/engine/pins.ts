// 固定节点：位置是引擎状态，不是某个渲染器的临时补丁。
import type { Core } from './core.js'
import { refreshFrames } from '@dtjoy-graph/layout/internals'
import type { StrataLayout } from '../types.js'

export type { PinPosition } from '../types.js'

/** 在布局结果上应用固定节点，并同步内容半径与边界；不修改输入对象。 */
export function applyPins(c: Core, layout: StrataLayout): StrataLayout {
  if (c.pins.size === 0) return layout
  const nodes = new Map(layout.nodes)
  const touched = new Set<number>()
  for (const [id, position] of c.pins) {
    const node = nodes.get(id)
    if (!node || !Number.isFinite(position.x) || !Number.isFinite(position.z)) continue
    nodes.set(id, { ...node, x: position.x, z: position.z })
    touched.add(node.layer)
  }
  if (touched.size === 0) return layout
  const radii = [...layout.radii]
  for (const layer of touched) {
    let maxR = 0
    for (const node of nodes.values()) {
      if (node.layer !== layer) continue
      maxR = Math.max(maxR, Math.hypot(node.x, node.z) + node.r)
    }
    radii[layer] = Math.max(radii[layer] ?? 0, maxR + 2.5)
  }
  return {
    ...layout,
    nodes,
    radii,
    ...(layout.frames ? { frames: refreshFrames(layout.frames, nodes, radii) } : {}),
  }
}
