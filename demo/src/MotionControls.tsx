import { useCallback, useEffect, useRef, useState } from 'react'
import type { RippleApi, Strata } from 'dtjoy-graph'

interface Props {
  strata: Strata
  ripple: RippleApi
  zh: boolean
  overview: boolean
  pending: boolean
  root?: string
  autoplay: boolean
}

export function MotionControls({ strata, ripple, zh, overview, pending, root, autoplay }: Props) {
  const [enabled, setEnabled] = useState(!strata.reducedMotion)
  const [system, setSystem] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [playing, setPlaying] = useState(false)
  const [moving, setMoving] = useState(strata.transitioning)
  const demo = useRef(autoplay && !strata.reducedMotion)
  const play = useCallback(() => {
    demo.current = false
    const options = { duration: 3.2, maxHops: 4 }
    const id = strata.selected ?? root ?? strata.data?.relations?.[0]?.source
    if (id && ripple.play(id, options)) return
    // 默认起点所在层可能已被用户隐藏。
    const visible = new Set(strata.layers.filter(layer => layer.visible).map(layer => layer.id))
    const first = strata.data?.nodes.find(n => visible.has(n.layer))
    if (first) ripple.play(first.id, options)
  }, [strata, ripple, root])

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const updateSystem = () => setSystem(media.matches)
    media.addEventListener('change', updateSystem)
    const offMotion = strata.on('motion', active => {
      setEnabled(active)
      if (!active) {
        demo.current = false
        setMoving(false)
        setPlaying(false)
      }
    })
    return () => {
      media.removeEventListener('change', updateSystem)
      offMotion()
      ripple.stop()
    }
  }, [strata, ripple])

  useEffect(() => {
    if (!overview || pending) {
      if (!overview) demo.current = false
      ripple.stop()
      setPlaying(false)
      return
    }
    const offSelect = strata.on('select', event => {
      if (event.source !== 'pointer') return
      demo.current = false
      if (event.node) play()
      else ripple.stop()
    })
    let lastWave = ripple.playing
    let lastMove = strata.transitioning
    setPlaying(lastWave)
    setMoving(lastMove)
    const offTick = strata.on('tick', () => {
      if (demo.current && !strata.transitioning && strata.data) play()
      if (lastWave !== ripple.playing) setPlaying(lastWave = ripple.playing)
      if (lastMove !== strata.transitioning) setMoving(lastMove = strata.transitioning)
    })
    return () => { offSelect(); offTick() }
  }, [overview, pending, strata, ripple, play])

  const replay = zh ? '重播入场' : 'Replay entrance'
  const spread = playing ? (zh ? '停止扩散' : 'Stop wave') : (zh ? '关系扩散' : 'Trace links')
  const label = system ? (zh ? '系统已减少动态效果' : 'Reduced by system') : (zh ? '动效' : 'Motion')
  return (
    <div className="motion-controls" role="group" aria-label={zh ? '图谱动效' : 'Graph animation'}>
      {overview && <>
        <button type="button" title={replay} aria-label={replay} data-active={moving && enabled} disabled={!enabled || pending}
          onClick={() => { demo.current = false; ripple.stop(); strata.replayEntrance(1.4) }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v6h6M3.5 10a9 9 0 1 1 2 8"/><path d="m10 8 6 4-6 4Z" fill="currentColor" stroke="none"/></svg>
          <span>{replay}</span>
        </button>
        <button type="button" title={spread} aria-label={spread} data-active={playing} disabled={!enabled || pending}
          onClick={() => ripple.playing ? ripple.stop() : play()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {playing ? <><circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor"/></>
              : <><path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/></>}
          </svg>
          <span>{spread}</span>
        </button>
      </>}
      <button type="button" role="switch" aria-checked={enabled} disabled={system} title={label} aria-label={label}
        onClick={() => strata.setMotion(!enabled)}>
        <span>{label}</span><i aria-hidden="true" />
      </button>
    </div>
  )
}
