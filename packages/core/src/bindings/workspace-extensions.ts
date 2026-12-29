import type { NodeSpec, RelationSpec, StrataData } from '@dtjoy-graph/model'
import type { WorkspaceEdgeStyle, WorkspaceRouting } from '../workspace.js'
import type { WorkspaceNodeRenderProps } from './workspace-node.js'

interface Activation {
  id: string
  /** Selection immediately before activation. */
  selected: boolean
  /** Includes read-only projections. */
  readOnly: boolean
}

export interface WorkspaceSpatialNodeProps extends Activation {
  node: NodeSpec
  name: string
  /** Resolved layer or node color. */
  color: string
  /** On the active path or an endpoint of the selected relation. */
  highlighted: boolean
}

/** Declarative WebGL appearance. Scale multiplies the normal glyph size. */
export interface WorkspaceSpatialNodeStyle {
  color?: string
  scale?: number
  label?: string
  badge?: string
  ring?: boolean
}

export interface WorkspaceSpatialEdgeProps extends Activation {
  relation: RelationSpec
  /** On the active path or adjacent to a selected node. */
  highlighted: boolean
}

export interface WorkspaceSpatialEdgeStyle extends Omit<WorkspaceEdgeStyle, 'waypoints'> {
  /** Height of the control point above the straight segment in world units. */
  arc?: number
}

/** Label origin is its routed center. Sizes are in canvas units, before zoom. */
export interface WorkspaceEdgeRenderProps {
  relation: RelationSpec
  id: string
  label: string
  width: number
  height: number
  selected: boolean
  near: boolean
  small: boolean
  style?: WorkspaceEdgeStyle
}

/** SVG decoration in canvas coordinates. The built-in stroke and hit path stay in place. */
export interface WorkspaceEdgeOverlayProps extends Omit<WorkspaceEdgeRenderProps, 'width' | 'height'> {
  /** Final SVG path, including port offsets, waypoints and obstacle avoidance. */
  path: string
  routing: WorkspaceRouting
  blocked: boolean
  readOnly: boolean
  strokeWidth: number
}

export interface WorkspaceNodeExtension<T> {
  /** Takes precedence over nodeRenderers and the generic card renderer. */
  render?: (props: WorkspaceNodeRenderProps) => T
  /** Resolve a 3D glyph when the GraphCanvas projection changes. */
  spatial?: (props: WorkspaceSpatialNodeProps) => WorkspaceSpatialNodeStyle | undefined
  /** Return false to suppress the built-in selection for this activation. */
  onActivate?: (event: Activation & { node: NodeSpec }) => boolean | void
}

export interface WorkspaceEdgeExtension<T> {
  /** Type defaults. Explicit per-edge fields win. Routing stays with the workspace. */
  style?: Omit<WorkspaceEdgeStyle, 'waypoints'>
  /** Resolve a 3D line without importing a rendering engine in the host. */
  spatial?: (props: WorkspaceSpatialEdgeProps) => WorkspaceSpatialEdgeStyle | undefined
  /** Decorative SVG, rendered over the stroke without intercepting pointer events. */
  overlay?: (props: WorkspaceEdgeOverlayProps) => T
  /** SVG children replacing the label background and text. */
  label?: (props: WorkspaceEdgeRenderProps) => T
  /** Return false to suppress the built-in selection for this activation. */
  onActivate?: (event: Activation & { relation: RelationSpec }) => boolean | void
}

/** Canvas-local, keyed by node.type and relation.type. Replace the maps to update them. */
export interface WorkspaceExtensions<T> {
  nodes?: ReadonlyMap<string, WorkspaceNodeExtension<T>>
  edges?: ReadonlyMap<string, WorkspaceEdgeExtension<T>>
}

export function activateNode(extensions: WorkspaceExtensions<unknown> | undefined, data: StrataData,
  id: string, selected: boolean, readOnly: boolean) {
  if (!extensions?.nodes) return true
  const node = data.nodes.find(item => item.id === id)
  return node?.type === undefined ||
    extensions.nodes.get(node.type)?.onActivate?.({ node, id, selected, readOnly }) !== false
}

export function activateEdge(extensions: WorkspaceExtensions<unknown> | undefined, relation: RelationSpec,
  id: string, selected: boolean, readOnly: boolean) {
  return relation.type === undefined ||
    extensions?.edges?.get(relation.type)?.onActivate?.({ relation, id, selected, readOnly }) !== false
}

type EdgeInput = Omit<WorkspaceEdgeOverlayProps, 'strokeWidth'>

/** Visible traversal time in seconds, shared by SVG and WebGL. */
export function workspaceFlowDuration(flow: WorkspaceEdgeStyle['flow']) {
  return flow === 'slow' ? 3.8 : flow === 'normal' ? 2.3 : flow === 'fast' ? 1.2 : 0
}

/** Keep the same paint precedence and extension context across both SVG adapters. */
export function workspaceEdge<T>(extensions: WorkspaceExtensions<T> | undefined, input: EdgeInput,
  defaultWidth: number, fallback?: (props: WorkspaceEdgeRenderProps) => T) {
  const { relation, id, label, selected, near, small } = input
  const entry = relation.type === undefined ? undefined : extensions?.edges?.get(relation.type)
  const style = entry?.style ? { ...entry.style, ...input.style } : input.style
  const { width = defaultWidth, pattern = 'solid', flow } = style ?? {}
  const duration = workspaceFlowDuration(flow)
  const dash = pattern === 'dotted' ? '0.1 ' + (width + 4) : pattern === 'dashed' ? (6 + width) + ' ' + (3 + width) : undefined
  const render = entry?.label ?? fallback
  return {
    style, width, pattern, flow, duration, dash, typedLabel: !!entry?.label,
    overlay: entry?.overlay?.({ ...input, style, strokeWidth: width }),
    label: render && ((width: number, height: number) =>
      render({ relation, id, label, width, height, selected, near, small, style })),
  }
}
