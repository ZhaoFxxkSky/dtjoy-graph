import type { StrataData } from '@dtjoy-graph/model'
import type { WorkspaceLayoutOptions, WorkspacePosition } from '@dtjoy-graph/layout/workspace'
import type { WorkspaceTokens } from './workspace-theme.js'

export interface WorkspaceOverviewLOD {
  /** Zoom at which ordinary arrows, labels and all visible edges return. Default 0.16. */
  detailZoom?: number
  /** Ordinary edges to sample in overview mode. Selected links are extra. Default unlimited. */
  maxEdges?: number
  /** Total visible labels, including the selection. Default 320. */
  maxLabels?: number
}

export interface WorkspaceOverviewMetrics {
  /** Time spent computing positions and indexing the scene, in milliseconds. */
  layoutMs: number
  /** CPU time spent issuing Canvas 2D commands for this frame, in milliseconds. */
  drawMs: number
  visibleNodes: number
  drawnEdges: number
  drawnLabels: number
  level: 'overview' | 'detail'
  /** Counts after spatial lookup and before exact viewport checks and sampling. */
  nodeCandidates: number
  edgeCandidates: number
  /** CSS pixels per layout unit. */
  zoom: number
}

export interface WorkspaceOverviewProps {
  data: StrataData
  layout?: WorkspaceLayoutOptions
  /** Override calculated coordinates for some or all nodes. Replace the map on change. */
  positions?: ReadonlyMap<string, WorkspacePosition>
  locale?: 'en' | 'zh-CN'
  /** Defaults to true. */
  light?: boolean
  /** CSS colors applied cyclically in data.layers order. */
  layerColors?: readonly string[]
  /** Instance-local palette. Explicit layerColors take precedence. */
  tokens?: WorkspaceTokens
  /** Supply this to control selection independently of the camera. */
  selectedId?: string
  /** Center and zoom in when the id changes. */
  focusId?: string
  /** Change to refocus the same node. */
  focusKey?: number
  /** Defaults to true. Ordinary labels appear as the camera zooms in. */
  showLabels?: boolean
  /** Defaults to true. */
  showEdges?: boolean
  /** Tune level of detail without changing layout, selection or hit testing. */
  lod?: WorkspaceOverviewLOD
  onSelect?: (id: string) => void
  /** Called after each painted frame. */
  onMetrics?: (metrics: WorkspaceOverviewMetrics) => void
}
