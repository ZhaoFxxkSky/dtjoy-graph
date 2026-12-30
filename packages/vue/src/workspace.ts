import {
  computed, defineComponent, h, onBeforeUnmount, shallowRef, toRaw, watch, watchPostEffect,
  type ComponentPublicInstance, type PropType, type PublicProps, type VNode,
} from 'vue'
import {
  pickText, arrowStep, relationId, alignWorkspace, snapWorkspace, layoutWorkspace, incrementalWorkspaceLayout, type WorkspaceCamera,
  foldWorkspace, visiblePositions, movingNodes, containerOutlines, restoreHidden, foldControl, animateWorkspaceFold, cancelWorkspaceFocus, type WorkspaceFocusOptions,
  resolveWorkspaceOverlaps, type WorkspaceOverlapOptions, type WorkspaceOverlapResult,
  arrangeContainer, beginContainerDrag, containerDropLabel, type WorkspaceContainerDrop, type WorkspaceContainerHandle,
  createWorkspaceRouter, workspacePortRoute, workspaceVariables, workspaceBusinessCard, workspaceMetricCard, type WorkspaceMetricStore,
  createSmartWorkspaceRouter, type WorkspaceRouting, type WorkspaceSmartRoute,
  workspaceBusinessText as businessText, type WorkspaceBusinessCard,
  type NodeSpec, type StrataData, type WorkspaceAlignment, type WorkspaceFilterResult,
  type WorkspaceGuide, type WorkspaceLayoutOptions, type WorkspaceTokens, type WorkspaceEdgeStyle,
  type WorkspaceFrame, type WorkspaceNodeStyle, type WorkspacePosition, type WorkspaceConnectionRules,
  type WorkspaceConnectionIssue, type WorkspacePortSelection,
  selectionEditor, type WorkspaceSelectionHandle, type WorkspaceSelectionResult,
  edgeHandles, manualWorkspaceRoute, attachNodeActions, type WorkspaceNodeRenderProps, type WorkspaceEdgeResult,
  activateNode, activateEdge, workspaceEdge, type WorkspaceEdgeRenderProps, type WorkspaceExtensions as Extensions,
  type WorkspaceMotion,
} from '@dtjoy-graph/core/workspace'
import { useWorkspaceMotion } from './workspace-motion.js'
import { drawEdge, drawFrames, fitFrames, frameLayout, trigger, truncate } from './workspace-decorations.js'
import { connectionProps, useWorkspaceConnections } from './workspace-connections.js'
import { useWorkspaceNavigation } from './workspace-minimap.js'
import { common, enabled, controls } from './workspace-controls.js'

export { WorkspaceOverview, type WorkspaceOverviewLOD, type WorkspaceOverviewMetrics, type WorkspaceOverviewProps } from './overview.js'
export type { WorkspaceFocusOptions } from '@dtjoy-graph/core/workspace'
export type { WorkspaceNodeRenderProps } from '@dtjoy-graph/core/workspace'
export type { WorkspaceContainerDrop, WorkspaceContainerLayoutOptions, WorkspaceContainerLayoutResult } from '@dtjoy-graph/core/workspace'
export type { WorkspaceEdgeRenderProps, WorkspaceEdgeOverlayProps } from '@dtjoy-graph/core/workspace'
export type WorkspaceExtensions = Extensions<VNode | VNode[]>
export type { WorkspaceMotion, WorkspaceMotionOptions } from '@dtjoy-graph/core/workspace'
export type {
  WorkspaceSpatialNodeProps, WorkspaceSpatialNodeStyle, WorkspaceSpatialEdgeProps, WorkspaceSpatialEdgeStyle,
} from '@dtjoy-graph/core/workspace'
export { workspaceTokens, type WorkspaceTokens } from '@dtjoy-graph/core/workspace'
export type {
  WorkspaceAlignment, WorkspaceConnectionIssue, WorkspaceConnectionRules, WorkspaceNodePorts, WorkspacePortSelection,
  WorkspaceOverlapOptions, WorkspaceOverlapResult, WorkspaceRouting,
} from '@dtjoy-graph/core/workspace'

export interface WorkspaceCanvasHandle extends WorkspaceSelectionHandle, WorkspaceContainerHandle {
  getCamera(): WorkspaceCamera | null
  setCamera(camera: WorkspaceCamera | null): void
  /** Align movable nodes to the selection or a selected anchor, which may be locked. Distribution ignores the anchor. */
  align(command: WorkspaceAlignment, anchorId?: string): boolean
  /** Separate visible cards, respecting position locks. Preview and read-only calls only return a plan. */
  resolveOverlaps(options?: WorkspaceOverlapOptions & { preview?: boolean }): WorkspaceOverlapResult
  /** Copy the visible positions, including an in-progress drag. */
  getPositions(): Map<string, WorkspacePosition>
  /** Visible smart routes in relation order. The returned rows and obstacle lists are copies. */
  getRoutingReport(): { id: string; blocked: boolean; obstacleIds: string[] }[]
  /** Cancel an active gesture and fit the current layout without moving nodes. */
  fit(): void
  /** Zoom about the viewport centre. Ignore non-positive or non-finite factors. */
  zoom(factor: number): void
  /** Centre a visible node without selecting or moving it. Return false if absent. */
  focusNode(id: string, options?: WorkspaceFocusOptions): boolean
}

export interface WorkspaceCanvasProps {
  /** Read-only result of filterWorkspace on this data. Omit to restore the original view. */
  projection?: WorkspaceFilterResult
  /** A graph or neighborhood of up to 60 nodes and 200 relations. */
  data: StrataData
  layout?: WorkspaceLayoutOptions
  /** Keep committed centers and manual camera position when updating a neighborhood. */
  incremental?: boolean
  /** Drag or nudge a parent together with its unlocked descendants, including folded nodes. */
  moveSubtrees?: boolean
  /** Draw nested bounds for expanded parent nodes of type "container". */
  showContainers?: boolean
  /** Opt into container membership changes on drop. */
  containerDrop?: WorkspaceContainerDrop
  /** Controlled containment folds. Pass [] to show all branches with their toggles. */
  collapsedIds?: readonly string[]
  'onUpdate:collapsedIds'?: (ids: string[]) => void
  /** Override some or all positions. Replace this map to accept a positions event. */
  positions?: ReadonlyMap<string, WorkspacePosition>
  /** Exclude these nodes from position edits while keeping selection and ports available. */
  lockedIds?: readonly string[]
  /** Per-node overrides for the fixed 146 by 60 card. Business cards show status and a metric below the name. */
  nodeStyles?: ReadonlyMap<string, WorkspaceNodeStyle>
  /** Live readings update cards without replacing graph data or positions. */
  metrics?: WorkspaceMetricStore
  /** Per-type SVG content takes precedence over the node slot. The card and ports remain interactive. */
  nodeRenderers?: ReadonlyMap<string, WorkspaceNodeRenderer>
  /** Per-type SVG decorations, card content, edge styles and activation handlers. */
  extensions?: WorkspaceExtensions
  /** Opt in to animated layout and data changes, or disable canvas motion with false. */
  motion?: WorkspaceMotion
  /** Styles keyed by original relation id, including ids generated by relationId. */
  edgeStyles?: ReadonlyMap<string, WorkspaceEdgeStyle>
  /** Frame titles select the visible members and can move them together when editing. */
  frames?: ReadonlyMap<string, WorkspaceFrame>
  /** Show an interactive overview on the right. Off by default. */
  minimap?: boolean
  /** Hide the built-in toolbar while retaining the imperative navigation methods. */
  hideControls?: boolean
  locale?: 'en' | 'zh-CN'
  /** Defaults to true. */
  light?: boolean
  tokens?: WorkspaceTokens
  /** Defaults to true. Selection, panning and zoom remain available. */
  readOnly?: boolean
  /** Curve by default. Smart routing also reports obstructions, including on named port links. */
  routing?: WorkspaceRouting
  /** Enable alignment guides while dragging. Hold Alt to temporarily disable. */
  snap?: boolean
  /** Maximum distance in CSS pixels. Defaults to 6. */
  snapThreshold?: number
  /** Supplying either selection prop controls both. An edge takes precedence. */
  selectedId?: string
  /** Opt in to controlled multi-selection. Overrides selectedId. */
  selectedIds?: readonly string[]
  edgeId?: string
  showLabels?: boolean
  showEdges?: boolean
  onSelect?: (id: string) => void
  onSelectionChange?: (ids: string[]) => void
  /** Adopt result.changes in one update to the controlled view. */
  onSelectionEdit?: (result: WorkspaceSelectionResult) => void
  onEdge?: (id: string) => void
  /** Enables waypoint handles in edit mode. Adopt data and edgeStyles together. */
  onEdgeEdit?: (result: WorkspaceEdgeResult) => void
  /** Enable ports when editing. Named ports are reported in the optional third argument. */
  onConnect?: ((from: string, to: string, ports?: WorkspacePortSelection) => void) | undefined
  /** Optional checks for new directed links. The canvas locale is used by default. */
  connectionRules?: WorkspaceConnectionRules
  onConnectRejected?: (issue: WorkspaceConnectionIssue) => void
  /** Right click or keyboard menu in viewport pixels. An empty hit denotes the canvas background. */
  onMenu?: (x: number, y: number, hit: { node?: string; edge?: string }) => void
  /** Moves preserve hidden positions. Auto layout retains hidden and locked positions. */
  onPositions?: (updates: Map<string, WorkspacePosition> | null) => void
}

export interface WorkspaceCanvasSlots {
  /** SVG content at the center of a node. */
  node?: (props: WorkspaceNodeRenderProps) => VNode[]
  /** SVG children at the center of the routed edge label. */
  'edge-label'?: (props: WorkspaceEdgeRenderProps) => VNode[]
  /** SVG overlay at the top right of the card, including cards with per-type renderers. */
  badge?: (props: WorkspaceNodeRenderProps) => VNode[]
  /** HTML controls for one selected node. Check readOnly before offering edits. */
  'node-actions'?: (props: WorkspaceNodeRenderProps) => VNode[]
}

export type WorkspaceNodeRenderer = (props: WorkspaceNodeRenderProps) => VNode | VNode[]

type Point = WorkspacePosition
type Positions = Map<string, Point>
type View = Point & { w: number, h: number }
const width = 146, height = 60

function guide({ axis, from, to, value }: WorkspaceGuide) {
  const vertical = axis === 'x'
  return h('line', { class:'ec-guide', 'aria-hidden':'true', 'data-axis':axis,
    x1:vertical ? value : from, x2:vertical ? value : to,
    y1:vertical ? from : value, y2:vertical ? to : value,
  })
}

function rect(cls: string | undefined, x: number, y: number, width: number, height: number, rx: number) {
  return h('rect', { class:cls, x, y, width, height, rx })
}

function copyPositions(points: Positions): Positions {
  return new Map(Array.from(points, ([id, p]) => [id, { ...p }]))
}
function inBounds(p: Point) {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) < 1e12 && Math.abs(p.y) < 1e12
}
function boxes(points: Positions) {
  return new Map(Array.from(points, ([id, p]) => [id, { x: p.x, y: p.y, w: width, h: height }]))
}
function moveNodes(points: Positions, ids: readonly string[], delta: Point) {
  const next = new Map(points)
  for (const id of ids) {
    const p = points.get(id)!
    next.set(id, { x: p.x + delta.x, y: p.y + delta.y })
  }
  return next
}

function fit(points: Positions, namedPorts: boolean, routes: { points: readonly Point[] }[]): View {
  const values = [...points.values()]
  const xs = values.map(p => p.x), ys = values.map(p => p.y)
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
  // A return path can extend 36 units beyond a socket, 7 units off the card.
  const margin = namedPorts ? 50 : 24
  const w = Math.max(365, right - left + width + 2 * margin), h = Math.max(330, bottom - top + 188)
  const x = (left + right - w) / 2, y = (top + bottom - h) / 2 - 10
  if (!routes?.length) return { x, y, w, h }
  let x1 = x, y1 = y, x2 = x + w, y2 = y + h
  for (const line of routes) for (const p of line.points) {
    x1 = Math.min(x1, p.x - 24)
    y1 = Math.min(y1, p.y - 24)
    x2 = Math.max(x2, p.x + 24)
    y2 = Math.max(y2, p.y + 24)
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

type Glyph = Exclude<WorkspaceNodeStyle['icon'], 'auto' | undefined>
const glyphs: Record<Glyph, string> = {
  app: 'M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z',
  service: 'm10 2 7 4v8l-7 4-7-4V6zM3 6l7 4 7-4M10 10v8',
  database: 'M3 5a7 3 0 1 1 14 0a7 3 0 1 1-14 0v10a7 3 0 0 0 14 0V5M3 10a7 3 0 0 0 14 0',
  people: 'M4.2 6.5a3.3 3.3 0 1 1 6.6 0a3.3 3.3 0 1 1-6.6 0M2 17v-1a5.5 4 0 0 1 11 0v1m.3-13.5a3 3 0 0 1 0 6M15 12a4 4 0 0 1 3 4v1',
  chart: 'M2 17h16M5 14V9m5 5V3m5 11V6',
  cloud: 'M6 16h9a3.7 3.7 0 1 0-.8-7.3A5.4 5.4 0 0 0 3.6 9.9 3.3 3.3 0 0 0 6 16Z',
}

function cardGlyph(node: NodeSpec, icon: NonNullable<WorkspaceNodeStyle['icon']>) {
  const type = icon === 'auto' ? (node.type === 'table' ? 'database' : node.type) : icon
  const glyph = type && Object.hasOwn(glyphs, type) ? type as Glyph : 'service'
  return h('path', { class: 'ec-glyph', 'data-glyph': glyph, d: glyphs[glyph] })
}

function businessContent({ node, style, name }: WorkspaceNodeRenderProps, card: WorkspaceBusinessCard) {
  const right = style?.shape === 'pill' ? 58 : 61
  const x = -right + (style?.icon ? 21 : 0)
  const value = businessText(card.metricValue, 11, 42)
  const status = businessText(card.status, 10, Math.min(38, right * 2 - value.width - 38))
  const labelX = right - value.width - 4
  const label = businessText(card.metricLabel, 10, labelX + right - status.width - 14)
  return h('g', { class: 'ec-business', 'data-tone': card.tone }, [
    style?.icon && h('g', { transform: `translate(${-right} -18) scale(0.8)` }, [cardGlyph(node, style.icon)]),
    h('text', { class: 'ec-business-title', x, y: -5 }, businessText(name, 13, right - x).text),
    h('circle', { class: 'ec-business-dot', cx: 3 - right, cy: 11.5, r: 3 }),
    h('text', { class: 'ec-business-status', x: 10 - right, y: 15 }, status.text),
    h('text', { class: 'ec-business-label', x: labelX, y: 15, 'text-anchor': 'end' }, label.text),
    h('text', { class: 'ec-business-value', x: right, y: 15, 'text-anchor': 'end' }, value.text),
  ])
}

function cardContent(slot: WorkspaceNodeRenderProps, labels: boolean, business?: WorkspaceBusinessCard) {
  if (business) return [businessContent(slot, business)]
  const { node, style, name, layerName, color } = slot, icon = style?.icon
  const compact = !labels || style?.template === 'compact'
  const detail = !compact && style?.template === 'detail'
  const x = icon ? -31 : -46
  const children: VNode[] = []
  if (icon) {
    children.push(h('g', { transform: 'translate(-60 -10)' }, [
      rect('ec-icon-bg', -4, -4, 28, 28, 8),
      cardGlyph(node, icon),
    ]))
  } else {
    children.push(h('rect', { x: -60, y: -15, width: 4, height: 30, rx: 2, fill: color }))
  }
  children.push(h('text', { class: 'ec-name', x, y: compact ? 5 : detail ? -12 : -3 }, truncate(name, icon ? 11 : 14)))
  if (detail) children.push(h('text', { class: 'ec-detail-id', x, y: 3 }, truncate(node.id, icon ? 12 : 14)))
  if (!compact) children.push(h('text', { class: 'ec-layer', x, y: detail ? 19 : 15 }, truncate(layerName, icon ? 13 : 16)))
  return children
}

// Keep the arrow tip outside the destination card for any approach angle.
function boundary(p: Point, toward: Point) {
  const x = toward.x - p.x, y = toward.y - p.y
  const scale = 1 / Math.max(0.001, Math.abs(x) / (width / 2 + 3), Math.abs(y) / (height / 2 + 3))
  return { x: p.x + scale * x, y: p.y + scale * y }
}

function path(a: Point, b: Point, lane: number) {
  const dx = b.x - a.x, dy = b.y - a.y
  const length = Math.hypot(dx, dy)
  if (!length) {
    const x = a.x + 34, y = a.y - 33
    return { d: 'M' + (a.x + 73) + ' ' + a.y + 'c60 0 23 -80 -39 -33', at: () => ({ x: x + 37, y: y - 12 }),
      angle: 143, end: { x, y } }
  }
  const mid = { x: (a.x + b.x) / 2 - dy * lane / length, y: (a.y + b.y) / 2 + dx * lane / length }
  const start = boundary(a, mid), end = boundary(b, mid)
  const d = 'M' + start.x + ' ' + start.y + ' Q' + mid.x + ' ' + mid.y + ' ' + end.x + ' ' + end.y
  function at(t: number) {
    const u = 1 - t
    return { x: u * u * start.x + 2 * u * t * mid.x + t * t * end.x,
      y: u * u * start.y + 2 * u * t * mid.y + t * t * end.y }
  }
  return { d, end, angle: Math.atan2(end.y - mid.y, end.x - mid.x) * 180 / Math.PI, at }
}

// Long links can span several ranks. Search a bounded set of alternate bends.
function route(a: Point, b: Point, lane: number, nodes: Point[]) {
  const direct = path(a, b, lane)
  if (a === b) return direct
  const direction = lane < 0 ? -1 : 1
  let best = direct, cost = Infinity
  for (const bend of [0, 88, -88, 144, -144, 212, -212]) {
    const line = bend ? path(a, b, lane + direction * bend) : direct
    let blocked = 0
    for (let i = 1; i < 16 && blocked < cost; i++) {
      const p = line.at(i / 16)
      if (nodes.some(n => n !== a && n !== b && Math.abs(p.x - n.x) < width / 2 + 4 && Math.abs(p.y - n.y) < height / 2 + 4)) blocked++
    }
    if (!blocked) return line
    if (blocked < cost) { best = line; cost = blocked }
  }
  return best
}

/** Native Vue SVG canvas for small, editable neighborhoods. */
export const WorkspaceCanvas = defineComponent({
  name: 'WorkspaceCanvas',
  props: {
    ...common, readOnly: enabled, edgeId: String,
    projection: Object as PropType<WorkspaceFilterResult>,
    // GraphCanvas commits node deselection and edge selection in one shared revision.
    graphEdge: Function as PropType<(id: string) => void>,
    collapsedIds: Array as PropType<readonly string[]>,
    'onUpdate:collapsedIds': Function as PropType<(ids: string[]) => void>,
    nodeStyles: Object as PropType<WorkspaceCanvasProps['nodeStyles']>,
    metrics: Object as PropType<WorkspaceMetricStore>,
    nodeRenderers: Object as PropType<WorkspaceCanvasProps['nodeRenderers']>,
    extensions: Object as PropType<WorkspaceExtensions>,
    motion: { type: [Boolean, Object] as PropType<WorkspaceMotion>, default: undefined },
    incremental: Boolean,
    moveSubtrees: Boolean,
    showContainers: Boolean,
    containerDrop: Object as PropType<WorkspaceContainerDrop>,
    edgeStyles: Object as PropType<WorkspaceCanvasProps['edgeStyles']>,
    onEdgeEdit: Function as PropType<WorkspaceCanvasProps['onEdgeEdit']>,
    frames: Object as PropType<WorkspaceCanvasProps['frames']>,
    minimap: Boolean, hideControls: Boolean,
    onMenu: Function as PropType<WorkspaceCanvasProps['onMenu']>,
    ...connectionProps,
    selectedIds: Array as PropType<readonly string[]>,
    lockedIds: Array as PropType<readonly string[]>,
    routing: { type: String as PropType<WorkspaceRouting>, default: 'curve' },
    snap: Boolean, snapThreshold: { type: Number, default: 6 },
  },
  emits: ['select', 'selectionChange', 'selectionEdit', 'edge', 'positions'],
  setup(props, { emit, slots, expose }) {
    const svg = shallowRef<SVGSVGElement | null>(null)
    const actionsHost = shallowRef<HTMLElement | null>(null)
    const metrics = shallowRef(props.metrics?.getSnapshot())
    watchPostEffect(cleanup => {
      const store = props.metrics
      const sync = () => { metrics.value = store?.getSnapshot() }
      sync()
      if (store) cleanup(store.subscribe(sync))
    })
    watchPostEffect(cleanup => {
      if (!actionsHost.value) return
      const dispose = attachNodeActions(actionsHost.value)
      if (dispose) cleanup(dispose)
    })
    const local = shallowRef<Positions>()
    const held = shallowRef<Positions>()
    const draft = shallowRef<Positions>()
    const guides = shallowRef<WorkspaceGuide[]>([])
    const selection = shallowRef<{ selectedIds?: string[], edgeId?: string }>({})
    const controlled = computed(() => props.selectedId !== undefined || props.edgeId !== undefined || props.selectedIds !== undefined)
    const oversized = computed(() => props.data.nodes.length > 60 || props.data.relations.length > 200)
    const readonlyView = computed(() => props.readOnly || !!props.projection)
    const fold = computed(() => !oversized.value && !props.projection && props.collapsedIds !== undefined
      ? foldWorkspace(toRaw(props.data), props.collapsedIds) : undefined)
    const visible = computed(() => props.projection?.data ?? fold.value?.data ?? props.data)
    const generation = shallowRef(0)
    let committed: ReturnType<typeof incrementalWorkspaceLayout> | undefined
    const placement = computed(() => props.incremental && !oversized.value && props.data.nodes.length
      ? incrementalWorkspaceLayout(toRaw(props.data), props.layout, props.positions ?? local.value, committed, generation.value, props.showContainers)
      : undefined)
    watchPostEffect(() => { committed = placement.value })
    const automatic = computed(() => oversized.value || !props.data.nodes.length
      ? new Map<string, Point>() : layoutWorkspace(toRaw(props.data), props.layout))
    const allPositions = computed(() => {
      if (placement.value) return placement.value.positions
      const result: Positions = new Map()
      const saved = props.positions ?? local.value ?? held.value
      for (const [id, point] of automatic.value) {
        const p = saved?.get(id)
        result.set(id, p && inBounds(p) ? { x: p.x, y: p.y } : point)
      }
      return result
    })
    const positions = computed(() => visiblePositions(allPositions.value, fold.value, props.projection))
    const { displayed, fit: animatedFit, flowEnabled, particles } = useWorkspaceMotion(svg, () => props.motion,
      () => draft.value ?? positions.value, () => !!draft.value || !!gesture,
      () => !!props.projection, () => fold.value?.collapsedIds, () => placement.value ? visible.value : undefined)
    watchPostEffect(() => {
      if (svg.value) animateWorkspaceFold(svg.value, fold.value, positions.value)
    })
    const framesFor = (points: Positions) => frameLayout(props.frames, points, width, height,
      props.showEdges ? visible.value.relations : [])
    const fitted = computed(() => draft.value ? positions.value : displayed.value)
    const frames = computed(() => framesFor(fitted.value))
    const visibleBounds = computed(() => boxes(displayed.value))
    const outlines = computed(() => props.showContainers
      ? containerOutlines(visible.value, visibleBounds.value, props.nodeStyles) : [])
    const edges = computed(() => {
      if (!props.showEdges || oversized.value || !props.data.nodes.length) return []
      const pairs = new Map<string, string[]>()
      const items = visible.value.relations.map(r => {
        const id = relationId(r), key = JSON.stringify([r.source, r.target].sort())
        const group = pairs.get(key) ?? []
        group.push(id)
        pairs.set(key, group)
        return { r, group, id }
      })
      return items.map(({ r, group, id }) => ({ r, id, lane: group.indexOf(id) - (group.length - 1) / 2 }))
    })
    // Share the same paths across fitting, rendering and the host's routing report.
    const manual = computed(() => edges.value.map(({ r, id }) =>
      manualWorkspaceRoute(visible.value, r, visibleBounds.value, props.edgeStyles?.get(id)?.waypoints, props.data)))
    const smart = computed(() => {
      if (props.routing !== 'smart' || oversized.value || !props.data.nodes.length) return
      const router = createSmartWorkspaceRouter(visible.value, visibleBounds.value)
      return { router, lines: edges.value.map(({ r, lane }, i) => manual.value[i] ?? router(r, lane * 12)) }
    })
    function getRoutingReport() {
      return smart.value?.lines.map(({ blocked, obstacleIds }, i) =>
        ({ id: edges.value[i].id, blocked, obstacleIds: [...obstacleIds] })) ?? []
    }
    const initial = computed(() => fitFrames(
      fit(animatedFit.value ?? fitted.value, props.showEdges && props.data.nodes.some(node => !!node.ports),
        [...(smart.value?.lines ?? manual.value.filter((line): line is WorkspaceSmartRoute => !!line)), ...outlines.value]), frames.value))
    const handles = shallowRef<SVGGElement | null>(null)
    watchPostEffect(cleanup => {
      if (!handles.value || !props.showEdges || readonlyView.value) return
      const id = controlled.value ? props.edgeId : selection.value.edgeId
      const dispose = edgeHandles(handles.value, props.data, visible.value, visibleBounds.value,
        id, props.edgeStyles, props.onEdgeEdit, props.locale === 'zh-CN')
      if (dispose) cleanup(dispose)
    })
    const { camera, view, fit: reset, zoom, focusNode, minimap, getCamera, setCamera } = useWorkspaceNavigation({
      svg, initial, positions, width, height, cancel, enabled: () => props.minimap,
    })
    const active = computed(() => {
      const { selectedIds, edgeId } = controlled.value ? props : selection.value
      if (edgeId !== undefined) return new Set<string>()
      const ids = selectedIds ?? (props.selectedId !== undefined ? [props.selectedId] : [])
      return new Set(ids.filter(id => positions.value.has(id)))
    })
    const locked = computed(() => new Set(props.lockedIds?.filter(id => positions.value.has(id))))
    function movable(ids: Iterable<string>, anchor?: string) {
      return [...ids].filter(id => !locked.value.has(id) || id === anchor)
    }
    function moving(id: string, members?: string[]) {
      return movingNodes(visible.value, members ?? (active.value.has(id) ? active.value : [id]), locked.value, props.moveSubtrees)
    }
    let gesture: {
      pointer: number, start: Point, scale: number, view: View, id?: string, points: Positions, moved: boolean,
      ids: string[], members?: string[], toggle: boolean, raw: Point, port: boolean,
      drop?: ReturnType<typeof beginContainerDrag>,
    } | undefined

    const connections = useWorkspaceConnections(props, {
      svg, positions, width, height, boundary, cancel, listen, nodeKey,
      dragging: () => !!gesture,
      hold: () => { if (!props.positions && !local.value) held.value = allPositions.value },
      portDown: (e, id, ports) => down(e, id, undefined, ports),
      select,
    })
    function listen(active = true) {
      if (typeof window === 'undefined') return
      const method = active ? 'addEventListener' : 'removeEventListener'
      window[method]('keydown', modifier as EventListener)
      window[method]('keyup', modifier as EventListener)
      window[method]('blur', cancel)
    }
    function cancel() {
      cancelWorkspaceFocus(svg.value)
      if (gesture || connections.active) listen(false)
      gesture = undefined
      connections.clear()
      draft.value = undefined
      guides.value = []
    }
    onBeforeUnmount(cancel)
    watch(readonlyView, cancel)
    watch(() => props.moveSubtrees, cancel)
    let savedCamera: View | undefined
    watch(() => props.projection, (next, previous) => {
      if (!previous) savedCamera = camera.value
      reset()
      if (!next) camera.value = savedCamera
    })
    watch(() => JSON.stringify(fold.value?.collapsedIds), cancel)
    // An old pointer preview must not overwrite a replacement position map.
    watch([() => props.positions, () => JSON.stringify([...locked.value].sort())], () => {
      if (gesture?.id !== undefined && !connections.active) cancel()
    })
    watch(() => oversized.value ? '' : JSON.stringify([props.data.nodes.map(n => n.id), props.layout, props.incremental]), () => {
      held.value = undefined
      if (placement.value?.retained && !props.projection) return cancel()
      savedCamera = undefined
      reset()
    })
    function select(id: string, toggle = false) {
      if (connections.choose(id)) return
      if (!activateNode(props.extensions, visible.value, id, active.value.has(id), readonlyView.value)) return
      if (props.selectedIds !== undefined) {
        const next = new Set(toggle ? active.value : [])
        if (next.has(id)) next.delete(id)
        else next.add(id)
        emit('selectionChange', [...next])
        if (toggle) return
      }
      if (!controlled.value) selection.value = { selectedIds: [id] }
      emit('select', id)
    }
    function selectFrame(ids: string[]) {
      connections.dismiss()
      if (!controlled.value) selection.value = { selectedIds: ids }
      emit('selectionChange', [...ids])
      if (props.selectedIds === undefined && props.selectedId !== undefined) emit('select', ids[0])
    }
    function selectEdge(id: string) {
      connections.dismiss()
      if (props.graphEdge) return props.graphEdge(id)
      if (props.selectedIds !== undefined) emit('selectionChange', [])
      if (!controlled.value) selection.value = { edgeId: id }
      emit('edge', id)
    }
    function commit(points: Positions | null, moving = false, drop?: ReturnType<typeof beginContainerDrag>) {
      if (readonlyView.value) return
      if (fold.value?.hiddenBy.size) points = restoreHidden(points ?? new Map(), allPositions.value, fold.value,
        moving && props.moveSubtrees ? { data: props.data, locks: props.lockedIds } : undefined)
      if (points && drop) {
        const result = drop.finish(props.containerDrop, toRaw(props.data), points, boxes, props.lockedIds)
        if (!result) return
        points = result
      }
      commitAll(points)
    }
    function commitAll(points: Positions | null) {
      held.value = undefined
      if (!props.positions) local.value = points ?? undefined
      emit('positions', points && copyPositions(points))
    }
    function autoLayout() {
      reset()
      if (locked.value.size === positions.value.size) return
      if (props.incremental) generation.value++
      commit(locked.value.size ? new Map(Array.from(locked.value, id => [id, positions.value.get(id)!])) : null)
    }
    function align(command: WorkspaceAlignment, anchorId?: string) {
      const distribute = command === 'distributeX' || command === 'distributeY'
      const ids = movable(active.value, distribute ? undefined : anchorId)
      if (readonlyView.value || ids.length < (distribute ? 3 : 2)) return false
      cancel()
      const before = positions.value
      const next = alignWorkspace(boxes(before), ids, command, anchorId)
      for (const [id, p] of next) {
        const old = before.get(id)!
        if (p.x === old.x && p.y === old.y) continue
        // Keep stationary cards fixed on screen even when alignment shrinks the graph bounds.
        camera.value = view.value
        commit(next)
        return true
      }
      return false
    }
    function resolveOverlaps(options: WorkspaceOverlapOptions & { preview?: boolean } = {}) {
      if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Expected overlap options')
      const { ids, lockedIds = [], gap, preview } = options
      const result = resolveWorkspaceOverlaps(boxes(draft.value ?? positions.value), {
        ids, gap, lockedIds: Array.isArray(lockedIds) ? [...locked.value, ...lockedIds] : lockedIds,
      })
      if (!preview && !readonlyView.value && result.movedIds.length) {
        for (const p of result.positions.values()) if (!inBounds(p)) throw new RangeError('Position outside canvas bounds')
        cancel()
        camera.value = view.value
        // The caller owns the returned plan. Keep uncontrolled positions independent of it.
        commit(copyPositions(result.positions))
      }
      return result
    }
    const editSelection: WorkspaceSelectionHandle['editSelection'] = (edit, options) =>
      selectionEditor(props.data, props, active.value, readonlyView.value, result => emit('selectionEdit', result))(edit, options)
    const arrange: WorkspaceContainerHandle['arrangeContainer'] = (id, options) => {
      if (props.projection || !positions.value.has(id)) return null
      const result = arrangeContainer(toRaw(props.data), boxes(allPositions.value), props.lockedIds, id, options)
      if (!readonlyView.value && !options?.preview && !gesture && !connections.active && result?.movedIds.length) {
        commitAll(copyPositions(result.positions))
      }
      return result
    }
    expose({ editSelection, align, resolveOverlaps, arrangeContainer: arrange, getRoutingReport, getPositions: () => copyPositions(draft.value ?? positions.value),
      fit: reset, zoom, focusNode, getCamera, setCamera })
    // Some browsers follow the keyboard shortcut with a native contextmenu.
    // A fresh pointerdown always starts a distinct interaction.
    let keyboardMenuUntil = -Infinity
    function menu(e: MouseEvent | KeyboardEvent) {
      if (!props.onMenu || e.defaultPrevented) return
      e.preventDefault()
      e.stopPropagation()
      const keyboard = 'key' in e
      if (keyboard) {
        if (e.repeat) return
        keyboardMenuUntil = e.timeStamp + 750
      } else if (e.timeStamp <= keyboardMenuUntil) {
        keyboardMenuUntil = -Infinity
        return
      }
      cancel()
      const svg = e.currentTarget as SVGSVGElement
      const target = (e.target as Element).closest<SVGElement>('.ec-node, .ec-edge, .ec-hit, .ec-port')
      const hit = target && svg.contains(target) ? target : svg
      const { nodeId = hit.dataset.portId ?? hit.dataset.inputId, edgeId } = hit.dataset
      const item = nodeId !== undefined ? { node: nodeId } : edgeId !== undefined ? { edge: edgeId } : {}
      if (keyboard) {
        const rect = hit.getBoundingClientRect()
        props.onMenu(rect.left + rect.width / 2, rect.top + rect.height / 2, item)
      } else props.onMenu(e.clientX, e.clientY, item)
    }
    function canvasKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (connections.active) e.preventDefault()
        cancel()
      } else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) menu(e)
    }
    function down(e: PointerEvent, id?: string, members?: string[], ports?: WorkspacePortSelection) {
      keyboardMenuUntil = -Infinity
      if (e.button !== 0 || gesture || !svg.value || (id === undefined && e.target !== svg.value)) return
      const matrix = svg.value.getScreenCTM()
      const scale = matrix && Math.hypot(matrix.a, matrix.b)
      if (!scale) return
      if (!connections.start(id, !!members, ports)) return
      svg.value.setPointerCapture(e.pointerId)
      const ids = id === undefined || (!members && locked.value.has(id)) ? [] : moving(id, members)
      const drop = id !== undefined && !members && !ports && !readonlyView.value && props.containerDrop
        ? beginContainerDrag(props.containerDrop, toRaw(props.data), visible.value, visibleBounds.value, id, ids) : undefined
      gesture = { pointer: e.pointerId, start: { x: e.clientX, y: e.clientY }, scale,
        view: view.value, id, points: positions.value, moved: false, port: !!ports && ports.targetPort === undefined,
        ids, members, drop,
        toggle: e.shiftKey || e.ctrlKey || e.metaKey, raw: { x: 0, y: 0 } }
      listen()
    }
    function modifier(e: KeyboardEvent) {
      if (e.key === 'Escape') cancel()
      else if (e.key === 'Alt' && gesture?.moved && props.snap) preview(e.type === 'keydown')
    }
    function preview(alt: boolean) {
      const g = gesture
      if (!g?.ids.length || readonlyView.value || connections.active) return
      const threshold = Number.isFinite(props.snapThreshold) ? Math.max(0, props.snapThreshold) : 6
      const result = props.snap && !alt ? snapWorkspace(boxes(g.points), g.ids, g.raw, threshold / g.scale) : undefined
      guides.value = result?.guides ?? []
      const delta = result?.delta ?? g.raw
      draft.value = g.drop && Math.hypot(delta.x, delta.y) <= 1e-8 ? undefined : moveNodes(g.points, g.ids, delta)
    }
    function move(e: PointerEvent) {
      const g = gesture
      if (!g) {
        if (e.pointerType === 'mouse') connections.track(e)
        return
      }
      if (g.pointer !== e.pointerId) return
      const dx = e.clientX - g.start.x, dy = e.clientY - g.start.y
      if (!g.moved && Math.hypot(dx, dy) < 4) return
      g.moved = true
      if (connections.active) { connections.track(e); return }
      const x = dx / g.scale, y = dy / g.scale
      if (g.id === undefined) camera.value = { ...g.view, x: g.view.x - x, y: g.view.y - y }
      else if (!readonlyView.value && g.ids.length) {
        camera.value = g.view
        g.raw = { x, y }
        preview(e.altKey)
      }
    }
    function up(e: PointerEvent) {
      if (gesture?.pointer !== e.pointerId) return
      move(e)
      const g = gesture, next = draft.value
      if (connections.active) {
        gesture = undefined
        connections.release(g)
        return
      }
      cancel()
      if (next) commit(next, true, g.drop)
      if (g.members) selectFrame(g.members)
      else if (g.id !== undefined && !g.moved) select(g.id, g.toggle)
    }
    function interrupted(e: PointerEvent) {
      if (gesture?.pointer === e.pointerId) cancel()
    }
    function nodeKey(e: KeyboardEvent, id: string) {
      const direction = arrowStep(e.key)
      if (!direction) {
        if (!e.repeat) trigger(e, () => select(id, e.shiftKey || e.ctrlKey || e.metaKey))
        return
      }
      e.preventDefault()
      const p = positions.value.get(id)!
      const { x:dx, y:dy } = direction
      if (!readonlyView.value && !connections.active) {
        const ids = moving(id)
        if (!ids.length) return
        const step = e.shiftKey ? 40 : 10
        camera.value = view.value
        commit(moveNodes(positions.value, ids, { x: dx * step, y: dy * step }), true)
        return
      }
      let best = Infinity, target: string | undefined
      for (const [key, q] of positions.value) {
        const x = q.x - p.x, y = q.y - p.y
        if (x * dx + y * dy <= 0) continue
        const score = Math.hypot(x, y) + 2 * Math.abs(x * dy - y * dx)
        if (score < best) { best = score; target = key }
      }
      if (target !== undefined) {
        const nodes = svg.value?.querySelectorAll<SVGGElement>('.ec-node')
        Array.from(nodes ?? []).find(el => el.dataset.nodeId === target)?.focus()
        if (connections.active) connections.focus(target)
        else select(target)
      }
    }

    return () => {
      const { light, tokens, locale, showEdges, showLabels } = props
      const readOnly = readonlyView.value
      const data = visible.value
      const zh = locale === 'zh-CN'
      const host = { class: 'ec-surface ec-vue', 'data-readonly': String(readOnly), 'data-routing': props.routing,
        'data-snap': String(props.snap),
        'data-light': String(light), style: workspaceVariables(tokens) }
      if (oversized.value || !data.nodes.length) {
        const message = oversized.value
          ? (zh ? '画布最多显示 60 个节点和 200 条关系，请先提取局部子图。' : 'Pass a subgraph of up to 60 nodes and 200 relations.')
          : props.projection ? (zh ? '没有符合条件的节点' : 'No matching nodes') : (zh ? '暂无节点。' : 'No nodes to display.')
        return h('div', host, [h('p', { class: 'ec-status', role: 'status' }, message)])
      }
      const points = displayed.value
      const v = view.value
      const { edgeId } = controlled.value ? props : selection.value
      const chosen = active.value
      const groups = draft.value ? framesFor(points) : frames.value
      const drop = draft.value && gesture?.drop
      const dropHint = draft.value && drop?.preview(draft.value)
      const { backgrounds, titles } = drawFrames(groups, chosen, selectFrame, down)
      const layers = new Map(data.layers.map((l, i) => [l.id, { i, name: pickText(l.name, locale) || l.id }]))
      const names = new Map(data.nodes.map(n => [n.id, pickText(n.label, locale) || n.id]))
      const neighbors = new Set<string>()
      const nodes = [...points.values()]
      const bounds = visibleBounds.value
      const router = props.routing === 'orthogonal' && showEdges ? createWorkspaceRouter(bounds) : undefined
      const occupied = nodes.map(n => ({ ...n, w: width, h: height }))
      for (const group of groups) occupied.push(group.tag)
      const hits: VNode[] = []
      const lines = edges.value.map(({ r, id, lane }, index) => {
        const near = chosen.has(r.source) || chosen.has(r.target), active = edgeId === id
        if (active || near) { neighbors.add(r.source); neighbors.add(r.target) }
        const planned = smart.value?.lines[index] ?? manual.value[index]
        const line = planned ?? workspacePortRoute(data, r, bounds, lane * 12, !!router) ??
          (router ? router(r.source, r.target, lane * 12)
            : route(points.get(r.source)!, points.get(r.target)!, lane * (r.source > r.target ? -36 : 36), nodes))
        const label = pickText(r.label, locale) || r.type || (zh ? '关联' : 'link')
        const tip = [names.get(r.source), label, names.get(r.target)].join(' → ')
          + (planned?.blocked ? (zh ? ' · 路线受阻' : ' · Route blocked') : '')
        const choose = () => {
          if (activateEdge(props.extensions, r, id, active, readOnly)) selectEdge(id)
        }
        const paint = workspaceEdge<VNode | VNode[]>(props.extensions, {
          id, relation:r, label, path:line.d, routing:props.routing, blocked:!!planned?.blocked,
          selected:active, near, small:false, readOnly, style:props.edgeStyles?.get(id),
        }, active ? 3.4 : near ? 2.2 : 1.6, slots['edge-label'])
        hits.push(h('path', { key: id, class: 'ec-hit', d: line.d, 'data-edge-id': id, onClick: choose }))
        return drawEdge(id, index, line, props.routing, paint, active, near, tip,
          showLabels ? label : undefined, occupied, particles.value, choose)
      })
      let actions: VNode | undefined
      const cards = data.nodes.flatMap(node => {
        const id = node.id, p = points.get(id)!, selected = chosen.has(id)
        const name = names.get(id)!, layer = layers.get(node.layer)!
        const palette = tokens?.layerColors
        const style = props.nodeStyles?.get(id)
        const color = style?.color ?? (palette?.length ? palette[layer.i % palette.length] : 'var(--ec-tone-' + layer.i % 5 + ')')
        const radius = style?.shape === 'pill' ? height / 2 : style?.shape === 'rect' ? 2 : 11
        const fixed = locked.value.has(id)
        const slot: WorkspaceNodeRenderProps = {
          node, selected, name, layerName: layer.name, width, height, color, style, small:false,
          locked:fixed, readOnly, collapsed:!!fold.value?.collapsedIds.includes(id), metric:metrics.value?.get(id),
        }
        if (selected && chosen.size === 1 && slots['node-actions']) {
          actions = h('div', { key:id, ref:actionsHost, class:'ec-node-actions', role:'group',
            'aria-label':name + (zh ? ' · 节点操作' : ' · Node actions') }, slots['node-actions'](slot))
        }
        const render = node.type === undefined ? undefined
          : props.extensions?.nodes?.get(node.type)?.render ?? props.nodeRenderers?.get(node.type)
        const custom = render ? render(slot) : slots.node?.(slot)
        const live = slot.metric && workspaceMetricCard(slot.metric,locale)
        const business = live ?? (!custom && showLabels && style?.template === 'business'
          ? workspaceBusinessCard(node, style, locale) : undefined)
        const tip = name + ' · ' + id + (business
          ? ' · ' + business.status + ' · ' + business.metricLabel + ' ' + business.metricValue : '')
          + (fixed ? (zh ? ' · 位置锁定' : ' · Position locked') : '')
        const card = h('g', { class: 'ec-node', key: 'node:' + id, role: 'button', tabindex: 0,
          transform: `translate(${p.x} ${p.y})`, style: { '--ec-tone': color },
          'data-locked': fixed || undefined,
          'data-metric-tone':live?.tone,
          'data-template': style?.template, 'data-icon': style?.icon, 'data-shape': style?.shape, 'data-color': style?.color,
          'data-node-id': id, 'data-near': String(neighbors.has(id)), 'data-drag': String(!!draft.value && gesture?.ids.includes(id)),
          ...connections.targetAttrs(id),
          'aria-pressed': String(selected), 'aria-label': tip,
          onPointerdown: (e: PointerEvent) => down(e, id), onKeydown: (e: KeyboardEvent) => nodeKey(e, id) }, [
          h('title', tip),
          rect('ec-card', -width / 2, -height / 2, width, height, radius),
          h('g', { class: 'ec-content', 'pointer-events': 'none' }, custom ?? cardContent(slot, showLabels,
            showLabels && style?.template !== 'compact' ? business : undefined)),
          fixed && h('g', { class: 'ec-lock', transform: 'translate(50 -30)', 'aria-hidden': 'true', 'pointer-events': 'none' }, [
            h('circle', { r: 9, fill: 'var(--ec-ink)' }),
            h('path', { d: 'M-3 -1v-2a3 3 0 0 1 6 0v2M-4 -1h8v6h-8z', fill: 'none',
              stroke: 'var(--ec-card)', 'stroke-width': 1.4, 'stroke-linejoin': 'round' }),
          ]),
          slots.badge && h('g', { class:'ec-badge', 'pointer-events':'none',
            transform:'translate(' + width/2 + ' ' + -height/2 + ')' }, slots.badge(slot)),
        ])
        const parts = connections.withPorts(card, node, p, name, color)
        const button = foldControl(fold.value, id, name, zh)
        const update = props['onUpdate:collapsedIds']
        if (button) {
          const toggle = () => update?.(button.next)
          parts.push(h('g', { ...button.attrs, class:'ec-fold', key:'fold:' + id, role:'button',
            tabindex:update ? 0 : -1, 'aria-disabled':!update, transform:`translate(${p.x - 45} ${p.y - 32})`,
            onPointerdown:(e: PointerEvent) => e.stopPropagation(), onClick:toggle,
            onKeydown:(e: KeyboardEvent) => { if (!e.repeat) trigger(e, toggle) },
          }, [h('title', button.attrs['aria-label']), rect('ec-fold-bg', -19, -11, 38, 22, 11),
            h('text', { y:4, 'text-anchor':'middle' }, button.text)]))
        }
        return parts
      })
      const title = readOnly ? (zh ? '图谱画布' : 'Graph canvas') : (zh ? '图编辑画布' : 'Graph editor')
      return h('div', host, [
        h('svg', { ref: svg, class: 'ec-canvas', role: 'group', 'aria-label': title,
          'data-motion': props.motion === false ? 'off' : undefined, 'data-flow': flowEnabled.value ? undefined : 'off',
          viewBox: [v.x, v.y, v.w, v.h].join(' '), onPointerdown: (e: PointerEvent) => down(e),
          onPointermove: move, onPointerup: up, onPointercancel: interrupted, onLostpointercapture: interrupted,
          tabindex: props.onMenu ? 0 : undefined, onContextmenu: props.onMenu ? menu : undefined, onKeydown: canvasKey },
        [props.motion && h('g', { class:'ec-exits', 'pointer-events':'none', 'aria-hidden':'true' }),
          props.showContainers && h('g', outlines.value.map(box => h('rect', {
            key: box.id, class: 'ec-container', ...box.attrs, ...drop?.bounds.get(box.id), 'data-active': String(chosen.has(box.id)),
          }))),
          h('g', backgrounds), h('g', { 'aria-hidden': 'true' }, hits), h('g', lines), h('g', titles), h('g', cards),
          dropHint && h('rect', { class: 'ec-container-drop', 'aria-hidden': 'true', ...dropHint }),
          !readOnly && props.onEdgeEdit && h('g', { ref:handles, class:'ec-waypoints' }),
          ...guides.value.map(guide),
          ...connections.preview(bounds, smart.value?.router),
        ]),
        dropHint && h('span', { role: 'status', class: 'ec-drop-label' }, containerDropLabel(dropHint, names, zh)),
        actions,
        !props.hideControls && controls('ec', zh, zoom, reset, h('output', Math.round(100 * initial.value.w / v.w) + '%'),
          readOnly ? undefined : autoLayout),
        props.minimap && minimap(points, showEdges ? data.relations : [], chosen, zh),
        ...connections.feedback(),
      ])
    }
  },
}) as unknown as new () => ComponentPublicInstance<WorkspaceCanvasProps & PublicProps> & WorkspaceCanvasHandle & {
  $slots: WorkspaceCanvasSlots
}
