import type { LayoutProvider } from '../../engine/types.js'
import type { StrataData } from '../../types.js'
import type { WorkspaceFilter, WorkspaceLocation } from '@dtjoy-graph/algorithm'
import type { GraphViewSnapshot, WorkspaceCamera } from '@dtjoy-graph/interaction'
import type { GraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import type { WorkspaceSelectionHandle, WorkspaceSelectionState } from '../../workspace-selection/types.js'
import type { WorkspaceEdgeStyle, WorkspaceNodeStyle } from '../../workspace.js'
import type { WorkspaceExtensions } from '../workspace-extensions.js'
import type { WorkspaceMotion } from '../workspace-motion.js'
import type { WorkspaceTheme, WorkspaceTokens } from '../../workspace-theme.js'
import type { WorkspaceEdgeResult } from '../../workspace-edge/edit.js'
import type { WorkspaceConnectionRules } from '@dtjoy-graph/editor/connections'
import type { WorkspaceMetricStore } from '../../workspace-metrics/store.js'
export type { GraphPluginHost, WorkspaceLocation }

export interface GraphViewHandle {
  /** Returns null while switching projections or when the graph is unavailable. */
  captureView(): GraphViewSnapshot | null
  /** Resolves after the host commits the view, or false if unavailable or superseded. */
  restoreView(view: GraphViewSnapshot): Promise<boolean>
}

export interface GraphSearchOptions {
  /** Optional source of the directed shortest path to a search result. */
  from?: string
  /** Match ordered abbreviations. Enabled by default in the search box. */
  fuzzy?: boolean
}

export type GraphMode = GraphViewSnapshot['mode']
export type GraphPhase = GraphMode | 'loading' | 'opening' | 'closing'
export interface GraphTransition {
  /** Duration of a full traversal in milliseconds. Zero disables animation. Default 600. */
  duration?: number
}
export interface GraphOptions {
  /** Show the 2D connection inspector. Requires edit mode and an onEdgeEdit listener. */
  edgeTools?: boolean
  /** Show the optional 2D batch editor. Requires edit mode and an onSelectionEdit listener. */
  selectionTools?: boolean
  /** Show named views. Omit storageKey to keep bookmarks in memory only. */
  bookmarks?: boolean | { storageKey?: string }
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
  plugins?: GraphPluginHost
  commandPalette?: boolean
  onMenu?: (x: number, y: number, hit: { node?: string; edge?: string }) => void
  nodeStyles?: ReadonlyMap<string, WorkspaceNodeStyle>
  extensions?: WorkspaceExtensions<unknown>
  motion?: WorkspaceMotion
  incremental?: boolean
  readOnly?: boolean
  theme?: WorkspaceTheme
  tokens?: WorkspaceTokens
  metrics?: WorkspaceMetricStore
  edgeStyles?: ReadonlyMap<string, WorkspaceEdgeStyle>
  connectionRules?: WorkspaceConnectionRules
  onEdgeEdit?: (result: WorkspaceEdgeResult) => void
  editSelection?: WorkspaceSelectionHandle['editSelection']
  frames?: WorkspaceSelectionState['frames']
  source: StrataData
  data: StrataData
  pathRelations?: readonly string[]
  collapsedIds?: readonly string[]
  /** Keep the requested mode even when an empty filter temporarily disables 3D. */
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

/** One controller request can affect several fields of shared graph state. */
export interface GraphRequest {
  mode?: GraphMode
  filter?: WorkspaceFilter | null
  selectedIds?: string[]
  edgeId?: string | null
  collapsedIds?: string[]
}

export interface GraphEvents {
  request?(change: GraphRequest): boolean
  getCamera(): WorkspaceCamera | null
  setCamera(camera: WorkspaceCamera | null): void
  choose(mode: GraphMode): void
  selection(ids: string[], edgeId: string | null): void
  focus(id: string, duration: number): boolean
  reveal(ids: string[]): boolean
  phase(value: GraphPhase): void
  select(id: string): void
  fail(cause: unknown): void
}
