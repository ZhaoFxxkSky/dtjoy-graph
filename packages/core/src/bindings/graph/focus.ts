import type { WorkspaceLocation } from '@dtjoy-graph/algorithm'
import type { GraphEvents, GraphFrame, GraphMode, GraphPhase } from './types.js'
import type { Space } from './space.js'

interface FocusPort {
  current(): GraphFrame
  phase(): GraphPhase
  space(): Pick<Space, 'focus'> | undefined
  flat: GraphEvents['focus']
}

/** Keep a single focus request across the two projections, independent of selection. */
export function graphFocus(port: FocusPort) {
  let search: WorkspaceLocation | undefined
  const pending = new Set<GraphMode>()
  let raf = 0
  let destination: string | undefined

  function clearSearch() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    search = undefined
    pending.clear()
  }

  function cancel() {
    clearSearch()
    destination = undefined
  }

  function ready() {
    const phase = port.phase()
    const frame = port.current()
    return search && phase === frame.mode && pending.has(phase) &&
      !search.expandedIds.some(id => frame.collapsedIds?.includes(id))
  }

  function schedule() {
    if (raf || !ready()) return
    raf = requestAnimationFrame(() => {
      raf = 0
      if (!search || !ready()) return
      // Follow each search once per projection. Preserve later manual pans.
      const flat = port.phase() === '2d'
      if (pending.delete('2d')) port.flat(search.id, flat ? 360 : 0)
      if (!flat && pending.delete('3d')) port.space()?.focus(search.id)
    })
  }

  return {
    cancel, clearSearch, schedule,
    locate(plan: WorkspaceLocation) {
      cancel()
      search = plan
      pending.add('2d')
      pending.add('3d')
    },
    focusNode(id: string, duration = 0) {
      if (!Number.isFinite(duration) || duration < 0) throw new RangeError('Invalid focus duration')
      const phase = port.phase()
      if (phase === '2d') {
        if (!port.flat(id, duration)) return false
        destination = id
      } else if (phase === '3d' && port.space()?.focus(id, duration)) {
        // Prepare the hidden endpoint without playing another flight behind WebGL.
        port.flat(id, 0)
        destination = undefined
      } else return false
      clearSearch()
      return true
    },
    reconcile(prev: GraphFrame | undefined, next: GraphFrame) {
      if (destination === undefined || !prev) return
      if (prev.data !== next.data || prev.spatialLayout !== next.spatialLayout ||
          JSON.stringify(prev.collapsedIds) !== JSON.stringify(next.collapsedIds)) destination = undefined
    },
    takeDestination() {
      const id = destination
      destination = undefined
      return id
    },
  }
}
