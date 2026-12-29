/** Local CSS pixels measured from the target element's bounding rectangle. */
export interface GesturePoint {
  readonly x: number
  readonly y: number
}

export interface GraphGestureOptions {
  /** Scale around anchor, then move anchor to target. The scale is 1 for a pan. */
  onTransform(scale: number, anchor: GesturePoint, target: GesturePoint): void
  /** A single stationary pointer was released. */
  onTap?(point: GesturePoint, event: PointerEvent): void
  /** Fires when the first pointer starts or the last pointer ends. */
  onActiveChange?(active: boolean): void
  /** Set to false to leave the wheel to the page. Defaults to true. */
  wheel?: boolean
}

const span = (a: GesturePoint, b: GesturePoint) => Math.hypot(a.x - b.x, a.y - b.y)
const center = (a: GesturePoint, b: GesturePoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/**
 * Attach pointer pan, pinch, tap and wheel gestures to a drawing surface.
 * Apply touch-action: none in CSS for touch interaction. Call cancel on a
 * scene replacement and dispose when unmounting. Keyboard handling stays with the host.
 */
export function attachGraphGestures(element: HTMLElement | SVGElement, options: GraphGestureOptions) {
  const fingers = new Map<number, GesturePoint>()
  let click: GesturePoint | undefined
  function point(e: MouseEvent) {
    const rect = element.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  function down(e: PointerEvent) {
    if (e.button !== 0 || fingers.size >= 2 || fingers.has(e.pointerId)) return
    const p = point(e)
    element.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, p)
    click = fingers.size === 1 ? p : undefined
    if (click) options.onActiveChange?.(true)
  }
  function move(e: PointerEvent) {
    const previous = fingers.get(e.pointerId)
    if (!previous) return
    const next = point(e)
    if (click && span(click, next) < 4) return
    click = undefined
    fingers.set(e.pointerId, next)
    if (fingers.size === 1) options.onTransform(1, previous, next)
    else {
      const [a, b] = fingers.values()
      const other = a === next ? b : a
      const scale = Math.max(2, span(next, other)) / Math.max(2, span(previous, other))
      options.onTransform(scale, center(previous, other), center(next, other))
    }
  }
  function up(e: PointerEvent) {
    if (!fingers.delete(e.pointerId)) return
    const tap = click
    click = undefined
    if (!fingers.size) options.onActiveChange?.(false)
    if (tap && e.type === 'pointerup' && span(tap, point(e)) < 5) options.onTap?.(tap, e)
  }
  function wheel(e: WheelEvent) {
    e.preventDefault()
    const unit = e.deltaMode === 0 ? 1 : e.deltaMode === 1 ? 16 : element.getBoundingClientRect().height
    const scale = Math.exp(Math.max(-0.7, Math.min(0.7, -0.0025 * e.deltaY * unit)))
    const anchor = point(e)
    options.onTransform(scale, anchor, anchor)
  }
  function cancel() {
    if (!fingers.size) return
    const ids = [...fingers.keys()]
    fingers.clear()
    click = undefined
    for (const id of ids) if (element.hasPointerCapture(id)) element.releasePointerCapture(id)
    options.onActiveChange?.(false)
  }

  const cleanup: (() => void)[] = []
  function listen<K extends keyof GlobalEventHandlersEventMap>(type: K, handler: (e: GlobalEventHandlersEventMap[K]) => void) {
    element.addEventListener(type, handler as EventListener, { passive: false })
    cleanup.push(() => element.removeEventListener(type, handler as EventListener))
  }
  if (options.wheel !== false) listen('wheel', wheel)
  listen('pointerdown', down)
  listen('pointermove', move)
  listen('pointerup', up)
  listen('pointercancel', up)
  listen('lostpointercapture', up)
  return {
    cancel,
    dispose() {
      for (const remove of cleanup) remove()
      cancel()
    },
  }
}
