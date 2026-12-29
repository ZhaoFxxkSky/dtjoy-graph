import type { LayoutProvider, StrataView } from '../engine/types.js'
import type { StrataData } from '../types.js'
import { relationId } from '../resolve.js'
import type { Space } from './graph-space.js'
import { attachGraphSearch } from './graph-search.js'
import { attachGraphFilter } from './graph-filter.js'
import type { WorkspaceFilter } from '../workspace-filter.js'
export { filterWorkspace, type WorkspaceFilter } from '../workspace-filter.js'
import type { WorkspaceLocation } from '../workspace-locate.js'
export type { WorkspaceLocation }

export interface GraphSearchOptions {
  /** Optional source of the directed shortest path to a search result. */
  from?: string
  /** Match ordered abbreviations. Enabled by default in the search box. */
  fuzzy?: boolean
}

export type GraphMode = '2d' | '3d'
export type GraphPhase = GraphMode | 'loading' | 'opening' | 'closing'
export interface GraphTransition {
  /** Duration of a full traversal in milliseconds. Zero disables animation. Default 600. */
  duration?: number
}
export interface GraphOptions {
  /** Show the optional filter and isolation toolbar. */
  filterable?: boolean
  /** Controlled filter. Use null for the original workspace. */
  filter?: WorkspaceFilter | null
  onFilterChange?: (filter: WorkspaceFilter | null) => void
  /** Opt in to search across the entire input, including collapsed branches. */
  search?: boolean | GraphSearchOptions
  /** Selected search result or null after clearing the search. */
  onLocate?: (result: WorkspaceLocation | null) => void
  /** Controlled mode. Omit to use the built-in switch with local state. */
  mode?: GraphMode
  transition?: GraphTransition
  /** Optional ordered node ids to highlight in both projections. */
  pathIds?: readonly string[]
  /** Override the target layout. Keep this function stable across renders. */
  spatialLayout?: LayoutProvider
  /** Hide the built-in mode selector and camera button for external controls. */
  hideModeControls?: boolean
  /** The workspace remains available if loading or rendering fails. */
  onGraphError?: (cause: unknown) => void
}

export interface GraphFrame extends GraphOptions {
  source: StrataData
  data: StrataData
  pathRelations?: readonly string[]
  collapsedIds?: readonly string[]
  mode: GraphMode
  locale?: 'zh-CN' | 'en'
  light: boolean
  selectedIds: readonly string[]
  edgeId?: string
  showEdges?: boolean
  layerColors?: readonly string[]
}

export function supportsGraph(data: StrataData) {
  return data.nodes.length > 0 && data.nodes.length <= 60 && data.relations.length <= 200
}

export function graphText(locale?: 'zh-CN' | 'en') {
  return locale === 'zh-CN'
    ? { group: '图谱维度', flat: '2D 拓扑', space: '3D 分层', reset: '重置视角', loading: '加载三维视图…',
        error: '三维视图不可用，请检查图数据、网络和 WebGL 2。仍可使用二维视图。', close: '关闭三维提示' }
    : { group: 'Graph dimension', flat: '2D topology', space: '3D layers', reset: 'Reset view', loading: 'Loading 3D…',
        error: '3D unavailable. Check the graph, network and WebGL 2. The 2D view remains available.', close: 'Dismiss' }
}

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

interface GraphEvents {
  focus(id: string, duration: number): boolean
  reveal(ids: string[]): boolean
  phase(value: GraphPhase): void
  select(id: string): void
  fail(cause: unknown): void
}

/** Shared browser lifecycle for the two framework adapters. No GPU code runs on import. */
export function attachGraph(root: HTMLElement, space: HTMLElement, events: GraphEvents) {
  let live: Space | undefined
  let raw: GraphFrame
  let finder: ReturnType<typeof attachGraphSearch> | undefined
  let toolbar: ReturnType<typeof attachGraphFilter> | undefined
  let original: StrataView | undefined
  let result: WorkspaceLocation | undefined
  const pending = new Set<GraphMode>()
  let focusFrame = 0
  let latest: GraphFrame
  let phase: GraphPhase = '2d'
  let failed = false
  let ticket = 0
  let snapshot: StrataView | undefined
  function change(next: GraphPhase) {
    const flat = root.querySelector<HTMLElement>('.ec-surface')
    if (flat) flat.inert = next !== '2d' && next !== 'loading'
    space.inert = next !== '3d'
    if (phase === next) return
    phase = next
    events.phase(next)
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
    if (plan.expandedIds.length && !events.reveal(plan.collapsedIds)) {
      finder?.unavailable()
      return
    }
    result = structuredClone(plan)
    pending.add('2d')
    pending.add('3d')
    events.select(plan.id)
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
    failed = true
    close()
    events.fail(cause)
  }
  async function load() {
    const id = ++ticket
    change('loading')
    try {
      const { mountSpace } = await import('./graph-space.js')
      if (id !== ticket) return
      live = mountSpace(root, space, latest, snapshot, {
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
    const bar = frame.filterable && root.querySelector<HTMLElement>('.dg-filter')
    if (bar) {
      if (!toolbar) toolbar = attachGraphFilter(bar,frame)
      else toolbar.sync(frame)
    } else if (toolbar) {
      toolbar.dispose()
      toolbar = undefined
    }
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
    let restore: StrataView | undefined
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
    reset: () => live?.reset(),
    dispose() {
      if (focusFrame) cancelAnimationFrame(focusFrame)
      pending.clear()
      finder?.dispose()
      toolbar?.dispose()
      close()
    },
  }
}
