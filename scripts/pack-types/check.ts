// 按包名引入构建产物的类型（TypeScript 的自引用会走 package.json 的 exports，落到 dist/*.d.ts）
import { Strata, ripplePlugin, type HoverInfo, type LabelOptions, type RippleApi, type RippleOptions, type SelectInfo, type StrataContext, type StrataOptions, type StrataView } from 'dtjoy-graph'
import { createNeighborhoodIndex, type NeighborhoodIndex, extractNeighborhood, type NeighborhoodQuery, type NeighborhoodResult, layoutFromJSON, layoutStrata, layoutToJSON, registerLocale, type DataIssue, type NodeStyle, type Normalized, type PlacedNode, type Resolved, type ResolvedNode, type StrataData, type StrataLayout, type StrataLayoutJSON } from 'dtjoy-graph/headless'
import { buildModel, Styler, type BaseEdge, type BaseNode, type EdgeEnd, type EdgeKind, type EdgeLook, type ExtraEdges, type LabelLook, type Looks, type Model, type NodeLook, type StyleState } from 'dtjoy-graph/internals'
import { pathPlugin, type PathApi } from 'dtjoy-graph/path'
import { diffPlugin, type DiffApi, type DiffView } from 'dtjoy-graph/diff'
import { auditColors, auditPlugin, type AuditApi, type AuditTarget, type MappingAudit } from 'dtjoy-graph/audit'

// path 插件用 declare module '../engine' 给 StrataView 补的 path 字段，在产物里仍然成立
export const path: StrataView['path'] = ['ent:a', 'tbl:b']
// diff 插件补的 diff 字段也一样
export const diffView: StrataView['diff'] = { layer: 'union', t: 0, selectedHunk: null } satisfies DiffView
// audit 插件补的 audit 字段也一样
export const auditView: StrataView['audit'] = { selected: { kind: 'join', id: 'tbl:a|fk|tbl:b' } satisfies AuditTarget }
// 插件拿得到 setData 给的数据
export const ctxData = (ctx: StrataContext): StrataData | null => ctx.data
export const audits = (a: AuditApi): [MappingAudit | null, number | undefined, string] => [a.show({ maxHops: 2, joinTypes: ['fk'] }), a.current?.maxHops, auditColors('light').gap]
// 核心入口不再转出底层的东西
// @ts-expect-error Model 只在 dtjoy-graph/internals
export type NoModel = import('dtjoy-graph').Model
export type Internals = [typeof buildModel, typeof Styler, Model, StyleState]
// 渲染器每帧画的样子、渲染器的底子只在 dtjoy-graph/internals；核心和 headless 只留契约和函数签名里的类型
// @ts-expect-error Looks 只在 dtjoy-graph/internals
export type NoLooks = import('dtjoy-graph').Looks
// @ts-expect-error NodeLook 只在 dtjoy-graph/internals
export type NoNodeLook = import('dtjoy-graph/headless').NodeLook
// @ts-expect-error BaseNode 只在 dtjoy-graph/internals
export type NoBaseNode = import('dtjoy-graph/headless').BaseNode
// @ts-expect-error EdgeLook 只在 dtjoy-graph/internals
export type NoEdgeLook = import('dtjoy-graph').EdgeLook
export type RenderTypes = [Looks, NodeLook, EdgeLook, BaseNode, BaseEdge, LabelLook, ExtraEdges, EdgeEnd, EdgeKind]
export type ContractTypes = [Resolved, Normalized, PlacedNode, StrataLayout, StrataLayoutJSON, ResolvedNode, NodeStyle, DataIssue, import('dtjoy-graph').Resolved]
// 标签规则从核心入口拿得到，选项和 setLabels 收的是同一个类型
export const labels: LabelOptions = { mode: 'auto', layers: { catalog: 'always' }, types: { field: 'hover' }, nodes: { 'ent:a': 'always' }, max: 80 }
export const setLabels = (s: Strata) => s.setLabels(s.labels)
export const select = (e: SelectInfo) => e.node?.layerName ?? e.source
export function updateRevision(s: Strata, data: StrataData, options: import('dtjoy-graph').SetDataOptions = { cooperative: true, view: { selected: null } }) {
  s.setData(data, options)
  const stop: boolean = s.cancelLayout()
  const elapsed: Readonly<import('dtjoy-graph').LayoutTimings> | undefined = s.layoutInfo?.timings
  return { stop, elapsed }
}
export const updateLabel = (s: Strata): number => s.updateNodeLabels({ 'tbl:orders': { en: 'Orders' } })
export const motionOptions: StrataOptions = { motion: false }
export function animate(s: Strata, root: string) {
  const ripple: RippleApi = s.use(ripplePlugin())
  const options: RippleOptions = { direction: 'incoming', maxHops: 2, duration: 1.5 }
  const off = s.on('motion', (enabled: boolean) => { if (!enabled) ripple.stop() })
  s.setMotion(true)
  const reduced: boolean = s.reducedMotion
  const entrance: boolean = s.replayEntrance()
  const transitioning: boolean = s.transitioning
  const started: boolean = ripple.play(root, options)
  const playing: boolean = ripple.playing
  return { off, reduced, entrance, transitioning, started, playing }
}
// @ts-expect-error 传播动效只从核心入口导出
export type NoHeadlessRipple = typeof import('dtjoy-graph/headless').ripplePlugin
export const indexGraph = (data: StrataData): NeighborhoodIndex => createNeighborhoodIndex(data)
export const neighborhood = (data: StrataData, query: NeighborhoodQuery): NeighborhoodResult => extractNeighborhood(data, query)
export const local: import('dtjoy-graph').NeighborhoodQuery = { root: 'a', direction: 'both', maxHops: 2, maxNodes: 60 }
export const io = [layoutToJSON, layoutFromJSON, registerLocale] as const
// StrataView 不是 any：不存在的字段要报错
// @ts-expect-error 没有这个字段
export const nope: StrataView['nope'] = 1

export type Checks = [typeof Strata, typeof layoutStrata, StrataData, PathApi, DiffApi]
export const auditOnly = [auditPlugin()] as const
export const plugins = [pathPlugin(), diffPlugin({ locale: 'en', wasm: { compute: new URL('https://example.com/compute.wasm'), layout: '/layout.wasm' } })] as const

// 0.2 的命名：shot 的选项、follow、hero、四边的 inset、指针位置都在 pointer 里、路径的 progress
export const naming = (s: Strata, h: HoverInfo, p: PathApi, d: DiffApi) => {
  s.shot('layer', { layer: 'table', duration: 0 })
  s.setInset({ right: 320, top: 48 })
  const follow: boolean = s.setFollow(!s.follow).follow
  p.shot({ duration: 0 })
  d.shot('h1', { duration: 0 })
  return [follow, s.hero.mix, s.view.heroMix, h.pointer.x, p.progress.reached, s.inset.left, s.spread] as const
}
// 状态都是和它同名的 getter；展开的事件和 getter 同名
export const getters = (s: Strata) => {
  const off = s.on('expanded', (ids: string[]) => ids.length)
  const v: StrataView = s.view
  const read: [string | null, string | null, string | null, string[]] = [s.selected, s.focus, s.group, s.expanded]
  return [off, v, read] as const
}
// @ts-expect-error getView() 改成了 getter view
export const oldGetView = (s: Strata) => s.getView()
// @ts-expect-error 事件 expand 改名为 expanded
export const oldExpand = (s: Strata) => s.on('expand', () => {})
// @ts-expect-error 0.1 的 shot(name, layer, duration) 不认了
export const oldShot = (s: Strata) => s.shot('layer', 'table')
// @ts-expect-error 插件不能伪造核心事件
export const noEmit = (ctx: StrataContext) => ctx.emit('hover', null)

// React 入口：按包名解析，组件的 props 类型是全的；插件的接口按 plugins 的顺序交给 onReady
import { createElement, createRef } from 'react'
import 'dtjoy-graph/react/styles.css'
import { LayerList, NodeSearch, type NodeSearchProps, StrataCanvas, useStrataState, type LayerListProps, type StrataCanvasProps, type StrataState } from 'dtjoy-graph/react'
import { PathList, type PathItem } from 'dtjoy-graph/react/path'
import { DiffPanel, changesByLayer } from 'dtjoy-graph/react/diff'
import { AuditPanel, auditItems, type AuditItem } from 'dtjoy-graph/react/audit'
// 渲染器不是公开成员了
// @ts-expect-error renderer 是私有的
export const noRenderer = (s: Strata) => s.renderer

declare const data: StrataData
export const canvas = createElement(StrataCanvas<typeof plugins>, {
  data,
  plugins,
  onReady: (s: Strata, [p, d]: [PathApi, DiffApi]) => {
    p.play([])
    void d.active
    void s.layers
  },
  onExpanded: (ids: string[]) => void ids,
  children: createElement(LayerList, { counts: { onto: 1 } }),
})
// @ts-expect-error onExpand 改名为 onExpanded
export const oldOnExpand: StrataCanvasProps = { data, onExpand: () => {} }
// @ts-expect-error 没有这个 prop
export const badProp: LayerListProps = { nope: 1 }
export const paths: PathItem[] = [{ id: 'p', question: 'q', nodes: [] }]
export type ReactChecks = [StrataCanvasProps, StrataState['hero'], typeof useStrataState, typeof PathList, typeof DiffPanel, typeof changesByLayer, typeof AuditPanel, typeof auditItems, AuditItem]

import { traceImpact, impactPath, type ImpactQuery, type ImpactResult } from 'dtjoy-graph/headless'
export const query: ImpactQuery = { root: 'payments', direction: 'incoming', types: ['maps-to'] }
export const analyze = (d: StrataData): ImpactResult => traceImpact(d, query)
export const evidence = (r: ImpactResult) => impactPath(r, 'payment')
export function configureGraph(s: Strata) {
  s.setLayoutSpec({scope: 'layers', algorithm: 'hierarchy', arrangement: 'side-by-side', alignment: 'none'})
  s.setGroupCollapsed('domain/core', true)
  s.setView({ collapsedGroups: [], expandedLayer: null, pins: {} })
}

import { createImpactReport, readImpactReport, searchNodes, type SearchHit, type ImpactReport } from 'dtjoy-graph/headless'
export const findPayment = (d: StrataData): SearchHit[] => searchNodes(d, {query:'payment', layers:['service']}).hits
import { createGraphPluginHost, navigationHistoryPlugin, type GraphPlugin, type GraphCommandTarget, type NavigationHistory } from 'dtjoy-graph/plugins'
import { graphExpansionPlugin, type GraphExpansion, type GraphFragment } from 'dtjoy-graph/expansion'
import { graphContainerPlugin, type GraphContainers } from 'dtjoy-graph/containers'
import { createWorkspaceSession, restoreWorkspaceSession, type WorkspaceSessionDraft, type WorkspaceSessionState } from 'dtjoy-graph/session'

import { openIndexedDBWorkspaceStorage, type IndexedDBWorkspaceOptions, type IndexedDBWorkspaceRevision } from 'dtjoy-graph/indexeddb'
export async function openOffline(key: string, options: IndexedDBWorkspaceOptions) {
  const store = await openIndexedDBWorkspaceStorage(key, { retainVersions: 10, ...options })
  const session = createWorkspaceSession(await store.load(), store, { watch: store.subscribe })
  const expected = session.getSnapshot()
  const entries: readonly IndexedDBWorkspaceRevision[] = await store.listArchivedVersions()
  if (entries.length) session.restore(expected, (await store.loadArchivedVersion(entries[0].version)).workspace)
  // @ts-expect-error restoring a preview requires a full status object, not just a version string
  session.restore(expected.version, session.editor.snapshot())
  const draft: WorkspaceSessionDraft | null = session.exportDraft(key)
  if (draft) restoreWorkspaceSession(key, draft, store).dispose()
  return () => { session.dispose(); store.close() }
}

export function openSession(initial: WorkspaceVersion, storage: WorkspaceStorage) {
  const session = createWorkspaceSession(initial, storage, { autosave: { delayMs: 200, maxWaitMs: 3000 } })
  const { instance, plugins, editor: workspaceEditor } = session
  const props = { instance, plugins, workspaceEditor, readOnly: false }
  const vue: import('dtjoy-graph/vue/graph').GraphInstanceCanvasProps = props
  const react: import('dtjoy-graph/react/graph').GraphInstanceCanvasProps = props
  const current: WorkspaceSessionState = session.getSnapshot()
  if (current.status === 'conflict') {
    const plan = session.previewMerge(current)
    if (plan.workspace) session.resolve(current, plan.workspace)
  }
  // @ts-expect-error A storage token alone does not identify the local revision used for a merge.
  session.resolve(initial.version, 'remote')
  return { vue, react, session }
}

export function graphInstance(data: StrataData, patch: core.GraphUpdate) {
  const instance: core.GraphInstance = core.createGraphInstance(data)
  const events: core.GraphChange[] = []
  const stop = instance.subscribe(change => events.push(change))
  const state: core.GraphState = instance.update(patch)
  const plugins = createGraphPluginHost(instance)
  const workspaceEditor: core.WorkspaceEditor = plugins.use(core.workspaceEditorPlugin(instance, {historyLimit: 20}))
  const file: core.GraphWorkspace = workspaceEditor.snapshot()
  if (workspaceEditor.dirty && file.schema === 'dtjoy-graph/workspace-v1') workspaceEditor.markSaved(workspaceEditor.revision)
  const containers: GraphContainers = plugins.use(graphContainerPlugin(workspaceEditor))
  containers.canApply({ action: 'group', ids: ['pay'] })
  const expansion: GraphExpansion = plugins.use(graphExpansionPlugin({
    async load(id, { signal }): Promise<GraphFragment> {
      const response = await fetch('/neighbors/' + encodeURIComponent(id), { signal })
      return response.json()
    },
  }))
  expansion.status('root')
  const navigation: NavigationHistory = plugins.use(navigationHistoryPlugin())
  const plugin: GraphPlugin<{ revision(): number }> = { name: 'revision', install(ctx) {
    const signal: AbortSignal = ctx.signal
    signal.throwIfAborted()
    ctx.command({ id: 'clear', label: 'Clear', shortcut: 'Alt+J', menu: ['node', 'canvas'], toolbar: false,
      enabled: (state, target) => target?.kind === 'node' || !!state.selectedIds.length,
      run: (_, target) => ctx.update({ selectedIds: target?.kind === 'node' ? [target.id] : [] }) })
    return { revision: () => ctx.getSnapshot().revision }
  } }
  const revision: number = plugins.use(plugin).revision()
  const target: GraphCommandTarget = { kind: 'canvas' }
  if (plugins.menu(target)[0]?.enabled) void plugins.run('clear', target)
  const props = {instance, plugins, workspaceEditor, commandPalette: true, incremental: true, motion: true,
    moveSubtrees: true, showContainers: true, containerDrop: {containers, layout: {columns: 2}}}
  const react: import('dtjoy-graph/react/graph').GraphInstanceCanvasProps = props
  const vue: import('dtjoy-graph/vue/graph').GraphInstanceCanvasProps = {...props, mode:'2d'}
  // @ts-expect-error Graph plugins require a shared graph instance.
  const invalid: import('dtjoy-graph/react/graph').GraphCanvasProps = {data, plugins}
  // @ts-expect-error Container transactions require a shared graph instance.
  const invalidDrop: import('dtjoy-graph/vue/graph').GraphCanvasProps = {data, containerDrop: {containers}}
  void invalidDrop
  return {react,vue,events,state,stop,navigation,plugins,revision,invalid}
}

export function containerLayout(data: StrataData, boxes: ReadonlyMap<string, core.WorkspaceBox>,
  handle: import('dtjoy-graph/vue/graph').GraphCanvasHandle | import('dtjoy-graph/react/graph').GraphCanvasHandle) {
  const plan: core.WorkspaceContainerLayoutResult = core.layoutWorkspaceContainer(data, boxes, 'flow')
  const preview: typeof plan | null = handle.arrangeContainer('flow', { gap: 32, preview: true })
  return { plan, preview }
}

export function liveMetrics(data: StrataData, row: core.WorkspaceMetricUpdate) {
  const metrics: core.WorkspaceMetricStore = core.createWorkspaceMetricStore(data)
  const snapshot: core.WorkspaceMetricSnapshot = metrics.apply([row])
  const reading: core.WorkspaceMetric | undefined = snapshot.get(row.id)
  const react: import('dtjoy-graph/react/graph').GraphCanvasProps = {data,metrics,renderBadge:p => p.metric?.value}
  const vue: import('dtjoy-graph/vue/graph').GraphCanvasProps = {data,metrics}
  return {react,vue,card:reading && core.workspaceMetricCard(reading)}
}

export function edgeEditing(data: StrataData, view: core.WorkspaceView, id: string) {
  const edit: core.WorkspaceEdgeEdit = { style:{ pattern:'dashed', width:2 }, waypoints:[{x:80,y:120}] }
  const result = core.editWorkspaceEdges(data, view.edgeStyles, [id], edit)
  const onEdgeEdit = (change: core.WorkspaceEdgeResult) => ({data:change.data, view:{ ...view, edgeStyles:change.edgeStyles }})
  const react: import('dtjoy-graph/react/graph').GraphCanvasProps = {data,view,readOnly:false,edgeTools:true,onEdgeEdit}
  const vue: import('dtjoy-graph/vue/graph').GraphCanvasProps = {data,...view,readOnly:false,edgeTools:true,onEdgeEdit}
  return { react, vue, result }
}
export function batchSelection(data: StrataData, view: core.WorkspaceView, ids: string[],
  handle: import('dtjoy-graph/react/workspace').WorkspaceCanvasHandle | import('dtjoy-graph/vue/workspace').WorkspaceCanvasHandle) {
  const edit: core.WorkspaceSelectionEdit = {
    frame: { action:'create', title:'Services', color:'#118866' }, style:{ shape:'round', color:null }, locked:true,
  }
  const preview = handle.editSelection(edit, { preview:true })
  const result: core.WorkspaceSelectionResult = core.editWorkspaceSelection(data, view, ids, edit)
  const onSelectionEdit = (change: core.WorkspaceSelectionResult): core.WorkspaceView => ({ ...view, ...change.changes })
  const react: import('dtjoy-graph/react/graph').GraphCanvasProps = {data,view,readOnly:false,selectionTools:true,onSelectionEdit}
  const vue: import('dtjoy-graph/vue/graph').GraphCanvasProps = {data,...view,readOnly:false,selectionTools:true,onSelectionEdit}
  return { react, vue, result, preview }
}
export function restoreGraph(data: StrataData, handle: import('dtjoy-graph/react/graph').GraphCanvasHandle |
  import('dtjoy-graph/vue/graph').GraphCanvasHandle): Promise<boolean> {
  const view: core.GraphViewSnapshot | null = handle.captureView()
  if (!view) return Promise.resolve(false)
  const camera: core.WorkspaceCamera | null = handle.getCamera()
  handle.setCamera(camera)
  return handle.restoreView(core.resolveGraphView(data, core.readGraphView(view)))
}
export function filterGraph(data: StrataData) {
  const filter: import('dtjoy-graph/headless').WorkspaceFilter = {
    roots:['pay','order'], direction:'incoming', maxHops:2, types:['api'], relationTypes:['call'],
  }
  const projection: core.WorkspaceFilterResult = core.filterWorkspace(data,filter)
  const onFilterChange = (next:core.WorkspaceFilter | null) => next?.roots
  const react: import('dtjoy-graph/react/graph').GraphCanvasProps = {data,bookmarks:true,filterable:true,filter,onFilterChange}
  const vue: import('dtjoy-graph/vue/graph').GraphCanvasProps = {data,bookmarks:{storageKey:'orders'},filterable:true,filter,'onUpdate:filter':onFilterChange}
  const flatReact: import('dtjoy-graph/react/workspace').WorkspaceCanvasProps = {data,projection}
  const flatVue: import('dtjoy-graph/vue/workspace').WorkspaceCanvasProps = {data,projection}
  return {react,vue,flatReact,flatVue,distance:projection.distances.get('order')}
}
export function searchGraph(data: StrataData) {
  const search = { from:'checkout', fuzzy:true }
  const onLocate = (result: core.WorkspaceLocation | null) => result?.path?.relations
  const react: import('dtjoy-graph/react/graph').GraphCanvasProps = {data, search, onLocate}
  const vue: import('dtjoy-graph/vue/graph').GraphCanvasProps = {data, search, onLocate}
  const hit = searchNodes(data, {query:'rfnd', fuzzy:true}).hits[0]
  return {react, vue, result:core.locateWorkspaceNode(data,hit.id,{from:search.from,collapsedIds:['settle']})}
}
export const roundtrip = (d: StrataData): ImpactReport => readImpactReport(createImpactReport(d, query, 'v1', 'payment'), d, 'v1')
export const locate = (s: Strata, ids: readonly string[]) => s.fitNodes(ids)

export const searchProps: NodeSearchProps = { data, defaultValue: { layer: 'service' }, onPick: hit => void hit.id }
export const search = createElement(NodeSearch, searchProps)
export const strategy = (s: Strata): 'reuse' | 'full' | 'insert' | 'injected' | undefined => s.layoutInfo?.strategy

import { impactBadgesPlugin, type ImpactBadgesApi } from 'dtjoy-graph'
import { compareImpact, groupImpact, type ImpactDiff, type ImpactGroup } from 'dtjoy-graph/headless'
export const compare = (before: ImpactResult, after: ImpactResult): ImpactDiff => compareImpact(before, after)
export const grouped = (d: StrataData, result: ImpactResult): ImpactGroup[] => groupImpact(d, result, 'domain')
export const marks = (s: Strata): ImpactBadgesApi => s.use(impactBadgesPlugin())

// 两个公开入口的分析索引、查询参数和结果类型可以互换。
import * as core from 'dtjoy-graph'
import {
  createAnalysisIndex, shortestPath, findCycles,
  type GraphAnalysisIndex, type GraphPath, type GraphCycle,
  type ShortestPathQuery, type CycleOptions, type AnalysisImpactQuery,
} from 'dtjoy-graph/headless'

export function checkAnalysis(graph: StrataData) {
  const index: GraphAnalysisIndex = core.createAnalysisIndex(graph)
  const other: core.GraphAnalysisIndex = createAnalysisIndex(graph)
  const forward: ShortestPathQuery = { source: 'dashboard', target: 'payments' }
  const both: core.ShortestPathQuery = { ...forward, direction: 'both', types: ['reads'] as const }
  const filtered: CycleOptions = { types: ['reads'] as const }
  const all: core.CycleOptions = {}
  const incoming: AnalysisImpactQuery = { root: 'payments', direction: 'incoming' }
  const bounded: core.AnalysisImpactQuery = { ...incoming, maxHops: 2, maxResults: 10 }
  const path: GraphPath | null = core.shortestPath(graph, forward)
  const back: core.GraphPath | null = shortestPath(graph, both)
  const cycles: GraphCycle[] = core.findCycles(graph, filtered)
  const loops: core.GraphCycle[] = findCycles(graph)
  const affected: ImpactResult = index.impact(bounded)
  const witness: GraphPath = cycles[0].witness
  const evidence: string[] = witness.relations
  const members: string[] = loops[0].members
  // @ts-expect-error A shortest path may be unreachable.
  const reachable: GraphPath = other.shortestPath(forward)
  // @ts-expect-error Impact queries require one traversal direction.
  index.impact({ root: 'payments', direction: 'both' })
  return { path, back, cycles, loops, affected, evidence, members, reachable,
    selected: index.shortestPath(both), groups: other.cycles(all), limited: other.impact(query) }
}

import { createGraphEditor, type GraphEdit, type GraphEditor, type GraphEditorOptions } from 'dtjoy-graph/headless'

export function checkEditor(graph: StrataData) {
  const options: GraphEditorOptions = {
    historyLimit: 5,
    beforeCommit(next) {
      if (next.nodes.length > 100) throw new RangeError('Node limit reached')
    },
  }
  const noHistory: core.GraphEditorOptions = { historyLimit: 0 }
  const editor: GraphEditor = core.createGraphEditor(graph, options)
  const other: core.GraphEditor = createGraphEditor(graph, noHistory)
  const add: core.GraphEdit = { type: 'addNode', node: { id: 'billing', label: 'Billing', layer: 'service' } }
  const edits: readonly GraphEdit[] = [
    add,
    { type: 'updateNode', id: 'billing', changes: { label: { en: 'Billing' } } },
    { type: 'addRelation', relation: { id: 'bill', source: 'dashboard', target: 'billing' } },
    { type: 'updateRelation', id: 'bill', changes: { id: 'invoice', type: 'reads' } },
    { type: 'removeRelation', id: 'invoice' },
    { type: 'removeNode', id: 'billing' },
  ]
  const current: StrataData = editor.data
  const batch: StrataData = editor.apply(edits)
  const single: StrataData = other.apply(add)
  const history: [boolean, boolean] = [editor.canUndo, editor.canRedo]
  const restored: StrataData = editor.undo()
  const replayed: StrataData = editor.redo()
  // @ts-expect-error Node ids are immutable.
  editor.apply({ type: 'updateNode', id: 'billing', changes: { id: 'new-id' } })
  // @ts-expect-error Only edits and history operations replace the current snapshot.
  editor.data = graph
  return { current, batch, single, history, restored, replayed }
}

import {
  createGraphWorkspace, readGraphWorkspace, type GraphWorkspace, type WorkspaceView,
  type WorkspacePosition, type WorkspaceNodeStyle, type WorkspaceEdgeStyle,
  type WorkspaceFrame, type WorkspaceTheme,
} from 'dtjoy-graph/headless'

export function checkWorkspace(graph: StrataData, input: unknown) {
  const position: WorkspacePosition = { x: 12.5, y: -8 }
  const style: core.WorkspaceNodeStyle = { color: '#0369ad', shape: 'pill' }
  const view: WorkspaceView = {
    positions: new Map([['billing', position]]),
    nodeStyles: new Map([['payments', style]]),
  }
  const saved: GraphWorkspace = core.createGraphWorkspace(graph, view)
  const partial: core.GraphWorkspace = createGraphWorkspace(graph, { nodeStyles: view.nodeStyles })
  const frame: WorkspaceFrame = { title: 'Checkout', color: '#0369ad', members: ['billing', 'payments'] }
  const edge: core.WorkspaceEdgeStyle = { pattern: 'dashed', width: 2.5, flow: 'normal', color: '#123abc' }
  const theme: WorkspaceTheme = 'ocean'
  const extended: GraphWorkspace = createGraphWorkspace(graph, {
    ...view, theme,
    frames: new Map([['checkout', frame]]),
    edgeStyles: new Map([['billing|calls|payments', edge]]),
  })
  const schema: 'dtjoy-graph/workspace-v1' = saved.schema
  const ids: string[] = partial.nodeStyles.map(item => item.id)
  const restored: { data: StrataData; view: core.WorkspaceView } = readGraphWorkspace(input)
  const point: core.WorkspacePosition | undefined = restored.view.positions.get('billing')
  const paint: WorkspaceNodeStyle | undefined = core.readGraphWorkspace(saved).view.nodeStyles.get('payments')
  const palette: core.WorkspaceTheme | undefined = extended.theme
  const group: core.WorkspaceFrame | undefined = restored.view.frames?.get('checkout')
  const line: WorkspaceEdgeStyle | undefined = restored.view.edgeStyles?.get('billing|calls|payments')
  const frameIds: string[] | undefined = extended.frames?.map(item => item.id)
  const relationIds: string[] | undefined = extended.edgeStyles?.map(item => item.id)
  restored.view.nodeStyles.set('billing', { template: 'compact', icon: 'service' })
  // @ts-expect-error Workspace views are keyed by node id, unlike the serialized arrays.
  createGraphWorkspace(graph, { positions: saved.positions })
  // @ts-expect-error Workspace node shapes are restricted to the supported card shapes.
  restored.view.nodeStyles.set('billing', { shape: 'triangle' })
  // @ts-expect-error Workspace icons use the built-in icon names.
  restored.view.nodeStyles.set('billing', { icon: 'custom' })
  // @ts-expect-error Edge flow is a named setting.
  restored.view.edgeStyles?.set('billing|calls|payments', { flow: 1 })
  return { schema, ids, point, paint, saved, partial, empty: createGraphWorkspace(graph),
    palette, group, line, frameIds, relationIds }
}

import { createWorkspaceHistory, WorkspaceHistoryError, type WorkspaceHistory, type WorkspaceHistoryOptions } from 'dtjoy-graph/headless'
export function workspaceChanges(initial: GraphWorkspace, next: GraphWorkspace) {
  const options: WorkspaceHistoryOptions = { historyLimit: 3, canChange: change => change.kind !== 'redo' }
  const history: WorkspaceHistory = core.createWorkspaceHistory(initial, options)
  const independent: core.WorkspaceHistory = createWorkspaceHistory(initial)
  const revision: number = history.commit(next, history.revision)
  history.markSaved(revision)
  const restored: GraphWorkspace = independent.snapshot()
  const dirty: boolean = history.dirty
  // @ts-expect-error A change needs an expected revision.
  history.commit(next)
  return { restored, dirty, stale: (e: unknown) => e instanceof WorkspaceHistoryError && e.code === 'stale' }
}

import {
  createHttpWorkspaceStorage, createWorkspaceSync, mergeGraphWorkspaces,
  type HttpWorkspaceStorageOptions, type WorkspaceStorage, type WorkspaceVersion, type WorkspaceSaveResult,
  type WorkspaceSync, type WorkspaceSyncState, type WorkspaceMergeConflict, type WorkspaceMergeResult,
} from 'dtjoy-graph/headless'
export async function syncWorkspace(url: string, draft: GraphWorkspace, headers: Readonly<Record<string, string>>) {
  const options: HttpWorkspaceStorageOptions = { fetch, headers }
  const custom: core.HttpWorkspaceStorageOptions = { fetch: (endpoint, init) => fetch(endpoint, init) }
  const storage: WorkspaceStorage = core.createHttpWorkspaceStorage(url, options)
  const alternate: core.WorkspaceStorage = createHttpWorkspaceStorage(url, custom)
  const initial: WorkspaceVersion = await alternate.load()
  const base: core.WorkspaceVersion = initial
  const sync: WorkspaceSync = core.createWorkspaceSync(base, storage, draft)
  const independent: core.WorkspaceSync = createWorkspaceSync(initial, alternate)
  const stop: () => void = sync.subscribe(() => void sync.snapshot().status)
  sync.edit(draft)
  await sync.save()
  const state: WorkspaceSyncState = sync.snapshot()
  const other: core.WorkspaceSyncState = independent.snapshot()
  const status: 'ready' | 'saving' | 'loading' | 'conflict' | 'denied' | 'error' = state.status
  if (state.remote) {
    const pending: WorkspaceMergeResult = core.mergeGraphWorkspaces(state.base.workspace, state.local, state.remote.workspace)
    const fields: WorkspaceMergeConflict[] = pending.conflicts
    const choices: ReadonlyMap<string, 'local' | 'remote'> =
      new Map(fields.map((field: core.WorkspaceMergeConflict) => [field.key, 'local'] as const))
    const merged: core.WorkspaceMergeResult = mergeGraphWorkspaces(state.base.workspace, state.local, state.remote.workspace, choices)
    const invalid: string | undefined = merged.invalid
    if (merged.workspace && !invalid) sync.resolve(merged.workspace)
    // @ts-expect-error Only local and remote are valid choices.
    mergeGraphWorkspaces(draft, draft, draft, new Map([['field', 'neither']]))
  }
  await independent.refresh()
  stop()
  const result: WorkspaceSaveResult = await storage.save(draft, initial.version)
  const outcome: core.WorkspaceSaveResult = result
  const token: string | undefined = outcome.status === 'saved' ? outcome.version
    : outcome.status === 'conflict' ? outcome.current.version : undefined
  // @ts-expect-error Unconditional storage writes are not part of the interface.
  storage.save(draft)
  // @ts-expect-error HTTP headers contain only strings.
  createHttpWorkspaceStorage(url, { headers: { Authorization: 1 } })
  return { status, token, other }
}

import { layoutWorkspace, type WorkspaceLayout, type WorkspaceLayoutOptions } from 'dtjoy-graph/headless'
import {
  createWorkspaceLayoutRunner, type WorkspaceLayoutRunner, type WorkspaceLayoutRunnerOptions, type WorkspaceLayoutResult,
  createWorkspacePatchStore, type WorkspacePatchStore, type WorkspacePatchResult, type WorkspacePatchStats,
  workspaceTokens, type WorkspaceTokens as HeadlessTokens,
} from 'dtjoy-graph/headless'
export type WorkerModule = typeof import('dtjoy-graph/workspace-worker')
import {
  WorkspaceCanvas, WorkspaceOverview, type WorkspaceCanvasHandle, type WorkspaceCanvasProps, type WorkspaceNodeRenderProps,
  type WorkspaceEdgeRenderProps, type WorkspaceTokens, type WorkspaceOverviewProps, type WorkspaceOverviewMetrics, type WorkspaceOverviewLOD,
} from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'

import {
  alignWorkspace, snapWorkspace, createWorkspaceRouter, createSmartWorkspaceRouter, copyWorkspaceSelection, workspaceNodeTemplates, resolveWorkspaceOverlaps,
  type WorkspaceBox, type WorkspaceGuide, type WorkspaceAlignment, type WorkspaceSnapResult,
  type WorkspaceRouter, type WorkspaceRouting, type WorkspaceRoute, type WorkspaceCopy, type WorkspaceNodeTemplate,
} from 'dtjoy-graph/headless'

export function workspaceTools(graph: StrataData, boxes: ReadonlyMap<string, WorkspaceBox>, ids: readonly string[]) {
  const commands: WorkspaceAlignment[] = ['left', 'center', 'right', 'top', 'middle', 'bottom', 'distributeX', 'distributeY']
  const align: core.WorkspaceAlignment = commands[0]
  const sameBoxes: ReadonlyMap<string, core.WorkspaceBox> = boxes
  const options: core.WorkspaceOverlapOptions = { ids, lockedIds:['a'], gap:12 }
  const resolved: core.WorkspaceOverlapResult = resolveWorkspaceOverlaps(sameBoxes, options)
  // @ts-expect-error Clearance uses canvas units.
  core.resolveWorkspaceOverlaps(boxes, { gap:'12px' })
  const positions: Map<string, WorkspacePosition> = core.alignWorkspace(sameBoxes, ids, align)
  const routing: WorkspaceRouting = 'smart'
  const routeSmart: core.WorkspaceSmartRouter = createSmartWorkspaceRouter(graph, boxes)
  const smart: core.WorkspaceSmartRoute = routeSmart(graph.relations[0])
  const view: WorkspaceView = { positions, routing, nodeStyles: new Map() }
  const saved: GraphWorkspace = createGraphWorkspace(graph, view)
  const mode: core.WorkspaceRouting | undefined = saved.routing
  const router: WorkspaceRouter = core.createWorkspaceRouter(boxes)
  const other: core.WorkspaceRouter = createWorkspaceRouter(boxes)
  const route: WorkspaceRoute = other('a', 'b', -12)
  const second: core.WorkspaceRoute = router('b', 'a')
  const points: WorkspacePosition[] = [...route.points, route.end]
  const path: [string, number, number, number, boolean] = [route.d, route.angle, route.x, route.y, route.blocked]
  const snap: WorkspaceSnapResult = core.snapWorkspace(boxes, ids, { x: 3, y: 5 }, 6)
  const next: core.WorkspaceSnapResult = snapWorkspace(boxes, ids, snap.delta)
  const guides: WorkspaceGuide[] = next.guides
  const line = ({ axis, value, from, to }: core.WorkspaceGuide): ['x' | 'y', number, number, number] => [axis, value, from, to]
  const copy: WorkspaceCopy = core.copyWorkspaceSelection(graph, view, ids)
  const another: core.WorkspaceCopy = copyWorkspaceSelection(graph, view, ids, ' II')
  const edits: GraphEdit[] = copy.edits
  const templates: WorkspaceNodeTemplate[] = core.workspaceNodeTemplates()
  const first: core.WorkspaceNodeTemplate = workspaceNodeTemplates('zh-CN')[0]
  view.nodeStyles.set('a', first.style)
  // @ts-expect-error Unsupported routing mode.
  core.createGraphWorkspace(graph, { routing: 'straight' })
  // @ts-expect-error A map of points has no dimensions for edge routing.
  createWorkspaceRouter(positions)
  // @ts-expect-error Command names are checked in the headless entry too.
  alignWorkspace(boxes, ids, 'justify')
  return { mode, smart, path, points, second, guides: guides.map(line), another, edits, templates,
    resolved, aligned: alignWorkspace(boxes, copy.ids, align), copied: createGraphWorkspace(createGraphEditor(graph).apply(edits), copy.view) }
}

export async function runLayout(graph: StrataData, factory: () => Worker) {
  const options: WorkspaceLayoutRunnerOptions = { createWorker: factory, timeoutMs: 5000 }
  const browserOptions: core.WorkspaceLayoutRunnerOptions = options
  const runner: WorkspaceLayoutRunner = core.createWorkspaceLayoutRunner(options)
  const local: core.WorkspaceLayoutRunner = createWorkspaceLayoutRunner()
  const response: WorkspaceLayoutResult = await runner.run(graph, { mode: 'grid' })
  const fallback: core.WorkspaceLayoutResult = await local.run(graph)
  const backend: 'worker' | 'main' = response.engine
  const positions: Map<string, WorkspacePosition> = response.positions
  runner.dispose()
  local.dispose()
  // @ts-expect-error A factory must return a dedicated Worker.
  createWorkspaceLayoutRunner({ createWorker: () => 'worker.js' })
  return { backend, positions, fallback, browserOptions }
}

export function patchGraph(graph: StrataData) {
  const store: WorkspacePatchStore = core.createWorkspacePatchStore(graph)
  const other: core.WorkspacePatchStore = createWorkspacePatchStore(graph)
  const result: WorkspacePatchResult = store.apply({ type: 'updateNode', id: 'pay', changes: { label: 'Payments' } }, store.revision)
  const applied: core.WorkspacePatchResult = other.apply([], 0)
  const stats: WorkspacePatchStats = result.stats
  const previous: core.WorkspacePatchStats = applied.stats
  const changes: number[] = [stats.nodesAdded, stats.nodesUpdated, stats.nodesRemoved,
    stats.relationsAdded, stats.relationsUpdated, stats.relationsRemoved]
  const tokens: HeadlessTokens = core.workspaceTokens('ocean', true)
  const palette: core.WorkspaceTokens = workspaceTokens('orchid', false, tokens)
  // @ts-expect-error Each patch must name the expected revision.
  store.apply([])
  return { changes, previous, palette, node: store.getNode('pay'), edge: store.getRelation('call'), data: store.snapshot() }
}

export function workspaceLayout(graph: StrataData) {
  const fold:core.WorkspaceFold = core.foldWorkspace(graph,['payments'])
  const update = (ids:string[]) => core.foldWorkspace(graph, ids)
  const react:WorkspaceCanvasProps = { data:graph, collapsedIds:fold.collapsedIds, onCollapsedChange:update }
  const vue:import('dtjoy-graph/vue/workspace').WorkspaceCanvasProps = {
    data:graph, collapsedIds:fold.collapsedIds, 'onUpdate:collapsedIds':update,
  }
  void [react,vue]
  // @ts-expect-error Collapsed ids must be an array.
  core.foldWorkspace(graph,'payments')
  const gridMode: core.WorkspaceLayout = 'grid'
  const radialMode: WorkspaceLayout = 'radial'
  const grid: WorkspaceLayoutOptions = { mode: gridMode, gapX: 240, gapY: 140 }
  const radial: core.WorkspaceLayoutOptions = { mode: radialMode, root: 'payments', direction: 'TB' }
  const positions: Map<string, WorkspacePosition> = core.layoutWorkspace(graph, grid)
  const alternate: Map<string, core.WorkspacePosition> = layoutWorkspace(graph, radial)
  const direction: core.WorkspaceDirection = 'BT'
  layoutWorkspace(graph, { mode: 'force', direction, previous: positions })
  core.layoutWorkspace(graph, { mode: 'tree', direction: 'RL' })
  // @ts-expect-error Unsupported layout mode.
  layoutWorkspace(graph, { mode: 'free' })
  // @ts-expect-error Workspace directions are axis-aligned.
  core.layoutWorkspace(graph, { direction: 'diagonal' })
  return { positions, alternate, defaults: layoutWorkspace(graph) }
}

export function workspaceCanvas(graph: StrataData, view: WorkspaceView) {
  const handleRef = createRef<WorkspaceCanvasHandle>()
  const apply = (handle: WorkspaceCanvasHandle) => {
    const moved: boolean = handle.nudge(1, -2)
    const focused: boolean = handle.focusNode('payments',{duration:360})
    const aligned: boolean = handle.align('distributeY')
    const plan: import('dtjoy-graph/react/workspace').WorkspaceOverlapResult = handle.resolveOverlaps({ preview:true })
    const visible: Map<string, WorkspacePosition> = handle.getPositions()
    handle.fit()
    // @ts-expect-error A canvas handle accepts only the alignment commands.
    handle.align('justify')
    return { moved, focused, aligned, visible, plan, report:handle.getRoutingReport() }
  }
  const tokens: WorkspaceTokens = {
    background: '#ffffff', grid: '#eeeefe', card: '#f4faff', border: '#aaccee', text: '#001122',
    muted: '#668899', accent: '#2255cc', active: '#1144aa', edge: '#6699cc',
    layerColors: ['#0369ad', '#86efac'] as const,
  }
  const props: WorkspaceCanvasProps = {
    data: graph, view, locale: 'zh-CN', readOnly: true, selectedIds: ['payments'] as const,
    motion: { layout:300, enter:150, exit:120, transition:520, flow:true } satisfies import('dtjoy-graph/react/workspace').WorkspaceMotionOptions,
    extensions: {
      nodes: new Map([['service', {
        render: p => createElement('text', null, p.name),
        spatial: p => ({ color:p.color, label:p.name, ring:p.highlighted, scale:p.selected ? 2 : 1 }),
      }]]),
      edges: new Map([['calls', {
        style: { pattern: 'dashed', width: 2 },
        overlay: p => createElement('path', {d:p.path, strokeWidth:p.strokeWidth}),
        spatial: p => ({ arc:p.highlighted ? 2 : 1, width:p.selected ? 4 : 2 }),
        label: p => createElement('text', null, p.label),
        onActivate: p => !p.readOnly && p.relation.source !== p.id,
      }]]),
    } satisfies import('dtjoy-graph/react/workspace').WorkspaceExtensions,
    handleRef, routing: 'orthogonal', snap: true, snapThreshold: 6,
    tokens, layout: { mode: 'layered', direction: 'LR' },
    renderNode({ node, width, height, selected, name, small }: WorkspaceNodeRenderProps) {
      return createElement('text', { id: node.id, x: width / 2, y: height / 2, opacity: selected ? 1 : 0.8 }, small ? node.id : name)
    },
    renderBadge: ({ selected, name, color }: WorkspaceNodeRenderProps) => selected ? createElement('text', {fill:color}, name) : null,
    renderNodeActions: ({ name, locked, readOnly, collapsed }) =>
      createElement('button', {type:'button', disabled:readOnly || locked}, collapsed ? 'Expand' : name),
    renderEdgeLabel({ relation, id, label, width, height, selected, near, small, style }: WorkspaceEdgeRenderProps) {
      return createElement('text', { id, x: width / 2, y: height / 2, opacity: selected || near ? 1 : 0.6, fill: style?.color },
        small ? relation.target : label)
    },
  }
  return [createElement(WorkspaceCanvas, {data: graph}), createElement(WorkspaceCanvas, props), apply]
}
// @ts-expect-error The workspace needs a graph.
export const missingWorkspaceData: WorkspaceCanvasProps = { readOnly: true }
// @ts-expect-error The workspace locale is restricted to the supported languages.
export const badWorkspaceLocale: WorkspaceCanvasProps = { data, locale: 'unknown' }
// @ts-expect-error A snap threshold is measured in CSS pixels.
export const badSnapThreshold: WorkspaceCanvasProps = { data, snapThreshold: '6px' }

export function overview(graph: StrataData) {
  const positions: ReadonlyMap<string, WorkspacePosition> = layoutWorkspace(graph)
  const metrics = (m: WorkspaceOverviewMetrics): number[] =>
    [m.layoutMs, m.drawMs, m.visibleNodes, m.drawnEdges, m.zoom, m.drawnLabels, m.nodeCandidates, m.edgeCandidates]
  const lod: WorkspaceOverviewLOD = { detailZoom: 0.25, maxEdges: 500, maxLabels: 64 }
  const props: WorkspaceOverviewProps = {
    data: graph, locale: 'en', light: true, selectedId: 'payments', positions, lod,
    focusId: 'billing', focusKey: 2, showLabels: true, showEdges: true, layerColors: ['#0369ad'] as const,
    className: 'network', style: { height: 480 },
    layout: { mode: 'radial', root: 'payments' },
    onSelect: id => void id.toUpperCase(),
    onMetrics: value => void metrics(value),
  }
  return [createElement(WorkspaceOverview, { data: graph }), createElement(WorkspaceOverview, props)]
}
// @ts-expect-error An overview requires graph data.
export const missingOverviewData: WorkspaceOverviewProps = {}
// @ts-expect-error The overview uses a single selected node id.
export const badOverviewSelection: WorkspaceOverviewProps = { data, selectedId: ['payments'] }
