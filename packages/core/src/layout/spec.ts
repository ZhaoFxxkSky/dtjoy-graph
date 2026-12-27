// 布局的统一内部表达：范围、算法、空间编排和跨层对齐是四个独立信息。
// layoutMode 是旧预设入口；显式 LayoutSpec 用于当前已验证的组合，非法组合明确报错而不是静默摆错。
import type { HierarchyOrientation, LayoutMode, LayoutOptions, LayoutSpec, TreeOrientation } from '../types.js'

export type { LayoutAlignment, LayoutScope, LayerArrangement, LayoutSpec } from '../types.js'

const PRESETS: Readonly<Record<LayoutMode, Readonly<LayoutSpec>>> = {
  force: { scope: 'layers', algorithm: 'force', arrangement: 'stack', alignment: 'mapping' },
  grid: { scope: 'global', algorithm: 'grid', arrangement: 'flat', alignment: 'none' },
  concentric: { scope: 'global', algorithm: 'concentric', arrangement: 'flat', alignment: 'none' },
  tree: { scope: 'global', algorithm: 'tree', arrangement: 'flat', alignment: 'none' },
  hierarchy: { scope: 'global', algorithm: 'hierarchy', arrangement: 'flat', alignment: 'none' },
}

/** 旧 layoutMode → 内部 LayoutSpec。未知值沿用原来的 force 回退。 */
export function layoutSpecOf(mode?: LayoutMode): LayoutSpec {
  return { ...(PRESETS[mode ?? 'force'] ?? PRESETS.force) }
}

/** LayoutOptions 的优先级：显式 spec 高于旧 mode。 */
export function layoutSpecFromOptions(opts: Pick<LayoutOptions, 'mode' | 'spec'>): LayoutSpec {
  return opts.spec ? { ...opts.spec, ...(opts.spec.tree ? { tree: { ...opts.spec.tree } } : {}), ...(opts.spec.hierarchy ? { hierarchy: { ...opts.spec.hierarchy } } : {}) } : layoutSpecOf(opts.mode)
}

/** 当前实现支持的组合：四种旧预设，以及每层独立计算后叠放。 */
export function assertLayoutSpec(spec: LayoutSpec): void {
  const supportedAlgorithm = Object.hasOwn(PRESETS, spec.algorithm)
  const supportedScope = spec.scope === 'global' || spec.scope === 'layers' || spec.scope === 'groups'
  const supportedArrangement = spec.arrangement === 'stack' || spec.arrangement === 'flat' || spec.arrangement === 'side-by-side'
  const supportedAlignment = spec.alignment === 'mapping' || spec.alignment === 'none'
  const scopeArrangement = spec.scope === 'global' ? spec.arrangement === 'flat' : spec.scope === 'groups' ? true : spec.arrangement === 'stack' || spec.arrangement === 'side-by-side'
  const grouping = spec.scope === 'groups' || spec.grouping === undefined
  const alignment = spec.alignment === 'mapping' ? spec.scope === 'layers' && spec.algorithm === 'force' && spec.arrangement === 'stack' : true
  const orientations: (TreeOrientation | undefined)[] = [undefined, 'radial', 'left-right', 'right-left', 'top-bottom', 'bottom-top']
  const tree = spec.algorithm === 'tree' ? orientations.includes(spec.tree?.orientation) : spec.tree === undefined
  const hierarchyOrientations: (HierarchyOrientation | undefined)[] = [undefined, 'left-right', 'right-left', 'top-bottom', 'bottom-top']
  const hierarchy = spec.algorithm === 'hierarchy' ? hierarchyOrientations.includes(spec.hierarchy?.orientation) : spec.hierarchy === undefined
  if (supportedAlgorithm && supportedScope && supportedArrangement && supportedAlignment && scopeArrangement && grouping && alignment && tree && hierarchy) return
  throw new Error(`Unsupported layoutSpec: ${String(spec.scope)}/${String(spec.algorithm)}/${String(spec.arrangement)}/${String(spec.alignment)}`)
}
