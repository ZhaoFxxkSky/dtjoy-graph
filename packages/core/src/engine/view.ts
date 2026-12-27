// 视图状态：view 怎么拼出来，setView 按什么顺序恢复。顺序是有讲究的（见 applyView），
// 所以恢复写成对一个“目标”的一串调用：引擎是那个目标，测试里换成记账的假目标。

import type { ViewRegistry } from '../plugin.js'
import { layersOf, layerIndex, type Core } from './core.js'
import { heroInfoOf } from './hero.js'
import { arrange } from './layers.js'
import type { HeroInfo, LayerInfo, ShotName, ShotOptions, StrataView } from './types.js'

/** 选中的节点（id） */
export const selectedOf = (c: Core): string | null =>
  c.state.selected >= 0 && c.model ? (c.model.base.nodes[c.state.selected]?.id ?? null) : null
/** 强调的组（"grouping/group"） */
export const groupOf = (c: Core): string | null =>
  c.state.group >= 0 && c.model ? (c.model.data.groups[c.state.group]?.id ?? null) : null
/** 每层按哪个分组着色（层的 id → 分组 id）：有分组的层都列出来，没换的就是它自己的分组 */
export function colorByOf(c: Core): Record<string, string> {
  const m = c.model
  const out: Record<string, string> = {}
  m?.data.layers.forEach((l, li) => {
    const g = m.coloring[li]
    if (g !== undefined) out[l.id] = g
  })
  return out
}
/** 聚焦的层（id），只在一张图时有 */
export const focusOf = (c: Core): string | null =>
  c.state.focusLayer !== null && c.model ? (c.model.data.layers[c.state.focusLayer]?.id ?? null) : null

/** 现在的视图状态：核心的几项都用 id，插件登记的段（slots）并进来 */
export function readView(c: Core, slots: Record<string, unknown>): StrataView {
  const cam = c.renderer.rig.camera.position
  const tgt = c.renderer.rig.controls.target
  const core: StrataView = {
    heroMix: heroInfoOf(c.hero, layersOf(c).map((l) => l.id), c.follow).mix,
    follow: c.follow,
    hidden: c.hidden.list(layersOf(c)),
    expanded: c.expansion.expanded,
    colorBy: colorByOf(c),
    selected: selectedOf(c),
    group: groupOf(c),
    focus: focusOf(c),
    spread: c.spread,
    camera: { position: [cam.x, cam.y, cam.z], target: [tgt.x, tgt.y, tgt.z] },
    // 快照要能清空旧状态；只有局部补丁才省略字段。
    expandedLayer: c.expandedLayer === null ? null : (c.model?.data.layers[c.expandedLayer]?.id ?? null),
    collapsedGroups: [...c.collapsedGroups],
    pins: Object.fromEntries([...c.pins].map(([id, p]) => [id, { ...p }])),
  }
  return Object.assign(core, slots)
}

/** 恢复视图时要用到的引擎的动作 */
export interface ViewTarget {
  /** 现在画的那张图的层（id） */
  layers(): readonly string[]
  /** 分不分主次（不止一张图） */
  hasHero(): boolean
  setFollow(on: boolean): void
  setSpread(s: number): void
  setExpanded(ids: string[]): void
  setColorBy(colorBy: Record<string, string>): void
  setLayerVisible(id: string, visible: boolean): void
  setHeroMix(mix: Record<string, number>): void
  /** 没给 heroMix 时也按现在的主次、层距重排一遍 */
  arrange(): void
  focusLayer(id: string | null): void
  highlightGroup(id: string | null): void
  /** 恢复收起的父组 */
  setCollapsedGroups(ids: string[]): void
  /** 恢复固定节点位置 */
  setPins(pins: Record<string, { x: number; z: number }>): void
  /** 恢复展开聚焦的层 */
  expandLayer(id: string | null): void
  /** 插件登记的那几段 */
  applySlots(view: Partial<StrataView>): void
  /** 恢复选中：照样发 select（source 'api'），但不跟随、不抢镜头 */
  restoreSelected(id: string | null): void
  /** 镜头直接跳到给的位置（用户“动过”镜头了） */
  flyTo(camera: StrataView['camera']): void
  /** 没给镜头：用户没动过镜头时重新取总览 */
  reframe(): void
  /** 收尾：发 hero、layers */
  done(): void
}

/**
 * 按这个顺序恢复：follow、spread、expanded、colorBy、hidden（先显示再隐藏：不会中途把图全藏掉）、heroMix、
 * pins、collapsedGroups、expandedLayer、focus（只在一张图时）、group、插件的段（在选中之前：它们可能会清掉选中）、selected、camera
 */
export function applyView(view: Partial<StrataView>, t: ViewTarget, current: () => boolean = () => true) {
  const layers = t.layers()
  if (view.follow !== undefined) t.setFollow(view.follow)
  if (view.spread !== undefined) t.setSpread(view.spread)
  if (view.expanded !== undefined) t.setExpanded(view.expanded)
  if (!current()) return
  if (view.colorBy !== undefined) t.setColorBy(view.colorBy)
  if (!current()) return
  if (view.hidden !== undefined) {
    const want = new Set(view.hidden)
    for (const id of layers) if (current() && !want.has(id)) t.setLayerVisible(id, true)
    for (const id of layers) if (current() && want.has(id)) t.setLayerVisible(id, false)
  }
  if (!current()) return
  if (view.heroMix !== undefined) t.setHeroMix(view.heroMix)
  else t.arrange()
  if (!current()) return
  if (view.pins !== undefined) t.setPins(view.pins)
  if (!current()) return
  if (view.collapsedGroups !== undefined) t.setCollapsedGroups(view.collapsedGroups)
  if (!current()) return
  if (view.expandedLayer !== undefined) t.expandLayer(view.expandedLayer)
  if (!current()) return
  if (view.focus !== undefined && !t.hasHero()) t.focusLayer(view.focus)
  if (!current()) return
  if (view.group !== undefined) t.highlightGroup(view.group)
  if (!current()) return
  t.applySlots(view)
  if (!current()) return
  if (view.selected !== undefined) t.restoreSelected(view.selected)
  if (!current()) return
  if (view.camera) t.flyTo(view.camera)
  else t.reframe()
  if (!current()) return
  t.done()
}

/** 恢复视图要用到的 Strata 的公开方法 */
export interface ViewEngine {
  readonly hero: HeroInfo
  readonly layers: LayerInfo[]
  setExpanded(ids: Iterable<string>): void
  setColorBy(colorBy: Record<string, string>): void
  setLayerVisible(id: string, visible: boolean): unknown
  setHeroMix(mix: Record<string, number>): unknown
  focusLayer(id: string | null): void
  setPins(pins: Record<string, { x: number; z: number }>): void
  highlightGroup(id: string | null): void
  shot(name: ShotName, opts?: ShotOptions): void
}

/** 引擎当恢复的目标：restoreSelected 是引擎的“选中但不跟随” */
export function viewTargetOf(
  c: Core,
  e: ViewEngine,
  slots: ViewRegistry,
  restoreSelected: ViewTarget['restoreSelected'],
  setCollapsedGroups: ViewTarget['setCollapsedGroups'],
): ViewTarget {
  return {
    layers: () => layersOf(c).map((l) => l.id),
    hasHero: () => c.hero.hero >= 0,
    setFollow: (on) => (c.follow = on),
    setSpread: (s) => (c.spread = s),
    setExpanded: (ids) => e.setExpanded(ids),
    setColorBy: (m) => e.setColorBy(m),
    setLayerVisible: (id, v) => void e.setLayerVisible(id, v),
    setHeroMix: (mix) => void e.setHeroMix(mix),
    arrange: () => arrange(c),
    focusLayer: (id) => e.focusLayer(id),
    expandLayer: (id) => {
      const index = layerIndex(c, id)
      if (id !== null && index < 0) return
      const next = index < 0 ? null : index
      if (next === c.expandedLayer) return
      c.expandedLayer = next
      arrange(c)
    },
    setCollapsedGroups,
    setPins: (pins) => e.setPins(pins),
    highlightGroup: (id) => e.highlightGroup(id),
    applySlots: (view) => slots.apply(view as Record<string, unknown>),
    restoreSelected,
    flyTo: (cam) => {
      c.autoFrame = false
      c.pluginFramed = false
      c.renderer.rig.fly({ pos: cam.position, target: cam.target }, 0)
    },
    reframe: () => void (c.autoFrame && e.shot('overview', { duration: 0 })),
    done: () => {
      c.events.emit('hero', e.hero)
      c.events.emit('layers', e.layers)
    },
  }
}
