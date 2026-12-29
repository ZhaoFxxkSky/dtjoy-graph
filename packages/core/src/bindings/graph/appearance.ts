import { pickText, relationId } from '@dtjoy-graph/model'
import type { EdgeLook, NodeLook } from '../../types.js'
import { workspaceTokens } from '../../workspace-theme.js'
import { workspaceFlow } from '../workspace-motion.js'
import { workspaceFlowDuration } from '../workspace-extensions.js'
import type { GraphFrame } from './types.js'

// WebGL colors are numeric. Ignore unsupported CSS tokens instead of sending
// an unresolved CSS variable or invalid channel to the renderer.
function hex(value?: string) {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined
}

/** Resolve extension callbacks on graph updates, never in the frame loop. */
export function spatialAppearance(frame: GraphFrame) {
  const base = workspaceTokens(frame.theme ?? 'default', frame.light)
  const palette = frame.tokens?.layerColors ?? frame.layerColors
  const layers = new Map(frame.data.layers.map((layer, i) => [layer.id, i]))
  const ids = new Set(frame.data.nodes.map(node => node.id))
  const selected = new Set(frame.edgeId === undefined ? frame.selectedIds.filter(id => ids.has(id)) : [])
  const ranks = new Map(frame.pathIds?.map((id, i) => [id, i]))
  const route = frame.pathRelations && new Set(frame.pathRelations)
  const endpoints = new Set<string>()
  const readOnly = frame.readOnly !== false
  const flow = workspaceFlow(frame.motion)
  const accent = hex(frame.tokens?.accent) ?? base.accent
  const line = hex(frame.tokens?.edge) ?? base.edge

  const edges = new Map(frame.data.relations.map(relation => {
    const id = relationId(relation)
    const active = id === frame.edgeId
    if (active) {
      endpoints.add(relation.source)
      endpoints.add(relation.target)
    }
    const highlighted = route ? route.has(id) : ranks.size
      ? ranks.has(relation.source) && ranks.get(relation.target) === ranks.get(relation.source)! + 1
      : selected.has(relation.source) || selected.has(relation.target)
    const entry = relation.type === undefined ? undefined : frame.extensions?.edges?.get(relation.type)
    const spatial = entry?.spatial?.({ id, relation, selected:active, highlighted, readOnly })
    const style = { ...entry?.style, ...spatial, ...frame.edgeStyles?.get(id) }
    return [id, { marked: active || highlighted, style }]
  }))

  const nodes = new Map(frame.data.nodes.map(node => {
    const id = node.id, index = layers.get(node.layer) ?? 0
    const explicit = hex(frame.nodeStyles?.get(id)?.color)
    const layer = (palette?.length && hex(palette[index % palette.length])) || base.layerColors[index % base.layerColors.length]
    const active = selected.has(id), highlighted = ranks.has(id) || endpoints.has(id)
    const entry = node.type === undefined ? undefined : frame.extensions?.nodes?.get(node.type)
    const style = entry?.spatial?.({
      id, node, name:pickText(node.label, frame.locale ?? 'en') ?? id,
      color:explicit ?? layer, selected:active, highlighted, readOnly,
    })
    const color = explicit ?? hex(style?.color) ?? layer
    return [id, { color, active, marked:active || highlighted, style }]
  }))

  function paintNode(look: NodeLook, id: string, small: boolean, text: string) {
    const item = nodes.get(id)
    if (!item) return
    const { color, active, marked, style } = item
    const scale = style?.scale
    look.color = color
    look.alpha = 1
    look.scale = (small ? 2.3 : 1.45) * (active ? 1.45 : 1) *
      (scale !== undefined && Number.isFinite(scale) ? Math.max(.25, Math.min(4, scale)) : 1)
    if (marked || style?.ring) look.ring = { color, alpha: 1 }
    if (style?.badge !== undefined) look.badge = style.badge
    if (look.label) {
      if (style?.label !== undefined) look.label.text = style.label
      if (small || marked || style?.label !== undefined || style?.badge !== undefined) {
        look.label.alpha = 1
        look.label.size = marked ? 14 : 12
        look.label.color = marked ? color : hex(frame.tokens?.text) ?? text
      }
    }
  }

  function paintEdge(look: EdgeLook, id: string, source: string, target: string, small: boolean, reduced: boolean) {
    const edge = edges.get(id)
    // Containment links and rolled-up relations may have no source relation.
    const marked = edge?.marked ?? (selected.has(source) || selected.has(target))
    const style = edge?.style
    const width = style?.width
    look.colorA = look.colorB = hex(style?.color) ?? (marked ? accent : line)
    look.width = Math.max(marked ? 2.6 : 1, width !== undefined && Number.isFinite(width) ? Math.min(6, width) : 1.4)
    if (style?.arc !== undefined && Number.isFinite(style.arc)) look.arc = style.arc
    if (style?.pattern) look.dash = style.pattern !== 'solid'
    look.dotted = style?.pattern === 'dotted'
    look.alpha = frame.showEdges === false ? 0 : marked ? 1 : small ? .65 : .35
    const flowing = style?.flow === undefined ? marked : style.flow !== 'off'
    look.flow = flowing && flow && !reduced ? 1 : 0
    // The WebGL comet traverses the visible segment in one third of a cycle.
    look.flowPeriod = 3 * workspaceFlowDuration(style?.flow)
  }

  return { selected, paintNode, paintEdge }
}
