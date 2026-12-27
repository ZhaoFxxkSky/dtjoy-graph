import { useCallback, useEffect, useRef, useState } from 'react'
import { layoutStrata, pickText, ripplePlugin, type HoverInfo, type LayoutProvider, type RippleApi, StrataError, type Strata, type StrataData, type StrataPlugin, type StrataOptions } from 'dtjoy-graph'
import { pathPlugin, type PathApi } from 'dtjoy-graph/path'
import { NodeTip, StrataCanvas, useStrata, useStrataEvent } from 'dtjoy-graph/react'
import './neighborhood-canvas.css'

interface Props {
  data: StrataData
  root: string
  locale: 'zh-CN' | 'en'
  light: boolean
  onPick: (id: string) => void
  onExpand?: (id: string) => void
  route?: string[]
  layout?: 'force' | 'hierarchy' | 'concentric'
}

const darkTheme = {
  scheme: 'dark', background: '#0a1522', ungrouped: '#5ce0ca', accent: '#ffce72',
  tone: { primary: '#395877', aligned: '#32536e' }, line: '#79bcca',
  palette: ['#59d8c2', '#68bbfa', '#9fcbff', '#7be3ac', '#a6b1fa'],
} satisfies StrataOptions['theme']

const lightTheme = {
  scheme: 'light', background: '#f6f9fc', ungrouped: '#06796e', accent: '#a34b00',
  tone: { primary: '#a5bdca', aligned: '#acc4cd' }, line: '#467083',
  palette: ['#08786d', '#2367ac', '#305295', '#107551', '#604da6'],
} satisfies StrataOptions['theme']

// 小型层次图的默认间距只容得下点。拉开坐标给名称留白，保留层级、排序和原始节点半径。
const spacedHierarchy: LayoutProvider = (graph, defaults) => {
  const result = layoutStrata(graph, { ...defaults, mode: 'hierarchy' })
  const extent = Math.max(1, ...Array.from(result.nodes.values(), p => Math.hypot(p.x, p.z)))
  const factor = Math.min(7, 16 / extent)
  if (factor <= 1) return result
  for (const node of result.nodes.values()) {
    node.x *= factor
    node.z *= factor
    result.radii[node.layer] = Math.max(result.radii[node.layer], Math.hypot(node.x, node.z) + 3)
  }
  for (const { bounds } of result.frames ?? []) {
    bounds.minX *= factor
    bounds.maxX *= factor
    bounds.minZ *= factor
    bounds.maxZ *= factor
  }
  for (const group of result.groups) {
    group.centroid[0] *= factor
    group.centroid[1] *= factor
    group.spread *= factor
  }
  return result
}

// 持续标记中心，保留远端节点的名字与亮度。普通选中态只在点击时短暂出现。
type FrameGraph = (root: string, width: number, layout: Props['layout'], route?: string[]) => void
const neighborhood: StrataPlugin<FrameGraph> = {
  name: 'neighborhood',
  install(ctx) {
    let root = ''
    let loop: string | undefined
    let self = false
    let compact = false
    let scale = 1
    const tints = new Map<number, number>()
    const ring = { color: '', alpha: 1 }
    ctx.overlay({
      paint(looks) {
        const center = looks.nodes[ctx.indexOf(root)]
        if (!center) return
        const sparse = looks.nodes.length < 12
        const segments = looks.extra.path
        const tracing = segments.length > 0
        for (const [i, node] of looks.nodes.entries()) {
          const tint = tints.get(i)
          if (tint !== undefined && !node.step) node.color = ctx.theme.palette[tint]
          node.scale = ctx.model?.specs[i]?.parent ? 0.85 : scale * (node.step ? 1.12 : 1)
          if (tracing) node.alpha = Math.max(node.alpha, 0.68)
          if (node.label) {
            node.label.alpha = Math.max(node.label.alpha, tracing ? 0.83 : 0.75)
            if (tracing && node.step === segments.length + 1) node.label.priority = 4.8
            node.label.size = compact ? 12 : Math.max(node.label.size, sparse ? 14 : 12)
          }
        }
        for (const edge of looks.edges) {
          edge.alpha = Math.max(edge.alpha, tracing ? 0.12 : looks.edges.length < 50 ? 0.44 : 0.2)
          edge.width = Math.max(edge.width, 1)
        }
        for (const segment of segments) segment.width = 2.4
        if (loop) {
          const start = looks.nodes[ctx.indexOf(loop)]
          if (start?.label && start.step > 1) start.label.text = '① · ' + start.label.text
          // 两节点的闭环若共用同一条弧线，回程会盖住去程。
          if (segments.length === 2) {
            const [outward, back] = segments
            outward.arc *= 2.2
            back.arc = -outward.arc
            outward.colorA = outward.colorB = ctx.theme.accent
            back.colorA = back.colorB = ctx.theme.ungrouped
          }
        }
        center.scale *= 1.43
        center.intensity = center.alpha = 1
        center.color = ring.color = ctx.theme.accent
        center.ring = ring
        center.badge = self ? (ctx.locale === 'zh-CN' ? '自环' : 'Self-loop') : (ctx.locale === 'zh-CN' ? '中心' : 'Root')
        if (center.label) {
          center.label.priority = 5
          center.label.size = compact ? 14 : 16
          center.label.weight = 600
          center.label.color = ctx.theme.highlight
          center.label.alpha = 1
        }
      },
    })
    return (id, width, layout, route) => {
      root = id
      loop = route && route.length > 1 && route[0] === route.at(-1) ? route[0] : undefined
      self = loop === root && route?.length === 2
      compact = width < 500
      if (!ctx.data) return
      const { layers, nodes } = ctx.data
      // 展开的字段间距小，避免放大图标后遮住相邻字段。显式分组的颜色保留。
      scale = layout === 'hierarchy' ? (nodes.length < 3 ? 0.85 : 1.14) : nodes.length < 12 ? 1.95 : 1.37
      tints.clear()
      for (const node of nodes) {
        if (node.groups || node.parent) continue
        if (node.type === 'app') tints.set(ctx.indexOf(node.id), 1)
        if (node.type === 'table') tints.set(ctx.indexOf(node.id), 2)
      }
      ctx.fit(nodes.map(node => node.id), {
        elevation: layout === 'hierarchy' ? 1.39 : layout === 'concentric' ? 1.17 : layers.length === 1 ? 0.97 : layers.length === 2 ? 0.32 : 0.47,
        margin: nodes.length === 1 ? 2.5 : compact && layout === 'hierarchy' ? 1.55 : compact ? 1.23 : 1.1,
        duration: 0,
      })
    }
  },
}

function ExploreTip({ zh }: { zh: boolean }) {
  const [hover, setHover] = useState<HoverInfo | null>(null)
  useStrataEvent(useStrata(), 'hover', setHover)
  if (!hover) return null
  return (
    <div className="kgs-tip ngc-tip" role="tooltip">
      <b>{hover.label}</b>
      <span>{[hover.layerName, hover.groupName].filter(Boolean).join(' · ')}</span>
      <span>{zh ? '双击向外探索一层' : 'Double-click to explore one more hop'}</span>
    </div>
  )
}

// WebGL 默认不保留上一帧。在渲染完成的 tick 内启动编码，超时或切图就放弃这次导出。
function captureFrame(strata: Strata, canvas: HTMLCanvasElement, done: (image: Blob | null) => void) {
  let active = true
  const off = strata.on('tick', () => {
    off()
    try { canvas.toBlob(finish, 'image/png') } catch { finish(null) }
  })
  const timeout = window.setTimeout(() => finish(null), 8000)
  function cancel() {
    active = false
    off()
    window.clearTimeout(timeout)
  }
  function finish(image: Blob | null) {
    if (!active) return
    cancel()
    done(image)
  }
  return cancel
}

export function NeighborhoodCanvas({ data, root, locale, light, onPick, onExpand, route, layout = 'force' }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<{ strata: Strata, frame: FrameGraph, ripple: RippleApi, path: PathApi } | null>(null)
  const tap = useRef<{ id: string, timer: number, x: number, y: number } | null>(null)
  const capture = useRef<(() => void) | null>(null)
  const [image, setImage] = useState<'idle' | 'saving' | 'error'>('idle')
  const [motion, setMotion] = useState(false)
  const [playing, setPlaying] = useState(false)
  const theme = light ? lightTheme : darkTheme
  const zh = locale === 'zh-CN'
  const trace = playing ? (zh ? '停止扩散' : 'Stop wave') : (zh ? '关系扩散' : 'Trace links')
  const replay = zh ? '重播路径' : 'Replay path'
  const png = zh ? '下载图片' : 'Download PNG'
  const reset = zh ? '复位镜头' : 'Reset camera'
  const cancelTap = useCallback(() => {
    if (tap.current) window.clearTimeout(tap.current.timer)
    tap.current = null
  }, [])
  const download = () => {
    const canvas = host.current?.querySelector('canvas')
    if (!engine.current || !canvas || capture.current) return
    setImage('saving')
    capture.current = captureFrame(engine.current.strata, canvas, blob => {
      capture.current = null
      if (!blob) return setImage('error')
      const link = document.createElement('a')
      link.download = 'dtjoy-graph.png'
      link.href = URL.createObjectURL(blob)
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      setImage('idle')
    })
  }
  const frameAll = useCallback(() => {
    if (host.current) engine.current?.frame(root, host.current.clientWidth, layout, route)
  }, [root, layout, route])
  const playRoute = useCallback(() => {
    if (!engine.current || !route?.length) return
    engine.current.ripple.stop()
    engine.current.path.play(route)
    // path.play 默认聚焦路径。分析图要始终保留周围的关系和未选中的节点。
    frameAll()
  }, [route, frameAll])
  const resetCamera = useCallback(() => {
    if (!engine.current || !host.current) return
    const { strata } = engine.current
    // 斜看能错开上下层对齐的节点。只借用这个方位，距离和目标点按实际节点计算。
    strata.setView({ camera: { position: [layout === 'hierarchy' ? 0 : 12, 16, 39], target: [0, 0, 0] } })
    frameAll()
  }, [layout, frameAll])

  useEffect(() => {
    const strata = engine.current?.strata
    if (!strata) return
    if (strata.locale !== locale) strata.setLocale(locale)
    if (strata.theme.scheme !== theme.scheme) strata.setTheme(theme)
  }, [locale, theme])

  const expandable = !!onExpand
  useEffect(() => {
    setImage('idle')
    return () => {
      cancelTap()
      capture.current?.()
      capture.current = null
    }
  }, [data, root, route, locale, light, expandable, cancelTap])

  useEffect(() => {
    if (!engine.current || !host.current) return
    const { strata } = engine.current
    strata.setExpanded(data.nodes.flatMap(node => node.parent ? [node.parent] : []))
    strata.setHeroMix(Object.fromEntries(data.layers.map(layer => [layer.id, 1])))
    resetCamera()
    // 自定义取景后由组件跟随容器大小，在引擎更新画幅比例后重新取景。
    let pending = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(pending)
      pending = requestAnimationFrame(frameAll)
    })
    observer.observe(host.current)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(pending)
    }
  }, [data, frameAll, resetCamera])

  useEffect(() => {
    if (!engine.current) return
    const { path, ripple } = engine.current
    ripple.stop()
    if (route?.length) playRoute()
    else if (path.ids) {
      path.clear()
      resetCamera()
    }
  }, [data, root, route, playRoute, resetCamera])

  return (
    <div className="ngc-host" ref={host} data-light={light}
      onPointerDownCapture={event => {
        if (!tap.current) return
        if (!(event.target instanceof HTMLCanvasElement)) return cancelTap()
        // 第二次按下时暂停单击计时，等引擎判断这次操作是点按还是拖动。
        window.clearTimeout(tap.current.timer)
        tap.current.timer = 0
      }}
      onPointerUp={() => { if (tap.current?.timer === 0) cancelTap() }}
      onPointerCancel={cancelTap}
      onDoubleClickCapture={event => {
        // 探索模式下已由两次有效点按处理，避免引擎再折叠节点。
        if (onExpand && event.target instanceof HTMLCanvasElement) event.stopPropagation()
      }}>
      <StrataCanvas
        data={data}
        plugins={[pathPlugin(), neighborhood, ripplePlugin()] as const}
        options={{
          locale, theme, layoutMode: layout, layout: layout === 'hierarchy' ? spacedHierarchy : undefined,
          labels: { mode: 'always' }, childLimit: Infinity, navigation: 'story',
          nodeStyles: { app: { shape: 'octa' }, service: { shape: 'bead' } },
        }}
        onReady={(strata, [path, frame, ripple]) => {
          engine.current = { strata, path, frame, ripple }
          setMotion(!strata.reducedMotion)
          const offMotion = strata.on('motion', setMotion)
          let last = false
          const offTick = strata.on('tick', () => {
            if (last !== ripple.playing) setPlaying(last = ripple.playing)
          })
          return () => { offMotion(); offTick(); engine.current = null }
        }}
        onSelect={({ node, source, pointer }) => {
          if (source !== 'pointer') return
          const previous = tap.current
          cancelTap()
          if (!node) return
          engine.current?.strata.select(null)
          const pick = () => { if (!onExpand || node.id !== root) onPick(node.id) }
          if (!onExpand || !pointer) return pick()
          const { x, y } = pointer
          if (previous?.id === node.id && Math.hypot(x - previous.x, y - previous.y) <= 12) {
            onExpand(node.id)
            return
          }
          const timer = window.setTimeout(() => { tap.current = null; pick() }, 320)
          tap.current = { id: node.id, timer, x, y }
        }}
        fallback={error => {
          const webgl = error instanceof StrataError && error.code === 'webgl-unavailable'
          return (
            <div className="ngc-fallback">
              <p role="status">
                {webgl ? (zh ? 'WebGL 不可用。' : 'WebGL is unavailable. ')
                  : (zh ? '画布初始化失败。' : 'The graph could not start. ')}
                {route?.length ? (zh ? '可在分析面板查阅路径证据。' : 'Review the path evidence in the analysis panel.')
                  : (zh ? '选择节点切换中心。' : 'Choose a node to center the graph.')}
              </p>
              {data.nodes.map(node => (
                <button type="button" key={node.id} aria-pressed={node.id === root} onClick={() => onPick(node.id)}>
                  {pickText(node.label, locale) ?? node.id}
                </button>
              ))}
            </div>
          )
        }}
      >
        {onExpand ? <ExploreTip zh={zh} /> : <NodeTip className="ngc-tip" style={{ left: 12, top: 'auto', bottom: 12 }} />}
        <div className="ngc-tools">
          {route?.length ? (
            <button type="button" className="ngc-replay" aria-label={replay} title={replay} onClick={playRoute}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 4v6h6M3.5 10a9 9 0 1 1 1.6 7" />
                <path d="M10 9l5 3-5 3z" fill="currentColor" />
              </svg>
              <span>{replay}</span>
            </button>
          ) : motion && (
            <button type="button" className="ngc-trace" aria-label={trace} title={trace}
              onClick={() => {
                const ripple = engine.current?.ripple
                if (ripple?.playing) ripple.stop()
                else ripple?.play(root, { duration: 2.8 })
              }}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {playing ? <rect x="6" y="6" width="12" height="12" rx="2" /> : <>
                  <circle cx="12" cy="12" r="2" />
                  <path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8" />
                </>}
              </svg>
            </button>
          )}
          <button type="button" className="ngc-reset" aria-label={reset} title={reset} onClick={resetCamera}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 3H3v5M16 3h5v5M8 21H3v-5m13 5h5v-5" />
              <circle cx="12" cy="12" r="4" />
            </svg>
          </button>
          <button type="button" className="ngc-png" aria-label={png} title={png} onClick={download} disabled={image === 'saving'}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
            </svg>
            <span>{png}</span>
          </button>
        </div>
        {image === 'error' && <span className="ngc-error" role="alert">
          {zh ? '图片生成失败，请重试。' : 'Could not capture the image. Try again.'}
        </span>}
      </StrataCanvas>
    </div>
  )
}
