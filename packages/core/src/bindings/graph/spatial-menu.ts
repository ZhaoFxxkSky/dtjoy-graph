import type { StrataContext } from '../../plugin.js'
import type { Looks } from '../../types.js'
import type { GraphFrame } from './types.js'

/** Use the last painted projection. Right-drag belongs to the orbit controls. */
export function attachSpatialMenu(ctx: StrataContext, space: HTMLElement, frame: () => GraphFrame,
  open: (event: MouseEvent, node?: string) => void) {
  let painted: Looks | undefined
  let down: { x: number; y: number } | undefined
  let moved = false
  const events = new AbortController()
  const options = { signal: events.signal }
  ctx.onDispose(() => events.abort())
  ctx.overlay({ paint(looks) { painted = looks } })
  ctx.onChange(change => {
    if (change === 'data' || change === 'model') painted = undefined
  })
  space.addEventListener('pointerdown', e => {
    down = e.button === 2 ? { x: e.clientX, y: e.clientY } : undefined
    moved = false
  }, options)
  space.addEventListener('pointermove', e => {
    if (down && (e.buttons & 2) && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) moved = true
  }, options)
  space.addEventListener('contextmenu', event => {
    const { onMenu, plugins } = frame()
    if (moved || !painted || ctx.renderer.projectFrame || !(onMenu || plugins)) return
    const rect = space.getBoundingClientRect()
    const { clientX: x, clientY: y } = event
    const index = ctx.renderer.pick(x - rect.left, y - rect.top, painted)
    const id = ctx.model?.base.nodes[index]?.id
    if (onMenu) {
      event.preventDefault()
      onMenu(x, y, id === undefined ? {} : { node: id })
    } else open(event, id)
  }, options)
}
