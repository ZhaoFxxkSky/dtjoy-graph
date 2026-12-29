import type { NodeShape } from '@dtjoy-graph/model'
export type * from '@dtjoy-graph/model'
export type * from '@dtjoy-graph/layout'

/**
 * When a node's name is drawn at rest. Pointing at a node always shows its name and its neighbours'.
 * - `auto`: the engine decides. Small layers show every name; large ones show the most important
 *   (by `NodeSpec.importance`, else degree) and the long tail appears on hover. Supporting layers show fewer.
 * - `always`: always drawn, also on supporting layers (fainter there); it still gives way to a name it would overlap.
 * - `hover`: only while it or a neighbour is pointed at.
 */
export type LabelMode = 'auto' | 'always' | 'hover'

/**
 * Which names are drawn. The most specific rule wins: `nodes`, then `types`, then `layers`, then `mode`.
 * Names that would overlap on screen still give way to each other, more important first.
 */
export interface LabelOptions {
  /** Default `'auto'`. */
  mode?: LabelMode
  /** Layer id → mode. */
  layers?: Record<string, LabelMode>
  /** Node `type` → mode. */
  types?: Record<string, LabelMode>
  /** Node id → mode. */
  nodes?: Record<string, LabelMode>
  /** At most this many names on screen at once. Default `160`. */
  max?: number
  /**
   * Widest name in CSS pixels at the focus distance; longer names are cut with an ellipsis (`…`) so one
   * long table name does not crowd out the names around it. The pointed-at or selected node and the
   * neighbours it lights up show their full names. Default `160`; `0` never cuts.
   */
  maxWidth?: number
}

// ─── 渲染器画的东西 ──────────────────────────────────────────────────────────

/** Renderer base: the fixed properties of nodes and edges. What changes is in `Looks`. */
export interface BaseNode {
  id: string
  layer: number
  shape: NodeShape
  /** Base radius in world units. */
  r: number
  group: number
  mono: boolean
  /** Magnitude 0..5, 0 brightest. Sets dot size and halo; does not change with interaction. */
  mag: number
}

/** `intra` within a layer; `contain` parent to expanded child; `cross` a mapping between layers. */
export type EdgeKind = 'intra' | 'contain' | 'cross'

export interface BaseEdge {
  /** Index of a `BaseNode`. */
  s: number
  t: number
  kind: EdgeKind
}

export interface LabelLook {
  text: string
  /** #rrggbb */
  color: string
  /** 0..1 */
  alpha: number
  /** Screen pixels. */
  size: number
  weight: 400 | 500 | 600
  strike: boolean
  /** Higher takes its place first (label collision avoidance). */
  priority: number
  mono?: boolean
  /** Drawn in full, never cut to `LabelOptions.maxWidth` (the pointed-at node and what it lights up). */
  full?: boolean
}

export interface NodeLook {
  visible: boolean
  /** Plate coordinates; given every frame because nodes move during replay. */
  x: number
  z: number
  layer: number
  /** Lift above the plate (world units): negative rises from below (added), positive flies over (merged). */
  lift: number
  /** Factor on the base radius. */
  scale: number
  /** Core colour `#rrggbb`. */
  color: string
  /** Brightness factor: 1 normal, above 1 glows, below 1 dims. */
  intensity: number
  alpha: number
  /** Hollow and dashed (absent in this version: kgdiff's removal ghost). */
  ghost: boolean
  ring: { color: string; alpha: number } | null
  halo: { color: string; alpha: number; size: number } | null
  /** 0 = none; (0, 1) = progress of an expanding ripple. */
  pulse: number
  label: LabelLook | null
  /** The old name on a rename, struck through below the main label. */
  label2: LabelLook | null
  badge: string | null
  /** Step number in path replay; 0 = none. */
  step: number
}

export interface EdgeEnd {
  x: number
  z: number
  layer: number
  lift: number
}

export interface EdgeLook {
  visible: boolean
  a: EdgeEnd
  b: EdgeEnd
  /** Height of the quadratic Bézier control point above the midpoint (world units); 0 = straight. The arc's midpoint rises by `arc / 2`. */
  arc: number
  colorA: string
  colorB: string
  alpha: number
  /** Screen pixels. */
  width: number
  dash: boolean
  /** Use short, closely spaced marks for a dashed line. */
  dotted?: boolean
  /** Drawn fraction from end a, 0..1 (grow / retract animation). */
  progress: number
  /** `progress` counts from end b. */
  fromTarget: boolean
  /** Comet strength 0..1; 0 = no flow. */
  flow: number
  /** Comet phase 0..1, for staggering. */
  phase: number
  /** Seconds per full comet cycle, including its off-screen interval. Zero uses the automatic cadence. */
  flowPeriod?: number
  /** Brightness factor; above 1 glows. */
  intensity: number
}

export interface ExtraEdges {
  bridges: EdgeLook[]
  path: EdgeLook[]
  marks: EdgeLook[]
}

export interface Looks {
  nodes: NodeLook[]
  /** One per `base.edges`. */
  edges: EdgeLook[]
  /** Lines not in the base, each owned by its writer: bridges, path segments, kgdiff marks (merge arrows, edge ghosts). */
  extra: ExtraEdges
  /** Group emphasis 0..1 by group index: plate territories and lights follow it. */
  groups: number[]
  /** 0 = territories coloured by group; 1 = all grey (while comparing). */
  neutral: number
  /** Layer emphasis 0..1 (other layers dim while one is focused). */
  layers: number[]
  /** Layer presence 0..1, default 1. Fades from 1 to 0 when a layer is hidden; its plate fades with it. */
  presence?: number[]
  /** Overall brightness of the dot grid 0..1, default 1; it steps back while something is hovered or a path plays. */
  ground?: number
  /** Plate ripples: plate coordinates, layer and progress 0..1. */
  ripples: { x: number; z: number; layer: number; p: number; color: string }[]
}
