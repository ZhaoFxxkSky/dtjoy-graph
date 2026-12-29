import { attachGraphGestures, type GesturePoint } from '@dtjoy-graph/interaction/gestures'
import type { WorkspaceOverviewProps } from '../overview-types.js'
import { clamp, drawScene, fitScene, focusZoom, makeScene, nearest, sameGeometry, updateNames, type Camera } from './overview-scene.js'

const colors = ['accent','edge','text','active','card','muted','background','border','grid'] as const
const detailOptions = ['detailZoom', 'maxEdges', 'maxLabels'] as const
function sameColors(a: WorkspaceOverviewProps, b: WorkspaceOverviewProps) {
  const x = a.tokens, y = b.tokens
  const one = a.layerColors?.length ? a.layerColors : x?.layerColors
  const two = b.layerColors?.length ? b.layerColors : y?.layerColors
  return colors.every(key => x?.[key] === y?.[key]) &&
    one?.length === two?.length && !one?.some((color, i) => color !== two?.[i])
}

// One instance per canvas. The camera stays outside React while a pointer is moving.
export function attachOverview(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, output: HTMLOutputElement) {
  let props: WorkspaceOverviewProps
  let scene: ReturnType<typeof makeScene> | undefined
  let camera: Camera = { x: 0, y: 0, zoom: 1 }
  const size = { width: 0, height: 0 }
  let frame: number | undefined, ratio = 1, fitZoom = 1
  let fitPending = true, focusPending = false, fitted = true

  function request() {
    if (frame === undefined) frame = window.requestAnimationFrame(paint)
  }
  function paint() {
    frame = undefined
    if (!props || !size.width || !size.height) return
    if (!scene) {
      scene = makeScene(props)
      updateNames(scene, props)
    }
    const fit = fitScene(scene, size)
    fitZoom = fit.zoom
    if (fitPending) { camera = fit; fitted = true }
    const target = focusPending && props.focusId !== undefined && scene.byId.get(props.focusId)
    if (target) {
      const zoom = Math.max(focusZoom(scene, size, target), camera.zoom)
      camera = { zoom, x: size.width / 2 - target.x * zoom, y: size.height / 2 - target.y * zoom }
      fitted = false
    }
    focusPending = fitPending = false
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    const metrics = drawScene(ctx, scene, size, camera, props)
    const percent = camera.zoom * 100
    const value = (percent < 10 ? Number(percent.toPrecision(2)) : Math.round(percent)) + '%'
    if (output.textContent !== value) output.textContent = value
    props.onMetrics?.(metrics)
  }
  function update(next: WorkspaceOverviewProps) {
    const previous = props
    props = { ...next, tokens: next.tokens && { ...next.tokens, layerColors: next.tokens.layerColors?.slice() },
      layerColors: next.layerColors?.slice(), lod: next.lod && { ...next.lod } }
    if (!previous || !sameGeometry(previous, next)) {
      scene = undefined
      fitPending = focusPending = true
      gestures.cancel()
      request()
      return
    }
    if (next.focusId !== previous.focusId || next.focusKey !== previous.focusKey) {
      focusPending = true
      request()
    }
    if (scene && (next.locale !== previous.locale || next.data.nodes !== previous.data.nodes) && updateNames(scene, next)) request()
    if (previous.light !== next.light || previous.selectedId !== next.selectedId || previous.showEdges !== next.showEdges ||
      previous.showLabels !== next.showLabels || !sameColors(previous, next) ||
      detailOptions.some(key => !Object.is(previous.lod?.[key], next.lod?.[key]))) request()
  }
  function resize() {
    const { width, height } = canvas.getBoundingClientRect()
    const scale = Math.min(window.devicePixelRatio || 1, 2, 8192 / Math.max(width, height))
    if (size.width === width && size.height === height && scale === ratio) return
    if (fitted) fitPending = true
    else {
      camera.x += (width - size.width) / 2
      camera.y += (height - size.height) / 2
    }
    size.width = width
    size.height = height
    ratio = scale
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    request()
  }
  function fit() {
    fitPending = true
    focusPending = false
    request()
  }
  function zoom(by: number, anchor = { x: size.width / 2, y: size.height / 2 }, target = anchor) {
    const next = clamp(camera.zoom * by, fitZoom * 0.25, 8)
    const scale = next / camera.zoom
    camera.x = target.x + (camera.x - anchor.x) * scale
    camera.y = target.y + (camera.y - anchor.y) * scale
    camera.zoom = next
    fitted = false
    request()
  }
  function key(e: KeyboardEvent) {
    if (e.altKey || e.metaKey || e.ctrlKey) return
    const direction = arrowStep(e.key)
    if (direction) zoom(1, { x: 0, y: 0 }, { x: -60 * direction.x, y: -60 * direction.y })
    else if (e.key === 'Home' || e.key === '0') fit()
    else if (e.key === '+' || e.key === '=') zoom(1.5)
    else if (e.key === '-') zoom(1 / 1.5)
    else if (e.key === 'Enter' && scene) {
      const id = nearest(scene, camera, size.width / 2, size.height / 2, Infinity)
      if (id !== undefined) props.onSelect?.(id)
    } else return
    e.preventDefault()
  }
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : undefined
  observer?.observe(canvas)
  window.addEventListener('resize', resize)
  canvas.addEventListener('keydown', key)
  const gestures = attachGraphGestures(canvas, {
    onTransform: zoom,
    onActiveChange(active) {
      if (active) canvas.dataset.moving = 'true'
      else delete canvas.dataset.moving
    },
    onTap(p, event) {
      if (!scene) return
      const id = nearest(scene, camera, p.x, p.y, event.pointerType === 'touch' ? 20 : 10)
      if (id !== undefined) props.onSelect?.(id)
    },
  })
  resize()
  return {
    update, fit, zoom,
    dispose() {
      observer?.disconnect()
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('keydown', key)
      gestures.dispose()
      if (frame !== undefined) window.cancelAnimationFrame(frame)
    },
  }
}

/** Unit displacement in screen coordinates, shared by the overview and SVG canvas. */
export function arrowStep(key: string): GesturePoint | undefined {
  const x = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0
  const y = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0
  if (x || y) return { x, y }
}
