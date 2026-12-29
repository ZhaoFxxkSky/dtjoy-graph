// 层内容边界：布局、盘面、相机共用。旧布局没有 frames 时仍按圆形盘面处理。
import type { LayerBounds, LayerFrame, LayoutSpec, PlacedNode } from '../types.js'

export function contentBounds(nodes: Iterable<PlacedNode>, fallbackRadius = 8): LayerBounds {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const n of nodes) {
    const pad = n.r + 2.5
    minX = Math.min(minX, n.x - pad)
    maxX = Math.max(maxX, n.x + pad)
    minZ = Math.min(minZ, n.z - pad)
    maxZ = Math.max(maxZ, n.z + pad)
  }
  if (minX !== Infinity) return { minX, maxX, minZ, maxZ }
  const r = Math.max(0.45 * fallbackRadius, 8)
  return { minX: -r, maxX: r, minZ: -r, maxZ: r }
}

function rectangular(spec: LayoutSpec): boolean {
  return spec.algorithm === 'grid' || spec.algorithm === 'hierarchy' || (spec.algorithm === 'tree' && (spec.tree?.orientation ?? 'radial') !== 'radial')
}

export function framesFor(nodes: Map<string, PlacedNode>, radii: number[], spec: LayoutSpec): LayerFrame[] {
  const rect = rectangular(spec)
  const sideBySide = spec.arrangement === 'side-by-side'
  const frames: LayerFrame[] = radii.map((radius, layer) => ({
    shape: rect ? 'rect' as const : 'circle' as const,
    bounds: sideBySide && !rect
      ? { minX: -radius, maxX: radius, minZ: -radius, maxZ: radius }
      : contentBounds([...nodes.values()].filter((n) => n.layer === layer), radius),
  }))
  if (!sideBySide || frames.length === 0) return frames
  // 每个区域按自己的真实宽度依次排开；偏移发生在场景空间，节点仍保留层内局部坐标。
  const gap = Math.max(6, Math.max(...radii) * 0.25)
  let cursor = 0
  for (const frame of frames) {
    const width = Math.max(frame.bounds.maxX - frame.bounds.minX, 1)
    const z = -(frame.bounds.minZ + frame.bounds.maxZ) / 2
    frame.offset = {
      x: cursor - frame.bounds.minX,
      z: z === 0 ? 0 : z,
    }
    cursor += width + gap
  }
  const mid = (cursor - gap) / 2
  for (const frame of frames) frame.offset!.x -= mid
  return frames
}

/** 展开子节点后只更新内容范围；形状和层身份保持不变。 */
export function refreshFrames(frames: LayerFrame[], nodes: Map<string, PlacedNode>, radii: number[]): LayerFrame[] {
  return frames.map((frame, layer) => ({
    ...frame,
    bounds: contentBounds([...nodes.values()].filter((n) => n.layer === layer), radii[layer] ?? 8),
  }))
}

/** 共享平面里只要有一个矩形内容区，就使用包含全部可见内容的矩形边界。 */
export function sharedFrame(frames: LayerFrame[] | undefined): LayerFrame | undefined {
  if (!frames?.some((f) => f.shape === 'rect')) return undefined
  return {
    shape: 'rect',
    bounds: {
      minX: Math.min(...frames.map((f) => f.bounds.minX)),
      maxX: Math.max(...frames.map((f) => f.bounds.maxX)),
      minZ: Math.min(...frames.map((f) => f.bounds.minZ)),
      maxZ: Math.max(...frames.map((f) => f.bounds.maxZ)),
    },
  }
}
