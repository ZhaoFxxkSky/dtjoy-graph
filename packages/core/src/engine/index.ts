// dtjoy-graph 的核心 Strata。它只做编排：各块的事在旁边的文件里——
//   hero.ts 主次的状态机（纯的）  layers.ts 隐藏层和每层摆在哪  expansion.ts 数据到模型、节点的展开
//   shots.ts 镜头取景  pointer.ts 指针  view.ts 视图状态  plugins.ts 插件宿主和每帧的管线
// 它们共用的那份状态在 core.ts，只在这个目录里流转。

import {
  DEFAULT_LOCALE,
  message,
  hasLocalizedText,
  isFatal,
  normalize,
  project,
  createTheme,
  type Locale,
  type MessageKey,
  type MessageOverrides,
  type DeepPartial,
  type Theme,
} from '@dtjoy-graph/model'
import { Emitter, type StrataEvents, type StrataPlugin } from '../plugin.js'
import { StrataRenderer } from '../renderer/index.js'
import { BackgroundLayout, LayoutCancelled } from '../layout/background.js'
import { layoutStrata } from '@dtjoy-graph/layout'
import {
  assertLayoutSpec,
  layoutSpecFromOptions,
  collapseGroups,
  collapsedGroupOf,
  resolveGroupId,
} from '@dtjoy-graph/layout/internals'
import { colorGroupings } from '../model.js'
import { Styler } from '../styler.js'
import type { DataIssue, LabelOptions, LayoutMode, LayoutSpec, LocalizedText, PinPosition, RelationVisibility, Resolved, StrataData, StrataLayout } from '../types.js'
import { emit, hiddenOf, indexOf, layerIndex, layersOf, type Core } from './core.js'
import { Expansion, injectedLayout, layoutDefaults, layoutForView, layoutOf, nodeCount, normalizeOptions, rebuildModel, wantsWorker } from './expansion.js'
import { adoptMix, heroOnLoad, NO_HERO, yieldHero } from './hero.js'
import { followTo, heroNow, heroTo, mixTo, switchTo } from './hero-actions.js'
import { arrange, HiddenLayers, layerInfos } from './layers.js'
import { PluginHost } from './plugins.js'
import { patchNodeLabels } from './node-labels.js'
import { stageModel } from './stage.js'
import { planLayout } from './incremental.js'
import { applyPins } from './pins.js'
import { hoverAt, nodeInfo, Pointer } from './pointer.js'
import { finishMorph, transitionMorph } from './morph.js'
import { FrameLoop } from './loop.js'
import { camera, fitNodes } from './shots.js'
import type { HeroInfo, Inset, LayerInfo, LayoutInfo, LayoutTimings, SelectSource, SetDataOptions, ShotName, ShotOptions, StrataOptions, StrataView } from './types.js'
import { applyView, colorByOf, focusOf, groupOf, readView, selectedOf, viewTargetOf, type ViewTarget } from './view.js'

export type { HeroInfo, HoverInfo, Inset, LayerInfo, LayoutInfo, LayoutProvider, LayoutTimings, NodeInfo, PointerPosition, SelectInfo, SelectSource, SetDataOptions, ShotName, ShotOptions, StrataOptions, StrataView } from './types.js'

interface PendingUpdate {
  input: StrataData
  collapsed: Resolved
  groups: Set<string>
  started: number
  cooperative: boolean
  reuseFallback?: boolean
  scoped: boolean
  view?: Partial<StrataView>
}

// Promise.resolve() 只会排入微任务，不能让出主线程处理输入和绘制。
function yieldTask(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?(): Promise<void> } }).scheduler
  return scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0))
}

// dtjoy-graph 的核心：数据 → 布局 → 样式 → 渲染。管主次、隐藏层、节点的展开、悬停和选中、镜头、事件。
// 路径回放、看变化这些是插件（strata.use），核心不认识它们；每帧的管线见 plugin.ts。
/**
 * A layered 3D view: data → layout → style → render. Handles the hero, hidden layers, expanding,
 * hover and selection, the camera and events. Path replay and version comparison are plugins (`use`).
 */
export class Strata {
  // 渲染器不公开：插件用 ctx.renderer（类型在 dtjoy-graph/internals）
  private readonly renderer: StrataRenderer
  private readonly core: Core
  private readonly plugins: PluginHost
  private readonly pointer: Pointer
  private draggingNode: { index: number; id: string; moved: boolean } | null = null
  // 调用方给的原始数据
  private source: StrataData | null = null
  private labelNotifications: Set<string> | null = null
  private readonly loop: FrameLoop
  // setView 按顺序调的那些动作（见 view.ts）
  private readonly viewTarget: ViewTarget
  // 后台布局：第几次 setData（新的顶掉旧的）、是不是还在算、等着 ready() 的
  private readonly background = new BackgroundLayout()
  private job = 0
  private pending: PendingUpdate | null = null
  private lastLayout: LayoutInfo | null = null
  // Only a committed built-in setData layout is a safe provider fallback.
  // Pending jobs can replace lastLayout before they install a new base.
  private reusableFallback = false
  private waiters: (() => void)[] = []
  // 面板挡住的四边（setInset）
  private _inset: Required<Inset> = { top: 0, right: 0, bottom: 0, left: 0 }
  private readonly motionPreference = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

  /** True while either the system or the application requests reduced motion. */
  get reducedMotion(): boolean {
    return this.core.reducedMotion
  }

  /** Whether the nodes are entering or moving between layouts. Excludes camera and plugin playback. */
  get transitioning(): boolean {
    const c = this.core
    return !c.disposed && !c.active && !!c.morph
  }

  /** Enable motion subject to the system preference, or finish all built-in transitions immediately. */
  setMotion(enabled: boolean) {
    if (this.core.disposed) return
    this.core.options.motion = enabled
    this.syncMotion()
  }

  private readonly syncMotion = () => {
    const c = this.core
    const reduced = c.options.motion === false || !!this.motionPreference?.matches
    if (c.disposed || c.reducedMotion === reduced) return
    c.reducedMotion = this.renderer.reducedMotion = reduced
    this.renderer.rig.idleRotate = !reduced
    if (reduced) {
      finishMorph(c)
      c.looks = null
      this.renderer.rig.finishFlight()
    }
    emit(c, 'motion', !reduced)
  }

  /**
   * Creates the WebGL canvas inside `container` and starts the loop. Nothing is drawn until `setData`.
   * Throws `StrataError` (`code: 'webgl-unavailable'`) when no WebGL context can be created; nothing is attached then.
   */
  constructor(container: HTMLElement, options: StrataOptions = {}) {
    const locale = options.locale ?? DEFAULT_LOCALE
    const theme = createTheme(options.theme)
    const reducedMotion = options.motion === false || !!this.motionPreference?.matches
    this.renderer = new StrataRenderer(container, { theme, locale, navigation: options.navigation, reducedMotion })
    const c: Core = (this.core = {
      renderer: this.renderer,
      events: new Emitter<StrataEvents>(),
      options: { ...options },
      hidden: new HiddenLayers(options.hidden),
      expansion: new Expansion(options.expanded, options.childLimit),
      reducedMotion,
      state: { hover: -1, selected: -1, focusLayer: null, stage: null, spot: null, group: -1, time: 0, relationVisibility: options.relationVisibility ?? 'all' },
      model: null,
      styler: null,
      active: null,
      modeHover: -1,
      expandedLayer: null,
      hero: NO_HERO,
      follow: !!options.follow,
      secondaryScale: options.secondaryScale !== undefined ? Math.min(1, Math.max(0.2, options.secondaryScale)) : 0.56,
      spread: 1,
      overlay: false,
      autoFrame: true,
      pluginFramed: false,
      time: 0,
      morph: null,
      looks: null,
      pins: new Map(Object.entries(options.pins ?? {}).map(([id, p]) => [id, { x: p.x, z: p.z }])),
      collapsedGroups: new Set<string>(),
      disposed: false,
      locale,
      messages: { ...options.messages },
      theme,
      labels: copyLabels(options.labels),
      colorBy: copyColorBy(options.colorBy),
      stale: false,
    })
    this.renderer.labelLimit = labelLimitOf(c.labels)
    c.expansion.collapsedGroups = c.collapsedGroups
    this.renderer.labelMaxWidth = labelWidthOf(c.labels)
    this.plugins = new PluginHost(c, { select: (id) => this.select(id), followTo: (l, r) => followTo(c, l, r), text: (k, v) => this.text(k, v), data: () => this.source })
    const el = this.renderer.gl.domElement
    this.pointer = new Pointer(el, (x, y, l) => this.renderer.pick(x, y, l), () => c.looks, {
      hover: (i) => hoverAt(c, i, this.pointer),
      click: (i) => this.click(i),
      double: (i) => {
        const info = nodeInfo(c, i, !!c.active)
        const group = c.model ? collapsedGroupOf(c.model.data, info.id) : null
        if (group) this.setGroupCollapsed(group, false)
        else if (info.expanded) this.expand(info.id, false)
        else if (info.folds > 0) this.expand(info.id, true)
      },
      dragStart: (i) => {
        if (c.active || !c.model) return false
        const id = c.model.base.nodes[i]?.id
        if (!id) return false
        finishMorph(c)
        this.draggingNode = { index: i, id, moved: false }
        this.renderer.rig.controls.enabled = false
        return true
      },
      dragMove: (x, y) => {
        const d = this.draggingNode
        if (!d || !c.model || c.model.base.nodes[d.index]?.id !== d.id || c.active) return
        const p = this.renderer.pointOnPlane(x, y, c.model.base.nodes[d.index].layer)
        if (!p) return
        const node = c.model.layout.nodes.get(d.id)
        if (!node) return
        node.x = p.x
        node.z = p.z
        d.moved = true
      },
      dragEnd: () => {
        const d = this.draggingNode
        this.draggingNode = null
        if (c.disposed) return
        this.renderer.rig.controls.enabled = true
        if (!d?.moved || !c.model) return
        const node = c.model.layout.nodes.get(d.id)
        if (!node) return
        c.pins.set(d.id, { x: node.x, z: node.z })
        this.syncPins()
        emit(c, 'pin', { id: d.id, position: { ...c.pins.get(d.id)! } })
      },
    })
    this.motionPreference?.addEventListener?.('change', this.syncMotion)
    this.renderer.rig.idleRotate = !this.reducedMotion
    this.renderer.rig.controls.addEventListener('start', () => {
      c.autoFrame = false
      c.pluginFramed = false
    })
    this.loop = new FrameLoop(c, this.plugins)
    this.viewTarget = viewTargetOf(
      c, this, this.plugins.views,
      (id) => this.selectIndex(indexOf(c, id), 'api', false),
      (ids) => this.applyCollapsedGroups(ids, false),
    )
  }

  /** The instance's current language (`StrataOptions.locale`, default `'en'`; `setLocale` changes it). */
  get locale(): Locale {
    return this.core.locale
  }

  /** The instance's resolved theme: the options applied on top of `DARK` (`setTheme` changes it). One per instance. */
  get theme(): Theme {
    return this.core.theme
  }

  /** Per-instance text overrides (`StrataOptions.messages`; `setLocale` can replace them). */
  get messages(): Readonly<MessageOverrides> {
    return this.core.messages
  }

  /** One text in the instance's language, with its overrides (the React panels use it too). */
  text(key: MessageKey, vars?: Record<string, string | number>): string {
    return message(this.core.locale, key, vars, this.core.messages)
  }

  /**
   * Switches the language; with `messages`, also replaces the text overrides (otherwise they are kept).
   * Later issue messages, errors, tooltip nouns and React panels follow. Names given per language
   * (`LocalizedText`: node labels, layer, group and relation names) are resolved again and redrawn;
   * layout, selection, hidden layers, expanded nodes and camera do not change. When there are such
   * names, plugins get `onChange('model')`, and after `locale` the core emits `layers`, then `hover` and
   * `select` (source `'api'`) again for the hovered and selected node with the new names (not while a
   * mode draws: the next pointer move updates the hover). Emits `locale`. The diff
   * plugin re-compares in the new language unless it was given its own. Issues already returned are not rewritten.
   */
  setLocale(locale: Locale, messages?: MessageOverrides) {
    const c = this.core
    if (c.disposed) return
    c.locale = locale
    if (messages !== undefined) c.messages = { ...messages }
    // 按语言给的名字：重新整理一遍（结构一样，布局照用），按现在的展开状态重建模型
    const renamed = !!this.source && !!c.expansion.baseLayout && hasLocalizedText(this.source)
    if (renamed) {
      this.keepSelected(() => {
        c.expansion.renormalize(normalize(this.source!, normalizeOptions(c)).data)
        rebuildModel(c)
        if (c.model && !c.active) this.renderer.setBase(c.model.renderer)
      })
      arrange(c)
      this.plugins.notify('model')
    }
    emit(c, 'locale', locale)
    if (!renamed) return
    emit(c, 'layers', this.layers)
    // 指着的、选中的节点：名字换了，按新语言再发一次（面板里存着的 NodeInfo 跟着换）。模式接管时由模式自己重画，指针一动再发
    if (c.active || !c.model) return
    if (c.state.hover >= 0) emit(c, 'hover', { ...nodeInfo(c, c.state.hover, false), pointer: { x: this.pointer.x, y: this.pointer.y } })
    if (c.state.selected >= 0) emit(c, 'select', { node: nodeInfo(c, c.state.selected, false), source: 'api', pointer: null })
  }

  /**
   * Replaces the theme. `overrides` apply on top of `DARK`, like the option (so `setTheme({})` returns to
   * `DARK`). Rebuilds the clear colour, backdrop, plates, label atlas and node and line colours; layout,
   * selection, hidden layers, expanded nodes and camera do not change. Plugins get `onChange('theme')`; emits `theme`.
   */
  setTheme(overrides: DeepPartial<Theme> = {}) {
    const c = this.core
    if (c.disposed) return
    c.theme = createTheme(overrides)
    this.renderer.setTheme(c.theme)
    if (this.source && c.expansion.baseLayout) {
      // 色板变了组的颜色就变了：重新整理一遍（结构一样，布局照用），按现在的展开状态重建模型
      this.keepSelected(() => {
        c.expansion.renormalize(normalize(this.source!, normalizeOptions(c)).data)
        rebuildModel(c)
        if (c.model && !c.active) this.renderer.setBase(c.model.renderer)
      })
      arrange(c)
    }
    this.plugins.notify('theme')
    emit(c, 'theme', c.theme)
  }

  /**
   * Replaces complete node names by original id without resetting the view, rebuilding geometry or
   * scheduling layout. Use immutable input. Returns the number of changed nodes, zero before the
   * first graph or after disposal. Unknown or ambiguous ids and malformed labels reject the whole
   * batch. Await ready() first and exit any plugin takeover mode before editing.
   * Updates data synchronously, notifies plugins of a model change and emits layers. Affected
   * hover and selection events carry the new names. layoutInfo still describes the last setData.
   */
  updateNodeLabels(changes: Readonly<Record<string, LocalizedText>>): number {
    const c = this.core
    if (c.disposed) return 0
    if (this.pending) throw new Error('Await ready() before updating node labels')
    if (c.active) throw new Error('Exit the active plugin mode before updating node labels')
    if (!this.source || !c.model) return 0
    const update = patchNodeLabels(c, this.source, changes)
    if (!update) return 0
    this.source = update.data
    // 监听器也能提交改名。先写入，等同一批监听器收完当前事件，再按最新名称派发。
    if (this.labelNotifications) {
      for (const id of update.labels.keys()) this.labelNotifications.add(id)
      return update.labels.size
    }
    const pending = this.labelNotifications = new Set(update.labels.keys())
    try {
      while (pending.size && !c.disposed && !c.active && c.model) {
        const ids = new Set(pending)
        pending.clear()
        const model = c.model
        const { hover, selected } = c.state
        const current = () => !c.disposed && !c.active && c.model === model
        const changed = (i: number) => i >= 0 && ids.has(model.specs[i].id) && !pending.has(model.specs[i].id)
        this.plugins.notify('model')
        if (current()) emit(c, 'layers', this.layers)
        if (current() && c.state.hover === hover && changed(hover)) {
          emit(c, 'hover', { ...nodeInfo(c, hover, false), pointer: { x: this.pointer.x, y: this.pointer.y } })
        }
        if (current() && c.state.selected === selected && changed(selected)) {
          emit(c, 'select', { node: nodeInfo(c, selected, false), source: 'api', pointer: null })
        }
      }
    } finally {
      this.labelNotifications = null
    }
    return update.labels.size
  }

  /** Which names are drawn (`StrataOptions.labels`; `setLabels` changes it). A copy. */
  get labels(): LabelOptions {
    return copyLabels(this.core.labels)
  }

  /**
   * Replaces the label rules (`setLabels({})` returns to `auto` everywhere). Takes effect on the next
   * frame; layout, selection and camera do not change. Plugin modes that draw their own names (comparing,
   * auditing) keep their rules.
   */
  setLabels(labels: LabelOptions = {}) {
    const c = this.core
    if (c.disposed) return
    c.labels = copyLabels(labels)
    this.renderer.labelLimit = c.labels.max === undefined && c.model?.layout.flat ? FLAT_LABEL_LIMIT : labelLimitOf(c.labels)
    this.renderer.labelMaxWidth = labelWidthOf(c.labels)
    if (c.model) c.styler = new Styler(c.model, c.labels)
  }

  /** Changes which relations are emphasized at rest, without recomputing layout. */
  setRelationVisibility(mode: RelationVisibility) {
    if (!this.core.disposed) this.core.state.relationVisibility = mode
  }

  /**
   * Changes the explicit layout request without replacing the data. Takes precedence over `layoutMode`.
   * A pending layout restarts with the new request. Unsupported combinations throw before changing state.
   */
  setLayoutSpec(spec: LayoutSpec) {
    const c = this.core
    if (c.disposed) return
    assertLayoutSpec(spec)
    if (JSON.stringify(c.options.layoutSpec) === JSON.stringify(spec)) return
    c.options.layoutSpec = { ...spec, ...(spec.tree ? { tree: { ...spec.tree } } : {}), ...(spec.hierarchy ? { hierarchy: { ...spec.hierarchy } } : {}) }
    this.applyLayoutChange()
  }

  /**
   * Changes the legacy layout preset without replacing the data. Clears any explicit `layoutSpec`,
   * keeps current on-screen positions for the transition and returns the camera to the overview.
   */
  setLayoutMode(mode: LayoutMode) {
    const c = this.core
    if (c.disposed) return
    if ((c.options.layoutMode ?? 'force') === mode && !c.options.layoutSpec) return
    // 旧 API 的显式调用优先：清掉创建时的 LayoutSpec，换回对应的旧预设。
    c.options.layoutSpec = undefined
    c.options.layoutMode = mode
    this.applyLayoutChange()
  }

  /** Restarts a pending layout, otherwise transitions from the current frame. */
  private applyLayoutChange() {
    const c = this.core
    if (this.pending) {
      this.restart(this.pending)
      return
    }
    const collapsed = c.expansion.collapsed
    if (!collapsed) return
    // 旧位置优先取上一帧真正画出来的坐标：连续切换时从当前插值接着走，不跳回上一次布局的目标点。
    const from = new Map<string, { x: number; z: number }>()
    const live = !c.active && c.model && c.looks ? c.looks : null
    if (live && c.model) {
      for (let i = 0; i < c.model.base.nodes.length; i++) {
        const p = live.nodes[i]
        if (p) from.set(c.model.base.nodes[i].id, { x: p.x, z: p.z })
      }
    } else {
      const g = c.expansion.graph()
      if (g) for (const p of g.layout.nodes.values()) from.set(p.id, { x: p.x, z: p.z })
    }
    this.plugins.dropMode()
    const offsetFrom = new Map<number, { x: number; z: number }>()
    for (const [i, frame] of (c.model?.renderer.frames ?? []).entries()) if (frame.offset) offsetFrom.set(i, { ...frame.offset })
    const layout = layoutOf(c, collapsed)
    const offsetTo = new Map<number, { x: number; z: number }>()
    for (const [i, frame] of (layout.frames ?? []).entries()) if (frame.offset) offsetTo.set(i, { ...frame.offset })
    c.expansion.baseLayout = layout
    this.reusableFallback = false
    c.expansion.layoutSpec = JSON.stringify(layoutSpecFromOptions(layoutDefaults(c, collapsed)))
    rebuildModel(c)
    this.renderer.setBase(c.model!.renderer)
    this.renderer.labelLimit = c.labels.max === undefined && layout.flat ? FLAT_LABEL_LIMIT : labelLimitOf(c.labels)
    arrange(c)
    c.morph = c.reducedMotion ? null : { start: c.time, duration: 0.9, from, stagger: null, ...(offsetFrom.size + offsetTo.size > 0 ? { offsetFrom, offsetTo } : {}) }
    this.shotAfterLayout(c.reducedMotion ? 0 : 0.9)
  }

  /** Focuses the current layer in a row. Other arrangements start with an overview. */
  private shotAfterLayout(duration: number) {
    const c = this.core
    const m = c.model
    const focus = c.state.focusLayer ?? c.hero.hero
    const layer = m && focus >= 0 ? m.data.layers[focus]?.id : undefined
    if (m?.layout.frames?.some((f) => f.offset) && layer) this.shot('layer', { layer, duration })
    else this.shot('overview', { duration })
  }

  /**
   * The grouping each layer is coloured by (layer id → grouping id), for every layer that has one:
   * `StrataOptions.colorBy` / `setColorBy` where given and known, otherwise the layer's own grouping.
   * Empty before `setData`. A new object each time.
   */
  get colorBy(): Record<string, string> {
    return colorByOf(this.core)
  }

  /**
   * Colours layers by another grouping without laying out again (layer id → grouping id; `setColorBy({})`
   * returns every layer to its own grouping). Replaces the previous call's map, and is kept across
   * `setData`. Positions, the anchor plate's territories, selection, hidden layers, expanded nodes and the
   * camera stay; node, line and plate colours and group emphasis follow the new grouping, and the
   * territory names on the anchor plate turn grey while it is coloured by a grouping other than its own.
   * Unknown layer or grouping ids are ignored. An emphasized group (`highlightGroup`) that no layer is
   * coloured by any more is cleared. Plugins get `onChange('model')`; emits `colorBy` when the result changed.
   */
  setColorBy(colorBy: Record<string, string> = {}) {
    const c = this.core
    if (c.disposed) return
    const before = JSON.stringify(this.colorBy)
    c.colorBy = copyColorBy(colorBy)
    if (!c.model) return
    // 每层着色的分组都没变（恢复视图时常见）：不重建
    const next = colorGroupings(c.model.data, c.colorBy)
    if (next.every((g, i) => g === c.model!.coloring[i])) return
    this.keepSelected(() => rebuildModel(c))
    // 强调着的组不再是哪一层着色的组：清掉，不然整层都被压暗、只剩一个灰的领域名亮着
    const m = c.model
    const g = m && c.state.group >= 0 ? m.data.groups[c.state.group] : undefined
    if (m && g && !m.coloring.includes(g.grouping)) c.state.group = -1
    if (c.model && !c.active) this.renderer.setBase(c.model.renderer)
    arrange(c)
    this.plugins.notify('model')
    if (JSON.stringify(this.colorBy) !== before) emit(c, 'colorBy', this.colorBy)
  }

  /** Installs a plugin and returns its API. Two plugins with the same name throw `StrataError('plugin-installed')`. */
  use<Api>(plugin: StrataPlugin<Api>): Api {
    return this.plugins.use(plugin)
  }

  /** Name of the plugin whose mode has taken over the frame (`'diff'` while comparing), or `null`. */
  get mode(): string | null {
    return this.core.active?.owner ?? null
  }

  /** The committed graph, including label updates. Null before the first commit. While a layout is pending the previous data remains available. */
  get data(): StrataData | null {
    return this.source
  }

  /**
   * Status of the last update. While pending, the previous picture remains visible. Null before any data.
   */
  get layoutInfo(): LayoutInfo | null {
    return this.lastLayout && { ...this.lastLayout }
  }

  /**
   * Resolves when the last update settles. A newer setData replaces a pending update and existing
   * waiters follow it. Also resolves on cancellation, failure or disposal. Check layoutInfo for errors.
   */
  ready(): Promise<void> {
    if (!this.pending) return Promise.resolve()
    return new Promise((resolve) => this.waiters.push(resolve))
  }

  /** Subscribes to a core event. Returns the unsubscribe function. */
  on<K extends keyof StrataEvents>(event: K, cb: (v: StrataEvents[K]) => void): () => void {
    return this.core.events.on(event, cb)
  }

  /**
   * Cancels a pending worker or cooperative update and discards its queued view. The previous graph
   * stays visible. Emits layout with error 'cancelled' and releases ready() waiters. False when idle.
   */
  cancelLayout(): boolean {
    const pending = this.pending
    if (!pending || this.core.disposed) return false
    this.job++
    if (this.lastLayout?.worker) this.background.cancel()
    this.settle({ ...this.lastLayout!, pending: false, ms: performance.now() - pending.started, error: 'cancelled' })
    return true
  }

  /**
   * Validates synchronously and returns issues. A fatal input leaves the current and pending graphs
   * untouched. By default reuse and insert commit synchronously. Large full layouts may run in a
   * worker. Set cooperative to yield before model construction and before the renderer update.
   * Keep the input immutable until replaced. Await ready() and check layoutInfo before using the result.
   *
   * A view supplied with the input belongs only to that request, including any subsequent setView
   * calls while pending. A newer valid setData discards it. Without a bound view, queued setView
   * patches follow the next successful update as before. Explicit cancellation discards either kind.
   */
  setData(input: StrataData, options: SetDataOptions = {}): DataIssue[] {
    const c = this.core
    if (c.disposed) return []
    const started = performance.now()
    const opts = normalizeOptions(c)
    const { data: normal, issues } = normalize(input, opts)
    if (issues.some(isFatal)) return issues
    const normalized = performance.now()
    const previousJob = this.job
    const previous = this.pending
    const scoped = options.view !== undefined
    const view = scoped ? { ...options.view } : previous?.scoped ? undefined : previous?.view
    const collapsed = project(normal)
    const groups = view?.collapsedGroups ? new Set(groupIds(collapsed, view.collapsedGroups).values()) : c.collapsedGroups
    const collapsedView = collapseGroups(collapsed, groups)
    const nodes = nodeCount(collapsed)
    const projected = performance.now()
    // 调用方提供的布局函数可能抛错或重入。新请求准备好之后再替换旧任务。
    const given = injectedLayout(c, collapsedView, issues)
    if (c.disposed || this.job !== previousJob) return issues
    const { reuseFallback } = options
    const { layout, ...details } = given ? { strategy: 'injected' as const, layout: given }
      : planLayout(c, collapsedView, reuseFallback && this.reusableFallback)
    const job = ++this.job
    const current = () => !c.disposed && this.job === job
    if (previous && this.lastLayout?.worker) this.background.cancel()
    this.pending = null
    const stable = details.strategy === 'reuse' || details.strategy === 'insert'
    const base = c.expansion.baseLayout
    const cooperative = !!options.cooperative
    const request = { input, collapsed, groups, started, cooperative, scoped, view, reuseFallback }
    const timings: LayoutTimings = { normalize: normalized - started, project: projected - normalized, layout: 0, model: 0, render: 0 }
    const local = () => layoutStrata(collapsedView, layoutDefaults(c, collapsedView))
    let worker = !layout && wantsWorker(c, collapsed) && this.background.available
    const status = { ...details, nodes, ...(cooperative ? { cooperative } : {}) }

    const prepare = (resolved: StrataLayout) => {
      const begin = performance.now()
      const now = normalizeOptions(c)
      const same = now.palette === opts.palette && now.locale === opts.locale && now.nodeStyles === opts.nodeStyles
      const n = same ? normal : normalize(input, now).data
      const stage = stageModel(c, n, same ? collapsed : project(n), resolved, groups, stable)
      timings.model += performance.now() - begin
      return stage
    }
    const commit = (stage: ReturnType<typeof stageModel>) => {
      this.pending = null
      const before = c.collapsedGroups
      const previous = c.active ? null : c.model
      const live = c.active ? null : c.looks
      this.plugins.dropMode(() => {
        const begin = performance.now()
        stage.install()
        this.reusableFallback = !given
        this.source = input
        this.installModel(stage.layout, stable)
        c.morph = null
        if (!c.reducedMotion) {
          if (previous && c.model) c.morph = transitionMorph(previous, live, c.model, c.time, stable ? 0.85 : 0.95, stable)
          else if (!stable) this.replayEntrance()
        }
        timings.render = performance.now() - begin
      })
      if (!current()) return
      emit(c, 'hero', this.hero)
      if (!current()) return
      emit(c, 'layers', this.layers)
      if (!current()) return
      emit(c, 'expanded', this.expanded)
      if (!current()) return
      emit(c, 'colorBy', this.colorBy)
      if (!current()) return
      if (before !== groups) emitGroupChanges(c, groupIds(collapsed, before), groupIds(collapsed, groups))
      if (current() && request.view) applyView(request.view, this.viewTarget, current)
      if (current()) this.settle({ ...status, worker, pending: false, ms: performance.now() - started, timings: Object.freeze(timings) })
    }
    if (!worker && !cooperative) {
      const resolved = layout ?? local()
      timings.layout = performance.now() - projected
      if (current()) commit(prepare(resolved))
      return issues
    }

    const run = async () => {
      let resolved = layout
      if (worker) {
        try {
          resolved = await this.background.run(collapsedView, layoutDefaults(c, collapsedView))
        } catch (error) {
          if (!current() || error instanceof LayoutCancelled) return
          worker = false
        }
      }
      if (!current()) return
      timings.layout = performance.now() - projected
      if (!resolved) {
        if (cooperative) await yieldTask()
        if (!current()) return
        const begin = performance.now()
        resolved = local()
        timings.layout += performance.now() - begin
      }
      if (cooperative) await yieldTask()
      if (!current()) return
      // 局部布局以旧坐标为基准。若等待时发生重新固定或解除固定，必须重新规划。
      if (stable && c.expansion.baseLayout !== base) return this.restart(request)
      const stage = prepare(resolved)
      if (cooperative) await yieldTask()
      if (!current()) return
      if (stable && c.expansion.baseLayout !== base) return this.restart(request)
      commit(stage.current() ? stage : prepare(resolved))
    }
    this.pending = request
    this.lastLayout = { ...status, pending: true, worker, ms: 0 }
    try {
      emit(c, 'layout', { ...this.lastLayout })
    } finally {
      // 即使订阅方抛出异常，也要让已登记的任务和等待者有机会完成。
      if (current()) void run().catch(error => {
        if (!current()) return
        if (this.lastLayout?.pending) this.settle({ ...status, worker, pending: false, ms: performance.now() - started, error: error instanceof Error ? error.message : String(error) })
        console.error(error)
      })
    }
    return issues
  }

  // 只在同一请求更换布局方式或收起分组时继承它的视图及调度方式。
  private restart(request: PendingUpdate) {
    this.setData(request.input, { cooperative: request.cooperative, view: request.scoped ? request.view : undefined,
      reuseFallback: request.reuseFallback })
  }

  private installModel(layout: StrataLayout, stable: boolean) {
    const c = this.core
    const model = c.model!
    const layers = model.data.layers
    // 几张图并存：选项里指定的那一层（不写就是布局的基准层）当主角，其余的缩小、变暗，退成配角
    const wanted = c.options.hero !== undefined ? layers.findIndex((l) => l.id === c.options.hero) : -1
    c.hero = heroOnLoad(layers.length, wanted, model.renderer.anchor)
    if (c.hero.hero >= 0 && c.options.heroMix) c.hero = adoptMix(c.hero, layers.map((l) => l.id), c.options.heroMix, hiddenOf(c))
    // 不能把图全藏了：至少留一张；主角不能是隐藏的
    c.hidden.keepOne(layers, model.renderer.anchor)
    c.hero = yieldHero(c.hero, hiddenOf(c))
    c.hero = { ...c.hero, home: c.hero.hero }
    c.hidden.resetPresence(layers)
    c.overlay = false
    c.state = { hover: -1, selected: -1, focusLayer: null, stage: null, spot: null, group: -1, time: c.time, relationVisibility: c.state.relationVisibility }
    c.looks = null
    c.expandedLayer = null
    this.renderer.setBase(model.renderer)
    // 平面布局节点密、名字一多就糊：一屏的名字默认收紧（用户写了 labels.max 就尊重）
    this.renderer.labelLimit = c.labels.max === undefined && layout.flat ? FLAT_LABEL_LIMIT : labelLimitOf(c.labels)
    arrange(c)
    if (!stable || c.autoFrame || c.pluginFramed) this.shotAfterLayout(c.reducedMotion || stable ? 0 : 1.2)
  }

  /** Replays the current graph's entrance in seconds without reloading data, changing selection or moving the camera. */
  replayEntrance(duration = 1.15): boolean {
    if (!Number.isFinite(duration) || duration <= 0) throw new RangeError('Duration must be positive and finite')
    const c = this.core
    if (c.disposed || this.pending || this.draggingNode || c.reducedMotion || c.active || !c.model?.base.nodes.length) return false
    finishMorph(c)
    const layout = c.model.layout
    let maxRho = 1
    for (const p of layout.nodes.values()) maxRho = Math.max(maxRho, Math.hypot(p.x, p.z))
    const offsetTo = new Map<number, { x: number; z: number }>()
    for (const [i, frame] of (layout.frames ?? []).entries()) if (frame.offset) offsetTo.set(i, { ...frame.offset })
    const offsetFrom = new Map<number, { x: number; z: number }>()
    for (const i of offsetTo.keys()) offsetFrom.set(i, { x: 0, z: 0 })
    c.morph = { start: c.time, duration, from: new Map(), stagger: { maxRho }, ...(offsetTo.size ? { offsetFrom, offsetTo } : {}) }
    return true
  }

  // 这次 setData 画上了（info 为 null：没画上，出错了）：放开等着的 ready()，发 layout 事件
  private settle(info: LayoutInfo | null) {
    this.pending = null
    const waiters = this.waiters.splice(0)
    try {
      if (info) {
        this.lastLayout = info
        emit(this.core, 'layout', { ...info })
      } else if (this.lastLayout?.pending) this.lastLayout = { ...this.lastLayout, pending: false, error: 'disposed' }
    } finally {
      for (const w of waiters) w()
    }
  }

  /** Expanded nodes that actually have children. */
  get expanded(): string[] {
    return this.core.expansion.expanded
  }

  /**
   * Sets the full set of expanded nodes; everything else collapses. An expanded node's children (the
   * fields of a table) are drawn around it and the relations rolled up to it go back to them. Top-level
   * positions do not change. Emits `expanded` and `hover(null)`.
   */
  setExpanded(ids: Iterable<string>) {
    const c = this.core
    if (c.disposed || !c.expansion.set(ids) || !c.expansion.normal) return
    emit(c, 'expanded', this.expanded)
    // 插件可以接手这次展开（看变化时两版按新的展开状态重新比一遍），这时全景不重建
    if (this.plugins.claimExpand()) {
      c.stale = true
      return
    }
    const previous = c.model
    const live = c.looks
    this.keepSelected(() => rebuildModel(c))
    if (!c.model) return
    c.morph = previous && !c.active && !c.reducedMotion ? transitionMorph(previous, live, c.model, c.time, 0.62, false) : null
    c.looks = null
    this.renderer.setBase(c.model.renderer)
    c.state.hover = -1
    emit(c, 'hover', null)
    this.plugins.notify('model')
    arrange(c)
    if (c.autoFrame) this.shot('overview', { duration: 0.6 })
  }

  /** Expands one node, or collapses it with `on = false`. */
  expand(id: string, on = true) {
    this.setExpanded(this.core.expansion.toggled(id, on))
  }

  /** The current view state (hero weights, hidden layers, selection, spacing, camera, plugin slots), by id; a new object each time. Restore it with `setView`. */
  get view(): StrataView {
    return readView(this.core, this.plugins.views.read())
  }

  /**
   * Restores a view state. Every field is optional; layers and nodes that no longer exist are skipped. Emits `hero` and `layers`.
   * Called while a background layout is pending (`layoutInfo.pending`), it is applied once the new data is drawn.
   */
  setView(view: Partial<StrataView>) {
    if (this.core.disposed) return
    // 后台布局还在算：等新数据画上再恢复（几次合在一起，后来的字段盖前面的）
    if (!this.pending) {
      const job = this.job
      return applyView(view, this.viewTarget, () => !this.core.disposed && job === this.job)
    }
    this.pending.view = { ...this.pending.view, ...view }
    if (view.collapsedGroups) {
      // 分组改变布局的输入，旧任务不能先画出未聚合的节点再同步重排。
      const { collapsed, groups } = this.pending
      const next = groupIds(collapsed, view.collapsedGroups)
      if (!sameGroups(groups, next)) this.restart(this.pending)
    }
  }

  /** Each layer, whether it is visible, and its number of top-level nodes. */
  get layers(): LayerInfo[] {
    return layerInfos(this.core)
  }

  /**
   * Shows or hides a layer (layer id). Remaining layers keep their positions and proportions are
   * recomputed; layers it separated get dashed bridge lines; a hidden hero hands over to the nearest
   * visible layer. The last visible layer cannot be hidden. Returns the layer's `LayerInfo` after the
   * call (`visible` is what applied), or `null` for an unknown layer. Emits `layers` (and `hero` if the hero changed).
   */
  setLayerVisible(layer: string, visible: boolean): LayerInfo | null {
    const c = this.core
    const after = () => this.layers.find((l) => l.id === layer) ?? null
    if (c.disposed || c.hidden.set(layersOf(c), layer, visible) !== 'changed') return after()
    const before = c.hero.hero
    c.hero = yieldHero(c.hero, hiddenOf(c))
    arrange(c)
    this.plugins.notify('hidden')
    if (c.autoFrame) this.shot('overview', { duration: 0.6 })
    emit(c, 'layers', this.layers)
    if (c.hero.hero !== before) emit(c, 'hero', this.hero)
    return after()
  }

  /** The current hero, follow flag and weights. */
  get hero(): HeroInfo {
    return heroNow(this.core)
  }

  /**
   * Continuous hero weights 0..1 per layer (layer id → weight); missing and hidden layers count as 0.
   * The layer with the largest weight is the hero. All zero is treated as empty. No effect with a single
   * layer. Returns the hero state after the call; its `mix` is what applies. Emits `hero`.
   */
  setHeroMix(mix: Record<string, number>): HeroInfo {
    if (!this.core.disposed) mixTo(this.core, mix)
    return this.hero
  }

  /**
   * Makes this layer (layer id) the hero and its "home". Ignored for unknown or hidden layers and with a
   * single layer. Returns the hero state after the call: if its `id` is not `layer`, nothing changed.
   */
  setHero(layer: string): HeroInfo {
    if (!this.core.disposed) heroTo(this.core, layer)
    return this.hero
  }

  /** Whether the hero follows the selection (and what plugins follow: the path, a selected change). */
  get follow(): boolean {
    return this.core.follow
  }

  /** Turns "the hero follows the selection" on or off. Emits `hero`; returns the hero state after the call. */
  setFollow(on: boolean): HeroInfo {
    if (!this.core.disposed) {
      this.core.follow = on
      emit(this.core, 'hero', this.hero)
    }
    return this.hero
  }

  /**
   * With a single layer: focuses it (frames it; `strata.focus` and the `focus` event carry its id);
   * `null` releases. With several layers the hero says which layer you look at, so this is `setHero(layer)`
   * and `null` returns to the hero's home: nothing is focused and `hero` is emitted instead of `focus`.
   */
  focusLayer(layer: string | null) {
    const c = this.core
    if (c.disposed) return
    if (c.hero.hero >= 0) {
      if (layer !== null) {
        const i = layerIndex(c, layer)
        if (i >= 0) c.expandedLayer = c.expandedLayer === i ? null : i
        heroTo(c, layer)
      } else {
        c.expandedLayer = null
        switchTo(c, c.hero.home, 'overview')
      }
      return
    }
    const found = layer === null ? -1 : (c.model?.data.layers.findIndex((l) => l.id === layer) ?? -1)
    const i = found >= 0 ? found : null
    c.overlay = false
    c.state.focusLayer = i
    emit(c, 'focus', i === null ? null : layer)
    arrange(c)
    if (i === null) this.shot('overview')
    else camera(c, 'layer', 1.3, i)
  }

  /** Layer spacing multiplier (default 1). */
  get spread(): number {
    return this.core.spread
  }

  /** Sets the layer spacing multiplier (default 1). Leaves the stack view. */
  setSpread(s: number) {
    if (this.core.disposed) return
    this.core.spread = s
    this.core.overlay = false
    arrange(this.core)
  }

  /** Fixed local positions by node id. */
  get pinned(): Record<string, PinPosition> {
    return Object.fromEntries([...this.core.pins].map(([id, p]) => [id, { ...p }]))
  }

  /** Pins a node at its current or supplied local position. Returns false for unknown ids or invalid coordinates. */
  pinNode(id: string, position?: PinPosition): boolean {
    const c = this.core
    if (c.disposed) return false
    const i = c.model?.index.get(id)
    if (i === undefined) return false
    const current = position ?? (!c.active && c.looks ? c.looks.nodes[i] : undefined) ?? c.model?.layout.nodes.get(id)
    if (!current || !Number.isFinite(current.x) || !Number.isFinite(current.z)) return false
    c.pins.set(id, { x: current.x, z: current.z })
    this.syncPins()
    emit(c, 'pin', { id, position: { ...c.pins.get(id)! } })
    return true
  }

  /** Lets a node participate in the current algorithm again. */
  unpinNode(id: string): boolean {
    const c = this.core
    if (c.disposed || !c.pins.delete(id)) return false
    this.syncPins(true)
    emit(c, 'pin', { id, position: null })
    return true
  }

  /** Applies current pins without forcing a camera move. */
  private syncPins(recompute = false) {
    const c = this.core
    const { collapsed, baseLayout } = c.expansion
    if (!collapsed || !baseLayout || c.disposed) return
    finishMorph(c)
    c.looks = null
    c.expansion.baseLayout = recompute ? layoutOf(c, collapsed) : applyPins(c, baseLayout)
    if (recompute) this.reusableFallback = false
    rebuildModel(c)
    if (c.model && !c.active) {
      this.renderer.setBase(c.model.renderer)
      arrange(c)
    }
    this.plugins.notify('model')
  }

  /** Replaces all fixed positions, preserving the current camera. */
  setPins(pins: Record<string, PinPosition>) {
    const c = this.core
    if (c.disposed) return
    const next = new Map<string, PinPosition>()
    for (const [id, p] of Object.entries(pins)) if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) next.set(id, { x: p.x, z: p.z })
    if (next.size === c.pins.size && [...next].every(([id, p]) => c.pins.get(id)?.x === p.x && c.pins.get(id)?.z === p.z)) return
    c.pins = next
    this.syncPins(true)
  }

  /** Collapsed parent groups, by id. */
  get collapsedGroups(): string[] {
    return [...this.core.collapsedGroups]
  }

  /** Collapse or expand a parent group. Collapsing aggregates its descendants into one node per layer. */
  setGroupCollapsed(id: string, collapsed: boolean) {
    this.changeGroup(id, collapsed)
  }

  /** Toggle a parent group between expanded and aggregated display. */
  toggleGroup(id: string) {
    this.changeGroup(id)
  }

  private changeGroup(id: string, collapsed?: boolean) {
    const c = this.core
    const data = this.pending?.collapsed ?? c.expansion.collapsed
    if (c.disposed || !data) return
    const canonical = resolveGroupId(data, id)
    if (!canonical) return
    const ids = this.pending?.view?.collapsedGroups ?? this.collapsedGroups
    const stored = ids.find((value) => resolveGroupId(data, value) === canonical)
    if ((stored !== undefined) === collapsed) return
    const next = stored === undefined ? [...ids, id] : ids.filter((value) => value !== stored)
    if (this.pending) this.setView({ collapsedGroups: next })
    else this.applyCollapsedGroups(next, true)
  }

  private applyCollapsedGroups(ids: string[], animate: boolean) {
    const c = this.core
    const data = c.expansion.collapsed
    if (!data || c.disposed) return
    const before = groupIds(data, c.collapsedGroups)
    const after = groupIds(data, ids)
    if (sameGroups(c.collapsedGroups, after)) return
    const transition = animate && !c.active && !c.reducedMotion

    // 从当前帧接续；聚合节点取成员的旧位置重心，展开时新成员则从旧聚合节点出发。
    const beforeData = c.model?.data
    const from = new Map<string, { x: number; z: number }>()
    if (transition && c.model) {
      const live = c.looks
      c.model.base.nodes.forEach((node, i) => {
        const p = live?.nodes[i] ?? c.model!.layout.nodes.get(node.id)
        if (p) from.set(node.id, { x: p.x, z: p.z })
      })
    }
    const offsetFrom = new Map<number, { x: number; z: number }>()
    for (const [i, frame] of (c.model?.renderer.frames ?? []).entries()) if (frame.offset) offsetFrom.set(i, { ...frame.offset })
    const groups = new Set(after.values())
    const layout = layoutForView(c, collapseGroups(data, groups))
    if (c.disposed) return
    c.collapsedGroups = c.expansion.collapsedGroups = groups
    c.expansion.baseLayout = layout
    this.reusableFallback = false
    const offsetTo = new Map<number, { x: number; z: number }>()
    for (const [i, frame] of (c.expansion.baseLayout.frames ?? []).entries()) if (frame.offset) offsetTo.set(i, { ...frame.offset })
    this.keepSelected(() => rebuildModel(c))
    if (!c.model) return
    const afterData = c.model.data
    if (transition) for (const node of c.model.base.nodes) {
      if (from.has(node.id)) continue
      const origins = new Set<string>()
      for (const [original, host] of Object.entries(afterData.folded ?? {})) {
        if (host !== node.id) continue
        const oldHost = beforeData?.folded?.[original]
        const origin = from.has(original) ? original : oldHost
        if (origin && from.has(origin)) origins.add(origin)
      }
      const previousHost = beforeData?.folded?.[node.id]
      if (origins.size === 0 && previousHost && from.has(previousHost)) origins.add(previousHost)
      const points = [...origins].map((origin) => from.get(origin)!)
      if (points.length > 0) {
        from.set(node.id, {
          x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
          z: points.reduce((sum, p) => sum + p.z, 0) / points.length,
        })
      }
    }

    // 接管模式画的是它自己的原始节点，全景在交还后才换上。
    c.morph = null
    if (!c.active) {
      c.looks = null
      this.renderer.setBase(c.model.renderer)
      arrange(c)
      if (transition) c.morph = { start: c.time, duration: 0.6, from, stagger: null, ...(offsetFrom.size + offsetTo.size > 0 ? { offsetFrom, offsetTo } : {}) }
      if (animate) this.shotAfterLayout(c.reducedMotion ? 0 : 0.6)
    }
    c.state.hover = -1
    this.plugins.notify('model')
    if (!c.active) emit(c, 'hover', null)
    if (animate) emit(c, 'layers', this.layers)
    emitGroupChanges(c, before, after)
  }

  /**
   * Space covered by panels on each side, in CSS pixels (`setInset`). */
  get inset(): Required<Inset> {
    return { ...this._inset }
  }

  /**
   * Tells the engine which part of the canvas panels cover, in CSS pixels per side (missing sides are 0;
   * `setInset({})` clears). Shots centre the picture in the remaining area. An inset that leaves less
   * than 40% of the width or height is ignored on that axis.
   */
  setInset(inset: Inset) {
    if (this.core.disposed) return
    const side = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
    this._inset = { top: side(inset.top), right: side(inset.right), bottom: side(inset.bottom), left: side(inset.left) }
    this.renderer.setInset(this._inset)
  }

  /** The selected node's id (`select`); `null` when nothing is selected. */
  get selected(): string | null {
    return selectedOf(this.core)
  }

  /** The focused layer's id (`focusLayer`, `focus` event). Only with a single layer; `null` with several (the hero says which layer you look at). */
  get focus(): string | null {
    return focusOf(this.core)
  }

  /** The emphasized group, `"grouping/group"` (`highlightGroup`); `null` when none. */
  get group(): string | null {
    return groupOf(this.core)
  }

  /**
   * Emphasizes one group: `"grouping/group"`, or a bare group id (looked up first in groupings chosen with
   * `colorBy`, then in the groupings layers are coloured by, then in any); `null` clears.
   */
  highlightGroup(id: string | null) {
    if (this.core.disposed) return
    const m = this.core.model
    const groups = m?.data.groups ?? []
    const bare = (g: { id: string }) => g.id.slice(g.id.indexOf('/') + 1) === id
    // 裸 id 在几个分组里都有时：先找换上来着色的分组（colorBy 给的），再找各层着色的分组，最后随便哪个
    const swapped = new Set(m?.coloring.filter((g, li) => g !== m.data.layers[li].grouping))
    const shown = new Set(m?.coloring)
    let i = id ? groups.findIndex((g) => g.id === id) : -1
    for (const pick of [swapped, shown, null]) if (id && i < 0) i = groups.findIndex((g) => bare(g) && (!pick || pick.has(g.grouping)))
    this.core.state.group = i
  }

  /**
   * Selects a node by id (`null` or an unknown id clears; a folded child selects its drawn ancestor).
   * Same path as a click: emits `select` with `source: 'api'`, and with `follow` on its layer becomes
   * the hero (the camera reframes only if the user has not moved it).
   */
  select(id: string | null) {
    if (this.core.disposed) return
    this.selectIndex(indexOf(this.core, id), 'api', true)
  }

  // 选中全景里的第 i 个节点（-1 清掉）。follow：跟随开着时主角跟不跟过去；hit：指针点中的节点（source 'pointer' 时）
  private selectIndex(i: number, source: SelectSource, follow: boolean, hit = i) {
    const c = this.core
    c.state.selected = i
    if (follow && i >= 0 && c.model) followTo(c, c.model.base.nodes[i].layer, 'overview')
    const pointer = source === 'pointer' ? this.pointerAt(hit >= 0 && c.model ? c.model.base.nodes[hit].id : null) : null
    emit(c, 'select', { node: i >= 0 && c.model ? nodeInfo(c, i, false) : null, source, pointer })
  }

  private pointerAt(hit: string | null) {
    return { x: this.pointer.x, y: this.pointer.y, hit }
  }

  // 点了一下：接管的模式自己处理；全景里再点一次选中的节点是放开，跟随开着时点中的那层换上来当主角
  private click(i: number) {
    const c = this.core
    if (!c.active) return this.selectIndex(i === c.state.selected ? -1 : i, 'pointer', true, i)
    c.active.mode.select?.(i)
    const node = i >= 0 ? nodeInfo(c, i, true) : null
    emit(c, 'select', { node, source: 'pointer', pointer: this.pointerAt(node?.id ?? null) })
  }

  // 重建模型的前后，选中按 id 接上（下标会变）
  private keepSelected(rebuild: () => void) {
    const c = this.core
    const id = c.state.selected >= 0 ? c.model?.base.nodes[c.state.selected]?.id : undefined
    rebuild()
    c.state.selected = indexOf(c, id)
  }

  /**
   * Frames the given nodes without changing the selection or layout. Folded nodes resolve to their
   * visible ancestor or aggregate. Unknown ids and nodes in hidden layers are skipped.
   */
  fitNodes(ids: readonly string[]): void {
    fitNodes(this.core, ids)
  }

  /**
   * Moves the camera: `'overview'` frames all visible layers, `'top'` is the stack view (a top-down map
   * with one layer), `'layer'` frames `opts.layer` (unknown ids do nothing). `opts.duration` in seconds
   * (default 1.3; `0` jumps).
   */
  shot(name: ShotName, opts: ShotOptions = {}) {
    if (this.core.disposed) return
    const duration = opts.duration ?? 1.3
    if (name !== 'layer') return camera(this.core, name, duration)
    const i = layerIndex(this.core, opts.layer)
    if (i >= 0) camera(this.core, 'layer', duration, i)
  }

  /** Stops the loop, frees GPU resources and removes the canvas. Safe to call more than once; afterwards every other method is a no-op. */
  dispose() {
    if (this.core.disposed) return
    this.core.disposed = true
    this.motionPreference?.removeEventListener?.('change', this.syncMotion)
    this.core.morph = null
    this.background.cancel()
    this.settle(null)
    this.loop.stop()
    this.pointer.detach()
    this.plugins.dispose()
    this.core.events.clear()
    this.renderer.dispose()
  }
}

// 用完整 id 去重和比较，对外保留调用方给的短 id。
function groupIds(data: Resolved, ids: Iterable<string>) {
  const groups = new Map<string, string>()
  for (const id of ids) {
    const canonical = resolveGroupId(data, id)
    if (canonical && !groups.has(canonical)) groups.set(canonical, id)
  }
  return groups
}

function sameGroups(current: Set<string>, next: Map<string, string>) {
  return next.size === current.size && [...next.values()].every((id) => current.has(id))
}

function emitGroupChanges(c: Core, before: Map<string, string>, after: Map<string, string>) {
  for (const [key, id] of before) if (!after.has(key)) emit(c, 'groupCollapsed', { id, collapsed: false })
  for (const [key, id] of after) if (!before.has(key)) emit(c, 'groupCollapsed', { id, collapsed: true })
}

/** 拷一份标签规则：表各拷一层，不和调用方共用对象；不认得的值留给样式去忽略 */
function copyLabels(o: LabelOptions = {}): LabelOptions {
  const out: LabelOptions = {}
  if (o.mode !== undefined) out.mode = o.mode
  if (o.layers) out.layers = { ...o.layers }
  if (o.types) out.types = { ...o.types }
  if (o.nodes) out.nodes = { ...o.nodes }
  if (o.max !== undefined) out.max = o.max
  if (o.maxWidth !== undefined) out.maxWidth = o.maxWidth
  return out
}

/** 一屏最多几个名字的缺省（和渲染器自己的缺省一样；引擎每次都把算好的数交给渲染器） */
const LABEL_LIMIT = 160

/** 平面布局的一屏名字缺省：节点密，名字多了糊成一片 */
const FLAT_LABEL_LIMIT = 80

/** 一屏最多几个名字：非负整数，不合法的按缺省 */
function labelLimitOf(o: LabelOptions): number {
  return typeof o.max === 'number' && Number.isFinite(o.max) && o.max >= 0 ? Math.floor(o.max) : LABEL_LIMIT
}

/** 名字最宽的缺省（CSS 像素；和渲染器自己的缺省一样） */
const LABEL_WIDTH = 160

/** 名字最宽多少：非负数，0 = 不截；不合法的按缺省 */
function labelWidthOf(o: LabelOptions): number {
  return typeof o.maxWidth === 'number' && o.maxWidth >= 0 && !Number.isNaN(o.maxWidth) ? (Number.isFinite(o.maxWidth) ? o.maxWidth : 0) : LABEL_WIDTH
}

/** 拷一份着色的分组：只收字符串值，不和调用方共用对象 */
function copyColorBy(o: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(o ?? {})) if (typeof v === 'string') out[k] = v
  return out
}
