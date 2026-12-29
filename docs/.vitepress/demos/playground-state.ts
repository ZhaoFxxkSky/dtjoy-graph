import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { useData } from 'vitepress'
import { layoutWorkspace, pickText, relationId, type StrataData, type WorkspacePosition } from 'dtjoy-graph/headless'
import { workspaceTokens, type WorkspaceCanvasHandle } from 'dtjoy-graph/vue/workspace'
import type { PlayOptions } from './playground-code'
import { presets, paymentDesign, portExample, businessExample, alignmentExample, overlapExample, routingExample } from './playground-data'
import { editGraph, type EditCommand } from './playground-edit'
import { retainExtras, type WorkspaceDocument } from './playground-file'

export type Frame = WorkspaceDocument & {
  id: string
  name: string
  ids: string[]
  edge?: string
}

const defaults = (light = true, narrow = false): PlayOptions => ({
  mode:'layered', direction:narrow ? 'TB' : 'LR', routing:'curve', theme:'default',
  light, editable:true, snap:true, showLabels:true, showEdges:true,
})

export function usePlayground() {
  const { isDark } = useData()
  const initial = () => defaults(!isDark.value, window.matchMedia('(max-width: 600px)').matches)
  const first = presets[0]
  const current = shallowRef<Frame>({
    id:first.id, name:first.name, data:first.data, options:defaults(), styles:new Map(), ids:[first.data.nodes[0].id],
  })
  const canvas = ref<WorkspaceCanvasHandle>()
  // A reference is a property of this selection, not a saved node lock.
  const anchor = ref<string>()
  watch(() => current.value, (now, prev) => {
    if (anchor.value !== undefined && (now.data !== prev.data || now.ids.length < 2 || !now.ids.includes(anchor.value))) {
      anchor.value = undefined
    }
  }, { flush:'sync' })
  const panel = ref<'canvas'|'inspector'|'frames'|'palette'>('canvas')
  const message = ref('')
  const graph = computed(() => current.value.data)
  const options = computed(() => current.value.options)
  const lockedCount = computed(() => current.value.ids.filter(id => current.value.lockedIds?.includes(id)).length)
  const tokens = computed(() => workspaceTokens(options.value.theme, options.value.light))
  const edge = computed(() => graph.value.relations.find(r => relationId(r) === current.value.edge))
  const selection = computed(() => {
    if (edge.value) {
      const label = (id:string) => pickText(graph.value.nodes.find(n => n.id === id)?.label,'zh-CN') || id
      return label(edge.value.source) + ' → ' + label(edge.value.target)
    }
    const ids = current.value.ids
    if (ids.length > 1) return '选中 ' + ids.length + ' 个节点'
    const node = graph.value.nodes.find(n => n.id === ids[0])
    return node ? (pickText(node.label,'zh-CN') || node.id) : '未选择节点'
  })

  // A frame keeps graph, positions, styles and the selection that goes with them together.
  // Updating only the selection does not consume an undo step.
  const past = shallowRef<Frame[]>([])
  const future = shallowRef<Frame[]>([])
  function apply(next: Frame, fit = false) {
    const prev = current.value
    current.value = next
    message.value = ''
    if (panel.value === 'inspector' && !next.ids.length && next.edge===undefined) panel.value = 'canvas'
    if (fit || (prev.points && !next.points)) nextTick(() => canvas.value?.fit())
  }
  function commit(change: Partial<Frame>, fit = false) {
    past.value = [...past.value.slice(-29), current.value]
    future.value = []
    apply({ ...current.value, ...change }, fit)
  }
  function travel(back: boolean) {
    const from = back ? past : future
    const to = back ? future : past
    const target = from.value.at(-1)
    if (!target) return
    to.value = [...to.value, current.value]
    from.value = from.value.slice(0,-1)
    apply(target, current.value.data !== target.data)
  }
  function select(ids: string[], edgeId?: string) {
    current.value = { ...current.value, ids, edge:edgeId }
    message.value = ''
    const wholeFrame = ids.length && [...current.value.frames?.values() ?? []]
      .some(f => f.members.length === ids.length && ids.every(id => f.members.includes(id)))
    if (edgeId !== undefined) panel.value = 'inspector'
    else if (wholeFrame || panel.value==='frames') panel.value = 'frames'
    else panel.value = ids.length ? 'inspector' : 'canvas'
  }
  function lockSelection(lock = lockedCount.value !== current.value.ids.length) {
    const { ids, lockedIds, points } = current.value
    if (!options.value.editable || !canvas.value || !ids.length) return
    const locks = new Set(lockedIds)
    const positions = new Map(points)
    const visible = canvas.value.getPositions()
    for (const id of ids) {
      if (!lock) locks.delete(id)
      else if (!locks.has(id) && visible.has(id)) {
        locks.add(id)
        positions.set(id,visible.get(id)!)
      }
    }
    if (locks.size === (lockedIds?.length ?? 0)) return
    commit({ lockedIds:locks.size ? [...locks] : undefined, points:lock ? positions : points })
  }
  function lockedPositions() {
    const { lockedIds } = current.value
    if (!lockedIds?.length || !canvas.value) return
    const visible = canvas.value.getPositions()
    return new Map([...visible].filter(([id]) => lockedIds.includes(id)))
  }
  function configure(patch: Partial<PlayOptions>) {
    const opts = { ...options.value, ...patch }
    const relayout = opts.mode !== options.value.mode || opts.direction !== options.value.direction
    if (Object.entries(patch).some(([k,v]) => options.value[k as keyof PlayOptions] !== v)) {
      const clearEdge = !opts.showEdges && current.value.edge !== undefined
      const previous = relayout ? lockedPositions() : undefined
      const placed = previous && layoutWorkspace(graph.value, { mode:opts.mode, direction:opts.direction, previous })
      commit({
        options:opts, points:relayout ? placed : current.value.points,
        ...(clearEdge ? { edge:undefined, ids:[graph.value.nodes[0].id] } : {}),
      }, relayout)
    }
  }
  function setPositions(points: Map<string, WorkspacePosition> | null) {
    const before = current.value.points
    if (!options.value.editable || (!before && !points)) return
    if (points && before?.size === points.size && [...points].every(([id,p]) => {
      const old = before.get(id)
      return old?.x === p.x && old.y === p.y
    })) return
    commit({ points:points ?? undefined })
  }
  function reset() {
    commit({ options:initial(), points:lockedPositions(), ids:[graph.value.nodes[0].id], edge:undefined }, true)
    panel.value = 'canvas'
  }
  function showBusiness() {
    if (current.value.id !== 'business') {
      commit({ ...businessExample(), points:undefined, frames:undefined, edge:undefined, lockedIds:undefined,
        options:{ ...options.value, showLabels:true, showEdges:true } }, true)
    }
    select(['pay'])
  }
  function changeGraph(id: string, data: StrataData) {
    if (graph.value === data && current.value.id === id) return
    const existing = new Set(data.nodes.map(n => n.id))
    const keep = (key:string) => id === 'custom' && existing.has(key)
    const styles = new Map([...current.value.styles].filter(([key]) => keep(key)))
    let points = new Map([...(current.value.points ?? [])].filter(([key]) => keep(key)))
    if (id === 'custom' && canvas.value) {
      const previous = canvas.value.getPositions()
      const shared = data.nodes.filter(n => previous.has(n.id)).length
      if (shared && shared < data.nodes.length) {
        const { mode, direction } = options.value
        points = layoutWorkspace(data, { mode, direction, previous })
      }
    }
    const ids = current.value.ids.filter(keep)
    const extras = id === 'custom' ? retainExtras(current.value,data) : {}
    commit({ id, name:presets.find(p => p.id === id)?.name ?? current.value.name,
      data, points:points.size ? points : undefined, styles, edge:undefined,
      edgeStyles:extras.edgeStyles, frames:extras.frames, lockedIds:extras.lockedIds,
      ids:ids.length ? ids : [data.nodes[0].id] }, true)
    panel.value = 'canvas'
  }
  function openWorkspace(doc:WorkspaceDocument, name:string) {
    // Treat opening a whole file as one reversible edit. Never mix the two views by ID.
    commit({
      id:'custom', name, data:doc.data, points:doc.points, styles:doc.styles,
      options:{ ...doc.options, editable:options.value.editable },
      frames:doc.frames, edgeStyles:doc.edgeStyles, lockedIds:doc.lockedIds, ids:[doc.data.nodes[0].id], edge:undefined,
    }, true)
    panel.value = 'canvas'
  }
  function nameWorkspace(name:string) {
    current.value = { ...current.value, name }
  }
  function edit(command: EditCommand): boolean {
    if (!options.value.editable || !canvas.value) return false
    try {
      const frame = current.value
      const result = editGraph({
        data:frame.data, points:canvas.value.getPositions(), styles:frame.styles, ids:frame.ids, edge:frame.edge,
        frames:frame.frames, edgeStyles:frame.edgeStyles, lockedIds:frame.lockedIds,
      }, command)
      const structural = ['addNode','addTemplate','duplicate','remove'].includes(command.type)
      const opts = command.type === 'connect' ? { ...options.value, showEdges:true } : options.value
      const isFrame = command.type==='frame' || command.type==='frameMembers' || command.type==='unframe'
      commit({
        data:result.data, styles:result.styles, ids:result.ids, edge:result.edge, options:opts,
        frames:result.frames, edgeStyles:result.edgeStyles, lockedIds:result.lockedIds,
        points:structural || command.type==='connect' || command.type==='reconnect' ? result.points : frame.points, id:'custom',
      }, structural)
      if (command.type==='addTemplate') panel.value = 'palette'
      else if (isFrame) panel.value = 'frames'
      else if (result.ids.length || result.edge !== undefined) panel.value = 'inspector'
      return true
    } catch (err) {
      message.value = err instanceof Error ? err.message : '无法应用这次修改。'
      return false
    }
  }
  onMounted(() => {
    current.value = { ...current.value, options:initial() }
    const view = new URLSearchParams(window.location.search).get('panel')
    if (view === 'layout') {
      current.value = { ...current.value, options:{ ...options.value, mode:'tree' } }
    }
    if (view === 'align') {
      current.value = { ...current.value, ...alignmentExample(), options:{ ...options.value, direction:'LR' } }
      anchor.value = 'pay'
      panel.value = 'inspector'
    }
    if (view === 'lock') {
      current.value = { ...current.value, ...alignmentExample(), id:'lock', name:'锁定支付服务',
        options:{ ...options.value, direction:'LR' }, lockedIds:['pay'] }
      anchor.value = 'pay'
      panel.value = 'inspector'
    }
    if (view === 'overlap') {
      current.value = { ...current.value, ...overlapExample(), options:{ ...options.value, direction:'LR' } }
      panel.value = 'inspector'
    }
    if (view === 'routing') {
      current.value = { ...current.value, ...routingExample(), options:{ ...options.value, direction:'LR', routing:'smart' } }
    }
    if (view === 'palette') panel.value = 'palette'
    if (view === 'business') {
      current.value = { ...current.value, ...businessExample() }
      select(['pay'])
    }
    if (view === 'ports') {
      const { styles, edgeStyles } = paymentDesign()
      current.value = { ...current.value, id:'custom', name:'支付接口', data:portExample(), styles, edgeStyles }
      select(['pay'])
    }
    if (view === 'node') select(['pay'])
    if (view === 'edge' || view === 'frames') {
      current.value = {
        ...current.value, id:'custom', name:'交易流向',
        ...paymentDesign(),
      }
      if (view === 'edge') select([], 'charge')
      else select(['stock','pay'])
    }
  })
  return { current, options, graph, tokens, edge, panel, selection, message, past, future, canvas, anchor, initial, openWorkspace, nameWorkspace,
    select, configure, changeGraph, showBusiness, edit, reset, travel, setPositions, lockedCount, lockSelection }
}
