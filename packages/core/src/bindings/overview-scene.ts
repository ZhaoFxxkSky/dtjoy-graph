import { pickText } from '@dtjoy-graph/model'
import { layoutWorkspace } from '@dtjoy-graph/layout/workspace'
import type { WorkspacePosition } from '../workspace.js'
import type { WorkspaceTokens } from '../workspace-theme.js'
import type { WorkspaceOverviewProps } from '../overview-types.js'

type Dot = WorkspacePosition & {
  id: string, layer: number, text: string, sx: number, sy: number, visible: boolean, neighbor: boolean,
}
type Edge = { a: Dot, b: Dot }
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
    const dot: Dot = { id: n.id, x, y, layer, text: '', sx: 0, sy: 0, visible: false, neighbor: false }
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
  return { nodes, byId, edges, buckets, left, top, right, bottom, layoutMs: performance.now() - start }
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
  let distance = radius * radius, id: string | undefined
  for (const n of scene.nodes) {
    const dx = n.x * camera.zoom + camera.x - x, dy = n.y * camera.zoom + camera.y - y
    const d = dx * dx + dy * dy
    if (d <= distance) { id = n.id; distance = d }
  }
  return id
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

function drawLabels(ctx: CanvasRenderingContext2D, scene: Scene, size: Size, selected: Dot | undefined,
  light: boolean, radius: number, zoom: number, tokens?: WorkspaceTokens) {
  const detail = zoom >= 0.16 || scene.nodes.length <= 24
  if (!detail && !selected?.visible) return
  ctx.font = '500 12px "Segoe UI", "Microsoft YaHei", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const occupied = new Set<number>()
  const stride = Math.ceil(size.width / 10) + 2
  // Limit expensive text measurement even if thousands of nodes share a position.
  let count = 0, measured = 0
  function label(n: Dot) {
    if (!n.visible || count >= 320 || measured >= 1200) return
    measured++
    const active = n === selected
    const text = n.text.length > 24 ? Array.from(n.text.slice(0, 48)).slice(0, 21).join('') + '…' : n.text
    const w = Math.min(156, ctx.measureText(text).width + 14)
    const x = clamp(n.sx, w / 2 + 2, size.width - w / 2 - 2)
    const y = n.sy + radius + 27 > size.height ? n.sy - radius - 17 : n.sy + radius + 16
    const left = Math.floor((x - w / 2) / 10), right = Math.floor((x + w / 2) / 10)
    const top = Math.floor((y - 10) / 10), bottom = Math.floor((y + 10) / 10)
    for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
      if (occupied.has(row * stride + col)) return
    }
    for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) occupied.add(row * stride + col)
    ctx.fillStyle = active ? tokens?.active ?? (light ? '#183e60' : '#bfe9ff')
      : tokens?.card ?? (light ? '#fffffff0' : '#0f2032ed')
    ctx.beginPath()
    if (ctx.roundRect) ctx.roundRect(x - w / 2, y - 10, w, 20, 5)
    else ctx.rect(x - w / 2, y - 10, w, 20)
    ctx.fill()
    ctx.fillStyle = active && !tokens?.active ? (light ? '#fff' : '#122337')
      : tokens?.text ?? (light ? '#253e58' : '#d5e5f3')
    ctx.fillText(text, x, y, w - 10)
    count++
  }
  if (selected) label(selected)
  if (!detail) return
  if (selected) for (const n of scene.nodes) if (n.neighbor && n !== selected) label(n)
  for (const n of scene.nodes) {
    if (count >= 320) break
    if (n !== selected && !n.neighbor) label(n)
  }
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, size: Size, camera: Camera,
  { light = true, selectedId, layerColors, tokens, showEdges = true, showLabels = true }: WorkspaceOverviewProps) {
  const start = performance.now()
  const { width, height } = size
  const zoom = camera.zoom
  const palette = layerColors?.length ? layerColors : tokens?.layerColors?.length ? tokens.layerColors : light ? lightColors : darkColors
  const selected = selectedId === undefined ? undefined : scene.byId.get(selectedId)
  const base = clamp(Math.sqrt(width * height / scene.nodes.length) * 0.22, 0.95, 3.3)
  const radius = Math.min(9, Math.max(base, Math.sqrt(zoom) * 6.6))
  const outline = tokens?.background ?? (light ? '#fff' : '#0d1d2c')
  const accent = tokens?.accent ?? (light ? '#11466c' : '#9ae7ff')
  let visibleNodes = 0, drawnEdges = 0
  ctx.clearRect(0, 0, width, height)
  for (const n of scene.nodes) {
    n.sx = n.x * zoom + camera.x
    n.sy = n.y * zoom + camera.y
    n.visible = n.sx >= -radius && n.sx <= width + radius && n.sy >= -radius && n.sy <= height + radius
    n.neighbor = false
    if (n.visible) visibleNodes++
  }
  const highlights: Edge[] = []
  if (showEdges) {
    const detail = zoom >= 0.16
    ctx.lineWidth = detail ? 1.15 : 0.75
    ctx.strokeStyle = tokens?.edge ?? (light ? '#6784a1' : '#83a8cf')
    ctx.globalAlpha = (detail ? 0.55 : scene.edges.length > 3000 ? 0.28 : 0.36) * (selected ? 0.75 : 1)
    ctx.beginPath()
    for (const edge of scene.edges) {
      const { a, b } = edge
      if (!crosses(a, b, width, height)) continue
      drawnEdges++
      if (a === selected || b === selected) {
        highlights.push(edge)
        a.neighbor = b.neighbor = true
      } else {
        edgePath(ctx, a, b, radius, detail ? 5 : 0)
      }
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
  }
  ctx.lineWidth = 1.5
  ctx.strokeStyle = outline
  for (const bucket of scene.buckets) {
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
  if (showLabels) drawLabels(ctx, scene, size, selected, light, radius, zoom, tokens)
  return { layoutMs: scene.layoutMs, drawMs: performance.now() - start, visibleNodes, drawnEdges, zoom }
}
