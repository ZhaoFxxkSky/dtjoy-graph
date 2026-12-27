// 在 styler 写完目标外观后插值，不改模型的布局。换版只处理变化的节点和边。
import type { Model } from '../model.js'
import type { EdgeLook, Looks, NodeLook, PinPosition } from '../types.js'
import type { Core } from './core.js'
import { painted, revealOf, type Change } from './transition.js'

export { transitionMorph } from './transition.js'

export interface Morph {
  start: number
  duration: number
  from: Map<string, PinPosition>
  /** 入场按离盘心的距离错峰，外环晚一点到。 */
  stagger: { maxRho: number } | null
  offsetFrom?: Map<number, PinPosition>
  offsetTo?: Map<number, PinPosition>
  change?: Change
  /** 首次入场时两端各自的进度，供连线和快速换版复用。 */
  entry?: Float64Array
  /** 插件线段没有节点 id，第一次需要时按目标位置反查。 */
  overlayAt?: Map<string, number>
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const smooth = (x: number) => x * x * (3 - 2 * x)
const local = (t: number, delay: number) => Math.max(0, (t - delay) / (1 - delay))
const origin = { x: 0, z: 0 }

function move(n: NodeLook, from: PinPosition, k: number) {
  n.x = from.x + (n.x - from.x) * k
  n.z = from.z + (n.z - from.z) * k
}

// 透明度和大小乘在当帧样式上，隐藏或弱化的层不会被动画点亮。
function appear(n: NodeLook, k: number) {
  n.alpha *= k * (2 - k)
  n.scale *= 0.48 + 0.52 * k
  if (n.halo) n.halo.alpha += 0.32 * k * (1 - k) * (1 - n.halo.alpha)
}

function animateNodes(model: Model, m: Morph, looks: Looks, t: number) {
  if (m.change) {
    for (const [i, step] of m.change.nodes) {
      const n = looks.nodes[i]
      if (!n) continue
      const k = smooth(local(t, step.delay))
      move(n, step.origin, k)
      if (step.initial < 1) {
        step.reveal = step.initial + (1 - step.initial) * k
        if (!n.halo) {
          n.halo = step.halo ??= { color: n.color, size: 2.5, alpha: 0 }
          n.halo.alpha = 0
        }
        appear(n, step.reveal)
      }
    }
    return
  }
  const nodes = model.base.nodes
  const entry = m.stagger && (m.entry ??= new Float64Array(nodes.length))
  const e = ease(t)
  for (let i = 0; i < nodes.length; i++) {
    const n = looks.nodes[i]
    if (!n) continue
    const from = m.from.get(nodes[i].id)
    if (m.stagger && entry) {
      const delay = Math.min(1, Math.hypot(n.x, n.z) / (m.stagger.maxRho || 1)) * 0.45
      const k = entry[i] = smooth(local(t, delay))
      move(n, from ?? origin, k)
      appear(n, k)
    } else if (from) move(n, from, e)
  }
}

function line(out: EdgeLook, looks: Looks, s: number, t: number, reveal: number, reverse: boolean) {
  const a = looks.nodes[s], b = looks.nodes[t]
  if (!out || !a || !b) return
  out.a.x = a.x
  out.a.z = a.z
  out.b.x = b.x
  out.b.z = b.z
  if (reveal < 1) {
    out.alpha *= reveal * (2 - reveal)
    out.progress *= reveal
    out.fromTarget = reverse
  }
}

function animateEdges(c: Core, model: Model, m: Morph, looks: Looks, t: number) {
  const edges = model.base.edges
  if (m.change) {
    const k = smooth(t)
    for (const { index, initial, reverse } of m.change.edges) {
      const e = edges[index]
      if (!e) continue
      const u = initial === 1 || t === 1 ? 1 : Math.min(initial + (1 - initial) * k, revealOf(m, e.s), revealOf(m, e.t))
      line(looks.edges[index], looks, e.s, e.t, u, reverse)
    }
  } else {
    for (let i = 0; i < edges.length; i++) {
      const { s, t: target } = edges[i]
      const a = t === 1 ? 1 : m.entry?.[s] ?? 1
      const b = t === 1 ? 1 : m.entry?.[target] ?? 1
      line(looks.edges[i], looks, s, target, Math.min(a, b), a < b)
    }
  }
  const bridges = c.state.bridges ?? []
  for (let i = 0; i < bridges.length; i++) {
    const { s, t: target } = bridges[i]
    const a = t === 1 ? 1 : revealOf(m, s)
    const b = t === 1 ? 1 : revealOf(m, target)
    line(looks.extra.bridges[i], looks, s, target, Math.min(a, b), a < b)
  }
}

type Point = PinPosition & { layer: number }
const pointKey = (p: Point) => `${p.layer},${p.x},${p.z}`

// 路径和临时标记的端点是插件在插值前复制的盘面坐标。只有能匹配到的端点才跟随节点。
function overlays(model: Model, m: Morph, looks: Looks) {
  const { path, marks } = looks.extra
  if (!path?.length && !marks?.length && !looks.ripples?.length) return
  if (!m.overlayAt) {
    const map = m.overlayAt = new Map<string, number>()
    const indexes = m.change ? m.change.nodes.keys() : model.base.nodes.keys()
    for (const i of indexes) {
      const p = model.layout.nodes.get(model.base.nodes[i].id)
      if (p) map.set(pointKey(p), i)
    }
  }
  const follow = (p: Point) => {
    const i = m.overlayAt!.get(pointKey(p))
    if (i === undefined || !looks.nodes[i]) return 1
    p.x = looks.nodes[i].x
    p.z = looks.nodes[i].z
    return revealOf(m, i)
  }
  for (const list of [path, marks]) {
    for (const e of list ?? []) e.alpha *= Math.min(follow(e.a), follow(e.b))
  }
  for (const ripple of looks.ripples ?? []) follow(ripple)
}

/** Completes the current layer offsets and lets the next frame use the exact model positions. */
export function finishMorph(c: Core): void {
  const m = c.morph
  if (!m) return
  if (c.looks) painted.delete(c.looks)
  if (m.offsetFrom || m.offsetTo) {
    const frames = c.model?.renderer.frames
    if (frames) for (let i = 0; i < frames.length; i++) {
      const to = m.offsetTo?.get(i)
      if (to) frames[i].offset = { ...to }
      else delete frames[i].offset
    }
  }
  c.morph = null
}

export function applyMorph(c: Core, looks: Looks) {
  const m = c.morph
  if (!m) return
  if (c.active || !c.model) {
    finishMorph(c)
    return
  }
  const t = m.duration > 0 && c.time < m.start + m.duration ? Math.min(1, Math.max(0, (c.time - m.start) / m.duration)) : 1
  // 最后一帧保留 styler 写下的精确目标，避免算术插值的尾差。
  if (t < 1) {
    animateNodes(c.model, m, looks, t)
    overlays(c.model, m, looks)
    painted.set(looks, m)
  }
  animateEdges(c, c.model, m, looks, t)
  if (t >= 1) {
    painted.delete(looks)
    finishMorph(c)
  } else if (m.offsetFrom || m.offsetTo) {
    const k = ease(t)
    const frames = c.model.renderer.frames
    if (frames) for (let i = 0; i < frames.length; i++) {
      const from = m.offsetFrom?.get(i) ?? origin
      const to = m.offsetTo?.get(i) ?? origin
      frames[i].offset = { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k }
    }
  }
}
