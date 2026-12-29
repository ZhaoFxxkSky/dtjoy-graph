import { computed, h, shallowRef, watchPostEffect, type Ref } from 'vue'
import {
  arrowStep, animateWorkspaceFocus, type WorkspaceFocusOptions, type RelationSpec, type WorkspacePosition as Point,
  readWorkspaceCamera, type WorkspaceCamera,
} from '@dtjoy-graph/core/workspace'

type View = Point & { w: number; h: number }
type Points = ReadonlyMap<string, Point>
type Input = {
  svg: Ref<SVGSVGElement | null>
  enabled: () => boolean
  positions: Readonly<Ref<Points>>
  initial: Readonly<Ref<View>>
  width: number
  height: number
  cancel: () => void
}

const center = (v: View) => ({ x: v.x + v.w / 2, y: v.y + v.h / 2 })
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

// xMidYMid meet reveals additional world space along one axis. The viewBox
// alone would under-report the visible area in a wide or tall container.
function visible(v: View, aspect: number): View {
  if (!aspect) return v
  const w = Math.max(v.w, v.h * aspect), h = Math.max(v.h, v.w / aspect)
  return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h }
}

function aspectOf(el: SVGSVGElement | null) {
  const size = el?.getBoundingClientRect?.()
  return size && size.width > 0 && size.height > 0 ? size.width / size.height : 0
}

export function useWorkspaceNavigation({ svg, enabled, positions, initial, width, height, cancel }: Input) {
  const camera = shallowRef<View>()
  const view = computed(() => camera.value ?? initial.value)
  const aspect = shallowRef(0)
  let drag: { id: number; client: Point; start: Point; origin: Point; target: Point; moved: boolean } | undefined

  watchPostEffect(cleanup => {
    const el = svg.value
    if (!enabled() || !el || typeof window === 'undefined') return
    const measure = () => { aspect.value = aspectOf(el) }
    measure()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined
    if (observer) observer.observe(el)
    else window.addEventListener('resize', measure)
    cleanup(() => {
      drag = undefined
      if (observer) observer.disconnect()
      else window.removeEventListener('resize', measure)
    })
  })

  function stop() {
    drag = undefined
    cancel()
  }
  function fit() {
    stop()
    camera.value = undefined
  }
  function locate(p: Point, w = view.value.w, h = view.value.h) {
    if (Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(w) && Number.isFinite(h)) {
      camera.value = { x: p.x - w / 2, y: p.y - h / 2, w, h }
    }
  }
  function scale(v: View) {
    const rect = svg.value?.getBoundingClientRect()
    return rect ? Math.min(rect.width / v.w, rect.height / v.h) : 0
  }
  function getCamera(): WorkspaceCamera | null {
    const v = camera.value
    const zoom = v && scale(v)
    return v && zoom ? { ...center(v), zoom } : null
  }
  function setCamera(value: WorkspaceCamera | null) {
    const p = readWorkspaceCamera(value)
    if (!p) return fit()
    const base = initial.value, ratio = scale(base) / p.zoom
    if (!ratio) return
    stop()
    locate(p, base.w * ratio, base.h * ratio)
  }
  function zoom(factor: number) {
    if (!Number.isFinite(factor) || factor <= 0 || !positions.value.size) return
    stop()
    const v = view.value, base = initial.value
    const ratio = clamp(v.w / base.w / factor, 0.1, 4)
    locate(center(v), base.w * ratio, base.h * ratio)
  }
  function focusNode(id: string, options?: WorkspaceFocusOptions) {
    const p = positions.value.get(id)
    if (!p) return false
    stop()
    const base = initial.value
    const box = visible(base, aspectOf(svg.value))
    // Keep at least a card and its margins on screen, even in portrait mode.
    const scale = Math.min(10, box.w / (width + 36), box.h / (height + 36),
      Math.max(1.8, base.w / view.value.w, Math.min(box.w / 460, box.h / 260)))
    const start = view.value, origin = center(start)
    animateWorkspaceFocus(svg.value, options, t => {
      locate({ x:origin.x*(1-t)+p.x*t, y:origin.y*(1-t)+p.y*t },
        start.w*(1-t)+base.w/scale*t, start.h*(1-t)+base.h/scale*t)
    })
    return true
  }
  function keydown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const step = arrowStep(e.key)
    if (step) {
      stop()
      const current = visible(view.value, aspect.value)
      const p = center(current), amount = e.shiftKey ? 0.6 : 0.2
      locate({ x: p.x + step.x * current.w * amount, y: p.y + step.y * current.h * amount })
    } else if (e.key === 'Home' || e.key === '0') fit()
    else if (e.key === '+' || e.key === '=') zoom(1.5)
    else if (e.key === '-') zoom(1 / 1.5)
    else if (e.key === 'Escape' && drag) drag = undefined
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  function minimap(points: Points, edges: readonly RelationSpec[], active: Set<string>, zh: boolean) {
    const nodes = [...points.values()]
    const xs = nodes.map(p => p.x), ys = nodes.map(p => p.y)
    const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys)
    const scale = Math.min(144 / (right - left + width), 84 / (bottom - top + height))
    const tx = 80 - (left + right) * scale / 2, ty = 50 - (top + bottom) * scale / 2
    const box = visible(view.value, aspect.value)
    const x = clamp(tx + box.x * scale, 2, 155), y = clamp(ty + box.y * scale, 2, 95)
    const windowW = clamp(tx + (box.x + box.w) * scale, x + 3, 158) - x
    const windowH = clamp(ty + (box.y + box.h) * scale, y + 3, 98) - y
    const nodeW = Math.max(3, width * scale), nodeH = Math.max(2, height * scale)

    // Use the inverse SVG transform so the map itself can also be letterboxed.
    function world(e: PointerEvent) {
      const map = e.currentTarget as SVGSVGElement
      const matrix = map.getScreenCTM()
      if (!matrix) return
      const pixel = map.createSVGPoint()
      pixel.x = e.clientX
      pixel.y = e.clientY
      const local = pixel.matrixTransform(matrix.inverse())
      return { x: (local.x - tx) / scale, y: (local.y - ty) / scale }
    }
    function down(e: PointerEvent) {
      if (e.button !== 0 || drag) return
      const start = world(e)
      if (!start) return
      e.preventDefault()
      const map = e.currentTarget as SVGSVGElement
      map.focus({ preventScroll: true })
      map.setPointerCapture(e.pointerId)
      cancel()
      const inside = start.x >= box.x && start.x <= box.x + box.w && start.y >= box.y && start.y <= box.y + box.h
      const id = (e.target as SVGElement).dataset.mapId
      const target = id === undefined ? start : points.get(id) ?? start
      drag = { id: e.pointerId, start, target, origin: inside ? center(box) : target,
        client: { x: e.clientX, y: e.clientY }, moved: false }
      if (!inside) locate(target)
    }
    function move(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.id) return
      if (!drag.moved && Math.hypot(e.clientX - drag.client.x, e.clientY - drag.client.y) < 3) return
      const p = world(e)
      if (!p) return
      drag.moved = true
      locate({ x: drag.origin.x + p.x - drag.start.x, y: drag.origin.y + p.y - drag.start.y })
    }
    function end(e: PointerEvent) {
      if (drag?.id !== e.pointerId) return
      if (e.type === 'pointerup') {
        move(e)
        if (!drag.moved) locate(drag.target)
      }
      drag = undefined
    }

    return h('svg', {
      class: 'ec-minimap', role: 'group', tabindex: 0, viewBox: '0 0 160 100',
      'aria-label': zh ? '小地图' : 'Minimap',
      onPointerdown: down, onPointermove: move, onPointerup: end, onPointercancel: end, onLostpointercapture: end,
      onKeydown: keydown,
    }, [
      h('title', zh ? '点击定位，拖动视窗或按方向键平移，Home 适应全图' :
        'Click to center, drag the viewport or use arrow keys to pan, Home to fit'),
      h('g', { 'aria-hidden': 'true' }, edges.map(edge => {
        const a = points.get(edge.source), b = points.get(edge.target)
        return a && b && h('line', {
          x1: tx + a.x * scale, y1: ty + a.y * scale, x2: tx + b.x * scale, y2: ty + b.y * scale,
        })
      })),
      h('rect', { class: 'ec-map-window', x, y, width: windowW, height: windowH, rx: 3 }),
      h('g', { 'aria-hidden': 'true' }, Array.from(points, ([id, p]) => h('rect', {
        key: id, class: 'ec-map-node', 'data-map-id': id, 'data-active': String(active.has(id)),
        x: tx + p.x * scale - nodeW / 2, y: ty + p.y * scale - nodeH / 2,
        width: nodeW, height: nodeH, rx: Math.min(2, nodeH / 4),
      }))),
    ])
  }

  return { camera, view, fit, zoom, focusNode, minimap, getCamera, setCamera }
}
