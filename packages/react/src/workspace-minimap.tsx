import type { PointerEvent } from 'react'
import { relationId, type StrataData } from '@dtjoy-graph/core/workspace'
import { clamp, move, world, type Point, type Positions, type regular, type View } from './workspace-geometry.js'

export function MiniMap({ points, card, camera, size, edges, active, label, locate }: {
  points: Positions, card: typeof regular, camera: View, size: Point, edges: StrataData['relations'],
  active: Set<string>, label: string, locate: (p: Point) => void,
}) {
  if (!points.size) return null
  const xs = [...points.values()].map(p => p.x), ys = [...points.values()].map(p => p.y)
  const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys)
  const zoom = Math.min(144 / (right - left + card.w), 84 / (bottom - top + card.h))
  const map = { zoom, x: 80 - (left + right) * zoom / 2, y: 50 - (top + bottom) * zoom / 2 }
  const x = clamp(map.x - camera.x * zoom / camera.zoom, 2, 155)
  const y = clamp(map.y - camera.y * zoom / camera.zoom, 2, 95)
  const w = clamp(map.x + (size.x - camera.x) * zoom / camera.zoom, x + 3, 158) - x
  const h = clamp(map.y + (size.y - 48 - camera.y) * zoom / camera.zoom, y + 3, 98) - y
  function jump(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    locate(world({ x: (e.clientX - rect.left) * 160 / rect.width, y: (e.clientY - rect.top) * 100 / rect.height }, map))
  }
  return (
    <svg className="ec-minimap" viewBox="0 0 160 100" aria-label={label} role="group" tabIndex={0}
      onPointerDown={e => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        jump(e)
      }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) jump(e) }}
      onKeyDown={e => {
        const direction = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key)
        if (direction < 0) return
        e.preventDefault()
        const center = world({ x: size.x / 2, y: size.y / 2 - 24 }, camera)
        locate(move(center, [-card.dx, card.dx, 0, 0][direction], [0, 0, -card.dy, card.dy][direction]))
      }}>
      <g transform={`translate(${map.x} ${map.y}) scale(${zoom})`}>
        {edges.map(edge => {
          const a = points.get(edge.source), b = points.get(edge.target)
          return a && b && <line key={relationId(edge)} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        })}
        {[...points].map(([id, p]) => <rect key={id} className="ec-map-node" data-map-id={id} data-active={active.has(id)}
          x={p.x - card.w / 2} y={p.y - card.h / 2} width={card.w} height={card.h} rx="10" />)}
      </g>
      <rect className="ec-map-window" x={x} y={y} width={w} height={h} rx="3" />
    </svg>
  )
}
