import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { pickText, workspaceVariables, attachOverview, type WorkspaceOverviewProps as OverviewProps } from '@dtjoy-graph/core/overview'

export type { WorkspaceOverviewLOD, WorkspaceOverviewMetrics } from '@dtjoy-graph/core/overview'

export interface WorkspaceOverviewProps extends OverviewProps {
  className?: string
  style?: CSSProperties
}

/** A pannable Canvas 2D overview. Import dtjoy-graph/react/workspace.css once. */
export function WorkspaceOverview(props: WorkspaceOverviewProps) {
  const { data, locale = 'en', light = true, className, style } = props
  const zh = locale === 'zh-CN'
  return (
    <div className={className ? 'eco-surface ' + className : 'eco-surface'} data-light={light} style={{ ...workspaceVariables(props.tokens, true), ...style }}>
      {data.nodes.length ? <OverviewSurface {...props} /> :
        <p className="eco-status" role="status">{zh ? '暂无节点。' : 'No nodes to display.'}</p>}
    </div>
  )
}

function OverviewSurface(props: WorkspaceOverviewProps) {
  const { data, locale = 'en' } = props
  const zh = locale === 'zh-CN'
  const canvas = useRef<HTMLCanvasElement>(null)
  const output = useRef<HTMLOutputElement>(null)
  const controller = useRef<ReturnType<typeof attachOverview> | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [localId, setLocalId] = useState<string>()
  const selectedId = props.selectedId ?? localId
  function onSelect(id: string) {
    if (props.selectedId === undefined) setLocalId(id)
    props.onSelect?.(id)
  }
  useEffect(() => {
    const element = canvas.current!
    let ctx: CanvasRenderingContext2D | null = null
    try { ctx = element.getContext('2d') } catch { /* The host may disable canvas access. */ }
    if (!ctx) { setUnavailable(true); return }
    const handle = attachOverview(element, ctx, output.current!)
    controller.current = handle
    return () => { handle.dispose(); controller.current = null }
  }, [])
  useEffect(() => { controller.current?.update({ ...props, selectedId, onSelect }) })

  const nodes = data.nodes.length, edges = data.relations.length
  const summary = zh ? '图谱总览 · ' + nodes + ' 个节点 · ' + edges + ' 条关系'
    : 'Graph overview · ' + nodes + (nodes === 1 ? ' node' : ' nodes') + ' · ' + edges + (edges === 1 ? ' relation' : ' relations')
  if (unavailable) {
    return <div className="eco-status" role="status">
      <strong>{zh ? '此浏览器无法使用 Canvas 2D。' : 'Canvas 2D is unavailable in this browser.'}</strong>
      <span>{summary}</span>
      <div className="eco-list">
        {data.nodes.slice(0, 6).map(n => <button key={n.id} type="button" aria-pressed={selectedId === n.id}
          onClick={() => onSelect(n.id)}>{pickText(n.label, locale) || n.id}</button>)}
      </div>
    </div>
  }
  const out = zh ? '缩小' : 'Zoom out', plus = zh ? '放大' : 'Zoom in', fit = zh ? '适应画布' : 'Fit to view'
  return <>
    <canvas className="eco-canvas" ref={canvas} role="img" aria-label={summary} tabIndex={0}>{summary}</canvas>
    <div className="eco-controls">
      <button type="button" className="eco-zoom-out" aria-label={out} title={out}
        onClick={() => controller.current?.zoom(1 / 1.5)}>−</button>
      <output ref={output} aria-live="off" />
      <button type="button" className="eco-zoom-in" aria-label={plus} title={plus}
        onClick={() => controller.current?.zoom(1.5)}>+</button>
      <button type="button" className="eco-fit" aria-label={fit} title={fit}
        onClick={() => controller.current?.fit()}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 3H3v4m10-4h4v4M3 13v4h4m10-4v4h-4" />
          <rect x="7" y="7" width="6" height="6" rx="1" /></svg>
      </button>
    </div>
  </>
}
