import { supportsGraph, type GraphEvents, type GraphFrame, type GraphMode, type GraphPhase } from './types.js'
import type { StrataView } from '../../engine/types.js'
import { relationId } from '../../resolve.js'
import type { Space } from './space.js'
import { attachGraphSearch } from './search.js'
import { graphToolbar } from './toolbar.js'
import { graphViews } from './views.js'
import type { WorkspaceLocation } from '../../workspace-locate.js'

function decorate(root: HTMLElement, frame: GraphFrame) {
  root.querySelector('.ec-surface')?.toggleAttribute('data-located', frame.pathRelations !== undefined)
  const ranks = new Map(frame.pathIds?.map((id, i) => [id, i]))
  const links = new Set<string>(frame.pathRelations)
  if (!frame.pathRelations) for (const edge of frame.data.relations) {
    const i = ranks.get(edge.source)
    if (i !== undefined && ranks.get(edge.target) === i + 1) links.add(relationId(edge))
  }
  for (const node of root.querySelectorAll<SVGGElement>('.ec-node')) {
    node.toggleAttribute('data-path', ranks.has(node.dataset.nodeId!))
  }
  for (const edge of root.querySelectorAll<SVGGElement>('.ec-edge')) {
    edge.toggleAttribute('data-path', links.has(edge.dataset.edgeId!))
  }
}

/** Shared browser lifecycle for the two framework adapters. No GPU code runs on import. */
export function attachGraph(root: HTMLElement, space: HTMLElement, events: GraphEvents) {
  let live: Space | undefined
  let raw: GraphFrame
  let finder: ReturnType<typeof attachGraphSearch> | undefined
  let original: Partial<StrataView> | undefined
  let result: WorkspaceLocation | undefined
  const pending = new Set<GraphMode>()
  let focusFrame = 0
  let latest: GraphFrame
  let phase: GraphPhase = '2d'
  let failed = false
  let ticket = 0
  let snapshot: Partial<StrataView> | undefined

  const views = graphViews({
    current: () => raw,
    phase: () => phase,
    spatial: () => (live?.capture() ?? snapshot)?.camera ?? null,
    apply(camera) {
      snapshot = camera ? { camera } : undefined
      live?.setCamera(camera)
    },
    clearSearch() {
      clearSearch()
      update(raw)
    },
  }, events)
  const toolbar = graphToolbar(root, views)

  function change(next: GraphPhase) {
    const flat = root.querySelector<HTMLElement>('.ec-surface')
    if (flat) flat.inert = next !== '2d' && next !== 'loading'
    space.inert = next !== '3d'
    if (phase === next) return
    phase = next
    events.phase(next)
    views.sync()
    scheduleFocus()
  }
  // Wait for the host to commit the expanded branches and for the destination
  // renderer to be ready. A newer search supersedes any pending focus.
  function canFocus() {
    return phase === latest.mode && pending.has(phase) && result &&
      !result.expandedIds.some(id => latest.collapsedIds?.includes(id))
  }
  function scheduleFocus() {
    if (focusFrame || !canFocus()) return
    focusFrame = requestAnimationFrame(() => {
      focusFrame = 0
      if (!result || !canFocus()) return
      // Prepare the hidden SVG endpoint before flying back. Each camera only
      // follows a new search once, so later manual pan and zoom survive switches.
      if (pending.delete('2d')) events.focus(result.id, phase === '2d' ? 360 : 0)
      if (phase === '3d' && pending.delete('3d')) live?.focus(result.id)
    })
  }
  function choose(plan: WorkspaceLocation) {
    views.cancel()
    const folds = plan.expandedIds.length ? plan.collapsedIds : undefined
    const accepted = events.request
      ? events.request({ selectedIds:[plan.id], collapsedIds:folds })
      : !folds || events.reveal(folds)
    if (!accepted) {
      finder?.unavailable()
      return
    }
    result = structuredClone(plan)
    pending.add('2d')
    pending.add('3d')
    if (!events.request) events.select(plan.id)
    raw.onLocate?.(plan)
    update(raw)
  }
  function clearSearch(notify = !!result) {
    result = undefined
    pending.clear()
    finder?.reset()
    if (notify) raw.onLocate?.(null)
  }
  function close() {
    ++ticket
    live?.dispose()
    live = undefined
    space.style.opacity = '0'
    change('2d')
  }
  function fail(cause: unknown) {
    views.cancel()
    failed = true
    close()
    events.fail(cause)
  }
  async function load() {
    const id = ++ticket
    change('loading')
    try {
      const { mountSpace } = await import('./space.js')
      if (id !== ticket) return
      const camera = views.openingCamera()
      live = mountSpace(root, space, latest, camera ? { camera } : snapshot, {
        phase: change, select: events.select, fail,
        closed(view) {
          snapshot = view
          close()
        },
      })
    } catch (cause) {
      if (id === ticket) fail(cause)
    }
  }
  function update(frame: GraphFrame) {
    const prev = latest
    raw = frame
    views.sync()
    // A filtered projection reveals branches without overwriting the user's folds.
    if (frame.filter) frame = { ...frame, collapsedIds: [] }
    toolbar.sync(frame)
    const host = frame.search && supportsGraph(frame.data) && root.querySelector<HTMLElement>('.dg-search')
    if (host) {
      if (!finder) {
        finder = attachGraphSearch(host,frame,choose,() => {
          clearSearch(true)
          update(raw)
        })
      }
      if (finder.stale(frame)) clearSearch()
      finder.sync(frame)
      frame = { ...frame, collapsedIds:frame.collapsedIds ?? [] }
      if (result) {
        frame.pathIds = result.path?.nodes ?? [result.id]
        frame.pathRelations = result.path?.relations ?? []
      }
    } else if (finder) {
      clearSearch()
      finder.dispose()
      finder = undefined
    }
    latest = frame
    const replaced = prev && (prev.data !== frame.data || prev.spatialLayout !== frame.spatialLayout)
    let restore: Partial<StrataView> | undefined
    if (replaced) {
      const previousView = snapshot
      snapshot = undefined
      if (prev.source !== frame.source || prev.spatialLayout !== frame.spatialLayout) original = undefined
      else if (!prev.filter && frame.filter) original = live?.capture() ?? previousView
      else if (prev.filter && !frame.filter) {
        restore = snapshot = original
        original = undefined
      }
    }
    if (frame.mode === '2d' || replaced) failed = false
    if (!supportsGraph(frame.data)) {
      close()
      return
    }
    decorate(root, frame)
    if (live) {
      try {
        live.update(frame,restore)
      } catch (cause) {
        fail(cause)
      }
    } else if (frame.mode === '3d' && !failed) {
      if (phase !== 'loading') void load()
    } else close()
    scheduleFocus()
  }
  return {
    update,
    captureView: views.captureView,
    restoreView: views.restoreView,
    reset: () => live?.reset(),
    dispose() {
      views.cancel()
      if (focusFrame) cancelAnimationFrame(focusFrame)
      pending.clear()
      finder?.dispose()
      toolbar.dispose()
      close()
    },
  }
}
