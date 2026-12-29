import { readGraphView, readViewFilter, resolveGraphView, type GraphViewSnapshot } from '../../graph-view/snapshot.js'
import { filterWorkspace } from '../../workspace-filter.js'
import { supportsGraph, type GraphEvents, type GraphFrame, type GraphPhase } from './types.js'

type Camera = GraphViewSnapshot['camera3d']
interface ViewPort {
  current(): GraphFrame | undefined
  phase(): GraphPhase
  spatial(): Camera
  apply(camera: Camera): void
  clearSearch(): void
}

function changes(frame: GraphFrame, view: GraphViewSnapshot) {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  return {
    filter: !same(readViewFilter(frame.filter ?? null), view.filter),
    folds: !same(frame.collapsedIds ?? [], view.collapsedIds ?? []),
    selection: !same(frame.selectedIds, view.selectedIds) || (frame.edgeId ?? null) !== view.edgeId,
    mode: frame.mode !== view.mode,
  }
}

/** Both renderers must finish adapting to the new projection before we move either camera. */
export function graphViews(port: ViewPort, events: GraphEvents) {
  let pending: { view: GraphViewSnapshot; schedule(): void; cancel(): void } | undefined
  function cancel() {
    pending?.cancel()
  }
  function captureView(): GraphViewSnapshot | null {
    const frame = port.current()
    if (pending || !frame || port.phase() !== frame.mode || !supportsGraph(frame.data)) return null
    return readGraphView({
      kind: 'dtjoy-graph/view', version: 1, mode: frame.mode,
      filter: frame.filter ?? null, collapsedIds: frame.collapsedIds ?? null,
      selectedIds: frame.selectedIds, edgeId: frame.edgeId ?? null,
      camera2d: events.getCamera(), camera3d: port.spatial(),
    })
  }
  async function restoreView(input: GraphViewSnapshot): Promise<boolean> {
    const frame = port.current()
    if (!frame || !supportsGraph(frame.source)) return false
    const view = resolveGraphView(frame.source, input)
    if (view.filter && !filterWorkspace(frame.source, view.filter).data.nodes.length) return false
    const diff = changes(frame, view)
    const source = frame.source
    cancel()
    return new Promise<boolean>((resolve, reject) => {
      let raf = 0
      const timeout = setTimeout(() => finish(false), 4000 + (frame.transition?.duration ?? 600))
      function cleanup() {
        clearTimeout(timeout)
        cancelAnimationFrame(raf)
        if (pending?.view === view) pending = undefined
      }
      function finish(ok: boolean) {
        cleanup()
        resolve(ok)
      }
      function fail(error: unknown) {
        cleanup()
        reject(error)
      }
      // Retry only on a host commit or phase change. A rejected controlled
      // update must not keep polling the DOM or move either camera.
      function schedule() {
        if (!raf && pending?.view === view) raf = requestAnimationFrame(commit)
      }
      function commit() {
        raf = 0
        const current = port.current()
        if (!current || current.source !== source) return finish(false)
        try {
          if (port.phase() !== view.mode || Object.values(changes(current, view)).some(Boolean)) return
          raf = requestAnimationFrame(() => finish(port.current()?.source === source))
          port.apply(view.camera3d)
          events.setCamera(view.camera2d)
        } catch (error) { fail(error) }
      }
      pending = { view, schedule, cancel: () => finish(false) }
      try {
        port.clearSearch()
        if (events.request) {
          const selection = view.edgeId === null ? { selectedIds:view.selectedIds } : { edgeId:view.edgeId }
          if (!events.request({
            ...(diff.folds && { collapsedIds:view.collapsedIds ?? [] }),
            ...(diff.filter && { filter:view.filter }),
            ...(diff.selection && selection),
            ...(diff.mode && { mode:view.mode }),
          })) return finish(false)
        } else {
          if (diff.folds && !events.reveal(view.collapsedIds ?? [])) return finish(false)
          if (diff.filter) frame.onFilterChange?.(view.filter)
          if (diff.selection) events.selection(view.selectedIds, view.edgeId)
          if (diff.mode) events.choose(view.mode)
        }
        schedule()
      } catch (error) { fail(error) }
    })
  }
  return { captureView, restoreView, cancel, sync: () => pending?.schedule(), openingCamera: () => pending?.view.camera3d }
}
