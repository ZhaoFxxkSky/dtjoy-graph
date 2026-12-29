import { computed, h, shallowRef, useId, watch, type PropType, type Ref, type VNode } from 'vue'
import {
  arrowStep, validateWorkspaceConnection, workspaceConnectionPorts, workspacePortOffset, workspacePortRoute,
  type NodeSpec, type WorkspaceBox, type WorkspaceConnectionIssue, type WorkspacePortSelection,
  type WorkspacePosition as Point, type WorkspaceSmartRouter,
} from '@dtjoy-graph/core/workspace'
import type { WorkspaceCanvasProps } from './workspace.js'
import { trigger } from './workspace-decorations.js'

export const connectionProps = {
  onConnect: Function as PropType<WorkspaceCanvasProps['onConnect']>,
  onConnectRejected: Function as PropType<WorkspaceCanvasProps['onConnectRejected']>,
  connectionRules: Object as PropType<WorkspaceCanvasProps['connectionRules']>,
}

type Input = {
  svg: Ref<SVGSVGElement | null>
  positions: Readonly<Ref<ReadonlyMap<string, Point>>>
  width: number
  height: number
  boundary: (target: Point, start: Point) => Point
  dragging: () => boolean
  listen: () => void
  cancel: () => void
  hold: () => void
  portDown: (e: PointerEvent, id: string, ports: WorkspacePortSelection) => void
  select: (id: string) => void
  nodeKey: (e: KeyboardEvent, id: string) => void
}

/** Shares the canvas pointer capture and navigation gestures. Never edits the graph. */
export function useWorkspaceConnections(props: WorkspaceCanvasProps, input: Input) {
  const { width, height, svg, positions, cancel } = input
  const marker = 'ec-connect-' + useId()
  const enabled = computed(() => !props.projection && !props.readOnly && typeof props.onConnect === 'function')
  const nodes = computed(() => new Map(props.data.nodes.map(node => [node.id, node])))
  const link = shallowRef<WorkspacePortSelection & { from: string; to?: string; end?: Point }>()
  const rejected = shallowRef<WorkspaceConnectionIssue>()
  const from = computed(() => link.value?.from)
  const to = computed(() => link.value?.to)
  const output = computed(() => link.value?.sourcePort)
  const destination = computed(() => link.value?.targetPort)
  const zh = computed(() => props.locale === 'zh-CN')
  function selection(source: string, target: string, targetPort?: string) {
    const a = nodes.value.get(source), b = nodes.value.get(target)
    const ports = { sourcePort: output.value, targetPort }
    return a && b ? workspaceConnectionPorts(a, b, ports) : ports
  }
  function check(source: string, target: string, ports: WorkspacePortSelection) {
    const rules = props.connectionRules
    return validateWorkspaceConnection(props.data, source, target, { ...rules, locale: rules?.locale ?? props.locale }, ports)
  }
  // Moving within one card should not repeatedly invoke host checks.
  const issue = computed(() => from.value !== undefined && to.value !== undefined
    ? check(from.value, to.value, selection(from.value, to.value, destination.value)) : rejected.value)
  watch(enabled, value => { if (!value) cancel() })

  function clear() {
    link.value = undefined
    rejected.value = undefined
  }
  function dismiss() {
    if (link.value || rejected.value) cancel()
  }
  function begin(id: string, sourcePort?: string) {
    if (!enabled.value || input.dragging()) return
    rejected.value = undefined
    link.value = { from: id, sourcePort }
    input.listen()
  }
  function start(id: string | undefined, frame: boolean, ports?: WorkspacePortSelection) {
    if (ports && !enabled.value) return false
    if (link.value && (id === undefined || frame)) cancel()
    rejected.value = undefined
    if (id !== undefined && ports && ports.targetPort === undefined) link.value = { from: id, sourcePort: ports.sourcePort }
    else if (id !== undefined && link.value) focus(id, ports?.targetPort)
    return true
  }
  function connect(source: string, target: string, targetPort?: string, dragged = false) {
    const ports = selection(source, target, targetPort)
    cancel()
    if (!enabled.value) return
    const problem = check(source, target, ports)
    if (problem) {
      rejected.value = problem
      props.onConnectRejected?.(problem)
      return
    }
    // Match React: returning to the source cancels a drag unless explicitly allowed.
    if (dragged && source === target && props.connectionRules?.allowSelf !== true) return
    input.hold()
    if (ports.sourcePort !== undefined || ports.targetPort !== undefined) props.onConnect?.(source, target, ports)
    else props.onConnect?.(source, target)
  }
  function choose(id: string, targetPort?: string) {
    rejected.value = undefined
    if (!link.value) return false
    connect(link.value.from, id, targetPort)
    return true
  }
  function release({ id, port, moved }: { id?: string; port: boolean; moved: boolean }) {
    // Keep the source armed after a click, including the following lostpointercapture.
    if (!link.value || (port && !moved)) return
    const target = moved ? link.value.to : id
    if (target === undefined) cancel()
    else connect(link.value.from, target, link.value.targetPort, port && moved)
  }

  function pointAt(e: PointerEvent) {
    const matrix = svg.value?.getScreenCTM()?.inverse()
    if (!matrix) return
    const x = matrix.a * e.clientX + matrix.c * e.clientY + matrix.e
    const y = matrix.b * e.clientX + matrix.d * e.clientY + matrix.f
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y }
  }
  const hitHeight = (count: number) => count === 1 ? 13 : Math.min(11, height / (count * 2))
  function hit(end: Point) {
    let target: string | undefined
    for (const [id, p] of positions.value) {
      const dx = end.x - p.x, dy = end.y - p.y
      if (Math.abs(dx + width / 2) <= 13) {
        const inputs = nodes.value.get(id)?.ports?.inputs
        const port = inputs?.find((_, i) =>
          Math.abs(dy - workspacePortOffset(i, inputs.length, height)) <= hitHeight(inputs.length))
        if (port !== undefined) return { to: id, targetPort: port }
      }
      if (Math.abs(dx) <= width / 2 + 6 && Math.abs(dy) <= height / 2 + 5) target = id
    }
    return { to: target, targetPort: target === undefined ? undefined : nodes.value.get(target)?.ports?.inputs?.[0] }
  }
  function track(e: PointerEvent) {
    if (!link.value) return
    const end = pointAt(e)
    const { from, sourcePort } = link.value
    if (!end) { link.value = { from, sourcePort }; return }
    const target = hit(end)
    if (target.to !== undefined && target.to === link.value.to && target.targetPort === link.value.targetPort) return
    link.value = { from, sourcePort, ...target, end }
  }
  function focus(id: string, port?: string) {
    if (!link.value || input.dragging()) return
    link.value = { ...link.value, to: id, targetPort: port ?? nodes.value.get(id)?.ports?.inputs?.[0],
      end: positions.value.get(id) }
  }
  function activate(id: string, ports: WorkspacePortSelection) {
    if (ports.targetPort === undefined) begin(id, ports.sourcePort)
    else if (!choose(id, ports.targetPort)) input.select(id)
  }
  function targetAttrs(id: string) {
    if (!link.value) return
    return {
      'data-target': to.value === id ? 'true' : undefined,
      'data-invalid': to.value === id && issue.value ? 'true' : undefined,
      onFocus: () => focus(id),
      onClick: (e: MouseEvent) => { if (!e.detail) choose(id) },
    }
  }
  function withPorts(card: VNode, node: NodeSpec, p: Point, name: string, color: string) {
    const parts = [card]
    if (!enabled.value) return parts
    const { id, ports } = node
    function side(incoming: boolean, names: readonly (string | undefined)[]) {
      const prefix = incoming ? (zh.value ? '连接到 ' : 'Connect to ') : (zh.value ? '从此节点连线 ' : 'Connect from ')
      const x = p.x + (incoming ? -width : width) / 2
      const half = hitHeight(names.length)
      names.forEach((port, index) => {
        const y = p.y + workspacePortOffset(index, names.length, height)
        const pick = incoming ? { targetPort: port } : { sourcePort: port }
        const label = prefix + name + (port === undefined ? '' : ' · ' + port)
        const active = incoming ? to.value === id && destination.value === port : from.value === id && output.value === port
        parts.push(h('g', {
          class: incoming ? 'ec-port ec-input' : 'ec-port', key: (incoming ? 'in:' : 'out:') + index + ':' + id,
          role: 'button', tabindex: 0, [incoming ? 'data-input-id' : 'data-port-id']: id, 'data-port-name': port,
          transform: `translate(${x} ${y})`, style: { '--ec-tone': color },
          'aria-pressed': String(active), 'aria-label': label,
          'data-invalid': incoming && active && issue.value ? 'true' : undefined,
          onFocus: incoming ? () => focus(id, port) : undefined,
          onPointerdown: (e: PointerEvent) => input.portDown(e, id, pick),
          onKeydown: (e: KeyboardEvent) => {
            if ((incoming || link.value) && arrowStep(e.key)) input.nodeKey(e, id)
            else if (!e.repeat) trigger(e, () => activate(id, pick))
          },
          onClick: (e: MouseEvent) => { if (!e.detail) activate(id, pick) },
        }, [
          h('title', label),
          h('rect', { x: -13, y: -half, width: 26, height: half * 2, fill: 'transparent' }),
          h('circle', { class: 'ec-socket', r: 5.5 }),
        ]))
      })
    }
    side(false, ports?.outputs ?? [undefined])
    if (ports?.inputs) side(true, ports.inputs)
    return parts
  }
  function previewPath(source: Point, pointer: Point, target?: Point) {
    const names = from.value === undefined ? undefined : nodes.value.get(from.value)?.ports?.outputs
    const index = names && output.value !== undefined ? names.indexOf(output.value) : -1
    const dy = index < 0 ? 0 : workspacePortOffset(index, names!.length, height)
    const start = { x: source.x + width / 2, y: source.y + dy }
    const move = 'M' + start.x + ' ' + start.y
    if (target === source) return move + 'c60 0 23 -80 -39 -33'
    const end = target ? input.boundary(target, start) : pointer
    const bend = Math.max(28, Math.abs(end.x - start.x) / 2)
    const approach = end.x < start.x ? bend : -bend
    return move + ' C' + (start.x + bend) + ' ' + start.y + ' ' +
      (end.x + approach) + ' ' + end.y + ' ' + end.x + ' ' + end.y
  }
  function preview(bounds: ReadonlyMap<string, WorkspaceBox>, smart?: WorkspaceSmartRouter) {
    const pending = link.value
    if (!pending?.end) return []
    const source = positions.value.get(pending.from)
    if (!source) return []
    const target = pending.to === undefined ? undefined : positions.value.get(pending.to)
    const edge = pending.to === undefined ? undefined : {
      source: pending.from, target: pending.to, sourcePort: pending.sourcePort, targetPort: pending.targetPort,
    }
    // A live port rename can invalidate a socket while the pointer is down.
    if (smart && (issue.value?.code === 'source-port' || issue.value?.code === 'target-port')) return []
    // Preview the lane the new edge will occupy when appended to the bundle.
    const lane = smart && edge && props.showEdges ? 6 * props.data.relations.filter(r =>
      r.source === edge.source && r.target === edge.target || r.source === edge.target && r.target === edge.source).length : 0
    const route = edge && (smart ? smart(edge, lane) : workspacePortRoute(props.data, edge, bounds, 0, props.routing === 'orthogonal'))
    return [
      h('marker', { id: marker, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 9,
        markerHeight: 9, orient: 'auto', markerUnits: 'userSpaceOnUse' }, [
        h('path', { d: 'M0 0 10 5 0 10 2 5Z', fill: issue.value ? 'var(--ec-reject)' : 'var(--ec-accent)' }),
      ]),
      h('path', { class: 'ec-preview', 'aria-hidden': 'true', d: route?.d ?? previewPath(source, pending.end, target),
        'marker-end': 'url(#' + marker + ')', 'data-invalid': issue.value ? 'true' : undefined }),
    ]
  }
  function feedback() {
    const problem = issue.value
    return [
      problem && h('span', { class: 'ec-connection-issue', role: 'status', 'data-code': problem.code }, problem.message),
      link.value && h('button', { class: 'ec-cancel', type: 'button', onClick: cancel,
        'aria-label': zh.value ? '取消连线' : 'Cancel connection' },
      zh.value ? '点击目标节点 · 取消 ×' : 'Pick a target · Cancel ×'),
    ]
  }
  return { get active() { return link.value !== undefined }, start, clear, dismiss, choose, release, track,
    focus, targetAttrs, withPorts, preview, feedback }
}
