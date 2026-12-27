import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { StrataError, ripplePlugin, type RippleApi, impactBadgesPlugin, type ImpactBadgesApi, impactPath, inkOf, pickText, type HierarchyOrientation, type LayoutMode, type LayoutSpec, type RelationVisibility, type Strata, type StrataOptions, type StrataView, type TreeOrientation } from 'dtjoy-graph'
import { auditPlugin, type AuditApi } from 'dtjoy-graph/audit'
import { diffPlugin, type DiffApi, type StrataDiff } from 'dtjoy-graph/diff'
import { pathPlugin, type PathApi } from 'dtjoy-graph/path'
import { FollowToggle, HeroMixSlider, LayerList, NodeTip, SpreadSlider, StrataCanvas, themeVars, useStrataState, ViewButtons } from 'dtjoy-graph/react'
import { AuditPanel } from 'dtjoy-graph/react/audit'
import { DiffPanel, changesByLayer } from 'dtjoy-graph/react/diff'
import { PathList } from 'dtjoy-graph/react/path'
import * as shop from './data'
import * as dependency from './dependency'
import { StressPanel } from './StressPanel'
import { MotionControls } from './MotionControls'
import { TextGraph } from './TextGraph'
import { GraphSearch } from './GraphSearch'
import { PaymentImpact } from './PaymentImpact'
import { analyzePayments, revealPaymentPath, type Preview } from './payment'
import { stress, stressPaths, type DemoLang } from './data'
import * as threekingdoms from './threekingdoms'
import * as troy from './troy'

type Mode = 'panorama' | 'path' | 'diff' | 'audit'
type LayoutView = LayoutSpec['scope'] | 'side-by-side'
const MODES = [
  ['panorama', '全景', 'Overview'],
  ['path', '路径', 'Paths'],
  ['diff', '变化', 'Changes'],
  ['audit', '审计', 'Audit'],
] as const satisfies readonly (readonly [Mode, string, string])[]
/** 引擎与插件 */
type Engine = { strata: Strata; path: PathApi; diff: DiffApi; audit: AuditApi; marks: ImpactBadgesApi; ripple: RippleApi }

// 地址里带 ?stress=3000 时换成合成的大图，看性能
const QUERY = new URLSearchParams(location.search)
const stressSize = Number(QUERY.get('stress') ?? (QUERY.get('bench') === 'stream' ? 8333 : 0))
const STRESS = Number.isSafeInteger(stressSize) && stressSize > 0 ? stressSize : 0
const ACTIVE_MODES = MODES.filter(([m]) => !STRESS || m !== 'diff')
// ?hero=person 让人物层当主角（网上商城那份是 ?hero=table）；?follow=1 让主角跟着选中和路径走
// ?hidden=side 一开始就隐藏阵营层（网上商城那份是 ?hidden=onto；多个用逗号隔开）
// 默认三层：事件 / 阵营 / 人物。?layers=2 只留阵营和人物（网上商城那份 ?layers=4 再加一层看板）
const LAYERS = Math.min(4, Math.max(2, Number(QUERY.get('layers')) || 3))
// ?lang=en / ?lang=zh 选演示数据和界面的语言；不写就跟浏览器
const LANG: DemoLang = (QUERY.get('lang') ?? navigator.language).toLowerCase().startsWith('zh') ? 'zh' : 'en'
// ?layout=grid 换整张图的摆法：force（默认，分层盘面）/ grid 网格 / concentric 同心圆 / tree 径向树——后三种是平面布局，所有层铺进同一平面
const LAYOUTS: { id: LayoutMode; zh: string; en: string }[] = [
  { id: 'force', zh: '力导', en: 'Force' },
  { id: 'grid', zh: '网格', en: 'Grid' },
  { id: 'concentric', zh: '同心圆', en: 'Rings' },
  { id: 'tree', zh: '树形', en: 'Tree' },
  { id: 'hierarchy', zh: '层次', en: 'Hierarchy' },
]
const LAYOUT: LayoutMode = LAYOUTS.find((m) => m.id === QUERY.get('layout'))?.id ?? 'force'
const TREE_ORIENTATIONS: { id: TreeOrientation; zh: string; en: string }[] = [
  { id: 'radial', zh: '径向', en: 'Radial' },
  { id: 'left-right', zh: 'LR', en: 'LR' },
  { id: 'right-left', zh: 'RL', en: 'RL' },
  { id: 'top-bottom', zh: 'TB', en: 'TB' },
  { id: 'bottom-top', zh: 'BT', en: 'BT' },
]
const HIERARCHY_ORIENTATIONS: { id: HierarchyOrientation; zh: string; en: string }[] = [
  { id: 'left-right', zh: 'LR', en: 'LR' },
  { id: 'right-left', zh: 'RL', en: 'RL' },
  { id: 'top-bottom', zh: 'TB', en: 'TB' },
  { id: 'bottom-top', zh: 'BT', en: 'BT' },
]
// 演示数据：中文界面默认三国，英文界面默认特洛伊战争（从上到下都是 事件 / 阵营 / 人物，家族收着成员）；
// ?data=threekingdoms、?data=troy 指定其中一份，?data=shop 是网上商城（本体 / 物理表，上面叠指标、看板）。
const DATA = QUERY.get('data')
const SAGA = DATA === 'dependency' ? dependency : DATA === 'threekingdoms' ? threekingdoms : DATA === 'troy' ? troy : LANG === 'zh' ? threekingdoms : troy
const SET = STRESS || DATA === 'shop' ? shop : SAGA
const { DIFF_REPLACES, diffAfter, groups, layered, layeredPaths, paths } = SET
const ZH = LANG === 'zh'
document.documentElement.lang = ZH ? 'zh-CN' : 'en'
const GROUPS = groups(LANG)
const NO_DIFF = ZH ? '合成数据只有一个版本，无法比较变化。' : 'Synthetic data has only one version, so comparison is unavailable.'
/** 换语言：带着别的参数重新打开 */
function langHref(lang: DemoLang) {
  const q = new URLSearchParams(location.search)
  q.set('lang', lang)
  return `?${q}`
}
// 节点画成什么样按类型配：数据里只写 type。内置了 relation、table、metric 等几种，这里补上看板
// ?theme=light 用亮色主题打开；右上角的按钮当场切换
const START_LIGHT = QUERY.get('theme') === 'light'
document.documentElement.dataset.theme = START_LIGHT ? 'light' : 'dark'
const OPTIONS: StrataOptions = {
  navigation: 'story',
  motion: QUERY.get('motion') !== 'off',
  relationVisibility: 'adjacent',
  theme: START_LIGHT ? { scheme: 'light' } : undefined,
  hero: QUERY.get('hero') ?? undefined,
  follow: QUERY.get('follow') === '1',
  hidden: (QUERY.get('hidden') ?? '').split(',').filter(Boolean),
  layoutMode: LAYOUT,
  nodeStyles: SET === shop ? { board: { shape: 'page' } } : SAGA.NODE_STYLES,
  locale: ZH ? 'zh-CN' : 'en',
  messages: SET === shop ? undefined : SAGA.messages(LANG),
  // 大图的布局放到 worker 里（要自己打开）：300 个节点起。?worker=0 在主线程算（对比卡顿用），?worker=1 再小的图也放到 worker 里
  layoutWorker: QUERY.get('worker') === '0' ? false : QUERY.get('worker') === '1' ? 0 : true,
}
// 路径回放、看变化、映射审计是插件：不装就只是一张 3D 图
const PLUGINS = [pathPlugin(), diffPlugin(), auditPlugin(), impactBadgesPlugin(), ripplePlugin()] as const

export function App() {
  const [textOnly, setTextOnly] = useState(false)
  const [kit, setKit] = useState<Engine | null>(null)
  const engine = kit?.strata ?? null
  const [mode, setModeState] = useState<Mode>('panorama')
  const [diff, setDiff] = useState<StrataDiff | null>(null)
  // 布局在后台算的时候标一下；大图算好了标出用了多久
  const layout = useStrataState(engine, 'layout')
  const layoutFailed = !!layout?.error && layout.error !== 'cancelled'
  const [light, setLight] = useState(START_LIGHT)
  // 现在的摆法：切换走引擎的 setLayoutMode（位置 morph 过渡，不刷新页面）
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(LAYOUT)
  const [layoutScope, setLayoutScope] = useState<LayoutView>(LAYOUT === 'force' ? 'layers' : 'global')
  const [treeOrientation, setTreeOrientation] = useState<TreeOrientation>('radial')
  const [hierarchyOrientation, setHierarchyOrientation] = useState<HierarchyOrientation>('left-right')
  const [relationMode, setRelationMode] = useState<RelationVisibility>('adjacent')
  const flat = layoutMode !== 'force' && layoutScope === 'global'
  const sceneTheme = useStrataState(engine, 'theme')
  const storyStyle = themeVars(sceneTheme) as CSSProperties
  const [controlsOpen, setControlsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)
  const brandRef = useRef<HTMLElement>(null)
  const modesRef = useRef<HTMLElement>(null)
  const langsRef = useRef<HTMLElement>(null)
  const layersRef = useRef<HTMLElement>(null)
  const camsRef = useRef<HTMLDivElement>(null)
  const chapters = useRef<Partial<Record<Mode, HTMLElement | null>>>({})
  const cards = useRef<Partial<Record<Mode, HTMLDivElement | null>>>({})
  const scrollTarget = useRef<Mode | null>(null)
  const modeTransition = useRef(0)
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
  }, [light])
  const toggleTheme = () => {
    engine?.setTheme(light ? {} : { scheme: 'light' })
    setLight(!light)
  }
  const data = useMemo(() => (STRESS ? stress(STRESS, LANG) : layered(LAYERS, LANG)), [])
  const demoPaths = useMemo(() => STRESS ? stressPaths(data, LANG) : [...layeredPaths(LAYERS, LANG), ...paths(LANG)], [data])
  const versions = useMemo(() => STRESS ? null : [data, diffAfter(data, LANG)] as const, [data])
  const impact = useMemo(() => SET === dependency && versions ? analyzePayments(versions) : null, [versions])
  const [preview, setPreview] = useState<Preview | null>(null)
  const savedView = useRef<StrataView | null>(null)
  const chooseImpact = useCallback(async (next: Preview | null, reveal = true) => {
    if (!kit || !impact || !versions) return
    const request = ++modeTransition.current
    const { strata, path } = kit
    if (!savedView.current) savedView.current = strata.view
    path.clear()
    kit.marks.clear()
    setPreview(next)
    const graph = versions[next?.version ?? 0]
    // 换版时必须等目标数据上屏再播放，尤其是仅存在于新版的发票服务。
    if (strata.data !== graph || strata.layoutInfo?.pending) strata.setData(graph)
    if (!next) {
      strata.setView(savedView.current)
      savedView.current = null
      return
    }
    if (strata.layoutInfo?.pending) await strata.ready()
    if (request !== modeTransition.current || strata.data !== graph || strata.layoutInfo?.error) return
    const ids = impactPath(impact.results[next.version], next.id).reverse()
    if (reveal) revealPaymentPath(strata, graph, ids)
    const view = impact.views[next.version]
    kit.marks.show(next.changesOnly ? view.changes : view.all)
    path.play(ids)
  }, [kit, impact, versions])

  const onReady = useCallback((e: Strata, [p, d, a, marks, ripple]: [PathApi, DiffApi, AuditApi, ImpactBadgesApi, RippleApi]) => {
    setKit({ strata: e, path: p, diff: d, audit: a, marks, ripple })
    // 看变化时展开、收起会重新比一遍：差异换成新的
    const offEnter = d.on('enter', setDiff)
    const offExit = d.on('exit', () => setDiff(null))
    // 仅开发模式向调试控制台和浏览器测试提供引擎实例。
    const debug = { strata: e, strataPath: p, strataDiff: d, strataAudit: a, strataRipple: ripple }
    if (import.meta.env.DEV) Object.assign(window, debug)
    return () => {
      offEnter()
      offExit()
      if (import.meta.env.DEV) for (const name of Object.keys(debug)) Reflect.deleteProperty(window, name)
      setKit(null)
      setDiff(null)
    }
  }, [])

  const setMode = useCallback(async (m: Mode) => {
    if (!kit || m === mode || (m === 'diff' && !versions)) return
    if (preview) void chooseImpact(null)
    const transition = ++modeTransition.current
    setModeState(m)
    setControlsOpen(false)
    setSearchOpen(false)
    // onReady 只代表实例已创建。初次布局期间允许导航，完成后仅执行用户最后一次选择。
    if (kit.strata.layoutInfo?.pending) await kit.strata.ready()
    if (transition !== modeTransition.current || kit.strata.layoutInfo?.error || !kit.strata.data) return
    if (mode === 'audit') kit.audit.exit()
    if (m === 'audit') {
      kit.path.clear()
      kit.diff.exit()
      kit.audit.show(SET === shop ? undefined : SAGA.AUDIT)
      return
    }
    if (m === 'diff' && versions) {
      kit.path.clear()
      const d = await kit.diff.show(versions[0], versions[1], { replaces: DIFF_REPLACES })
      // 等的时候切走了：插件已经作废这次请求，序号再挡一次过期结果
      if (!d || transition !== modeTransition.current) return
      kit.diff.update({ layer: 'union', selectedHunk: null, t: 0 })
      kit.strata.shot('overview')
      return
    }
    // 离开变化：在看就交还给全景；还在等 kgdiff 的那次也作废
    kit.diff.exit()
    if (m === 'panorama') kit.path.clear()
  }, [kit, mode, versions, preview, chooseImpact])
  useEffect(() => () => { modeTransition.current++ }, [kit])

  // 视口中央经过哪一章，就进入对应的现有模式。点击导航时锁住目标，避免平滑滚动沿途逐个触发。
  useEffect(() => {
    if (!kit) return
    let raf = 0
    const sync = () => {
      raf = 0
      const focus = window.innerHeight * 0.5
      let next: Mode | null = null
      let nearest = Infinity
      for (const [m] of ACTIVE_MODES) {
        const el = chapters.current[m]
        if (!el) continue
        const r = el.getBoundingClientRect()
        const d = r.top > focus ? r.top - focus : r.bottom < focus ? focus - r.bottom : 0
        if (d < nearest) {
          nearest = d
          next = m
        }
      }
      if (!next) return
      if (scrollTarget.current) {
        const target = chapters.current[scrollTarget.current]?.getBoundingClientRect()
        if (target && Math.abs(target.top) > 2) return
        scrollTarget.current = null
      }
      if (next !== mode) void setMode(next)
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(sync)
    }
    const cancelTarget = () => { scrollTarget.current = null }
    sync()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    window.addEventListener('wheel', cancelTarget, { capture: true, passive: true })
    window.addEventListener('touchstart', cancelTarget, { capture: true, passive: true })
    window.addEventListener('keydown', cancelTarget, { capture: true })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('wheel', cancelTarget, { capture: true })
      window.removeEventListener('touchstart', cancelTarget, { capture: true })
      window.removeEventListener('keydown', cancelTarget, { capture: true })
    }
  }, [kit, mode, setMode])

  const selectMode = (m: Mode) => {
    const chapter = chapters.current[m]
    scrollTarget.current = chapter && Math.abs(chapter.getBoundingClientRect().top) > 2 ? m : null
    void setMode(m)
    const reduced = engine?.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    chapter?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }
  const impactButton = impact && (
    <button type="button" className="impact-open" disabled={!kit || layout?.pending || layoutFailed} onClick={() => {
      if (mode !== 'path') selectMode('path')
      void chooseImpact({ version: 1, id: 'invoice' }, false)
    }}>
      {ZH ? '查看支付表影响' : 'Explore payments table impact'} <span aria-hidden="true">→</span>
    </button>
  )

  // 用实际 HUD 和当前章节卡片的位置计算四边安全区；画布尺寸、内容高度和抽屉变化都会重算。
  useEffect(() => {
    if (!engine) return
    const host = stageRef.current?.querySelector<HTMLElement>('.kgs-canvas-host')
    if (!host) return
    let raf = 0
    const update = () => {
      raf = 0
      const stage = host.getBoundingClientRect()
      const rect = (el: Element | null | undefined) => el?.getBoundingClientRect() ?? null
      const brand = rect(brandRef.current)
      const modes = rect(modesRef.current)
      const langs = rect(langsRef.current)
      const layers = rect(layersRef.current)
      const cams = rect(camsRef.current)
      const motion = rect(stageRef.current?.querySelector('.motion-controls'))
      const currentCard = cards.current[mode]
      const card = rect(currentCard)
      const wideControls = window.innerWidth > 1100
      const mobile = window.matchMedia('(max-width: 760px) and (orientation: portrait)').matches
      let top = Math.max(0, ...[brand, modes, langs].filter(Boolean).map((r) => r!.bottom - stage.top + 16))
      let left = 0
      let right = 0
      let bottom = 0
      if (wideControls) {
        left = Math.max(0, ...[layers, cams].filter(Boolean).map((r) => r!.right - stage.left + 16))
      } else if (mobile) {
        top = Math.max(top, ...[layers, cams].filter(Boolean).map((r) => r!.bottom - stage.top + 12))
      } else {
        bottom = Math.max(0, ...[layers, cams].filter(Boolean).map((r) => stage.bottom - r!.top + 12))
      }
      if (motion && !mobile) bottom = Math.max(bottom, stage.bottom - motion.top + 8)
      if (card) {
        // 滚动到下一节的途中卡片还在屏外，按吸顶后的位置留出手机底部空间。
        if (mobile && currentCard) bottom = Math.max(bottom, stage.height - parseFloat(getComputedStyle(currentCard).top) + 16)
        else right = Math.max(0, stage.right - card.left + 16)
      }
      const previous = engine.inset
      engine.setInset({ top, right, bottom, left })
      if (mobile && mode === 'path' && kit?.path.ids && (previous.top !== top || previous.bottom !== bottom)) {
        kit.path.shot({ duration: 0 })
      }
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(host)
    for (const el of [brandRef.current, modesRef.current, langsRef.current, layersRef.current, camsRef.current, cards.current[mode]]) if (el) observer.observe(el)
    schedule()
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      window.removeEventListener('resize', schedule)
    }
  }, [engine, mode, controlsOpen, diff])

  // 图例：数据里不止一个分组时（网上商城的表还按「系统」分），可以换着色的分组。只换颜色，位置不动（setColorBy）
  const [coloring, setColoring] = useState(data.groupings?.[0]?.id ?? '')
  const layerInfo = useStrataState(engine, 'layers')
  const collapsedGroups = useStrataState(engine, 'collapsedGroups')
  const collapsed = (id: string) => collapsedGroups.includes(`${coloring}/${id}`) || collapsedGroups.includes(id)
  const toggleGroup = (id: string) => engine?.toggleGroup(id)
  const colorBy = (g: string) => {
    if (!engine) return
    setColoring(g)
    // 节点在这个分组里有组的层按它着色，别的层照旧
    const layers = new Set(data.nodes.filter((n) => n.groups?.[g] !== undefined).map((n) => n.layer))
    engine.setColorBy(Object.fromEntries([...layers].map((l) => [l, g])))
  }
  const legend = data.groupings?.find((g) => g.id === coloring)

  // 每层右边的数是层列表自己数的顶层节点数（LayerInfo.count，表里收着的字段不算）；看变化时，隐藏的层里有几处变化标在徽标上
  const badges = useMemo(() => (mode === 'diff' && diff ? changesByLayer(diff) : undefined), [mode, diff])

  const changeLayout = (algorithm: LayoutMode, scope: LayoutView = layoutScope, orientation?: TreeOrientation) => {
    if (!engine || layout?.pending) return
    const direction = orientation ?? (algorithm === 'hierarchy' ? hierarchyOrientation : treeOrientation)
    if (algorithm === 'force' && scope !== 'side-by-side' && scope !== 'groups') {
      engine.setLayoutMode('force')
      setLayoutScope('layers')
    } else {
      engine.setLayoutSpec({ scope: scope === 'global' ? 'global' : scope === 'groups' ? 'groups' : 'layers', algorithm, arrangement: scope === 'global' || scope === 'groups' ? 'flat' : scope === 'side-by-side' ? 'side-by-side' : 'stack', alignment: 'none', ...(algorithm === 'tree' ? { tree: { orientation: direction } } : algorithm === 'hierarchy' ? { hierarchy: { orientation: direction as HierarchyOrientation } } : {}) })
      setLayoutScope(scope)
      if (algorithm === 'tree') setTreeOrientation(direction)
      if (algorithm === 'hierarchy') setHierarchyOrientation(direction as HierarchyOrientation)
    }
    setLayoutMode(algorithm)
  }

  const changeRelation = (mode: RelationVisibility) => {
    engine?.setRelationVisibility(mode)
    setRelationMode(mode)
  }

  const onModeKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const current = ACTIVE_MODES.findIndex(([m]) => m === mode)
    let next = current
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (current + 1) % ACTIVE_MODES.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (current - 1 + ACTIVE_MODES.length) % ACTIVE_MODES.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = ACTIVE_MODES.length - 1
    else return
    e.preventDefault()
    const m = ACTIVE_MODES[next][0]
    selectMode(m)
    document.getElementById(`mode-tab-${m}`)?.focus()
  }

  if (textOnly) return <TextGraph data={data} graphs={impact ? versions : null} zh={ZH} />

  return (
    <div className={`story ${kit ? 'is-ready' : ''}`} style={storyStyle}>
      <div className="stage-shell" ref={stageRef}>
        <StrataCanvas className="stage" data={data} options={OPTIONS} plugins={PLUGINS} onReady={onReady}
          onError={(error) => {
            if (error instanceof StrataError && error.code === 'webgl-unavailable') setTextOnly(true)
          }}>
          <header className="brand" ref={brandRef}>
            <span className="mark">dtjoy-graph</span>
            <span className="sub">
              {STRESS ? (ZH ? `合成数据 · ${STRESS} 个本体` : `Synthetic data · ${STRESS} concepts`) : `${data.layers.map((l) => l.name).join(' × ')} · ${ZH ? '演示数据' : 'demo data'}`}
            </span>
            {layout && (layout.pending || STRESS > 0) && (
              <span className="sub" data-layout={layout.pending ? 'pending' : 'done'}>
                {layout.error === 'cancelled' ? (ZH ? '已取消更新' : 'Update cancelled')
                  : layout.pending && !layout.worker ? (ZH ? '正在分阶段提交…' : 'Applying update in stages…')
                  : layout.pending ? ZH
                    ? `正在后台布局 ${layout.nodes} 个节点…`
                    : `Laying out ${layout.nodes} nodes in the background…`
                  : ZH
                    ? `布局 ${(layout.ms / 1000).toFixed(1)} 秒（${layout.worker ? '后台' : '主线程'}）`
                    : `Layout ${(layout.ms / 1000).toFixed(1)} s (${layout.worker ? 'worker' : 'main thread'})`}
              </span>
            )}
          </header>

          <nav className="langs" ref={langsRef} aria-label={ZH ? '语言' : 'Language'}>
            <a href={langHref('zh')} aria-current={ZH ? 'true' : undefined}>中文</a>
            <a href={langHref('en')} aria-current={ZH ? undefined : 'true'}>EN</a>
            <button className="theme-toggle" onClick={toggleTheme} aria-pressed={light}>
              {light ? (ZH ? '夜景' : 'Dark') : ZH ? '亮色' : 'Light'}
            </button>
          </nav>

          <nav className="modes" ref={modesRef} role="tablist" aria-label={ZH ? '演示模式' : 'Demo modes'} onKeyDown={onModeKeyDown}>
            {MODES.map(([m, zh, en]) => (
              <button
                id={`mode-tab-${m}`}
                key={m}
                role="tab"
                aria-selected={mode === m}
                aria-controls={m === 'diff' && !versions ? undefined : `chapter-${m}`}
                disabled={m === 'diff' && !versions}
                title={m === 'diff' && !versions ? NO_DIFF : undefined}
                tabIndex={mode === m ? 0 : -1}
                onClick={() => selectMode(m)}
              >
                {ZH ? zh : en}
              </button>
            ))}
          </nav>

          <aside className="layers kgs-panel" ref={layersRef} data-open={controlsOpen}>
            <button
              type="button"
              className="layers-toggle"
              aria-expanded={controlsOpen}
              aria-controls="layer-controls"
              aria-label={ZH ? '布局与图层' : 'Layout and layers'}
              onClick={() => { setSearchOpen(false); setControlsOpen((open) => !open) }}
            >
              <span className="layers-icon" aria-hidden="true" />
              <span>{ZH ? '布局' : 'Layout'}</span>
            </button>
            <div className="layers-body" id="layer-controls">
              {/* 整张图的摆法：节点和连线一起 morph 过去 */}
              <div className="kgs-seg" role="group" aria-label={ZH ? '布局' : 'Layout'}>
                {LAYOUTS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={m.id === layoutMode}
                    disabled={layout?.pending}
                    onClick={() => changeLayout(m.id)}
                  >
                    {ZH ? m.zh : m.en}
                  </button>
                ))}
              </div>
              <div className="kgs-seg layout-scope" role="group" aria-label={ZH ? '布局范围' : 'Layout scope'}>
                {layoutMode !== 'force' && (
                  <button type="button" aria-pressed={layoutScope === 'global'} disabled={layout?.pending} onClick={() => changeLayout(layoutMode, 'global')}>
                    {ZH ? '全图' : 'Global'}
                  </button>
                )}
                <button type="button" aria-pressed={layoutScope === 'layers'} disabled={layout?.pending} onClick={() => changeLayout(layoutMode, 'layers')}>
                  {ZH ? '分层' : 'Layered'}
                </button>
                <button type="button" aria-pressed={layoutScope === 'side-by-side'} disabled={layout?.pending} onClick={() => changeLayout(layoutMode, 'side-by-side')}>
                  {ZH ? '并排' : 'Side by side'}
                </button>
                <button type="button" aria-pressed={layoutScope === 'groups'} disabled={layout?.pending} onClick={() => changeLayout(layoutMode, 'groups')}>
                  {ZH ? '分组' : 'Groups'}
                </button>
              </div>
              {layoutMode === 'tree' && (
                <div className="kgs-seg tree-orientation" role="group" aria-label={ZH ? '树方向' : 'Tree orientation'}>
                  {TREE_ORIENTATIONS.map((o) => (
                    <button key={o.id} type="button" aria-pressed={treeOrientation === o.id} disabled={layout?.pending} onClick={() => changeLayout('tree', layoutScope, o.id)}>
                      {ZH ? o.zh : o.en}
                    </button>
                  ))}
                </div>
              )}
              {layoutMode === 'hierarchy' && (
                <div className="kgs-seg tree-orientation" role="group" aria-label={ZH ? '层次方向' : 'Hierarchy orientation'}>
                  {HIERARCHY_ORIENTATIONS.map((o) => (
                    <button key={o.id} type="button" aria-pressed={hierarchyOrientation === o.id} disabled={layout?.pending} onClick={() => changeLayout('hierarchy', layoutScope, o.id)}>
                      {o.en}
                    </button>
                  ))}
                </div>
              )}
              <div className="kgs-seg relation-mode" role="group" aria-label={ZH ? '关系显示' : 'Relation visibility'}>
                {(['all', 'adjacent', 'selected'] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={relationMode === m} onClick={() => changeRelation(m)}>
                    {m === 'all' ? (ZH ? '全部' : 'All') : m === 'adjacent' ? (ZH ? '相邻' : 'Adjacent') : ZH ? '选中' : 'Selected'}
                  </button>
                ))}
              </div>
              <LayerList badges={badges} />
              {/* 主次、跟随、层距是分层盘面的概念：平面布局不画这些控件 */}
              {!flat && <FollowToggle />}
              {/* 正好两张图时，「主次」滑杆演示连续过渡 */}
              {!flat && <HeroMixSlider />}
              {!flat && <SpreadSlider />}
            </div>
          </aside>

          <div className="cams" ref={camsRef}><ViewButtons /></div>
          {kit && <MotionControls strata={kit.strata} ripple={kit.ripple} zh={ZH}
            overview={mode === 'panorama'} pending={!!layout?.pending}
            root={SET === dependency ? 'payments' : undefined} autoplay={QUERY.get('motion') === 'demo'} />}
          <NodeTip />
        </StrataCanvas>
      </div>

      <main className="chapters">
        {ACTIVE_MODES.map(([m, zh, en], index) => (
          <section
            className="chapter"
            id={`chapter-${m}`}
            key={m}
            role="tabpanel"
            aria-labelledby={`mode-tab-${m}`}
            aria-hidden={mode !== m}
            data-active={mode === m}
            data-impact={m === 'path' && !!preview}
            data-bench={m === 'panorama' && STRESS > 0}
            data-search={m === 'panorama' && searchOpen}
            ref={(el) => { chapters.current[m] = el }}
          >
            <div
              className="chapter-card kgs-panel"
              data-active={mode === m}
              inert={mode !== m}
              ref={(el) => { cards.current[m] = el }}
            >
              <div className="chapter-heading">
                <span>{ZH ? zh : en}</span>
                <i aria-hidden="true" />
                <small>0{index + 1}</small>
              </div>

              {m === 'panorama' && (
                <GraphSearch strata={engine} zh={ZH} active={mode === m} open={searchOpen}
                  onOpen={(open) => { setSearchOpen(open); setControlsOpen(false) }} />
              )}
              {m === 'panorama' && STRESS >= 3 && engine && (
                <StressPanel strata={engine} base={data} zh={ZH} light={light} hidden={searchOpen} />
              )}
              {m === 'panorama' && !searchOpen && STRESS > 0 && <p className="stress-hint">{NO_DIFF}</p>}
              {m === 'panorama' && !searchOpen && !STRESS && (
                <aside className="side legend">
                  {impactButton}
                  {(data.groupings?.length ?? 0) > 1 && (
                    <div className="kgs-seg" role="group" aria-label={ZH ? '着色' : 'Colour by'}>
                      {data.groupings!.map((g) => (
                        <button key={g.id} type="button" aria-pressed={g.id === coloring} onClick={() => colorBy(g.id)}>
                          {pickText(g.name, ZH ? 'zh-CN' : 'en') ?? g.id}
                        </button>
                      ))}
                    </div>
                  )}
                  <ul>
                    {(legend?.groups ?? GROUPS).map((g) => (
                      <li key={g.id}>
                        <button type="button" disabled={!engine}
                          aria-pressed={collapsed(g.id)}
                          className={collapsed(g.id) ? 'is-collapsed' : ''}
                          onClick={() => toggleGroup(`${coloring}/${g.id}`)}
                          onMouseEnter={() => engine?.highlightGroup(`${coloring}/${g.id}`)}
                          onMouseLeave={() => engine?.highlightGroup(null)}
                        >
                          {/* 亮色下图里的组色是压深过的（inkOf）：图例跟着 */}
                          <i style={light ? { background: g.color && inkOf(g.color) } : { background: g.color, boxShadow: `0 0 10px ${g.color}` }} />
                          {pickText(g.name, ZH ? 'zh-CN' : 'en') ?? g.id}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <a className="stress-link" href={`?view=explore&lang=${LANG}${light ? '&theme=light' : ''}`}>
                    {ZH ? '导入数据与局部探索' : 'Import data and explore'} <span aria-hidden="true">↗</span>
                  </a>
                  <a className="stress-link" href={`?view=explore&analysis=path&lang=${LANG}${light ? '&theme=light' : ''}`}>
                    {ZH ? '最短路径、影响与环路分析' : 'Paths, impact and cycles'} <span aria-hidden="true">↗</span>
                  </a>
                  <a className="stress-link" href={`?view=explore&analysis=edit&studio=1&lang=${LANG}${light ? '&theme=light' : ''}`}>
                    {ZH ? '编辑节点与关系' : 'Edit nodes and edges'} <span aria-hidden="true">↗</span>
                  </a>
                  {impact && (
                    <a className="stress-link" href={`?lang=${LANG}&stress=8333&worker=1&layout=force${light ? '&theme=light' : ''}`}>
                      {ZH ? '体验 10,000 节点布局' : 'Try a 10,000-node graph'} <span aria-hidden="true">↗</span>
                    </a>
                  )}
                </aside>
              )}

              {mode === m && layoutFailed && <p role="alert">{ZH ? '布局失败，请检查数据。' : 'Layout failed. Check the data.'}</p>}
              {m === 'path' && preview && impact && versions && (
                <PaymentImpact graphs={versions} analysis={impact} selection={preview} zh={ZH} onChoose={chooseImpact}
                  collapsed={collapsedGroups} hidden={layerInfo.filter(layer => !layer.visible).map(layer => layer.id)}
                  onToggle={id => {
                    toggleGroup(id)
                    kit?.path.shot()
                  }} />
              )}
              {m === 'path' && !preview && !layout?.pending && !layoutFailed && (
                <aside className="side">
                  {impactButton}
                  {demoPaths.length ? <PathList strata={engine} path={kit?.path} paths={demoPaths} /> : <p>{ZH ? '当前数据没有可回放的关系。' : 'This graph has no relations to replay.'}</p>}
                </aside>
              )}
              {m === 'diff' && <aside className="side"><DiffPanel strata={engine} diff={kit?.diff} /></aside>}
              {m === 'audit' && <aside className="side"><AuditPanel strata={engine} audit={kit?.audit} /></aside>}
            </div>
          </section>
        ))}
      </main>
    </div>
  )
}
