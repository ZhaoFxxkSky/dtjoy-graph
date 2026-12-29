import { pickText } from '@dtjoy-graph/model'
import { layoutWorkspace, type WorkspacePosition } from '@dtjoy-graph/layout/workspace'
import { createOverviewIndex } from './overview-index.js'
import { drawLabels } from './overview-labels.js'
import type { WorkspaceOverviewMetrics, WorkspaceOverviewProps } from '../overview-types.js'

export type Dot = WorkspacePosition & {
  id: string, order: number, frame: number, layer: number, text: string, sx: number, sy: number, visible: boolean, neighbor: boolean,
}
export type Edge = { a: Dot, b: Dot }
export type Camera = WorkspacePosition & { zoom: number }
export type Size = { width: number, height: number }
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
const lightColors = ['#3478c6', '#1c9c88', '#8b68c7', '#d38a41', '#bf6684', '#4e96b8', '#839345', '#5b68b7']
const darkColors = ['#72b5f9', '#4ad5bf', '#bd9af9', '#ffb772', '#fc91b5', '#70c9e6', '#bfd56e', '#aeb4fb']

// Metric callbacks often update a parent that recreates option objects or maps.
// Compare the inputs relevant to layout before resetting a user's camera.
export function sameGeometry(a: WorkspaceOverviewProps, b: WorkspaceOverviewProps) {
  const p = a.layout, q = b.layout
  if (p?.mode !== q?.mode || p?.direction !== q?.direction || p?.gapX !== q?.gapX ||
    p?.gapY !== q?.gapY || p?.root !== q?.root) return false
  const x = a.data, y = b.data
  if (x.nodes.length !== y.nodes.length || x.relations.length !== y.relations.length) return false
  if (x.layers !== y.layers && (x.layers.length !== y.layers.length || x.layers.some((l, i) => y.layers[i].id !== l.id))) return false
  if (x.nodes !== y.nodes && x.nodes.some((n, i) => {
    const other = y.nodes[i]
    return n.id !== other.id || n.layer !== other.layer || n.parent !== other.parent
  })) return false
  if (x.relations !== y.relations && x.relations.some((r, i) => {
    const other = y.relations[i]
    return r.source !== other.source || r.target !== other.target
  })) return false
  for (const [left, right] of [[a.positions, b.positions], [p?.previous, q?.previous]]) {
    if (left === right) continue
    for (const { id } of y.nodes) {
      const before = left?.get(id), after = right?.get(id)
      if (before?.x !== after?.x || before?.y !== after?.y) return false
    }
  }
  return true
}

function usable(p?: WorkspacePosition): p is WorkspacePosition {
  return !!p && Math.abs(p.x) <= 1e12 && Math.abs(p.y) <= 1e12
}

export function makeScene({ data, positions, layout }: WorkspaceOverviewProps) {
  const start = performance.now()
  const layers = new Map(data.layers.map((l, i) => [l.id, i]))
  const byId = new Map<string, Dot>()
  const edges: Edge[] = []
  const buckets: Dot[][] = []
  const computed = positions && data.nodes.every(n => usable(positions.get(n.id))) ? positions : layoutWorkspace(data, layout)
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  const nodes = data.nodes.map((n, i) => {
    const saved = positions?.get(n.id)
    const candidate = usable(saved) ? saved : computed.get(n.id)
    const { x, y } = usable(candidate) ? candidate : { x: i % 100 * 232, y: Math.floor(i / 100) * 120 }
    const layer = layers.get(n.layer) ?? 0
    const dot: Dot = { id: n.id, order: i, frame: 0, x, y, layer, text: '', sx: 0, sy: 0, visible: false, neighbor: false }
    byId.set(dot.id, dot)
    const bucket = buckets[layer] ??= []
    bucket.push(dot)
    left = Math.min(x, left)
    top = Math.min(y, top)
    right = Math.max(x, right)
    bottom = Math.max(y, bottom)
    return dot
  })
  for (const r of data.relations) {
    const a = byId.get(r.source), b = byId.get(r.target)
    if (a && b) edges.push({ a, b })
  }
  const index = createOverviewIndex(nodes, edges, { left, top, right, bottom })
  return { nodes, byId, edges, buckets, index, frame: 0, left, top, right, bottom, layoutMs: performance.now() - start }
}

type Scene = ReturnType<typeof makeScene>
export function updateNames(scene: Scene, { data, locale = 'en' }: WorkspaceOverviewProps) {
  let changed = false
  for (let i = 0; i < scene.nodes.length; i++) {
    const dot = scene.nodes[i]
    const text = pickText(data.nodes[i].label, locale) || dot.id
    if (dot.text !== text) {
      dot.text = text
      changed = true
    }
  }
  return changed
}

export function fitScene(scene: Scene, size: Size): Camera {
  const { left, top, right, bottom } = scene
  const zoom = Math.min(1.6, Math.max(1, size.width - 48) / Math.max(1, right - left),
    Math.max(1, size.height - 88) / Math.max(1, bottom - top))
  return { zoom, x: (size.width - (left + right) * zoom) / 2, y: (size.height - 24 - (top + bottom) * zoom) / 2 }
}

// Seek a useful neighborhood around the target. Keep only the ten nearest
// candidates in screen proportions, avoiding a sort of the entire graph.
export function focusZoom(scene: Scene, size: Size, target: WorkspacePosition) {
  const closest: number[] = []
  for (const n of scene.nodes) {
    const d = Math.max(Math.abs(n.x - target.x) / size.width, Math.abs(n.y - target.y) / size.height)
    if (!d || (closest.length === 10 && d >= closest[9])) continue
    let i = Math.min(9, closest.length)
    while (i && closest[i - 1] > d) { closest[i] = closest[i - 1]; i-- }
    closest[i] = d
  }
  return clamp(closest.length < 10 ? 1 : 0.34 / closest[9], 0.16, 1.4)
}

export function nearest(scene: Scene, camera: Camera, x: number, y: number, radius: number) {
  const nodes = scene.index?.({
    left: (x - radius - camera.x) / camera.zoom, right: (x + radius - camera.x) / camera.zoom,
    top: (y - radius - camera.y) / camera.zoom, bottom: (y + radius - camera.y) / camera.zoom,
  }, false).nodes ?? scene.nodes
  let distance = radius * radius, best: Dot | undefined
  for (const n of nodes) {
    const dx = n.x * camera.zoom + camera.x - x, dy = n.y * camera.zoom + camera.y - y
    const d = dx * dx + dy * dy
    if (d < distance || (d === distance && (!best || n.order > best.order))) { best = n; distance = d }
  }
  return best?.id
}

// Axis-aligned rejection followed by the segment normal catches long links
// crossing the viewport even when both endpoints are offscreen.
function crosses(a: Dot, b: Dot, w: number, h: number) {
  if (a.visible || b.visible) return true
  if (Math.max(a.sx, b.sx) < 0 || Math.min(a.sx, b.sx) > w ||
    Math.max(a.sy, b.sy) < 0 || Math.min(a.sy, b.sy) > h) return false
  const dx = b.sx - a.sx, dy = b.sy - a.sy
  return Math.abs((w - 2 * a.sx) * dy - (h - 2 * a.sy) * dx) <= w * Math.abs(dy) + h * Math.abs(dx)
}

const circle = (ctx: CanvasRenderingContext2D, n: Dot, r: number) => {
  ctx.moveTo(n.sx + r, n.sy)
  ctx.arc(n.sx, n.sy, r, 0, 2 * Math.PI)
}

function edgePath(ctx: CanvasRenderingContext2D, a: Dot, b: Dot, radius: number, arrow: number) {
  if (a === b) {
    const r = radius * 1.65 + 1
    ctx.moveTo(a.sx + r, a.sy - r)
    ctx.arc(a.sx, a.sy - r, r, 0, 2 * Math.PI)
    return
  }
  ctx.moveTo(a.sx, a.sy)
  ctx.lineTo(b.sx, b.sy)
  if (!arrow || !b.visible) return
  const dx = b.sx - a.sx, dy = b.sy - a.sy
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len < 2 * radius + 2 * arrow + 4) return
  const ux = dx / len, uy = dy / len
  const x = b.sx - ux * (radius + 3), y = b.sy - uy * (radius + 3)
  ctx.moveTo(x - (ux + uy * 0.52) * arrow, y - (uy - ux * 0.52) * arrow)
  ctx.lineTo(x, y)
  ctx.lineTo(x - (ux - uy * 0.52) * arrow, y - (uy + ux * 0.52) * arrow)
}

function budget(value: number | undefined, fallback: number) {
  return value !== undefined && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : fallback
}

function project(n: Dot, camera: Camera, size: Size, radius: number, frame: number) {
  n.frame = frame
  n.sx = n.x * camera.zoom + camera.x
  n.sy = n.y * camera.zoom + camera.y
  n.visible = n.sx >= -radius && n.sx <= size.width + radius && n.sy >= -radius && n.sy <= size.height + radius
  n.neighbor = false
}

interface EdgeFrame {
  scene: Scene, camera: Camera, size: Size, edges: Edge[], selected?: Dot
  detail: boolean, complete: boolean, maxEdges: number, radius: number
}

function drawEdges(ctx: CanvasRenderingContext2D, frameOptions: EdgeFrame, { light = true, tokens }: WorkspaceOverviewProps) {
  const { scene, camera, size, edges, selected, detail, complete, maxEdges, radius } = frameOptions
  const { frame } = scene, { width, height } = size, { zoom } = camera
  const highlights: Edge[] = []
  let drawnEdges = 0
  ctx.lineWidth = detail ? 1.15 : 0.75
  ctx.strokeStyle = tokens?.edge ?? (light ? '#6784a1' : '#83a8cf')
  ctx.globalAlpha = (detail ? 0.55 : scene.edges.length > 3000 ? 0.28 : 0.36) * (selected ? 0.75 : 1)
  ctx.beginPath()
  // Fit without a selection can sample directly, without scanning every edge.
  const sample = maxEdges < edges.length
  const direct = sample && complete && !selected
  const ordinary: Edge[] = direct ? edges : []
  if (!direct) for (const edge of edges) {
    const { a, b } = edge
    if (!complete) {
      if (a.frame !== frame) project(a, camera, size, radius, frame)
      if (b.frame !== frame) project(b, camera, size, radius, frame)
      if (!crosses(a, b, width, height)) continue
    }
    if (a === selected || b === selected) {
      highlights.push(edge)
      a.neighbor = b.neighbor = true
    } else if (sample) {
      if (maxEdges) ordinary.push(edge)
    } else {
      edgePath(ctx, a, b, radius, detail ? 5 : 0)
      drawnEdges++
    }
  }
  const count = Math.min(maxEdges, ordinary.length)
  for (let i = 0; i < count; i++) {
    const { a, b } = ordinary[Math.floor((i + 0.5) * ordinary.length / count)]
    edgePath(ctx, a, b, radius, 0)
  }
  ctx.stroke()
  ctx.globalAlpha = 1
  if (highlights.length) {
    ctx.lineWidth = zoom < 0.1 ? 1.6 : 2.1
    ctx.strokeStyle = tokens?.accent ?? (light ? '#127699' : '#6bd8ff')
    ctx.beginPath()
    for (const { a, b } of highlights) edgePath(ctx, a, b, b === selected ? Math.max(8, radius + 4) : radius + 1, 7)
    ctx.stroke()
  }
  return drawnEdges + count + highlights.length
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, size: Size, camera: Camera,
  props: WorkspaceOverviewProps): WorkspaceOverviewMetrics {
  const { light = true, selectedId, layerColors, tokens, showEdges = true, showLabels = true, lod } = props
  const start = performance.now()
  const { width, height } = size
  const zoom = camera.zoom
  const palette = layerColors?.length ? layerColors : tokens?.layerColors?.length ? tokens.layerColors : light ? lightColors : darkColors
  const selected = selectedId === undefined ? undefined : scene.byId.get(selectedId)
  const base = clamp(Math.sqrt(width * height / scene.nodes.length) * 0.22, 0.95, 3.3)
  const radius = Math.min(9, Math.max(base, Math.sqrt(zoom) * 6.6))
  const outline = tokens?.background ?? (light ? '#fff' : '#0d1d2c')
  const accent = tokens?.accent ?? (light ? '#11466c' : '#9ae7ff')
  const threshold = lod?.detailZoom
  const detail = zoom >= (threshold !== undefined && Number.isFinite(threshold) ? Math.max(0, threshold) : 0.16)
  const maxEdges = detail ? Infinity : budget(lod?.maxEdges, Infinity)
  const maxLabels = showLabels ? budget(lod?.maxLabels, 320) : 0
  const bounds = {
    left: (-radius - camera.x) / zoom, right: (width + radius - camera.x) / zoom,
    top: (-radius - camera.y) / zoom, bottom: (height + radius - camera.y) / zoom,
  }
  const complete = bounds.left <= scene.left && bounds.right >= scene.right &&
    bounds.top <= scene.top && bounds.bottom >= scene.bottom
  const candidates = complete ? undefined : scene.index?.(bounds, showEdges)
  const nodes = candidates?.nodes ?? scene.nodes
  const edges = candidates?.edges ?? scene.edges
  const buckets: Dot[][] = nodes === scene.nodes ? scene.buckets : []
  const frame = ++scene.frame
  let visibleNodes = 0
  ctx.clearRect(0, 0, width, height)
  for (const n of nodes) {
    project(n, camera, size, radius, frame)
    if (!n.visible) continue
    visibleNodes++
    if (buckets !== scene.buckets) (buckets[n.layer] ??= []).push(n)
  }
  if (selected && selected.frame !== frame) project(selected, camera, size, radius, frame)
  const drawnEdges = showEdges ? drawEdges(ctx, {
    scene, camera, size, edges, selected, detail, complete, maxEdges, radius,
  }, props) : 0
  ctx.lineWidth = 1.5
  ctx.strokeStyle = outline
  for (const bucket of buckets) {
    if (!bucket) continue
    ctx.fillStyle = palette[bucket[0].layer % palette.length]
    ctx.beginPath()
    for (const n of bucket) if (n.visible) circle(ctx, n, radius + (n.neighbor ? 1.3 : 0))
    ctx.fill()
    if (radius > 3.6) ctx.stroke()
  }
  if (selected?.visible) {
    const r = Math.max(5.5, radius + 2)
    ctx.fillStyle = palette[selected.layer % palette.length]
    ctx.lineWidth = 2.4
    ctx.beginPath()
    circle(ctx, selected, r)
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = accent
    ctx.beginPath()
    circle(ctx, selected, r + 2.4)
    ctx.stroke()
  }
  const labelDetail = detail || (threshold === undefined && scene.nodes.length <= 24)
  const drawnLabels = drawLabels(ctx, nodes, size, selected, light, radius, labelDetail, maxLabels, tokens)
  return {
    layoutMs: scene.layoutMs, drawMs: performance.now() - start, visibleNodes, drawnEdges, drawnLabels, zoom,
    level: detail ? 'detail' : 'overview', nodeCandidates: nodes.length, edgeCandidates: showEdges ? edges.length : 0,
  }
}
