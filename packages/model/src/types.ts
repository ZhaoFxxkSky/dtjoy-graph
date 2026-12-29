import type { Locale } from './locale.js'

// ─── 输入数据（对外的契约） ──────────────────────────────────────────────────
//
// 四样东西，都是扁平的列表：层、节点、关系、分组。
// - 每一层都是一张图。关系只有一种：两端在同一层就是层内的关系，在不同层就是映射。它有 id，可以被选中、标注、对比。
// - 节点可以有 parent：表示“包含”（表包含字段，本体包含属性）。子节点平时收在父节点里，
//   连到子节点上的关系上卷到父节点（字段级的映射上卷成表级的映射，分量相加）；展开父节点时子节点才画出来。
// - 名字（节点、层、组、分组维度、关系的显示文字）可以按语言给一份对象，normalize 时按实例的语言挑成字符串：整理过的数据里都是字符串。
// - 数据只说“是什么”（type、分组），不说“画成什么样”：形状、等宽字、颜色由样式和主题决定，数据里的颜色只是覆盖。

/** Extra information: any JSON value (the same as kgdiff's `Attrs`). */
export type AttrValue = string | number | boolean | null | readonly AttrValue[] | { readonly [key: string]: AttrValue }
export type Attrs = { readonly [key: string]: AttrValue }

/**
 * Text shown to people: one string, or one per language (`{ en: 'Company', fr: 'Société' }`). A record
 * is looked up by the instance language itself (registered or not), then its base language (`fr` for
 * `fr-CA`), then along its fallback chain (`fallbackChain`), else its first entry (see `pickText`).
 * Names are resolved when the data is normalized; `setLocale` re-resolves them without a new layout.
 */
export type LocalizedText = string | Readonly<Partial<Record<Locale, string>>>

export interface LayerSpec {
  id: string
  /** Display name: a string or per language. */
  name: LocalizedText
  /** The grouping (id in `groupings`) this layer is coloured and divided by. Default: the first one. */
  grouping?: string
}

/** Named left inputs and right outputs for a workspace card. Each list holds one to three names. */
export interface WorkspaceNodePorts {
  inputs?: readonly string[]
  outputs?: readonly string[]
}

/** A named output on the source and a named input on the target. */
export interface WorkspacePortSelection {
  sourcePort?: string
  targetPort?: string
}

export interface NodeSpec {
  ports?: WorkspaceNodePorts
  /** Unique across all layers. `validate` checks it. */
  id: string
  /** Layer id. */
  layer: string
  /** Display name: a string or per language (`{ en: 'Company', fr: 'Société' }`). Missing or invalid: the id. */
  label: LocalizedText
  /** What it is (entity, table, field…). Its shape comes from `nodeStyles` by type. */
  type?: string
  /** The node that contains it (same layer); for example a table containing a field. Children are folded by default. */
  parent?: string
  /** Groups: grouping id → group id (a table grouped by domain and by database has two entries). */
  groups?: Record<string, string>
  /**
   * Importance 0..1: size, brightness and which names go first. Default: the node's rank by number of
   * connections within its layer (expanded children: among their siblings).
   */
  importance?: number
  /** @deprecated Use `importance` (same meaning; `importance` wins when both are given). */
  weight?: number
  attrs?: Attrs
}

export interface RelationSpec extends WorkspacePortSelection {
  /** Default: generated as `source|type|target`. Give one when the same two nodes have several relations of the same type. */
  id?: string
  source: string
  target: string
  /** Relation type (invests, foreign key, implemented by…). Comparing two versions matches relations by it. */
  type?: string
  /** Display text, a string or per language; default `type`. */
  label?: LocalizedText
  /** Weight, default 1. For mappings it says how well they match; the mapping with the largest weight is a node's primary mapping. */
  weight?: number
  /** Marks it as the primary mapping (only meaningful between layers); takes precedence over weight. */
  primary?: boolean
  /** Other information: conditions, join keys… */
  attrs?: Attrs
}

export interface GroupSpec {
  id: string
  /** Display name: a string or per language. */
  name: LocalizedText
  /** Optional parent group id within the same grouping. */
  parent?: string
  /** Colour override (`#rrggbb`). Default: taken in order from the theme's palette. */
  color?: string
}

/** A grouping dimension: domain, database… */
export interface GroupingSpec {
  id: string
  /** Display name: a string or per language. */
  name?: LocalizedText
  groups: GroupSpec[]
}

export interface StrataData {
  /** Contract version, currently 2. */
  version: 2
  title?: string
  /** Top to bottom. */
  layers: LayerSpec[]
  nodes: NodeSpec[]
  relations: RelationSpec[]
  groupings?: GroupingSpec[]
}

/** How a node type is drawn. Data carries no styling; it is configured here. */
export interface NodeStyle {
  shape?: NodeShape
  /** Monospace label (table and field names). */
  mono?: boolean
  /** What its folded children are called ("fields" in "22 fields"): one word, or per language (`{ en: 'fields', fr: 'champs' }`, looked up along the fallback chain). Default: the neutral "N inside". */
  childNoun?: LocalizedText
}

/** A shape says what a node is, not what changed (kgdiff's rule: hollow only means absent in this version). */
export type NodeShape = 'bead' | 'octa' | 'tablet' | 'prism' | 'page'

/** An issue found by `validate`. */
export interface DataIssue {
  level: 'error' | 'warning'
  /** Machine-readable kind: `duplicate-node`, `unknown-layer`, `dangling-relation`… */
  code: string
  message: string
  /** Original input location from validate, e.g. nodes[2].layer. Zero-based indices, JSON-quoted map keys, $ for the root. */
  path?: string
  /** Id of the item with the issue. */
  id?: string
}

// ─── 整理过的数据（内部用） ──────────────────────────────────────────────────
// 两步：
// 1. normalize()：把输入查过一遍、补齐缺省，什么都不丢——所有的节点（包括收在里面的字段）、所有的关系都在。
// 2. project()：按“现在展开了哪些节点”生成要画的那张图（Resolved）：没展开的子节点收进祖先，
//    连到它们身上的关系上卷。布局、样式、对比都吃 Resolved；到了这里，引用都是有效的，id 都是全的。

export interface ResolvedGroup {
  /** Unique: `"grouping/group"`. */
  id: string
  name: string
  /** Colour on the dark theme, `#rrggbb`. */
  color: string
  /** Parent group id within the same grouping. */
  parent?: string
  /** The grouping it belongs to. */
  grouping?: string
}

export interface ResolvedNode {
  id: string
  /** The label in the language it was normalized in (`ResolveOptions.locale`). */
  label: string
  /** Its group in its layer's grouping (`ResolvedGroup.id`). Layout divides the anchor plate by it. */
  group?: string
  /** Its group in every grouping it belongs to (grouping id → `ResolvedGroup.id`); unknown groups left out. Absent when it has none. Colouring by another grouping (`StrataOptions.colorBy`) reads it. */
  groups?: Record<string, string>
  type?: string
  shape?: NodeShape
  mono?: boolean
  /** The node containing it (same layer). In `Resolved` only expanded children have it; top-level nodes do not. */
  parent?: string
  /** Importance 0..1 from the data (`NodeSpec.importance`, else its deprecated `weight`); absent when not given. The layout clamps it. */
  importance?: number
  /** @deprecated Read `importance`. `normalize` sets both to the same value; the layout reads `importance` first. */
  weight?: number
  attrs?: Attrs
  /** Descendants folded into it and not drawn (ids). Absent when there are none. */
  folds?: string[]
  /** Expanded, but this many of its children are not drawn: they carry no relation and the node has more children than `childLimit`. Absent when all are drawn. */
  more?: number
}

/** A normalized node: a `ResolvedNode` plus its layer. */
export interface NormalNode extends Omit<ResolvedNode, 'folds' | 'more'> {
  ports?: WorkspaceNodePorts
  /** Index in `layers`. */
  layer: number
}

/** A normalized relation: complete id, valid weight. */
export interface NormalRelation extends WorkspacePortSelection {
  id: string
  source: string
  target: string
  type?: string
  label?: string
  weight: number
  primary?: boolean
  attrs?: Attrs
}

/** The result of `normalize()`: nothing dropped except broken items. */
export interface Normalized {
  title?: string
  groups: ResolvedGroup[]
  /** Top to bottom. */
  layers: { id: string; name: string; grouping?: string }[]
  nodes: NormalNode[]
  relations: NormalRelation[]
}

/** A relation within a layer. */
export interface ResolvedEdge {
  id: string
  source: string
  target: string
  label?: string
  type?: string
  weight?: number
  attrs?: Attrs
  /** The relations rolled up into it (ids). Absent when nothing was rolled up. */
  members?: string[]
}

/** A relation between layers (a mapping). */
export interface ResolvedLink {
  id: string
  source: string
  target: string
  type?: string
  label?: string
  weight?: number
  primary?: boolean
  attrs?: Attrs
  /** The relations rolled up into this mapping (ids). Absent when nothing was rolled up. */
  members?: string[]
}

export interface ResolvedLayer {
  id: string
  name: string
  /** The grouping this layer uses. */
  grouping?: string
  nodes: ResolvedNode[]
  /** Edges within the layer (containment is `ResolvedNode.parent`, not listed here). */
  edges?: ResolvedEdge[]
}

export interface Resolved {
  title?: string
  groups: ResolvedGroup[]
  /** Top to bottom. */
  layers: ResolvedLayer[]
  links: ResolvedLink[]
  /** Folded child → the node it counts as now (its nearest drawn ancestor). */
  folded?: Record<string, string>
}
