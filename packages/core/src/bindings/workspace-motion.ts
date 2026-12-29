import type { WorkspacePosition } from '../workspace.js'
import type { StrataData } from '@dtjoy-graph/model'
import { departingBounds, workspaceEntrance } from './workspace-entrance.js'
import { cancelWorkspaceFocus } from './workspace-focus.js'

/** Durations in milliseconds. Zero skips that effect. */
export interface WorkspaceMotionOptions {
  /** Interpolate changed positions and route edges against each frame. Default 320. */
  layout?: number
  /** Fade in new cards and edges. Default 180. */
  enter?: number
  /** Fade out non-interactive outlines of deleted cards and edges. Default 160. */
  exit?: number
  /** Allow moving particles and animated dashed edges. Default true. */
  flow?: boolean
  /** Default 2D / 3D traversal duration unless transition.duration is set. */
  transition?: number
}

/** Omit to retain existing effects, pass true to enable layout and membership motion. */
export type WorkspaceMotion = boolean | WorkspaceMotionOptions
type Positions = Map<string, WorkspacePosition>
export interface WorkspaceMotionFrame {
  target: Positions
  points: Positions
  fit?: Positions
}

const duration = (value: number | undefined, fallback: number) =>
  value === undefined ? fallback : Number.isFinite(value) && value > 0 ? value : 0

export function workspaceTransition(motion: WorkspaceMotion | undefined, transition?: { duration?: number }) {
  if (motion === false) return { duration: 0 }
  if (typeof motion !== 'object' || motion.transition === undefined || transition?.duration !== undefined) return transition
  return { duration: duration(motion.transition, 600) }
}

export function workspaceFlow(motion?: WorkspaceMotion) {
  return motion !== false && (typeof motion !== 'object' || motion.flow !== false)
}

// Subscribe only after mount. Keep SSR and the initial hydrated tree static.
export function watchWorkspaceMotion(svg: SVGSVGElement, disabled: boolean, notify: (allowed: boolean) => void) {
  const win = svg.ownerDocument?.defaultView ?? (typeof window === 'undefined' ? undefined : window)
  const query = win?.matchMedia?.('(prefers-reduced-motion: reduce)')
  const sync = () => {
    const allowed = !disabled && !!query && !query.matches
    if (!allowed) {
      cancelWorkspaceFocus(svg)
      for (const animation of svg.getAnimations?.({ subtree: true }) ?? []) {
        if (animation.id === 'ec-expand') animation.cancel()
      }
    }
    notify(allowed)
  }
  sync()
  query?.addEventListener?.('change', sync)
  return () => query?.removeEventListener?.('change', sync)
}

function changed(from: Positions, to: Positions) {
  for (const [id, end] of to) {
    const start = from.get(id)
    if (start && (start.x !== end.x || start.y !== end.y)) return true
  }
  return false
}

function interpolate(from: Positions, to: Positions, t: number) {
  const points: Positions = new Map()
  for (const [id, end] of to) {
    const start = from.get(id)
    points.set(id, start ? { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t } : end)
  }
  return points
}

// Only retain geometry for exits. Never reattach removed controls, user SVG,
// accessible names, marker IDs or event handlers to the live canvas.
function outline(layer: SVGGElement, element: SVGGElement, point?: WorkspacePosition) {
  const shape = element.querySelector<SVGElement>(point ? ':scope > .ec-card' : ':scope > .ec-link')
  if (!shape) return
  const copy = layer.ownerDocument.createElementNS('http://www.w3.org/2000/svg', point ? 'rect' : 'path')
  for (const name of point ? ['x','y','width','height','rx'] : ['d','stroke-width','stroke-dasharray']) {
    const value = shape.getAttribute(name)
    if (value !== null) copy.setAttribute(name, value)
  }
  if (point) copy.setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ')')
  copy.setAttribute('fill', point ? 'var(--ec-card)' : 'none')
  copy.setAttribute('stroke', 'var(--ec-line)')
  layer.append(copy)
  return copy
}

/** One timeline per mounted SVG. A newer target starts at the last displayed frame. */
export function attachWorkspaceMotion(svg: SVGSVGElement, paint: (frame?: WorkspaceMotionFrame) => void) {
  const win = svg.ownerDocument.defaultView!
  const layer = svg.querySelector<SVGGElement>('.ec-exits')!
  let target: Positions | undefined, current: Positions | undefined, fit: Positions | undefined
  let previous = new Map<string, SVGGElement>()
  let frame: number | undefined
  let group: string | undefined
  let lastDuration = 0
  const effects = new Map<string, () => void>()

  function fade(key: string, element: SVGElement, ms: number, exit: boolean) {
    const remove = () => { if (exit) element.remove() }
    const animation = element.animate?.([{ opacity: exit ? 1 : 0 }, { opacity: exit ? 0 : 1 }],
      { duration: ms, easing: 'ease-out' })
    if (!animation) return remove()
    const done = () => {
      animation.onfinish = animation.oncancel = null
      effects.delete(key)
      remove()
    }
    animation.onfinish = animation.oncancel = done
    effects.set(key, () => { done(); animation.cancel() })
  }

  function membership(enter: number, exit: number) {
    const next = new Map<string, SVGGElement>()
    for (const el of svg.querySelectorAll<SVGGElement>('.ec-node[data-node-id],.ec-edge[data-edge-id]')) {
      const key = el.dataset.nodeId !== undefined ? 'n' + el.dataset.nodeId : 'e' + el.dataset.edgeId
      next.set(key, el)
      if (!previous.has(key)) {
        effects.get(key)?.()
        if (enter) fade(key, el, enter, false)
      }
    }
    for (const [key, el] of previous) {
      if (next.has(key)) continue
      effects.get(key)?.()
      if (!exit) continue
      const ghost = outline(layer, el, key[0] === 'n' ? current?.get(key.slice(1)) : undefined)
      if (ghost) fade(key, ghost, exit, true)
    }
    previous = next
  }

  function stop(render = true) {
    if (frame === undefined) return
    win.cancelAnimationFrame(frame)
    frame = undefined
    current = target
    fit = undefined
    svg.removeAttribute('data-moving')
    if (render) paint()
  }

  function finish() {
    stop()
    for (const cancel of effects.values()) cancel()
  }

  function update(to: Positions, options: WorkspaceMotionOptions, context: string, editing: boolean, incremental?: StrataData) {
    const skip = !target || editing || group !== context
    group = context
    if (skip) finish()
    const enter = skip ? 0 : duration(options.enter, 180)
    const exit = skip ? 0 : duration(options.exit, 160)
    membership(enter, exit)
    const ms = skip ? 0 : duration(options.layout, 320)
    if (target === to && ms === lastDuration) return
    // Hosts often recreate the map when a metric changes. Rebind the frame
    // without resetting elapsed time if the actual destinations are unchanged.
    if (target && !skip && ms === lastDuration && target.size === to.size &&
        !changed(target, to) && [...to.keys()].every(id => target!.has(id))) {
      target = to
      if (frame !== undefined && current) paint({ target, points: current, fit })
      return
    }
    lastDuration = ms
    const from = ms && incremental && current && enter
      ? workspaceEntrance(current, to, incremental) : current
    const bounds = ms && incremental && current && exit ? departingBounds(fit ?? current, to) : undefined
    stop(false)
    target = to
    if (!ms || !from || (!bounds && !changed(from, to))) {
      current = to
      paint()
      return
    }
    const start = win.performance.now()
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / ms))
      if (t === 1 || !svg.isConnected) return stop()
      const eased = t * t * (3 - 2 * t)
      current = interpolate(from, to, eased)
      fit = bounds?.(current, eased)
      frame = win.requestAnimationFrame(tick)
      paint({ target: target!, points: current, fit })
    }
    svg.setAttribute('data-moving', '')
    tick(start)
  }

  const events = ['pointerdown', 'wheel', 'keydown']
  for (const event of events) svg.addEventListener(event, finish, { capture:true, passive:true })
  return {
    update,
    dispose() {
      for (const event of events) svg.removeEventListener(event, finish, true)
      stop(false)
      finish()
    },
  }
}
