import { useEffect, useRef, useState } from 'react'
import { pickText, type SearchHit, type Strata } from 'dtjoy-graph'
import { NodeSearch, useStrataEvent, type NodeSearchValue } from 'dtjoy-graph/react'

interface Props {
  strata: Strata | null
  active: boolean
  zh: boolean
  open: boolean
  onOpen: (open: boolean) => void
}

/** Search within the overview card, leaving the graph and chapter navigation interactive. */
export function GraphSearch({ strata, active, zh, open, onOpen }: Props) {
  const [value, setValue] = useState<NodeSearchValue>({})
  const [picked, setPicked] = useState<SearchHit | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const title = zh ? '查找节点' : 'Find nodes'
  useStrataEvent(strata, 'select', ({ node }) => setPicked(old =>
    node && old?.id === node.id ? (old.label === node.label ? old : { ...old, label: node.label }) : null))
  useStrataEvent(strata, 'layers', () => setPicked(old => old && strata?.selected === old.id ? old : null))
  useStrataEvent(strata, 'expanded', () => {
    const before = strata?.selected
    if (!strata || before == null) return
    // expanded precedes the model rebuild. A folded selection then moves to its visible ancestor.
    queueMicrotask(() => {
      const selected = strata.selected
      if (selected === before) return
      const node = strata.data?.nodes.find(n => n.id === selected)
      const next = node ? { id: node.id, label: pickText(node.label, strata.locale) ?? node.id, layer: node.layer, type: node.type } : null
      setPicked(old => old?.id === before ? next : old)
    })
  })
  useEffect(() => {
    if (!active || open) return
    const key = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, select, textarea'))) return
      event.preventDefault()
      trigger.current?.click()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [active, open])

  const close = () => {
    onOpen(false)
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }
  const clear = () => {
    if (picked && strata?.selected === picked.id) {
      strata.select(null)
      strata.shot('overview')
    }
    setPicked(null)
    setValue({})
  }

  return open ? (
    <div className="graph-search">
      <div className="graph-search-head">
        <strong>{title}</strong>
        <button type="button" onClick={close}>{zh ? '关闭搜索' : 'Close search'}</button>
      </div>
      <NodeSearch strata={strata} locale={zh ? 'zh-CN' : 'en'} autoFocus value={value}
        onChange={(next) => Object.keys(next).length ? setValue(next) : clear()}
        onDismiss={close}
        onPick={(hit) => {
          if (strata?.selected !== hit.id) return
          setPicked(hit)
          close()
        }}
      />
    </div>
  ) : (
    <div className="search-entry">
      <button type="button" ref={trigger} aria-label={title} aria-keyshortcuts="/" onClick={() => onOpen(true)}>
        <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="8.5" cy="8.5" r="5.7" /><path d="m13 13 5 5" />
        </svg>
        <span aria-live="polite">{picked?.label ?? title}</span>
        {!picked && <kbd>/</kbd>}
      </button>
      {picked && <button type="button" aria-label={zh ? '清除定位' : 'Clear selection'} onClick={clear}>×</button>}
    </div>
  )
}
