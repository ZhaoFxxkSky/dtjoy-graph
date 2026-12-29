export type { DataIssue, Resolved, ResolvedNode, ResolvedLayer, ResolvedGroup, ResolvedLink, ResolvedEdge, StrataData } from '@dtjoy-graph/model'

export interface WorkspacePosition {
  /** Finite coordinates in the editing canvas. */
  x: number
  y: number
}

/** An axis-aligned card with centre coordinates and full width and height. */
export interface WorkspaceBox extends WorkspacePosition {
  w: number
  h: number
}

// ─── 布局结果 ────────────────────────────────────────────────────────────────

export interface PlacedNode {
  id: string
  layer: number
  /** Plate coordinates (world units); the plate centre is (0, 0). */
  x: number
  z: number
  /** Radius in world units. */
  r: number
  /** Index in `groups`; `-1` without a group. */
  group: number
  /** Nesting depth: 0 for top-level nodes, 1 for expanded children, 2 further in… */
  depth: number
  degree: number
  /** 0..1: the node's `importance` when given, else its connection-count percentile within the layer (expanded children: among their siblings). */
  importance: number
  /** The mapping blocks it is in (indexes in `blocks`). Nodes of middle layers can be in a block above and one below; empty when in none. */
  blocks: number[]
}

/** The three kinds of mapping lines: `primary` (the mappings forming blocks, near vertical after alignment), `inner` (other mappings within a block), `outer` (secondary mappings between blocks). */
export type LinkClass = 'primary' | 'inner' | 'outer'

/** Cardinality of a block: anchor side count : aligned side count. */
export type BlockType = 'one-one' | 'one-many' | 'many-one' | 'many-many'

/** A mapping block: nodes connected by primary mappings, aligned as a whole. */
export interface MappingBlock {
  index: number
  type: BlockType
  /** The anchor side: nodes of the layer laid out first. */
  anchors: string[]
  /** The aligned side. */
  aligned: string[]
  /** Layer index of the anchor side. */
  anchorLayer: number
  alignedLayer: number
  /** Centroid of the anchor side (plate coordinates). */
  center: [number, number]
}

export interface GroupTerritory {
  index: number
  id: string
  /** Sector centre angle (radians, counter-clockwise from +x, (cos, sin) → (x, z)). */
  angle: number
  /** Sector span (radians). */
  span: number
  /** Centroid of this group's nodes on the anchor layer. */
  centroid: [number, number]
  /** Distance from the centroid to the furthest member. */
  spread: number
}

export type PlateShape = 'circle' | 'rect'
export interface LayerBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}
/** Per-layer content shape and bounds in local plane coordinates. Scene offsets can be added here later. */
export interface LayerFrame {
  shape: PlateShape
  bounds: LayerBounds
  /** Scene-space translation applied after local layer scaling. Missing means (0, 0). */
  offset?: { x: number; z: number }
}

export interface GroupFrame {
  group: string
  layer: number
  parent?: string
  bounds: LayerBounds
  offset: { x: number; z: number }
}

export interface PinPosition {
  x: number
  z: number
}

export type RelationVisibility = 'all' | 'adjacent' | 'selected'

export interface StrataLayout {
  nodes: Map<string, PlacedNode>
  /** Plate radius per layer (by layer index); all plates are concentric. */
  radii: number[]
  /** Optional real content bounds and plate shape per layer. Older/injected layouts may omit it. */
  frames?: LayerFrame[]
  /** Independent group regions in local layer coordinates. */
  groupFrames?: GroupFrame[]
  groups: GroupTerritory[]
  /** Index of the anchor layer (`StrataOptions.anchor`); `-1` without layers. */
  anchor: number
  /** Mapping blocks. */
  blocks: MappingBlock[]
  /** Class of each mapping between layers: mapping id → class. */
  linkClass: Map<string, LinkClass>
  /**
   * Flat arrangement (`LayoutMode` `'grid'` / `'concentric'` / `'tree'`): nodes of all layers share
   * one plane, mappings are plain in-plane edges (all `'primary'`, no blocks), and the renderer draws
   * a single shared plate instead of a stack. Absent for `'force'`.
   */
  flat?: boolean
  /** Present for directed hierarchy layouts: cycle-breaking metadata. */
  hierarchy?: HierarchyInfo
}

/**
 * How the graph is arranged. `'force'` stacks the layers: the anchor layer gets a force simulation
 * inside its group sectors and the other layers are aligned to it by their mappings. `'grid'`, `'concentric'`
 * and `'tree'` are flat: nodes of all layers share one plane (rows and columns; rings out from the
 * highest-degree node; a radial tree of all relations), mappings become plain in-plane edges, and the
 * renderer draws a single shared plate instead of a stack. `'hierarchy'` additionally lays out directed
 * graphs by source-to-target ranks, with deterministic cycle breaking and LR/RL/TB/BT options.
 */
export type LayoutMode = 'force' | 'grid' | 'concentric' | 'tree' | 'hierarchy'
export type HierarchyOrientation = 'left-right' | 'right-left' | 'top-bottom' | 'bottom-top'
export interface HierarchyOptions {
  /** Main flow direction. Default `'left-right'` (LR). */
  orientation?: HierarchyOrientation
}
export interface HierarchyInfo {
  /** Directed relation ids reversed by the deterministic cycle-breaking pass. */
  reversed: string[]
}

/** Which coordinate scope an algorithm works in. */
export type LayoutScope = 'global' | 'layers' | 'groups'
/** Whether independently computed layers share a plane or stay stacked. */
export type LayerArrangement = 'stack' | 'flat' | 'side-by-side'
/** Whether other layers are aligned to the anchor through mapping blocks. */
export type LayoutAlignment = 'mapping' | 'none'

/** Tree drawing orientation. `'radial'` is the concentric radial tree; the others are orthogonal variants. */
export type TreeOrientation = 'radial' | 'left-right' | 'right-left' | 'top-bottom' | 'bottom-top'
export interface TreeLayoutOptions {
  /** Default `'radial'`. `'left-right'` is also known as LR; `'top-bottom'` as TB. */
  orientation?: TreeOrientation
}

/** A complete layout request. Prefer explicit values over combinations inferred from an algorithm name. */
export interface LayoutSpec {
  scope: LayoutScope
  algorithm: LayoutMode
  arrangement: LayerArrangement
  alignment: LayoutAlignment
  /** Algorithm-specific tree options; only valid when `algorithm` is `'tree'`. */
  tree?: TreeLayoutOptions
  /** Directed hierarchy options; only valid when `algorithm` is `'hierarchy'`. */
  hierarchy?: HierarchyOptions
  /** Grouping dimension used when `scope` is `'groups'`; defaults to each node's resolved group. */
  grouping?: string
}

export interface LayoutOptions {
  /** Radius of the anchor layer's plate; default 26. */
  radius?: number
  /** Layer id of the layout anchor: laid out by force simulation, the others aligned to it. Default: the layer with the most mappings (the first with exactly two layers). Same as `StrataOptions.anchor`. */
  anchor?: string
  /** Legacy arrangement preset. Default `'force'`. Ignored when `spec` is given. Same as `StrataOptions.layoutMode`. */
  mode?: LayoutMode
  /** Explicit layout request; takes precedence over `mode`. */
  spec?: LayoutSpec
}

/** A `StrataLayout` as JSON (`layoutToJSON` / `layoutFromJSON`): the two maps become arrays. */
export interface StrataLayoutJSON {
  /** Format version, currently 1. */
  format: 1
  nodes: PlacedNode[]
  radii: number[]
  groups: GroupTerritory[]
  anchor: number
  blocks: MappingBlock[]
  /** `[mapping id, class]`. */
  linkClass: [string, LinkClass][]
  /** Flat arrangement (see `StrataLayout.flat`); absent for the stacked layout. */
  flat?: boolean
  frames?: LayerFrame[]
  groupFrames?: GroupFrame[]
  /** Optional directed hierarchy metadata. */
  hierarchy?: HierarchyInfo
}
