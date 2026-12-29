import { Strata } from '../../engine/index.js'
import type { StrataView } from '../../engine/types.js'
import { isFatal } from '../../resolve.js'
import { foldWorkspace } from '../../workspace-fold.js'
import { DARK, LIGHT } from '../../theme.js'
import type { GraphFrame, GraphPhase } from './types.js'
import { advance, cardCenters, flight } from './flight.js'
import { paintMetric } from './metric.js'

interface Events {
  phase(phase: GraphPhase): void
  select(id: string): void
  closed(view: StrataView): void
  fail(error: unknown): void
}
export interface Space {
  update(frame: GraphFrame, restore?: Partial<StrataView>): void
  setCamera(camera: StrataView['camera'] | null): void
  capture(): StrataView
  focus(id: string): void
  reset(): void
  dispose(): void
}

const lightColors = ['#447bda', '#00886f', '#8960d6', '#cc702c']
const darkColors = ['#84acff', '#4edabf', '#b59cff', '#ffbf82']

// A nested field normally shares its parent's compact label cluster. Give
// searchable nodes their own positions so the camera can frame them separately.
function projectBranches(frame: GraphFrame) {
  return !!(frame.search || frame.filter) && !frame.spatialLayout && frame.data.nodes.some(n => n.parent !== undefined)
}

/** Loaded only for the first spatial request. Layout is synchronous for workspace-sized graphs. */
export function mountSpace(root: HTMLElement, space: HTMLElement, initial: GraphFrame,
  snapshot: Partial<StrataView> | undefined, events: Events): Space {
  let frame = initial
  let progress = 0
  let endView: StrataView
  let selected = new Set<string>()
  let ranks = new Map<string, number>()
  let route: Set<string> | undefined
  function expanded() {
    if (!frame.collapsedIds || projectBranches(frame)) return []
    const parents = new Set(frame.data.nodes.flatMap(n => n.parent === undefined ? [] : [n.parent]))
    return [...parents].filter(id => !frame.collapsedIds!.includes(id))
  }
  let folds = JSON.stringify(frame.collapsedIds)
  const engine = new Strata(space, {
    expanded:expanded(), childLimit:Infinity,
    motion: false, navigation: 'story', locale: frame.locale, theme: frame.light ? LIGHT : DARK,
    secondaryScale: .95, labels: { mode: 'always' },
    layout: (data, defaults) => frame.spatialLayout?.(data, defaults),
  })
  try {
    const renderer = engine.use({
      name: 'graph-canvas',
      install(ctx) {
        ctx.overlay({
          paint(looks) {
            const model = ctx.model
            if (!model) return
            const palette = frame.layerColors?.length ? frame.layerColors : frame.light ? lightColors : darkColors
            const small = looks.nodes.length <= 16
            const metrics = frame.metrics?.getSnapshot()
            const now = metrics ? performance.now() : 0
            looks.ground = .6 * progress
            for (const [i, node] of looks.nodes.entries()) {
              const id = model.base.nodes[i].id
              const focus = selected.has(id)
              const marked = focus || ranks.has(id)
              const color = palette[node.layer % palette.length]
              node.color = color
              node.alpha = 1
              node.scale = (small ? 2.3 : 1.45) * (focus ? 1.45 : 1)
              if (marked) node.ring = { color, alpha: 1 }
              if (node.label && (small || marked)) {
                node.label.alpha = 1
                node.label.size = marked ? 14 : 12
                node.label.color = marked ? color : ctx.theme.label.primary
              }
              if (metrics) paintMetric(node,metrics.get(id),frame.light,ctx.reducedMotion,now)
            }
            for (const [i, edge] of looks.edges.entries()) {
              const { s, t } = model.base.edges[i]
              const a = model.base.nodes[s].id, b = model.base.nodes[t].id
              const marked = model.edgeId[i] === frame.edgeId || (route ? route.has(model.edgeId[i]) : ranks.size
                ? ranks.has(a) && ranks.get(b) === ranks.get(a)! + 1
                : selected.has(a) || selected.has(b))
              edge.colorA = edge.colorB = marked ? palette[1] ?? palette[0] : (frame.light ? '#859ab6' : '#91abc8')
              edge.width = marked ? 2.6 : 1.4
              edge.alpha = frame.showEdges === false ? 0 : marked ? 1 : small ? .65 : .35
              edge.flow = marked && !ctx.reducedMotion ? 1 : 0
            }
          },
        })
        return ctx.renderer
      },
    })
    const { rig } = renderer
    function bindData() {
      engine.setMotion(false)
      let data = frame.data
      if (projectBranches(frame)) {
        const visible = foldWorkspace(data,frame.collapsedIds ?? []).data
        data = { ...visible, nodes:visible.nodes.map(({parent,...node}) => node) }
      }
      const issue = engine.setData(data).find(isFatal)
      if (issue || engine.layoutInfo?.error) throw issue ?? engine.layoutInfo?.error
      engine.setMotion(true)
      rig.idleRotate = false
    }
    function sync() {
      selected = new Set(frame.edgeId === undefined ? frame.selectedIds.filter(id => frame.data.nodes.some(node => node.id === id)) : [])
      ranks = new Map(frame.pathIds?.map((id, i) => [id, i]))
      route = frame.pathRelations && new Set(frame.pathRelations)
      const id = selected.values().next().value ?? null
      if (engine.selected !== id) engine.select(id)
    }

    // Capture once, just before drawing. The loop has now measured the real viewport
    // and fitted the camera. A reversal keeps this same projection and timeline.
    function start() {
      let last: number | undefined
      let project: ReturnType<typeof flight>
      let points: ReturnType<typeof cardCenters>
      let width = 0, height = 0
      rig.controls.enabled = false
      renderer.projectFrame = (base, world, ends) => {
        if (!project) {
          // The first automatic fit can be queued by the frame loop after setData.
          if (progress === 0) rig.finishFlight()
          endView = engine.view
          // Cancel any in-progress reset without jumping to its destination.
          if (rig.flying) rig.fly({ pos:endView.camera.position, target:endView.camera.target, fov:rig.camera.fov }, 0)
          project = flight(rig.camera, rig.controls.target)
        }
        if (!points || width !== renderer.width || height !== renderer.height) {
          points = cardCenters(root,space)
          width = renderer.width
          height = renderer.height
        }
        const now = performance.now()
        const duration = engine.reducedMotion ? 0 : frame.transition?.duration ?? 600
        progress = advance(progress, last === undefined ? 0 : now - last, duration, frame.mode === '3d')
        last = now
        project(progress, points, base, world, ends)
        // Only cross-fade the glyphs at the flat end. The camera, nodes and links move in world space.
        space.style.opacity = String(Math.min(1, progress * 4))
      }
      events.phase(frame.mode === '3d' ? 'opening' : 'closing')
    }

    bindData()
    if (snapshot) engine.setView({ ...snapshot, expanded:expanded() })
    sync()
    start()
    engine.on('tick', () => {
      if (!renderer.projectFrame) return
      if (progress === 1 && frame.mode === '3d') {
        renderer.projectFrame = undefined
        rig.controls.enabled = true
        events.phase('3d')
      } else if (progress === 0 && frame.mode === '2d') {
        events.closed(endView)
      }
    })
    engine.on('contextlost', () => events.fail(new Error('WebGL context lost')))
    engine.on('select', info => {
      if (info.source !== 'pointer' || renderer.projectFrame) return
      const id = info.node?.id ?? info.pointer?.hit
      if (id) events.select(id)
      sync()
    })
    return {
      capture: () => renderer.projectFrame && endView ? endView : engine.view,
      setCamera(camera) {
        if (camera) engine.setView({ camera })
        else engine.shot('overview', { duration: 0 })
      },
      reset() { if (!renderer.projectFrame) engine.shot('overview') },
      focus(id) { if (!renderer.projectFrame) engine.fitNodes([id]) },
      update(next,restore) {
        const prev = frame
        frame = next
        if (prev.light !== next.light) engine.setTheme(next.light ? LIGHT : DARK)
        if (prev.locale !== next.locale) engine.setLocale(next.locale ?? 'en')
        const rebound = prev.data !== next.data || prev.spatialLayout !== next.spatialLayout ||
          projectBranches(prev) !== projectBranches(next)
        const closed = JSON.stringify(next.collapsedIds)
        if (rebound || closed !== folds) {
          folds = closed
          if (rebound || projectBranches(next)) bindData()
          engine.setExpanded(expanded())
          if (restore) engine.setView({ ...restore, expanded:expanded() })
          else if (rebound && (prev.filter || next.filter)) engine.shot('overview',{duration:0})
          if (renderer.projectFrame) start()
        }
        sync()
        if (prev.mode !== next.mode) {
          if (!renderer.projectFrame) start()
          else events.phase(next.mode === '3d' ? 'opening' : 'closing')
        }
      },
      dispose: () => engine.dispose(),
    }
  } catch (cause) {
    engine.dispose()
    throw cause
  }
}
