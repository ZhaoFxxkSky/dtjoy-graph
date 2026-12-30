import { useImperativeHandle, type Ref, useCallback, useEffect, useLayoutEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import {
  alignWorkspace, snapWorkspace, pickText, layoutWorkspace, incrementalWorkspaceLayout, resolveWorkspaceOverlaps, createSmartWorkspaceRouter,
  foldWorkspace, visiblePositions, movingNodes, containerOutlines, restoreHidden, foldControl, animateWorkspaceFold, readWorkspaceCamera, type WorkspaceCamera,
  cancelWorkspaceFocus, animateWorkspaceFocus, type WorkspaceFocusOptions, type WorkspaceFilterResult,
  type WorkspaceOverlapOptions, type WorkspaceOverlapResult,
  arrangeContainer, beginContainerDrag, containerDropLabel, type WorkspaceContainerDrop, type WorkspaceContainerHandle,
  workspaceVariables, type WorkspaceAlignment, type WorkspaceGuide,
  type WorkspaceRouting, type NodeSpec, type StrataData, type WorkspaceNodeRenderProps,
  type WorkspacePosition, type WorkspaceView, type WorkspaceEdgeRenderProps, type WorkspaceExtensions as Extensions,
  activateNode, activateEdge, workspaceEdge,
  type WorkspaceMotion,
  type WorkspaceLayoutOptions, type WorkspaceTokens,
  validateWorkspaceConnection, type WorkspaceConnectionIssue, type WorkspaceConnectionRules,
  workspaceConnectionPorts, workspacePortOffset, workspacePortRoute, type WorkspacePortSelection,
  workspaceBusinessCard, workspaceMetricCard, type WorkspaceMetricStore,
  selectionEditor, type WorkspaceSelectionHandle, type WorkspaceSelectionResult,
  edgeHandles, attachNodeActions, type WorkspaceEdgeResult,
} from '@dtjoy-graph/core/workspace'
import {
  arrange, boxBetween, cardBoxes, cardHeights, clamp, compact, distance, fit, frameLayout, inBounds, move,
  placeNew, portHalfHeight, regular, world, type Box, type Point, type Positions, type View,
} from './workspace-geometry.js'
import { curve, links } from './workspace-links.js'
import { BusinessCard, CardText } from './workspace-cards.js'
import { useWorkspaceMotion } from './workspace-motion.js'
import { MiniMap } from './workspace-minimap.js'

export { WorkspaceOverview, type WorkspaceOverviewLOD, type WorkspaceOverviewMetrics, type WorkspaceOverviewProps } from './overview.js'
export type { WorkspaceNodeRenderProps } from '@dtjoy-graph/core/workspace'
export type { WorkspaceContainerDrop, WorkspaceContainerLayoutOptions, WorkspaceContainerLayoutResult } from '@dtjoy-graph/core/workspace'

const useIsomorphicLayoutEffect = typeof document !== 'undefined' ? useLayoutEffect : useEffect
const emptyMetrics = () => undefined
const noSubscription = () => emptyMetrics

export {
  workspaceTokens, type WorkspaceTokens, type WorkspaceFocusOptions, type WorkspaceConnectionRules, type WorkspaceConnectionIssue,
  type WorkspaceNodePorts, type WorkspacePortSelection, type WorkspaceOverlapOptions, type WorkspaceOverlapResult,
} from '@dtjoy-graph/core/workspace'

export type { WorkspaceEdgeRenderProps, WorkspaceEdgeOverlayProps } from '@dtjoy-graph/core/workspace'
export type WorkspaceExtensions = Extensions<ReactNode>
export type { WorkspaceMotion, WorkspaceMotionOptions } from '@dtjoy-graph/core/workspace'
export type {
  WorkspaceSpatialNodeProps, WorkspaceSpatialNodeStyle, WorkspaceSpatialEdgeProps, WorkspaceSpatialEdgeStyle,
} from '@dtjoy-graph/core/workspace'

/** Returns SVG children in the local coordinate system of a node's card. */
export type WorkspaceNodeRenderer = (props: WorkspaceNodeRenderProps) => ReactNode

/** Commands use visible canvas coordinates. Controlled hosts receive onPositions. */
export interface WorkspaceCanvasHandle extends WorkspaceSelectionHandle, WorkspaceContainerHandle {
  getCamera(): WorkspaceCamera | null
  setCamera(camera: WorkspaceCamera | null): void
  /** Align movable nodes to the selection or a selected anchor, which may be locked. Distribution ignores the anchor. False if unchanged. */
  align(command: WorkspaceAlignment, anchorId?: string): boolean
  /** Separate overlapping cards across the visible graph or within ids. Preview and read-only calls never commit.
   * Applying positions outside ±100,000 canvas units throws RangeError before moving any node. */
  resolveOverlaps(options?: WorkspaceOverlapOptions & { preview?: boolean }): WorkspaceOverlapResult
  nudge(dx: number, dy: number): boolean
  /** Copy the last rendered smart routes in visible relation order. Other routing modes return an empty list. */
  getRoutingReport(): { id: string; blocked: boolean; obstacleIds: string[] }[]
  getPositions(): Map<string, WorkspacePosition>
  /** Center a visible node without changing selection. Returns false for a hidden or missing id. */
  focusNode(id: string, options?: WorkspaceFocusOptions): boolean
  fit(): void
}

export interface WorkspaceCanvasProps {
  /** Defaults to view.routing, or 'curve' when unspecified. */
  routing?: WorkspaceRouting
  /** Snap a dragged selection to nearby centers or edges. Hold Alt to bypass. */
  snap?: boolean
  /** Snap distance in CSS pixels, independent of zoom. Defaults to 6. */
  snapThreshold?: number
  /** Optional command interface. Null when the graph cannot be displayed. */
  handleRef?: Ref<WorkspaceCanvasHandle>
  /** A graph or neighborhood of up to 60 nodes and 200 relations. */
  data: StrataData
  /** Read-only result of filterWorkspace on this data. Omit to restore the original view. */
  projection?: WorkspaceFilterResult
  /** Controlled positions and visual overrides. Replace changed maps on updates. */
  view?: WorkspaceView
  /** Live readings update cards without replacing graph data or positions. */
  metrics?: WorkspaceMetricStore
  /** Prevent position edits without disabling selection or ports. Overrides view.lockedIds, including with an empty list. */
  lockedIds?: readonly string[]
  /** Automatic positions for unplaced nodes. Omit for the original compact layout. */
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
  onCollapsedChange?: (ids: string[]) => void
  tokens?: WorkspaceTokens
  /** Defaults to English. */
  locale?: 'zh-CN' | 'en'
  light?: boolean
  /** Show relation paths, labels and handles. Defaults to true. */
  showEdges?: boolean
  /** Show secondary node text and relation labels. Node names remain visible. */
  showLabels?: boolean
  /** Defaults to true. Selection, panning, and zooming stay available. */
  readOnly?: boolean
  /** Supply either selection prop to control selection. A selected edge takes precedence. */
  selectedIds?: readonly string[]
  edgeId?: string
  onSelect?: (ids: string[]) => void
  /** Adopt result.changes in one update to the controlled view. */
  onSelectionEdit?: (result: WorkspaceSelectionResult) => void
  onEdge?: (id: string) => void
  /** Enables waypoint handles in edit mode. Adopt data and edgeStyles together. */
  onEdgeEdit?: (result: WorkspaceEdgeResult) => void
  /** Moves preserve hidden positions. Auto layout retains hidden and locked positions. */
  onPositions?: (updates: Map<string, WorkspacePosition> | null) => void
  /** Enables ports in edit mode. The third argument is supplied only for named ports. */
  onConnect?: (from: string, to: string, ports?: WorkspacePortSelection) => void
  /** Checked during preview and before submission. Defaults to the canvas locale. */
  connectionRules?: WorkspaceConnectionRules
  /** Called once for a rejected submission, never for preview or cancellation. */
  onConnectRejected?: (issue: WorkspaceConnectionIssue) => void
  /** Context menu or long press, with viewport coordinates. */
  onMenu?: (x: number, y: number, hit: { node?: string, edge?: string }) => void
  /** Per-type SVG decorations, card content, edge styles and activation handlers. */
  extensions?: WorkspaceExtensions
  /** Opt in to animated layout and data changes, or disable canvas motion with false. */
  motion?: WorkspaceMotion
  /** A matching node type takes precedence over renderNode. */
  nodeRenderers?: ReadonlyMap<string, WorkspaceNodeRenderer>
  /** SVG children replacing the icon and text of cards without a registered renderer. */
  renderNode?: WorkspaceNodeRenderer
  /** SVG overlay with origin at the top right corner. Works with default and custom cards. */
  renderBadge?: (props: WorkspaceNodeRenderProps) => ReactNode
  /** HTML controls for one selected node. Return null to omit them. Check readOnly before offering edits. */
  renderNodeActions?: (props: WorkspaceNodeRenderProps) => ReactNode
  /** Replaces the label background and text. Return null to hide a label. */
  renderEdgeLabel?: (props: WorkspaceEdgeRenderProps) => ReactNode
  className?: string
  style?: CSSProperties
}

type Gesture = { id: number, start: Point, view: View, dragged?: boolean, preview?: Positions } & (
  { mode: 'node', key: string, origins: Positions, ids: string[], toggle: boolean, frame?: string[], targetPort?: string,
    drop?: ReturnType<typeof beginContainerDrag> }
  | { mode: 'port', key: string, sourcePort?: string } | { mode: 'edge', key: string }
  | { mode: 'pan' } | { mode: 'pinch', span: number } | { mode: 'box', additive: boolean }
)

function targetOf(el: SVGElement) {
  const output = el.closest<SVGElement>('[data-port-id]')?.dataset
  const input = el.closest<SVGElement>('[data-input-id]')?.dataset
  const node = input?.inputId ?? el.closest<SVGElement>('[data-node-id]')?.dataset.nodeId
  const edge = el.closest<SVGElement>('[data-edge-id]')?.dataset.edgeId
  const port = output?.portId
  return { node, edge, port, sourcePort: output?.portName, targetPort: input?.portName,
    hit: node !== undefined || port !== undefined ? { node: node ?? port } : edge !== undefined ? { edge } : {} }
}

const modified = (e: { ctrlKey: boolean, shiftKey: boolean, metaKey: boolean }) => e.shiftKey || e.ctrlKey || e.metaKey
const empty = new Map<string, never>()

function copyPositions(points: Positions): Positions {
  return new Map(Array.from(points, ([id, p]) => [id, { ...p }]))
}

function surfaceProps({ className, style, tokens, light = false, readOnly = true, view }: WorkspaceCanvasProps) {
  const themed = tokens ? { ...workspaceVariables(tokens), ...style } as CSSProperties : style
  return {
    className: className ? 'ec-surface ' + className : 'ec-surface',
    style:themed, 'data-light': light, 'data-readonly': readOnly, 'data-theme': view?.theme ?? 'default',
  }
}

/** Standalone SVG canvas. Import dtjoy-graph/react/workspace.css once in the host application. */
export function WorkspaceCanvas(props: WorkspaceCanvasProps) {
  const { data, locale } = props
  // Check the limits before building any indexes or layout candidates.
  const oversized = data.nodes.length > 60 || data.relations.length > 200
  if (oversized || !data.nodes.length) {
    const message = oversized
      ? (locale === 'zh-CN' ? '画布最多显示 60 个节点和 200 条关系，请传入更小的子图。'
        : 'The canvas supports up to 60 nodes and 200 relations. Pass a smaller subgraph.')
      : (locale === 'zh-CN' ? '暂无节点。' : 'No nodes to display.')
    return <div {...surfaceProps(props)}><p className="ec-status" role="status">{message}</p></div>
  }
  return <Scene {...props} readOnly={props.projection ? true : props.readOnly} />
}

function NodeActions({ label, children }: { label:string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useIsomorphicLayoutEffect(() => attachNodeActions(ref.current!), [])
  return <div className="ec-node-actions" ref={ref} role="group" aria-label={label}>{children}</div>
}

function Scene(props: WorkspaceCanvasProps) {
  const { data:source, collapsedIds, locale = 'en', readOnly = true, onMenu, renderNode, renderBadge, renderEdgeLabel } = props
  const { projection } = props
  const snapshot = props.metrics?.getSnapshot ?? emptyMetrics
  const metrics = useSyncExternalStore(props.metrics?.subscribe ?? noSubscription, snapshot, snapshot)
  const baseFold = useMemo(() => collapsedIds === undefined ? undefined : foldWorkspace(source, collapsedIds), [source, collapsedIds])
  const fold = projection ? undefined : baseFold
  const data = projection?.data ?? fold?.data ?? source
  const palette = props.tokens?.layerColors
  const zh = locale === 'zh-CN'
  const { nodeStyles = empty, edgeStyles = empty, frames = empty } = props.view ?? {}
  const [manual, setManual] = useState<Positions>(empty)
  const positions = props.view?.positions ?? manual
  const locks = props.lockedIds ?? props.view?.lockedIds
  const onPositions = (next: Positions | null, moving = false, drop?: ReturnType<typeof beginContainerDrag>) => {
    if (readOnly) return
    if (fold?.hiddenBy.size) next = restoreHidden(next ?? new Map(), allPositions, fold,
      moving && props.moveSubtrees ? { data: source, locks } : undefined)
    if (drop && next) {
      const result = drop.finish(props.containerDrop, source, next, allBoxes, locks)
      if (!result) return
      next = result
    }
    commitAll(next)
  }
  function commitAll(next: Positions | null) {
    if (!props.view) setManual(next ? copyPositions(next) : empty)
    props.onPositions?.(next && copyPositions(next))
  }
  const { showEdges = true, showLabels = true } = props
  const routing = props.routing ?? props.view?.routing ?? 'curve'
  const canConnect = !readOnly && !!props.onConnect
  const [selection, setSelection] = useState<{ selectedIds?: readonly string[], edgeId?: string }>({})
  const controlled = props.selectedIds !== undefined || props.edgeId !== undefined
  const { selectedIds = [], edgeId } = controlled ? props : selection
  const onSelect = (ids: string[]) => {
    if (!controlled) setSelection({ selectedIds: ids })
    props.onSelect?.(ids)
  }
  const onEdge = (id: string) => {
    if (props.extensions?.edges) {
      const path = paths.find(item => item.id === id)
      if (path && !activateEdge(props.extensions, path.relation, id, edgeId === id, readOnly)) return
    }
    if (!controlled) setSelection({ edgeId: id })
    props.onEdge?.(id)
  }
  const svg = useRef<SVGSVGElement>(null)
  const marker = 'dtjoy-ec-' + useId().replace(/:/g, '')
  const [size, setSize] = useState({ x: 900, y: 540 })
  const small = size.x < 580
  const card = small ? compact : regular
  const [draft, setDraft] = useState<Positions>()
  const [guides, setGuides] = useState<WorkspaceGuide[]>([])
  const [held, setHeld] = useState<Positions>()
  const [baseView, setBaseView] = useState<View>()
  const [previewView, setPreview] = useState<View>()
  const view = projection ? previewView : baseView
  const setView = projection ? setPreview : setBaseView
  const [link, setLink] = useState<WorkspacePortSelection & { from: string, to?: string, end?: Point }>()
  const [rejection, setRejection] = useState<WorkspaceConnectionIssue>()
  const [boxing, setBoxing] = useState(false)
  const [marquee, setMarquee] = useState<Box>()
  const [showMap, setShowMap] = useState(false)
  const gesture = useRef<Gesture | null>(null)
  const fingers = useRef(new Map<number, Point>())
  const hold = useRef(0)
  const cancelHold = useCallback(() => window.clearTimeout(hold.current), [])
  const { mode, direction, root, gapX, gapY, previous } = props.layout ?? {}
  const customLayout = props.layout !== undefined
  const [generation, relayout] = useState(0)
  const committed = useRef<ReturnType<typeof incrementalWorkspaceLayout> | undefined>(undefined)
  const placement = useMemo(() => props.incremental ? incrementalWorkspaceLayout(
    source, { mode, direction, root, gapX, gapY, previous }, positions, committed.current, generation, props.showContainers,
  ) : undefined, [source, props.incremental, mode, direction, root, gapX, gapY, previous, positions, generation, props.showContainers])
  useIsomorphicLayoutEffect(() => { committed.current = placement }, [placement])
  const membership = JSON.stringify((baseFold?.data ?? source).nodes.map(n => n.id).sort())
  const nodesById = useMemo(() => new Map(data.nodes.map(n => [n.id, n])), [data])
  const locked = new Set(locks?.filter(id => nodesById.has(id)))
  const moving = (ids: Iterable<string>) => movingNodes(data, ids, locked, props.moveSubtrees)
  const lockKey = JSON.stringify([...locked].sort())
  const initial = useMemo(() => placement?.positions ?? (customLayout
    ? layoutWorkspace(source, { mode, direction, root, gapX, gapY, previous })
    : arrange(source, small)), [source, small, customLayout, mode, direction, root, gapX, gapY, previous, placement])
  const allPositions = useMemo(() => placement?.positions ?? placeNew(initial, positions.size ? positions : held ?? positions, card),
    [initial, held, positions, card, placement])
  const layout = useMemo(() => visiblePositions(allPositions, fold, projection), [allPositions, fold, projection])
  useEffect(() => animateWorkspaceFold(svg.current, fold, layout), [fold, layout])
  const destinationFor = (preview?: Positions) => !readOnly && preview && preview.size === layout.size &&
    data.nodes.every(n => preview.has(n.id)) ? preview : layout
  const destination = destinationFor(draft)
  // A host can call the handle from the same pointer event, before React commits
  // setDraft. The gesture owns the latest preview and drops it on cancel or up.
  const livePositions = () => destinationFor(gesture.current?.preview)
  const { points, fit: animatedFit, flowEnabled, particles } = useWorkspaceMotion(svg, props.motion, destination,
    !!draft || !!gesture.current, !!projection, fold?.collapsedIds, placement ? data : undefined)
  const heights = useMemo(() => cardHeights(data, nodeStyles, small), [data, nodeStyles, small])
  const groups = useMemo(() => frameLayout(frames, points, heights, card), [frames, points, heights, card])
  const boxes = useMemo(() => cardBoxes(points,card.w,heights), [points,card,heights])
  const outlines = useMemo(() => props.showContainers ? containerOutlines(data, boxes, nodeStyles) : [],
    [props.showContainers, data, boxes, nodeStyles])
  const editBoxes = () => {
    const live = livePositions()
    return points === live ? boxes : cardBoxes(live, card.w, heights)
  }
  const allBoxes = (p: Positions) => cardBoxes(p, card.w, cardHeights(source, nodeStyles, small))
  const drop = draft && gesture.current?.mode === 'node' ? gesture.current.drop : undefined
  const dropHint = draft && drop?.preview(draft)
  const smart = useMemo(() => showEdges && routing === 'smart' ? createSmartWorkspaceRouter(data, boxes) : undefined, [showEdges, routing, data, boxes])
  const paths = useMemo(() => !showEdges ? [] : links(data,points,small,zh,heights,groups,boxes,routing === 'orthogonal',smart,edgeStyles,source),
    [showEdges,data,points,small,zh,heights,groups,boxes,routing,smart,edgeStyles,source])
  const handles = useRef<SVGGElement>(null)
  useIsomorphicLayoutEffect(() => edgeHandles(handles.current, source, data, boxes, edgeId, edgeStyles,
    readOnly || !showEdges ? undefined : props.onEdgeEdit, zh), [showEdges, source, data, boxes, edgeId, edgeStyles, readOnly, props.onEdgeEdit, zh])
  const selected = paths.find(path => path.id === edgeId)
  const activeIds = new Set(edgeId !== undefined ? [] : selectedIds.filter(id => layout.has(id)))
  const layers = new Map(data.layers.map((layer, i) => [layer.id, { index: i, name: pickText(layer.name, locale) ?? layer.id }]))
  const names = new Map(data.nodes.map(n => [n.id, pickText(n.label, locale) ?? n.id]))
  const camera = useMemo(() => view ?? fit(animatedFit ?? points, size, small, routing === 'curve' ? paths.filter(p => p.source === p.target).map(p => p.source) : [], groups,
    data.nodes.some(n => !!n.ports), paths.flatMap(p => routing !== 'curve' || edgeStyles.get(p.id)?.waypoints ? p.routePoints : [])
      .concat(outlines.flatMap(box => box.points))),
  [view,points,animatedFit,size,small,paths,groups,routing,data.nodes,edgeStyles,outlines])
  const cancel = useCallback(() => {
    cancelWorkspaceFocus(svg.current)
    cancelHold()
    fingers.current.clear()
    gesture.current = null
    setLink(undefined)
    setRejection(undefined)
    setGuides([])
    setDraft(undefined)
    setMarquee(undefined)
  }, [cancelHold])
  const reset = () => {
    cancel()
    setView(undefined)
    if (locked.size === layout.size) return
    if (props.incremental) relayout(value => value + 1)
    setHeld(undefined)
    onPositions(locked.size ? new Map([...layout].filter(([id]) => locked.has(id))) : null)
  }
  // Measure before the first paint. The initial observer notification must
  // not reset a focus or drag that started immediately after mount.
  useIsomorphicLayoutEffect(() => {
    const el = svg.current!
    let width = 0, height = 0
    function measure() {
      const { width: x, height: y } = el.getBoundingClientRect()
      if (!x || !y || (x === width && y === height)) return
      width = x
      height = y
      cancelWorkspaceFocus(el)
      setSize({ x, y })
      setBaseView(undefined)
      setPreview(undefined)
    }
    measure()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined
    if (observer) observer.observe(el)
    else window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      cancelWorkspaceFocus(el)
      window.removeEventListener('resize', measure)
      cancelHold()
    }
  }, [cancelHold])
  useEffect(() => { cancel() }, [readOnly, canConnect, cancel])
  useIsomorphicLayoutEffect(() => {
    cancel()
    setPreview(undefined)
  }, [projection, cancel])
  // A drag preview contains every position from pointer-down. Releasing it
  // after a controlled replacement would overwrite the incoming workspace.
  useIsomorphicLayoutEffect(() => {
    if (gesture.current?.mode === 'node') cancel()
  }, [lockKey, cancel, props.moveSubtrees, props.view?.positions])
  useEffect(() => {
    cancel()
    if (!placement?.retained) setBaseView(undefined)
    setPreview(undefined)
    setHeld(undefined)
  }, [membership, small, cancel, customLayout, mode, direction, root, gapX, gapY, props.incremental])

  const zoom = useCallback((factor: number, center = { x: size.x / 2, y: size.y / 2 - 24 }, base = camera, target = center) => {
    const k = clamp(base.zoom * factor, 0.001, 3)
    const p = world(center, base)
    setView({ x: target.x - p.x * k, y: target.y - p.y * k, zoom: k })
  }, [camera, size, setView])
  useEffect(() => {
    const el = svg.current!
    const wheel = (e: WheelEvent) => {
      if (gesture.current || (small && !e.ctrlKey)) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      zoom(Math.exp(clamp(-e.deltaY * 0.002, -0.3, 0.3)), { x: e.clientX - rect.left, y: e.clientY - rect.top })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [small, zoom])
  const pixel = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  const portRadius = small ? 16 : 12
  function hit(p: Point) {
    let body: { to: string, targetPort?: string } | undefined
    for (const [to, box] of boxes) {
      const x = p.x - box.x, y = p.y - box.y
      const inputs = nodesById.get(to)?.ports?.inputs
      if (inputs && Math.abs(x + box.w / 2) <= portRadius) {
        const half = portHalfHeight(inputs.length, box.h, portRadius)
        const targetPort = inputs.find((_, i) => Math.abs(y - workspacePortOffset(i, inputs.length, box.h)) <= half)
        if (targetPort !== undefined) return { to, targetPort }
      }
      if (!body && Math.abs(x) <= box.w / 2 + 6 && Math.abs(y) <= box.h / 2 + 5) {
        body = { to, targetPort: inputs?.[0] }
      }
    }
    return body
  }
  const checkConnection = useCallback((from: string, to: string, ports: WorkspacePortSelection) =>
    validateWorkspaceConnection(source, from, to, {
      ...props.connectionRules, locale: props.connectionRules?.locale ?? locale,
    }, ports), [source, props.connectionRules, locale])
  // Pointer coordinates change on every move. Only recheck when the candidate or rules change.
  const sourceId = link?.from, targetId = link?.to
  const sourcePort = link?.sourcePort, targetPort = link?.targetPort
  const previewIssue = useMemo(() => {
    if (canConnect && sourceId !== undefined && targetId !== undefined) {
      return checkConnection(sourceId, targetId, { sourcePort, targetPort })
    }
  }, [canConnect, sourceId, targetId, sourcePort, targetPort, checkConnection])
  const issue = canConnect ? previewIssue ?? rejection : undefined
  function connect(from: string, to: string, ports: WorkspacePortSelection, dragged = false) {
    cancel()
    if (!canConnect) return
    const failure = checkConnection(from, to, ports)
    if (failure) {
      setRejection(failure)
      props.onConnectRejected?.(failure)
      return
    }
    // A drag back to the source historically cancelled. Opt in explicitly for drag-to-self.
    if (dragged && from === to && props.connectionRules?.allowSelf !== true) return
    // 连线只改变关系，用户还没手动摆放时也保留连接前的格子。
    if (!positions.size) setHeld(allPositions)
    const selected = workspaceConnectionPorts(nodesById.get(from)!, nodesById.get(to)!, ports)
    if (selected.sourcePort !== undefined || selected.targetPort !== undefined) props.onConnect?.(from, to, selected)
    else props.onConnect?.(from, to)
  }
  function choose(id: string, toggle: boolean, input?: string) {
    if (link && canConnect) return connect(link.from, id, { sourcePort: link.sourcePort, targetPort: input })
    if (!activateNode(props.extensions, data, id, activeIds.has(id), readOnly)) return
    if (toggle) {
      const ids = new Set(activeIds)
      if (ids.has(id)) ids.delete(id)
      else ids.add(id)
      onSelect([...ids])
    } else onSelect([id])
  }
  const inBox = (id: string, p: Point, box: Box) => Math.abs(p.x - box.x) * 2 <= box.w + card.w && Math.abs(p.y - box.y) * 2 <= box.h + heights.get(id)!
  function down(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return
    setRejection(undefined)
    const id = event.pointerId, start = pixel(event)
    const target = event.target as SVGElement
    if (target === event.currentTarget) event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(id)
    fingers.current.set(id, start)
    const [a, b] = fingers.current.values()
    const base = { id, start, view: camera }
    if (b) {
      cancelHold()
      setGuides([])
      setDraft(undefined)
      setLink(undefined)
      setMarquee(undefined)
      gesture.current = { ...base, start: middle(a, b), mode: 'pinch', span: Math.max(1, distance(a, b)) }
      return
    }
    const { node, edge, port: from, sourcePort, targetPort, hit } = targetOf(target)
    const frameId = target.closest<SVGElement>('.ec-frame-title')?.dataset.frameId
    const frame = frameId !== undefined ? groups.find(g => g.id === frameId) : undefined
    const additive = modified(event)
    if (onMenu && event.pointerType === 'touch' && from === undefined && !link && !boxing && !frame) {
      const { clientX, clientY } = event
      hold.current = window.setTimeout(() => {
        cancel()
        onMenu(clientX, clientY, hit)
      }, 560)
    }
    if (frame) {
      setLink(undefined)
      gesture.current = { ...base, mode: 'node', key: frame.id, origins: destination,
        ids: moving(frame.ids), frame: frame.ids, toggle: false }
    } else if (from !== undefined && canConnect) {
      gesture.current = { ...base, mode: 'port', key: from, sourcePort }
      setLink({ from, sourcePort, end: world(start, camera) })
    } else if (node !== undefined) {
      const ids = locked.has(node) ? [] : moving(activeIds.has(node) ? activeIds : [node])
      const drop = !readOnly && !link && props.containerDrop
        ? beginContainerDrag(props.containerDrop, source, data, boxes, node, ids) : undefined
      gesture.current = { ...base, mode: 'node', key: node, origins: destination, ids, targetPort, drop, toggle: additive || boxing }
    } else if (boxing || additive) gesture.current = { ...base, mode: 'box', additive }
    else if (edge !== undefined) gesture.current = { ...base, mode: 'edge', key: edge }
    else gesture.current = { ...base, mode: 'pan' }
  }
  function displaced(g: Extract<Gesture, { mode:'node' }>, end: Point, alt: boolean) {
    const raw = { x:(end.x-g.start.x)/g.view.zoom, y:(end.y-g.start.y)/g.view.zoom }
    const threshold = props.snapThreshold ?? 6
    const { delta, guides } = props.snap && !alt && Number.isFinite(threshold) && threshold >= 0
      ? snapWorkspace(cardBoxes(g.origins,card.w,heights),g.ids,raw,threshold/g.view.zoom)
      : {delta:raw, guides:[]}
    const next = new Map(g.origins)
    for (const id of g.ids) next.set(id,move(g.origins.get(id)!,delta.x,delta.y))
    return { next, guides, delta }
  }
  function drag(event: PointerEvent<SVGSVGElement>) {
    const g = gesture.current
    const end = pixel(event)
    if (!g) {
      if (link && event.pointerType === 'mouse') {
        const p = world(end, camera)
        setLink({ from: link.from, sourcePort: link.sourcePort, end: p, ...hit(p) })
      }
      return
    }
    if (!fingers.current.has(event.pointerId)) return
    fingers.current.set(event.pointerId, end)
    if (g.mode === 'pinch') {
      const [a, b] = fingers.current.values()
      if (a && b) zoom(distance(a, b) / g.span, g.start, g.view, middle(a, b))
      return
    }
    if (g.id !== event.pointerId || (!g.dragged && distance(end, g.start) < 4)) return
    cancelHold()
    g.dragged = true
    const p = world(end, g.view)
    const x = end.x - g.start.x, y = end.y - g.start.y
    if (g.mode === 'port' && canConnect) setLink({ from: g.key, sourcePort: g.sourcePort, end: p, ...hit(p) })
    else if (g.mode === 'pan') setView({ ...g.view, x: g.view.x + x, y: g.view.y + y })
    else if (g.mode === 'box') setMarquee(boxBetween(world(g.start, g.view), p))
    else if (g.mode === 'node' && g.ids.length && !link && !readOnly) {
      setView(g.view)
      const result = displaced(g,end,event.altKey)
      g.preview = g.drop && Math.hypot(result.delta.x, result.delta.y) <= 1e-8 ? undefined : result.next
      setDraft(g.preview)
      setGuides(result.guides)
    }
  }
  function up(event: PointerEvent<SVGSVGElement>) {
    const g = gesture.current
    cancelHold()
    fingers.current.delete(event.pointerId)
    if (!g || (g.mode !== 'pinch' && event.pointerId !== g.id)) return
    if (g.mode === 'pinch' && fingers.current.size) return
    gesture.current = null
    setGuides([])
    setDraft(undefined)
    setMarquee(undefined)
    const end = pixel(event)
    const click = distance(end, g.start) < 5 && !g.dragged
    if (g.mode === 'port' && canConnect) {
      const target = hit(world(end, g.view))
      if (click) setLink({ from: g.key, sourcePort: g.sourcePort })
      else if (target) connect(g.key, target.to, { sourcePort: g.sourcePort, targetPort: target.targetPort }, true)
      else setLink(undefined)
    } else if (g.mode === 'node') {
      // A controlled lock can change before the cancellation effect runs.
      if (g.ids.some(id => locked.has(id))) return
      if (click && !g.frame) choose(g.key, g.toggle, g.targetPort)
      else if (g.ids.length && !readOnly && g.dragged && !link && distance(g.start, end) > 0) {
        const {next} = displaced(g,end,event.altKey)
        if (g.ids.some(id => distance(next.get(id)!,g.origins.get(id)!) > 1e-8)) {
          setHeld(undefined)
          onPositions(next, true, g.drop)
        }
      }
      if (g.frame) onSelect(g.frame)
    } else if (g.mode === 'box') {
      const box = boxBetween(world(g.start, g.view), world(end, g.view))
      const ids = new Set(g.additive ? activeIds : [])
      if (!click) for (const [id, p] of points) if (inBox(id, p, box)) ids.add(id)
      onSelect([...ids])
    } else {
      setLink(undefined)
      if (click && g.mode === 'edge') onEdge(g.key)
    }
  }
  function applyMove(next: Positions, moving = false) {
    setHeld(undefined)
    setView(camera)
    onPositions(next, moving)
  }
  function commitMove(next: Positions, moving = false) {
    if (readOnly || gesture.current || link) return false
    let changed = false
    for (const [id,p] of next) {
      if (!inBounds(p)) return false
      if (distance(destination.get(id)!,p)>1e-8) changed = true
    }
    if (!changed) return false
    applyMove(next, moving)
    return true
  }
  function nudge(dx:number,dy:number,ids=activeIds) {
    const next = new Map(destination)
    for (const id of moving(ids)) {
      const p = destination.get(id)
      if (p) next.set(id,move(p,dx,dy))
    }
    return commitMove(next, true)
  }
  function centered(p: Point, zoom: number, offset = 0): View {
    return { x: size.x / 2 - p.x * zoom, y: size.y / 2 - offset - p.y * zoom, zoom }
  }
  useImperativeHandle(props.handleRef,()=>({
    editSelection: selectionEditor(source, { nodeStyles, frames, lockedIds: props.lockedIds ?? props.view?.lockedIds },
      activeIds, readOnly, result => props.onSelectionEdit?.(result)),
    getCamera: () => view ? {
      x: (size.x / 2 - view.x) / view.zoom, y: (size.y / 2 - view.y) / view.zoom, zoom: view.zoom,
    } : null,
    setCamera(value) {
      const p = readWorkspaceCamera(value)
      cancel()
      setView(p ? centered(p, p.zoom) : undefined)
    },
    align(command,anchorId) {
      const distribute = command === 'distributeX' || command === 'distributeY'
      const ids = [...activeIds].filter(id => !locked.has(id) || (!distribute && id === anchorId))
      return !readOnly && ids.length >= (distribute ? 3 : 2) && commitMove(alignWorkspace(editBoxes(),ids,command,anchorId))
    },
    arrangeContainer(id, options) {
      if (projection || !layout.has(id)) return null
      const result = arrangeContainer(source, allBoxes(allPositions), locks, id, options)
      if (!readOnly && !options?.preview && !gesture.current && !link && result?.movedIds.length) {
        setHeld(undefined)
        commitAll(result.positions)
      }
      return result
    },
    resolveOverlaps(options = {}) {
      if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Expected overlap options')
      const { ids, gap, lockedIds = [], preview } = options
      const result = resolveWorkspaceOverlaps(editBoxes(), {
        ids, gap, lockedIds: Array.isArray(lockedIds) ? [...locked, ...lockedIds] : lockedIds,
      })
      if (!readOnly && !preview && result.movedIds.length) {
        for (const p of result.positions.values()) if (!inBounds(p)) throw new RangeError('Position outside canvas bounds')
        cancel()
        applyMove(result.positions)
      }
      return result
    },
    nudge,
    getRoutingReport: () => smart ? paths.map(({ id, blocked, obstacleIds }) => ({ id, blocked, obstacleIds: [...obstacleIds] })) : [],
    getPositions: () => copyPositions(livePositions()),
    focusNode(id,options) {
      const p = layout.get(id)
      if (!p) return false
      cancel()
      const zoom = Math.min(3, size.x/(card.w+36), size.y/(card.h+36),
        Math.max(camera.zoom, Math.min(size.x/460, size.y/260)))
      const { x, y } = centered(p, zoom)
      animateWorkspaceFocus(svg.current, options, t => setView({
        x:camera.x*(1-t)+x*t, y:camera.y*(1-t)+y*t, zoom:camera.zoom*(1-t)+zoom*t,
      }))
      return true
    },
    fit:()=>{cancel();setView(undefined)},
  }))
  function keyboard(event:KeyboardEvent<SVGSVGElement>) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || gesture.current || link) return
    const direction = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].indexOf(event.key)
    if (direction>=0 && !readOnly) {
      const target = (event.target as Element).closest<SVGGElement>('.ec-node')?.dataset.nodeId
      if (target === undefined && event.target !== event.currentTarget) return
      const ids = target !== undefined && !activeIds.has(target) ? new Set([target]) : activeIds
      if (!ids.size) return
      if (ids !== activeIds) onSelect([...ids])
      const step = event.shiftKey ? 10 : 1
      nudge([-step,step,0,0][direction],[0,0,-step,step][direction],ids)
    } else if (event.key==='Home' || event.key==='0') setView(undefined)
    else if (event.key==='+' || event.key==='=') zoom(1.25)
    else if (event.key==='-') zoom(1/1.25)
    else return
    event.preventDefault()
  }
  const activate = (event: KeyboardEvent, action: () => void) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    setRejection(undefined)
    action()
  }
  const smartPreview = useMemo(() => {
    if (!smart || !canConnect || sourceId === undefined || targetId === undefined) return
    // A host may remove an endpoint or rename a port before the pointer is released.
    if (previewIssue?.code.endsWith('-port') || previewIssue?.code.startsWith('missing-')) return
    // The new edge is last in the unordered bundle, with 12 units between lanes.
    const count = paths.filter(p => (p.source === sourceId && p.target === targetId) ||
      (p.source === targetId && p.target === sourceId)).length
    return smart({ source: sourceId, target: targetId, sourcePort, targetPort }, count * 6).d
  }, [smart, paths, sourceId, targetId, sourcePort, targetPort, canConnect, previewIssue])
  function previewLine() {
    if (!link?.end) return
    if (smartPreview) return smartPreview
    const point = points.get(link.from)
    if (!point) return
    if (link.to !== undefined && (link.sourcePort !== undefined || link.targetPort !== undefined)) {
      const route = workspacePortRoute(data, {
        source: link.from, target: link.to, sourcePort: link.sourcePort, targetPort: link.targetPort,
      }, boxes, 0, routing === 'orthogonal')
      if (route) return route.d
    }
    const names = nodesById.get(link.from)?.ports?.outputs
    const index = names && link.sourcePort !== undefined ? names.indexOf(link.sourcePort) : -1
    const dy = names && index >= 0 ? workspacePortOffset(index, names.length, heights.get(link.from)!) : 0
    return curve(move(point, 0, dy), link.end, card, 0, true).d
  }
  const preview = previewLine()
  function drawPorts(node: NodeSpec, height: number, input: boolean) {
    const labels = input ? node.ports?.inputs ?? [] : node.ports?.outputs ?? [undefined]
    const x = (input ? -1 : 1) * card.w / 2
    const half = portHalfHeight(labels.length, height, portRadius)
    const prefix = input ? (zh ? '连接到 ' : 'Connect to ') : (zh ? '从此节点连线 ' : 'Connect from ')
    return labels.map((name, index) => {
      const y = workspacePortOffset(index, labels.length, height)
      const label = prefix + names.get(node.id) + (name === undefined ? '' : ' · ' + name)
      const active = input ? link?.to === node.id && link.targetPort === name : link?.from === node.id && link.sourcePort === name
      return <g key={name ?? index} className={input ? 'ec-port ec-input' : 'ec-port'}
        data-port-id={input ? undefined : node.id} data-input-id={input ? node.id : undefined} data-port-name={name}
        role="button" tabIndex={0} aria-label={label} aria-pressed={active} transform={`translate(${x} ${y})`}
        onKeyDown={e => activate(e, () => input ? choose(node.id, modified(e) || boxing, name)
          : setLink({ from: node.id, sourcePort: name }))}>
        <title>{label}</title>
        <rect x={-portRadius} y={-half} width={portRadius * 2} height={half * 2} fill="transparent" />
        <circle className="ec-socket" r={Math.min(5.5, half - 1)} pointerEvents="none" />
      </g>
    })
  }
  const arrowLabel = boxing ? (zh ? '拖动框选，轻点增减节点' : 'Drag to select, tap to toggle')
    : canConnect ? (zh ? '从节点右侧圆点拖出连线' : 'Drag a right port to connect')
      : (zh ? '按住 Shift 点击可多选' : 'Shift-click to select multiple nodes')
  const auto = zh ? '自动布局' : 'Auto layout'
  const all = zh ? '适应画布' : 'Fit to view'
  const plus = zh ? '放大' : 'Zoom in'
  const minus = zh ? '缩小' : 'Zoom out'
  const boxLabel = zh ? '框选' : 'Box select'
  const mapLabel = zh ? '小地图' : 'Minimap'
  function nodeSlot(node: NodeSpec): WorkspaceNodeRenderProps {
    const layer = layers.get(node.layer), tone = layer?.index ?? 0
    const style = nodeStyles.get(node.id)
    const color = style?.color || (palette?.length && palette[tone % palette.length]) || 'var(--ec-tone-' + (tone % 5) + ')'
    return {
      node, width:card.w, height:heights.get(node.id)!, selected:activeIds.has(node.id), small,
      name:names.get(node.id)!, layerName:layer?.name ?? node.layer, style, color,
      locked:locked.has(node.id), readOnly, collapsed:!!fold?.collapsedIds.includes(node.id), metric:metrics?.get(node.id),
    }
  }
  const target = activeIds.size === 1 && props.renderNodeActions ? data.nodes.find(n => activeIds.has(n.id)) : undefined
  const actionSlot = target && nodeSlot(target)
  const actions = actionSlot && props.renderNodeActions?.(actionSlot)

  return (
    <div {...surfaceProps(props)} onKeyDown={e => { if (e.key === 'Escape') { cancel(); setBoxing(false) } }}>
      {!data.nodes.length && <p className="ec-status" role="status">{zh ? '没有符合条件的节点' : 'No matching nodes'}</p>}
      <svg className="ec-canvas" ref={svg} role="group" tabIndex={0} data-boxing={boxing} onKeyDown={keyboard}
        data-motion={props.motion === false ? 'off' : undefined} data-flow={flowEnabled ? undefined : 'off'}
        aria-label={readOnly ? (zh ? '图谱画布' : 'Graph canvas') : (zh ? '图编辑画布' : 'Graph editor')}
        onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={cancel}
        onContextMenu={event => {
          if (!onMenu) return
          event.preventDefault()
          cancel()
          onMenu(event.clientX, event.clientY, targetOf(event.target as SVGElement).hit)
        }}>
        {canConnect && <marker id={marker + '-preview'} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto" markerUnits="userSpaceOnUse">
          <path d="M0 0 10 5 0 10 2 5Z" fill="var(--ec-accent)" />
        </marker>}
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}>
          {props.motion && <g className="ec-exits" pointerEvents="none" aria-hidden="true" />}
          {outlines.map(box => <rect key={box.id} className="ec-container" {...box.attrs}
            {...drop?.bounds.get(box.id)} data-active={activeIds.has(box.id)} />)}
          {groups.map(g => <rect key={g.id} className="ec-frame" data-frame-id={g.id} data-count={g.count}
            x={g.x} y={g.y} width={g.w} height={g.h} rx="15" fill={g.color} stroke={g.color}
            data-active={g.ids.every(id => activeIds.has(id))} />)}
          {paths.map((path, index) => {
            const active = path.id === edgeId
            const near = activeIds.has(path.source) || activeIds.has(path.target)
            const caption = pickText(path.label, locale) || path.type || path.text
            const label = [names.get(path.source), caption, names.get(path.target)].filter(Boolean).join(' → ')
              + ((smart || edgeStyles.get(path.id)?.waypoints) && path.blocked ? (zh ? ' · 路线受阻' : ' · Route blocked') : '')
            const { x, y, w, h } = path.box
            const { style, width, pattern, flow, duration, dash, overlay, label: customLabel, typedLabel } = workspaceEdge(props.extensions, {
              id:path.id, relation:path.relation, label:caption, path:path.d, routing, blocked:path.blocked,
              selected:active, near, small, readOnly, style:edgeStyles.get(path.id),
            }, active ? 3.4 : near ? 2 : 1.65, renderEdgeLabel)
            const arrow = marker + '-' + index
            const arrowSize = Math.max(9, width * 2.3)
            const offset = duration ? (path.horizontal ? [0, -13] : [w / 2 + 6, 0]) : [0, 0]
            return (
              <g key={path.id} className="ec-edge" data-edge-id={path.id} data-near={near} role="button" tabIndex={0}
                data-routing={routing} data-blocked={path.blocked || undefined}
                data-pattern={pattern} data-flow={flow ?? 'off'} data-color={style?.color} data-width={width} data-base-width={style?.width ?? 1.65}
                style={{ '--ec-custom-line': style?.color } as CSSProperties}
                aria-pressed={active} aria-label={label} onKeyDown={e => activate(e, () => onEdge(path.id))}>
                <title>{label}</title>
                <marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth={arrowSize} markerHeight={arrowSize}
                  orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 10 5 0 10 2 5Z" fill="var(--ec-paint)" /></marker>
                <path className="ec-hit" d={path.d} />
                {active && <path className="ec-selection" d={path.d} strokeWidth={width + 6} />}
                <path className="ec-link" d={path.d} markerEnd={`url(#${arrow})`} strokeWidth={width}
                  strokeDasharray={dash} strokeLinecap={pattern === 'dotted' ? 'round' : 'butt'} />
                {overlay != null && <g className="ec-edge-overlay" pointerEvents="none" aria-hidden="true">{overlay}</g>}
                {flow === undefined && (active || near) && <path className="ec-flow" d={path.d} />}
                {duration > 0 && particles && <g className="ec-particle" data-edge-id={path.id} aria-hidden="true">
                  <animateMotion path={path.d} dur={duration + 's'} begin={-(index % 7) * 0.31 + 's'} repeatCount="indefinite" />
                  <circle r={6 + width / 2} opacity="0.22" />
                  <circle r={3 + width / 3} stroke="var(--ec-base)" strokeWidth="1" />
                  <circle r="1.4" fill="var(--ec-ink)" />
                </g>}
                {showLabels && <g className="ec-edge-label" data-edge-id={path.id} transform={`translate(${x + offset[0]} ${y + offset[1]})`}>
                  {customLabel
                    ? (typedLabel ? <g className="ec-edge-content">{customLabel(w, h)}</g> : customLabel(w, h))
                    : <><rect x={-w / 2} y={-h / 2} width={w} height={h} rx="5" />
                      <text textAnchor="middle" y="3.6">{path.text}</text></>}
                </g>}
              </g>
            )
          })}
          {groups.map(({ id, ids, tag, caption, color, count, title }) => (
            <g key={id} className="ec-frame-title" data-frame-id={id} data-count={count} role="button" tabIndex={0}
              aria-label={title + ' · ' + count} aria-pressed={ids.every(key => activeIds.has(key))}
              onKeyDown={e => activate(e, () => onSelect(ids))} style={{ '--ec-frame': color } as CSSProperties}
              transform={`translate(${tag.x - tag.w / 2} ${tag.y})`}>
              <title>{title + ' · ' + count}</title>
              <rect y={-tag.h / 2} width={tag.w} height={tag.h} rx="7" />
              <circle cx="10" cy="0" r="3" fill={color} />
              <text x="18" y="4">{caption}</text>
              <text className="ec-frame-count" x={tag.w - 7} y="4" textAnchor="end">{count}</text>
            </g>
          ))}
          {data.nodes.map(n => {
            const pos = points.get(n.id)!
            const slot = actionSlot?.node === n ? actionSlot : nodeSlot(n)
            const { name, selected:active, style:custom, locked:fixed, color, height } = slot
            const renderer = (n.type !== undefined
              ? props.extensions?.nodes?.get(n.type)?.render ?? props.nodeRenderers?.get(n.type) : undefined) ?? renderNode
            const near = selected?.source === n.id || selected?.target === n.id
            const live = slot.metric && workspaceMetricCard(slot.metric,locale)
            const business = live ?? (!renderer && custom?.template === 'business' ? workspaceBusinessCard(n, custom, locale) : undefined)
            const button = foldControl(fold, n.id, name, zh)
            const toggle = () => button && props.onCollapsedChange?.(button.next)
            const title = name + ' · ' + n.id + (business ? ' · ' + business.status + ' · ' + business.metricLabel + ' ' + business.metricValue : '')
              + (fixed ? (zh ? ' · 位置锁定' : ' · Position locked') : '')
            const shape = custom?.shape ?? 'round'
            const radius = shape === 'pill' ? height / 2 : shape === 'rect' ? 2 : 11
            return (
              <g key={n.id} transform={`translate(${pos.x} ${pos.y})`} style={{ '--ec-tone': color } as CSSProperties}>
                <g className="ec-node" data-node-id={n.id} data-near={near} data-drag={!!draft && layout.get(n.id) !== pos}
                  data-metric-tone={live?.tone}
                  data-template={custom?.template ?? 'card'} data-icon={custom?.icon ?? 'auto'}
                  data-shape={shape} data-color={custom?.color} data-target={link?.to === n.id || (marquee && inBox(n.id, pos, marquee))}
                  data-invalid={previewIssue?.to === n.id || undefined} data-locked={fixed || undefined}
                  role="button" tabIndex={0} aria-label={title} aria-pressed={active}
                  onKeyDown={e => activate(e, () => choose(n.id, modified(e) || boxing))}>
                  <title>{title}</title>
                  <rect className="ec-card" x={-card.w / 2} y={-height / 2} width={card.w} height={height} rx={radius} />
                  {renderer
                    ? <g className="ec-content" pointerEvents="none">{renderer(slot)}</g>
                    : showLabels && business && custom?.template !== 'compact' ? <BusinessCard slot={slot} card={business} />
                    : <CardText slot={slot} labels={showLabels} />}
                  {fixed && <g className="ec-lock" aria-hidden="true" pointerEvents="none"
                    transform={`translate(${card.w / 2 - 23} ${-height / 2})`}>
                    <circle r="9" fill="var(--ec-ink)" />
                    <path d="M-3 -1v-2a3 3 0 0 1 6 0v2M-4 -1h8v6h-8z" fill="none" stroke="var(--ec-card)" strokeWidth="1.5" />
                  </g>}
                  {renderBadge && <g className="ec-badge" pointerEvents="none" transform={`translate(${card.w/2} ${-height/2})`}>
                    {renderBadge(slot)}
                  </g>}
                </g>
                {canConnect && drawPorts(n, height, false)}
                {canConnect && drawPorts(n, height, true)}
                {button && <g {...button.attrs} className="ec-fold" role="button" tabIndex={props.onCollapsedChange ? 0 : -1}
                  aria-disabled={!props.onCollapsedChange} transform={`translate(${28-card.w/2} ${-height/2-2})`}
                  onPointerDown={e => e.stopPropagation()} onClick={toggle}
                  onKeyDown={e => { if (!e.repeat) activate(e, toggle) }}>
                  <title>{button.attrs['aria-label']}</title>
                  <rect className="ec-fold-bg" x={-19} y={-11} width={38} height={22} rx={11} />
                  <text textAnchor="middle" y={4}>{button.text}</text>
                </g>}
              </g>
            )
          })}
          {dropHint && <rect className="ec-container-drop" aria-hidden="true" {...dropHint} />}
          {!readOnly && props.onEdgeEdit && <g ref={handles} className="ec-waypoints" />}
          {!readOnly && guides.map(line => <line key={line.axis} className="ec-guide" data-axis={line.axis}
            aria-hidden="true" pointerEvents="none" vectorEffect="non-scaling-stroke"
            x1={line.axis==='x'?line.value:line.from} y1={line.axis==='y'?line.value:line.from}
            x2={line.axis==='x'?line.value:line.to} y2={line.axis==='y'?line.value:line.to} />)}
          {preview && <path className="ec-preview" data-invalid={!!previewIssue || undefined}
            d={preview} markerEnd={`url(#${marker}-preview)`} />}
          {marquee && <rect className="ec-marquee" x={marquee.x - marquee.w / 2} y={marquee.y - marquee.h / 2}
            width={marquee.w} height={marquee.h} rx="3" />}
        </g>
      </svg>
      {dropHint && <span role="status" className="ec-drop-label">{containerDropLabel(dropHint, names, zh)}</span>}
      {actionSlot && actions != null && actions !== false &&
        <NodeActions key={actionSlot.node.id} label={actionSlot.name + (zh ? ' · 节点操作' : ' · Node actions')}>
          {actions}
        </NodeActions>}
      {showMap && <MiniMap points={points} card={card} camera={camera} size={size} edges={showEdges ? data.relations : []}
        active={activeIds} label={mapLabel} locate={p => setView(centered(p, camera.zoom, 24))} />}
      <div className="ec-controls">
        <button type="button" className="ec-box-toggle" aria-label={boxLabel} aria-pressed={boxing} title={boxLabel}
          onClick={() => { cancel(); setBoxing(!boxing) }}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="2" width="15" height="14" rx="2" strokeDasharray="3 3" />
            <path d="m9 9 9 3-4 1 2 4-2 1-2-4-2 2z" fill="currentColor" strokeWidth=".8" /></svg>
          <span>{boxLabel}</span>
        </button>
        {!readOnly && <button type="button" className="ec-auto" aria-label={auto} title={auto} onClick={reset}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 2h6v6H2zM12 2h6v6h-6zM2 12h6v6H2zM12 12h6v6h-6z" /></svg>
          <span>{auto}</span>
        </button>}
        <button type="button" className="ec-zoom-out" aria-label={minus} title={minus} onClick={() => zoom(1 / 1.25)}>−</button>
        <output>{Math.round(camera.zoom * 100)}%</output>
        <button type="button" className="ec-zoom-in" aria-label={plus} title={plus} onClick={() => zoom(1.25)}>+</button>
        <button type="button" className="ec-fit" aria-label={all} title={all} onClick={() => { cancel(); setView(undefined) }}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 3H3v4m10-4h4v4M3 13v4h4m10-4v4h-4" /><rect x="7" y="7" width="6" height="6" rx="1"/></svg>
        </button>
        <button type="button" className="ec-map-toggle" aria-label={mapLabel} aria-expanded={showMap} title={mapLabel}
          onClick={() => { cancel(); setShowMap(!showMap) }}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m2 5 5-2 6 2 5-2v12l-5 2-6-2-5 2zM7 3v12m6-10v12" /></svg>
        </button>
      </div>
      {issue && <span className="ec-connection-issue" role="status" data-code={issue.code}>{issue.message}</span>}
      {link ? <button type="button" className="ec-cancel" onClick={cancel}>
        {zh ? '点击目标节点 · 取消' : 'Pick a target · Cancel'} ×
      </button> : <span className="ec-hint">{arrowLabel}</span>}
    </div>
  )
}
