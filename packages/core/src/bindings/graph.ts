import type { LayoutProvider, StrataView } from '../engine/types.js'
import type { StrataData } from '../types.js'
import { relationId } from '../resolve.js'
import type { Space } from './graph-space.js'

export type GraphMode = '2d' | '3d'
export type GraphPhase = GraphMode | 'loading' | 'opening' | 'closing'
export interface GraphTransition {
  /** Duration of a full traversal in milliseconds. Zero disables animation. Default 600. */
  duration?: number
}
export interface GraphOptions {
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
  data: StrataData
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
  const ranks = new Map(frame.pathIds?.map((id, i) => [id, i]))
  const links = new Set<string>()
  for (const edge of frame.data.relations) {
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
  phase(value: GraphPhase): void
  select(id: string): void
  fail(cause: unknown): void
}

/** Shared browser lifecycle for the two framework adapters. No GPU code runs on import. */
export function attachGraph(root: HTMLElement, space: HTMLElement, events: GraphEvents) {
  let live: Space | undefined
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
    latest = frame
    const replaced = prev && (prev.data !== frame.data || prev.spatialLayout !== frame.spatialLayout)
    if (replaced) snapshot = undefined
    if (frame.mode === '2d' || replaced) failed = false
    if (!supportsGraph(frame.data)) {
      close()
      return
    }
    decorate(root, frame)
    if (live) {
      try {
        live.update(frame)
      } catch (cause) {
        fail(cause)
      }
    } else if (frame.mode === '3d' && !failed) {
      if (phase !== 'loading') void load()
    } else close()
  }
  return {
    update,
    reset: () => live?.reset(),
    dispose() {
      close()
    },
  }
}
