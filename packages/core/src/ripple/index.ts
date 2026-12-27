import type { Model } from '../model.js'
import type { StrataPlugin } from '../plugin.js'
import type { EdgeLook, Looks, NodeLook } from '../types.js'

export interface RippleOptions {
  /** Follow visible edges from the root. Default 'both'. */
  direction?: 'incoming' | 'outgoing' | 'both'
  /** Maximum number of edges from the root. Default 3. Zero pulses the root alone. */
  maxHops?: number
  /** Duration of the entire wave in seconds. Default 2.5. */
  duration?: number
}

export interface RippleApi {
  /** Start a wave, replacing any previous wave. Returns false for invalid options, an absent or
   * hidden root, reduced motion, or an unavailable graph. A folded root uses its visible ancestor. */
  play(root: string, options?: RippleOptions): boolean
  stop(): void
  readonly playing: boolean
}

interface Wave {
  nodes: { index: number; halo: NonNullable<NodeLook['halo']> }[]
  rays: { index: number; line: EdgeLook }[]
}

interface Run {
  waves: Wave[]
  lines: Set<EdgeLook>
  start: number
  duration: number
}

function point(index: number) {
  return { index, halo: { color: '', alpha: 0, size: 0 } }
}

// 每个节点只响应一次。多条最短路径同时到达时保留所有来向，同一对节点只画一道光。
function plan(model: Model, hidden: ReadonlySet<number>, root: number, direction: RippleOptions['direction'], limit: number) {
  const { nodes, edges } = model.base
  const distance = new Int32Array(nodes.length).fill(-1)
  const previous = new Int32Array(nodes.length).fill(-1)
  const waves: Wave[] = [{ nodes: [point(root)], rays: [] }]
  const lines = new Set<EdgeLook>()
  const origin = { x: 0, z: 0, layer: 0, lift: 0 }
  distance[root] = 0
  for (let depth = 0; depth < limit; depth++) {
    const wave = waves[depth]
    const next: Wave = { nodes: [], rays: [] }
    for (const { index: from } of wave.nodes) {
      for (const index of model.incident[from]) {
        const edge = edges[index]
        const reverse = edge.t === from
        if (reverse ? direction === 'outgoing' : direction === 'incoming') continue
        const to = reverse ? edge.s : edge.t
        if (hidden.has(nodes[to].layer) || previous[to] === from) continue
        if (distance[to] === -1) {
          distance[to] = depth + 1
          next.nodes.push(point(to))
        }
        if (distance[to] !== depth + 1) continue
        previous[to] = from
        const line: EdgeLook = {
          visible: true, a: origin, b: origin, arc: 0, colorA: '', colorB: '', alpha: 0,
          width: 1, intensity: 1, dash: false, progress: 0, fromTarget: reverse, flow: 0, phase: 0,
        }
        lines.add(line)
        wave.rays.push({ index, line })
      }
    }
    if (!next.nodes.length) break
    waves.push(next)
  }
  return { waves, lines }
}

function smooth(x: number) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)
}

// 先亮起，再轻微回弹。缩放和亮度都叠加在本帧的基础样式上，不接管选中、文字或外环。
function excite(looks: Looks, wave: Wave, age: number, light: boolean) {
  const density = Math.min(1, Math.sqrt(24 / wave.nodes.length))
  const envelope = smooth(age / 0.13) * (1 - smooth((age - 0.14) / 1.16)) * density
  const spring = 0.38 * envelope * Math.exp(-2.7 * age) * Math.cos((age - 0.13) * 8.5)
  for (let i = 0; i < wave.nodes.length; i++) {
    const { index, halo } = wave.nodes[i]
    const node = looks.nodes[index]
    if (!node.visible) continue
    node.scale *= 1 + spring
    node.alpha += (1 - node.alpha) * envelope
    node.intensity += Math.max(0, (light ? 1 : 1.32) - node.intensity) * envelope
    halo.color = node.halo?.color ?? node.color
    halo.alpha = Math.max(node.halo?.alpha ?? 0, (light ? 0.26 : 0.44) * envelope)
    halo.size = (node.halo?.size ?? 2.8) + 1.35 * envelope
    node.halo = halo
    if (!node.pulse && wave.nodes.length <= 24 && age < 1) node.pulse = age
  }
}

function trace(looks: Looks, wave: Wave, age: number, accent: string, light: boolean) {
  const t = Math.min(1, (age - 0.08) / 0.92)
  const progress = t + 0.28 * t * (1 - t) * (2 * t - 1)
  const strength = smooth(t / 0.15) * (1 - smooth((age - 1) / 0.8))
  const alpha = strength * (light ? 0.58 : 0.78) * Math.min(1, Math.sqrt(32 / wave.rays.length))
  for (let i = 0; i < wave.rays.length; i++) {
    const { index, line } = wave.rays[i]
    const edge = looks.edges[index]
    if (!edge.visible) continue
    // 与底线共用端点，布局过渡时仍贴合原弧。progress 的笔尖支持两种方向。
    line.visible = true
    line.a = edge.a
    line.b = edge.b
    line.arc = edge.arc
    line.colorA = line.fromTarget ? accent : edge.colorA
    line.colorB = line.fromTarget ? edge.colorB : accent
    line.progress = progress
    line.alpha = alpha
    line.width = edge.width + 1.1 * strength
    line.intensity = light ? 1.1 : 1.38
    looks.extra.marks.push(line)
  }
}

/** Animate a breadth-first wave over the currently drawn graph without moving the camera. */
export function ripplePlugin(): StrataPlugin<RippleApi> {
  return {
    name: 'ripple',
    install(ctx) {
      let run: Run | null = null
      let previous: Looks | null = null
      const ripple = { layer: 0, x: 0, z: 0, p: 0, color: '' }
      // Looks 在帧间复用。只收走自己写入的线和波纹，别的插件可能也在画标记。
      const clear = () => {
        if (!previous || !run) return
        const marks = previous.extra.marks
        let count = 0
        for (let i = 0; i < marks.length; i++) {
          if (!run.lines.has(marks[i])) marks[count++] = marks[i]
        }
        marks.length = count
        const index = previous.ripples.indexOf(ripple)
        if (index >= 0) previous.ripples.splice(index, 1)
        previous = null
      }
      const stop = () => {
        clear()
        run = null
      }
      ctx.onDispose(stop)
      ctx.onChange(stop)
      ctx.on('motion', enabled => { if (!enabled) stop() })
      ctx.overlay({
        paint(looks, frame) {
          if (!run) return
          const t = (frame.time - run.start) / run.duration
          if (ctx.reducedMotion || t >= 1) return stop()
          clear()
          previous = looks
          const { waves } = run
          const { accent, scheme } = ctx.theme
          // 每一跳一个节拍，最后留 1.3 拍让末端自然回落。
          const beat = t * (waves.length + 0.3)
          if (beat < 1.3) {
            const origin = looks.nodes[waves[0].nodes[0].index]
            ripple.x = origin.x
            ripple.z = origin.z
            ripple.layer = origin.layer
            ripple.color = accent
            ripple.p = beat / 1.3
            looks.ripples.push(ripple)
          }
          // 已退场和还没到达的波次无需逐帧扫描。
          for (let i = Math.max(0, Math.floor(beat) - 1); i < waves.length && i <= beat; i++) {
            const age = beat - i
            if (age < 1.3) excite(looks, waves[i], age, scheme === 'light')
            if (age > 0.08 && age < 1.8 && waves[i].rays.length) trace(looks, waves[i], age, accent, scheme === 'light')
          }
        },
      })
      return {
        play(root, { direction = 'both', maxHops = 3, duration = 2.5 } = {}) {
          if (ctx.disposed || ctx.reducedMotion || ctx.mode || !ctx.model) return false
          if (direction !== 'incoming' && direction !== 'outgoing' && direction !== 'both') return false
          if (!Number.isSafeInteger(maxHops) || maxHops < 0 || !Number.isFinite(duration) || duration <= 0) return false
          const index = ctx.indexOf(root)
          const hidden = ctx.hidden
          if (index < 0 || hidden.has(ctx.model.base.nodes[index].layer)) return false
          stop()
          run = { ...plan(ctx.model, hidden, index, direction, maxHops), start: ctx.time, duration }
          return true
        },
        stop,
        get playing() { return run !== null },
      }
    },
  }
}
