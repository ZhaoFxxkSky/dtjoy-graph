import {
  workspaceBusinessText as businessText, type NodeSpec, type WorkspaceBusinessCard, type WorkspaceNodeStyle,
} from '@dtjoy-graph/core/workspace'
import { compact, regular, truncate } from './workspace-geometry.js'

type CardSlot = {
  node: NodeSpec
  name: string
  layerName: string
  small: boolean
  style?: WorkspaceNodeStyle
}

function Glyph({ type }: { type: string }) {
  if (type === 'database') return <><ellipse cx="10" cy="5" rx="7" ry="3" /><path d="M3 5v10a7 3 0 0 0 14 0V5M3 10a7 3 0 0 0 14 0" /></>
  if (type === 'app') return <path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z" />
  if (type === 'people') return <><circle cx="7.5" cy="6.5" r="3.3" /><path d="M2 17v-1a5.5 4 0 0 1 11 0v1m.3-13.5a3 3 0 0 1 0 6M15 12a4 4 0 0 1 3 4v1" /></>
  if (type === 'chart') return <path d="M2 17h16M5 14V9m5 5V3m5 11V6" strokeWidth="2.3" />
  if (type === 'cloud') return <path d="M6 16h9a3.7 3.7 0 1 0-.8-7.3A5.4 5.4 0 0 0 3.6 9.9 3.3 3.3 0 0 0 6 16Z" />
  return <path d="m10 2 7 4v8l-7 4-7-4V6zM3 6l7 4 7-4M10 10v8" />
}

function glyphType(icon: WorkspaceNodeStyle['icon'], type?: string) {
  return !icon || icon === 'auto' ? (type === 'table' ? 'database' : type ?? 'service') : icon
}

export function BusinessCard({ slot, card }: { slot: CardSlot, card: WorkspaceBusinessCard }) {
  const { small, style, node, name } = slot
  const pill = style?.shape === 'pill'
  const right = small ? (pill ? 32 : 37) : (pill ? 58 : 61)
  const icon = style?.icon && glyphType(style.icon, node.type)
  const side = small ? 13 : 16
  const titleX = -right + (icon ? side + 5 : 0)
  const titleY = small ? -10 : -5
  const statusY = small ? 4 : 15
  const metricY = small ? 18 : 15
  // Reserve room for a two-character metric caption even at the rounded ends of a pill.
  const value = businessText(card.metricValue, 11, Math.min(42, right * 2 - 24))
  const status = businessText(card.status, 10, small ? right * 2 - 10 : Math.min(38, right * 2 - value.width - 38))
  const labelX = right - value.width - 4
  const label = businessText(card.metricLabel, 10, labelX + right - (small ? 0 : status.width + 14))
  return <g className="ec-business" data-tone={card.tone}>
    {icon && <g className="ec-glyph" data-glyph={icon}
      transform={`translate(${-right} ${titleY - 5 - side / 2}) scale(${side / 20})`}><Glyph type={icon} /></g>}
    <text className="ec-business-title" x={titleX} y={titleY}>{businessText(name, 13, right - titleX).text}</text>
    <circle className="ec-business-dot" cx={-right + 3} cy={statusY - 3.5} r="3" />
    <text className="ec-business-status" x={-right + 10} y={statusY}>{status.text}</text>
    <text className="ec-business-label" x={labelX} y={metricY} textAnchor="end">{label.text}</text>
    <text className="ec-business-value" x={right} y={metricY} textAnchor="end">{value.text}</text>
  </g>
}

export function CardText({ slot, labels }: { slot: CardSlot, labels: boolean }) {
  const { small, style, name, layerName: layer, node: { id, type } } = slot
  const icon = style?.icon, template = labels ? style?.template : 'compact', pill = style?.shape === 'pill'
  const glyph = glyphType(icon, type)
  const detail = template === 'detail', simple = template === 'compact'
  const left = -(small ? compact : regular).w / 2
  const hasIcon = !small || simple || detail || (icon && icon !== 'auto')
  const side = small ? 15 : simple ? 19 : 22
  const ix = left + (small ? (pill ? 12 : 8) : 14)
  const x = hasIcon ? ix + side + (small ? 4 : 8) : left + (pill ? 15 : 11)
  const captionX = small ? left + (pill ? 16 : 11) : x
  return <>
    {hasIcon && <g transform={`translate(${ix} ${(small && !simple ? (detail ? -14 : -6) : 0) - side / 2})`}>
      {!small && !simple && <rect className="ec-icon-bg" x="-4" y="-4" width="30" height="30" rx="8" />}
      <g className="ec-glyph" data-glyph={glyph} transform={`scale(${side / 20})`}><Glyph type={glyph} /></g>
    </g>}
    <text className="ec-name" x={x} y={simple ? 5 : detail ? (small ? -10 : -13) : -3}>
      {truncate(name, small ? (hasIcon ? 4.3 : 5.45) : 6.5)}
    </text>
    {detail && <text className="ec-detail-id" x={captionX} y={small ? 4 : 3}>{truncate(id, small ? 5.5 : 7.1)}</text>}
    {!simple && <g transform={`translate(${captionX} ${detail ? (small ? 19 : 20) : 15})`}>
      <circle className="ec-dot" cx="3" cy="-3.5" r="2.5" fill="var(--ec-tone)" />
      <text className="ec-layer" x="10">{truncate(layer, small ? 5.2 : 7)}</text>
    </g>}
  </>
}
