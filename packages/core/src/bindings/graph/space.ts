import { Strata } from '../../engine/index.js'
import type { StrataView } from '../../engine/types.js'
import { attachSpatialMenu } from './spatial-menu.js'
import { isFatal, DARK, LIGHT } from '@dtjoy-graph/model'
import { foldWorkspace } from '@dtjoy-graph/algorithm'
import type { GraphFrame, GraphPhase } from './types.js'
import { advance, cardCenters, flight } from './flight.js'
import { spatialAppearance } from './appearance.js'
import { activateNode } from '../workspace-extensions.js'
import { paintMetric } from './metric.js'

interface Events {
  phase(phase: GraphPhase): void
  select(id: string): void
  menu(event: MouseEvent, node?: string): void
  clear(): void
  closed(view: StrataView): void
  fail(error: unknown): void
}
export interface Space {
  update(frame: GraphFrame, restore?: Partial<StrataView>): void
  setCamera(camera: StrataView['camera'] | null): void
  capture(): StrataView
  focus(id: string, duration?: number): boolean
  reset(): void
  dispose(): void
}

// A nested field normally shares its parent's compact label cluster. Give
// searchable nodes their own positions so the camera can frame them separately.
function projectBranches(frame: GraphFrame) {
  return !!(frame.search || frame.filter) && !frame.spatialLayout && frame.data.nodes.some(n => n.parent !== undefined)
}

/** Loaded only for the first spatial request. Layout is synchronous for workspace-sized graphs. */
export function mountSpace(root: HTMLElement, space: HTMLElement, initial: GraphFrame,
  snapshot: Partial<StrataView> | undefined, events: Events, initialFocus?: string): Space {
  let frame = initial
  let progress = 0
  let endView: StrataView
  let appearance: ReturnType<typeof spatialAppearance>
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
    const { renderer, fit, has } = engine.use({
      name: 'graph-canvas',
      install(ctx) {
        attachSpatialMenu(ctx, space, () => frame, events.menu)
        ctx.overlay({
          paint(looks) {
            const model = ctx.model
            if (!model) return
            const small = looks.nodes.length <= 16
            const metrics = frame.metrics?.getSnapshot()
            const now = metrics ? performance.now() : 0
            looks.ground = .6 * progress
            for (const [i, node] of looks.nodes.entries()) {
              const id = model.base.nodes[i].id
              appearance.paintNode(node, id, small, ctx.theme.label.primary)
              if (metrics) paintMetric(node,metrics.get(id),frame.light,ctx.reducedMotion,now)
            }
            for (const [i, edge] of looks.edges.entries()) {
              const { s, t } = model.base.edges[i]
              const a = model.base.nodes[s].id, b = model.base.nodes[t].id
              appearance.paintEdge(edge, model.edgeId[i], a, b, small, ctx.reducedMotion)
            }
          },
        })
        return { renderer: ctx.renderer, fit: ctx.fit, has: (id: string) => !!ctx.model?.index.has(id) }
      },
    })
    const { rig } = renderer
    function bindData(previous?: GraphFrame) {
      // Opening, filtering and custom layouts own their own framing.
      const reuseFallback = !!frame.incremental && !frame.spatialLayout && !previous?.spatialLayout &&
        !frame.filter && !previous?.filter && !renderer.projectFrame && previous?.mode === '3d' && frame.mode === '3d'
      const duration = typeof frame.motion === 'object' ? frame.motion.layout ?? 320 : 320
      engine.setMotion(reuseFallback && !!frame.motion && Number.isFinite(duration) && duration > 0)
      let data = frame.data
      if (projectBranches(frame)) {
        const visible = foldWorkspace(data,frame.collapsedIds ?? []).data
        data = { ...visible, nodes:visible.nodes.map(({parent,...node}) => node) }
      }
      const issue = engine.setData(data, { reuseFallback }).find(isFatal)
      if (issue || engine.layoutInfo?.error) throw issue ?? engine.layoutInfo?.error
      engine.setMotion(frame.motion !== false)
      rig.idleRotate = false
    }
    function syncSelection() {
      const id = appearance.selected.values().next().value ?? null
      if (engine.selected !== id) engine.select(id)
    }

    function sync() {
      appearance = spatialAppearance(frame)
      syncSelection()
    }
    function focus(id: string, duration?: number) {
      if (!has(id)) return false
      fit([id], { elevation:.62, margin:2, duration: duration === undefined ? undefined : duration / 1000 })
      return true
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
          if (initialFocus !== undefined) {
            focus(initialFocus, 0)
            initialFocus = undefined
          }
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
      if (id == null) events.clear()
      else if (activateNode(frame.extensions, frame.data, id, appearance.selected.has(id), frame.readOnly !== false)) events.select(id)
      syncSelection()
    })
    return {
      capture: () => renderer.projectFrame && endView ? endView : engine.view,
      setCamera(camera) {
        if (camera) engine.setView({ camera })
        else engine.shot('overview', { duration: 0 })
      },
      reset() { if (!renderer.projectFrame) engine.shot('overview') },
      focus: (id, duration) => !renderer.projectFrame && focus(id, duration),
      update(next,restore) {
        const prev = frame
        frame = next
        if ((prev.motion === false) !== (next.motion === false)) {
          engine.setMotion(next.motion !== false)
          rig.idleRotate = false
        }
        if (prev.light !== next.light) engine.setTheme(next.light ? LIGHT : DARK)
        if (prev.locale !== next.locale) engine.setLocale(next.locale ?? 'en')
        const rebound = prev.data !== next.data || prev.spatialLayout !== next.spatialLayout ||
          projectBranches(prev) !== projectBranches(next)
        const closed = JSON.stringify(next.collapsedIds)
        if (rebound || closed !== folds) {
          folds = closed
          if (rebound || projectBranches(next)) bindData(prev)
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
