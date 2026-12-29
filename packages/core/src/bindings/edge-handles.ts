import { relationId } from '@dtjoy-graph/model'
import type { StrataData } from '../types.js'
import type { WorkspaceEdgeStyle, WorkspacePosition as Point } from '../workspace.js'
import type { WorkspaceBox } from '../workspace-routing.js'
import { maxWaypoints } from '../workspace-fields.js'
import { editWorkspaceEdges, type WorkspaceEdgeResult } from '../workspace-edge/edit.js'
import { manualWorkspaceRoute } from '../workspace-edge/route.js'

const ns = 'http://www.w3.org/2000/svg'
const focusTarget = new WeakMap<SVGGElement, { id: string; index: number }>()
const steps: Record<string, Point> = {
  ArrowLeft: {x:-1,y:0}, ArrowRight: {x:1,y:0}, ArrowUp: {x:0,y:-1}, ArrowDown: {x:0,y:1},
}

/** The parent is in graph coordinates in either renderer. A draft never changes auto-fit. */
export function edgeHandles(host: SVGGElement | null, data: StrataData, visible: StrataData,
  boxes: ReadonlyMap<string, WorkspaceBox>, id: string | undefined, styles: ReadonlyMap<string, WorkspaceEdgeStyle> | undefined,
  publish: ((result: WorkspaceEdgeResult) => void) | undefined, zh: boolean) {
  if (!host || id === undefined || !publish) return
  const edge = data.relations.find(r => relationId(r) === id)
  const shown = visible.relations.find(r => relationId(r) === id)
  if (!edge || !shown || edge.source !== shown.source || edge.target !== shown.target) return
  const line = host.ownerSVGElement?.querySelector<SVGPathElement>('.ec-edge[aria-pressed="true"] .ec-link')
  if (!line?.getTotalLength) return
  const length = line.getTotalLength()
  if (!length) return
  const doc = host.ownerDocument
  const points = styles?.get(id)?.waypoints ?? []
  const preview = doc.createElementNS(ns, 'path')
  preview.setAttribute('class', 'ec-bend-preview')
  host.replaceChildren(preview)
  const commit = (next: Point[], focusIndex?: number) => {
    const result = editWorkspaceEdges(data, styles, [id], { waypoints: next.length ? next : null })
    if (!result.changedIds.length) return
    if (focusIndex !== undefined) focusTarget.set(host, { id, index:focusIndex })
    publish(result)
  }
  const add = (p: Point, index: number, insert: boolean) => {
    if (Math.abs(p.x) > 100000 || Math.abs(p.y) > 100000) return
    const button = doc.createElementNS(ns, 'g')
    button.setAttribute('role', 'button')
    button.setAttribute('tabindex', '0')
    button.setAttribute('class', insert ? 'ec-bend-add' : 'ec-bend')
    const label = (insert ? zh ? '添加控制点 ' : 'Add waypoint ' : zh ? '移动控制点 ' : 'Move waypoint ') + (index + 1)
    button.setAttribute('aria-label', label)
    const title = doc.createElementNS(ns, 'title')
    title.textContent = insert ? label : label + (zh ? '，双击或按 Delete 删除' : ', double-click or Delete to remove')
    const hit = doc.createElementNS(ns, 'circle')
    hit.setAttribute('class', 'ec-bend-target')
    hit.setAttribute('r', '15')
    const circle = doc.createElementNS(ns, 'circle')
    circle.setAttribute('r', insert ? '8' : '7')
    button.append(title, hit, circle)
    if (insert) {
      const plus = doc.createElementNS(ns, 'path')
      plus.setAttribute('d', 'M-4 0H4M0 -4V4')
      button.append(plus)
    }
    host.append(button)
    const position = (q: Point) => button.setAttribute('transform', 'translate(' + q.x + ' ' + q.y + ')')
    position(p)
    const edit = (point?: Point) => {
      const next = points.slice()
      next.splice(index, insert ? 0 : 1, ...point ? [point] : [])
      return next
    }
    let pointer: number | undefined
    let startX = 0, startY = 0
    let draft: Point | undefined
    function cancel() {
      if (pointer !== undefined && button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer)
      pointer = undefined
      draft = undefined
      preview.removeAttribute('d')
      position(p)
    }
    button.onpointerdown = e => {
      e.stopPropagation()
      if (e.button !== 0 || !e.isPrimary) return
      button.focus({ preventScroll:true })
      button.setPointerCapture(e.pointerId)
      pointer = e.pointerId
      startX = e.clientX
      startY = e.clientY
    }
    button.onpointermove = e => {
      if (pointer !== e.pointerId) return
      e.stopPropagation()
      if (!draft && Math.hypot(e.clientX - startX, e.clientY - startY) < 3) return
      const matrix = host.getScreenCTM()
      if (!matrix) return
      const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
      if (!(Math.abs(q.x) <= 100000 && Math.abs(q.y) <= 100000)) return
      draft = { x: Math.round(q.x), y: Math.round(q.y) }
      position(draft)
      preview.setAttribute('d', manualWorkspaceRoute(data, edge, boxes, edit(draft))!.d)
    }
    button.onpointerup = e => {
      if (pointer !== e.pointerId) return
      e.stopPropagation()
      const point = draft
      cancel()
      if (insert || point) commit(edit(point ?? p))
    }
    button.onpointercancel = button.onlostpointercapture = cancel
    button.ondblclick = e => {
      e.stopPropagation()
      if (!insert) commit(edit())
    }
    button.onkeydown = e => {
      e.stopPropagation()
      if (e.key === 'Escape') { cancel(); return }
      if (pointer !== undefined) return
      const step = steps[e.key]
      if (step && !insert) {
        e.preventDefault()
        const amount = e.shiftKey ? 10 : 1
        const x = p.x + step.x * amount, y = p.y + step.y * amount
        if (Math.abs(x) <= 100000 && Math.abs(y) <= 100000) commit(edit({x,y}), index)
      } else if (insert && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        commit(edit({ x:p.x, y:p.y }), index)
      } else if (!insert && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        commit(edit(), index)
      }
    }
  }
  if (points.length < maxWaypoints) {
    // 优先放在标签之外，短线段仍允许拖动加号。
    const label = line.parentElement?.querySelector<SVGGElement>('.ec-edge-label')
    const rect = label?.getBBox()
    const offset = label?.transform.baseVal.getItem(0).matrix
    const insert = (index: number, at: (t: number) => Point) => {
      let p = at(0.32)
      if (rect && offset) {
        for (const t of [0.68, 0.22, 0.78]) {
          if (Math.abs(p.x-offset.e) >= rect.width/2+10 || Math.abs(p.y-offset.f) >= rect.height/2+10) break
          p = at(t)
        }
      }
      // DOMPoint 的坐标来自原型访问器，保存前提取为普通字段。
      add({ x:p.x, y:p.y },index,true)
    }
    if (!points.length) {
      insert(0, t => line.getPointAtLength(length * t))
    } else {
      const route = manualWorkspaceRoute(data, edge, boxes, points)!
      const anchors = route.points.slice(data.nodes.find(n => n.id === edge.source)?.ports?.outputs ? 1 : 0,
        data.nodes.find(n => n.id === edge.target)?.ports?.inputs ? -1 : undefined)
      for (let i = 1; i < anchors.length; i++) {
        const a = anchors[i - 1], b = anchors[i]
        if (Math.hypot(b.x - a.x, b.y - a.y) > 32) {
          insert(i-1, t => ({ x:a.x + (b.x-a.x)*t, y:a.y + (b.y-a.y)*t }))
        }
      }
    }
  }
  points.forEach((p, i) => add(p, i, false))
  const focus = focusTarget.get(host)
  focusTarget.delete(host)
  if (focus?.id === id) {
    const handles = host.querySelectorAll<SVGGElement>(points.length ? '.ec-bend' : '.ec-bend-add')
    handles[Math.min(focus.index, handles.length - 1)]?.focus({preventScroll:true})
  }
  return () => host.replaceChildren()
}
