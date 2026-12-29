export interface WorkspaceFocusOptions {
  /** Milliseconds. Omit or use zero for immediate positioning. */
  duration?: number
}

const flights = new WeakMap<SVGSVGElement, () => void>()

export function cancelWorkspaceFocus(svg: SVGSVGElement | null) {
  if (svg) flights.get(svg)?.()
}

// Use a single interruptible animation on each canvas. The adapters interpolate
// their own viewBox or camera, so hit testing stays in sync while moving.
export function animateWorkspaceFocus(svg: SVGSVGElement | null, options: WorkspaceFocusOptions | undefined,
  paint: (t:number) => void) {
  const duration = options?.duration ?? 0
  if (!Number.isFinite(duration) || duration < 0) throw new RangeError('Invalid focus duration')
  cancelWorkspaceFocus(svg)
  const win = svg?.ownerDocument?.defaultView
  if (!duration || !svg || svg.dataset?.motion === 'off' || !win?.requestAnimationFrame || win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    paint(1)
    return
  }
  let frame = 0
  const host = svg.parentElement
  const events = ['pointerdown','wheel','keydown']
  const stop = () => {
    win.cancelAnimationFrame(frame)
    for (const event of events) host?.removeEventListener(event, stop, true)
    flights.delete(svg)
  }
  for (const event of events) host?.addEventListener(event, stop, { capture:true, passive:true })
  flights.set(svg,stop)
  const start = win.performance.now()
  const tick = (now: number) => {
    if (!svg.isConnected) return stop()
    const t = Math.max(0, Math.min(1, (now - start) / duration))
    paint(t*t*(3-2*t))
    if (t === 1) stop()
    else frame = win.requestAnimationFrame(tick)
  }
  frame = win.requestAnimationFrame(tick)
}
