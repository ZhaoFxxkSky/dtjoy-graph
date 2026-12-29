// 不带渲染的入口：校验、整理、布局、多层的比例、穿透关系和契约的类型。
// 不引入 three，也不引入 kgdiff：可以在 Node、Worker 里预先算好布局，或者只拿来查数据。
export { normalize, project, resolve, validate, relationId, isFatal, DEFAULT_NODE_STYLES, CHILD_LIMIT, foldBeyondLimit, type ProjectOptions, type ResolveOptions, type ValidateOptions } from './resolve.js'
// 语言和主题都是纯数据：不带渲染也能用（validate 的问题描述、normalize 的色板）
export {
  DEFAULT_LOCALE,
  MESSAGES,
  StrataError,
  builtinLocaleOf,
  fallbackChain,
  hasLocale,
  isLocalizedText,
  localeOf,
  message,
  messagesOf,
  pickText,
  registerLocale,
  type BuiltinLocale,
  type Locale,
  type MessageKey,
  type MessageOverrides,
  type Messages,
} from './locale.js'
export { DARK, LIGHT, backdropOf, createTheme, inkOf, type DeepPartial, type Theme } from './theme.js'
export { layoutStrata, placeChildren, unionData } from './layout/index.js'
// 布局的存取：算好的布局存成 JSON、拿回来交给 StrataOptions.layout
export { checkLayout, layoutFromJSON, layoutToJSON } from './layout-io.js'
export { stageOf, scaleAt, levelAt, type Stage, type StageInput } from './stage.js'
export { bridgesOf, type Bridge } from './bridge.js'
// 映射的审计：上层关系在下层走不走得通、下层连接有没有上层关系对应、哪些节点没映射
export { auditMappings, type AuditOptions, type JoinAudit, type JoinPath, type MappingAudit, type RelationAudit } from './audit/compute.js'
// 契约的类型：输入数据，和 headless 函数签名里出现的整理、布局结果。渲染器每帧画的样子（Looks 那一族）、
// 渲染器的底子（BaseNode、BaseEdge）只给写渲染和接管模式的人，在 dtjoy-graph/internals
export type {
  AttrValue,
  Attrs,
  BlockType,
  DataIssue,
  GroupSpec,
  GroupFrame,
  GroupTerritory,
  GroupingSpec,
  LayerSpec,
  LayerBounds,
  LayerFrame,
  PlateShape,
  LocalizedText,
  LayoutMode,
  HierarchyInfo,
  HierarchyOptions,
  HierarchyOrientation,
  LayoutScope,
  LayerArrangement,
  LayoutAlignment,
  LayoutSpec,
  LayoutOptions,
  LinkClass,
  MappingBlock,
  NodeShape,
  NodeSpec,
  NodeStyle,
  NormalNode,
  NormalRelation,
  Normalized,
  PlacedNode,
  PinPosition,
  RelationSpec,
  RelationVisibility,
  Resolved,
  ResolvedEdge,
  ResolvedGroup,
  ResolvedLayer,
  ResolvedLink,
  ResolvedNode,
  StrataData,
  StrataLayout,
  StrataLayoutJSON,
  TreeLayoutOptions,
  TreeOrientation,
} from './types.js'

export { traceImpact, impactPath, type ImpactHit, type ImpactQuery, type ImpactResult } from './impact.js'
export { createGraphEditor, type GraphEditor, type GraphEditorOptions, type GraphEdit } from './editor.js'
export {
  createGraphWorkspace,
  readGraphWorkspace,
  type GraphWorkspace,
  type WorkspaceView,
  type WorkspacePosition,
  type WorkspaceNodeStyle,
  type WorkspaceEdgeStyle,
  type WorkspaceFrame,
  type WorkspaceTheme,
  type WorkspaceRouting,
  type WorkspaceCanvasSettings,
} from './workspace.js'
export { workspaceBusinessCard, type WorkspaceBusinessCard } from './workspace-business.js'
export * from './workspace-metrics/store.js'
export { workspaceMetricCard } from './workspace-metrics/card.js'
export { createWorkspaceRouter, type WorkspaceBox, type WorkspaceRoute, type WorkspaceRouter } from './workspace-routing.js'
export { createSmartWorkspaceRouter, type WorkspaceSmartRouter, type WorkspaceSmartRoute } from './workspace-smart.js'
export { snapWorkspace, alignWorkspace, type WorkspaceGuide, type WorkspaceSnapResult, type WorkspaceAlignment } from './workspace-align.js'
export { resolveWorkspaceOverlaps, type WorkspaceOverlapOptions, type WorkspaceOverlapResult } from './workspace-overlap.js'
export { copyWorkspaceSelection, type WorkspaceCopy } from './workspace-copy.js'
export * from './workspace-selection/index.js'
export * from './workspace-edge/edit.js'
export { manualWorkspaceRoute } from './workspace-edge/route.js'
export { workspaceNodeTemplates, type WorkspaceNodeTemplate } from './workspace-templates.js'
export * from './workspace-connections.js'
export * from './workspace-ports.js'
export { workspacePortRoute } from './workspace-port-route.js'
export { createWorkspaceNodeCatalog } from './workspace-catalog.js'
export { workspaceTokens, type WorkspaceTokens } from './workspace-theme.js'
export { createWorkspaceLayoutRunner, type WorkspaceLayoutRunner, type WorkspaceLayoutRunnerOptions, type WorkspaceLayoutResult } from './workspace-worker.js'
export { createWorkspacePatchStore, type WorkspacePatchStore, type WorkspacePatchResult, type WorkspacePatchStats } from './workspace-patch.js'
export { layoutWorkspace, type WorkspaceLayout, type WorkspaceDirection, type WorkspaceLayoutOptions } from './workspace-layout.js'
export { foldWorkspace, type WorkspaceFold } from './workspace-fold.js'
export { locateWorkspaceNode, type WorkspaceLocation, type WorkspaceLocateOptions } from './workspace-locate.js'
export { filterWorkspace, type WorkspaceFilter, type WorkspaceFilterResult } from './workspace-filter.js'
export {
  createWorkspaceHistory, WorkspaceHistoryError,
  type WorkspaceChange, type WorkspaceHistory, type WorkspaceHistoryOptions,
} from './workspace-history.js'
export {
  createWorkspaceSync, type WorkspaceStorage, type WorkspaceVersion, type WorkspaceSaveResult,
  type WorkspaceSync, type WorkspaceSyncState,
} from './workspace-sync.js'
export { createHttpWorkspaceStorage, type HttpWorkspaceStorageOptions } from './workspace-http.js'
export { mergeGraphWorkspaces, type WorkspaceMergeConflict, type WorkspaceMergeResult } from './workspace-merge.js'
export { createImpactReport, readImpactReport, type ImpactReport } from './impact-report.js'
export { searchNodes, type SearchOptions, type SearchHit, type SearchResult } from './search.js'
export { compareImpact, type ImpactDiff } from './impact-diff.js'
export { groupImpact, type ImpactGroup } from './impact-groups.js'
export { createNeighborhoodIndex, extractNeighborhood, type NeighborhoodIndex, type NeighborhoodQuery, type NeighborhoodResult } from './neighborhood.js'
export {
  createAnalysisIndex,
  shortestPath,
  findCycles,
  type GraphAnalysisIndex,
  type GraphPath,
  type GraphCycle,
  type ShortestPathQuery,
  type CycleOptions,
  type AnalysisImpactQuery,
} from './analysis.js'
export { readGraphView, resolveGraphView, type GraphViewSnapshot } from './graph-view/snapshot.js'
export * from './graph-instance/index.js'
export type { WorkspaceCamera } from './graph-view/camera.js'
