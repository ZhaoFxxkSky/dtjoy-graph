import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { pickText, searchNodes, type Strata, type SearchHit, type StrataData } from '@dtjoy-graph/core'
import { useLocale, useStrataOr, useStrataState } from './context.js'
import type { PanelProps } from './panels.js'
import { cx } from '@dtjoy-graph/core/bindings'

export interface NodeSearchValue {
  query?: string
  layer?: string
  type?: string
}

const EN = {
  search: 'Find nodes', placeholder: 'Name or node ID', layer: 'Layer filter', type: 'Type filter',
  allLayers: 'All layers', allTypes: 'All types', reset: 'Reset', more: 'Show more',
  results: 'Node results', count: '{n} matches', empty: 'No matches. Try another name or clear the filters.',
  loading: 'Laying out the graph…', folded: 'Child display limit reached. Its parent is highlighted.',
}
const ZH: typeof EN = {
  search: '查找节点', placeholder: '输入名称或节点 ID', layer: '图层筛选', type: '类型筛选',
  allLayers: '所有图层', allTypes: '所有类型', reset: '重置', more: '显示更多',
  results: '节点结果', count: '找到 {n} 个节点', empty: '未找到节点，请换个关键词或重置筛选。',
  loading: '正在布局…', folded: '已达到子节点显示上限，已定位到父节点。',
}

export interface NodeSearchProps extends PanelProps {
  /** By default search the data currently drawn by the engine. Supply data to render a standalone search. */
  data?: StrataData | null
  value?: NodeSearchValue
  defaultValue?: NodeSearchValue
  onChange?: (value: NodeSearchValue) => void
  /** Called after selection, or directly when searching standalone data. */
  onPick?: (hit: SearchHit) => void
  onDismiss?: () => void
  /** Hits per batch. Default 20. */
  limit?: number
  autoFocus?: boolean
  /** Override interface text. The count string uses {n} for the total. */
  messages?: Partial<typeof EN>
}

/** Remove only folds along this node's containment and grouping chains. */
export function revealSearchHit(strata: Strata, data: StrataData, hit: SearchHit) {
  const nodes = new Map(data.nodes.map((node) => [node.id, node]))
  const groups = new Map<string, string | undefined>()
  const byShortId = new Map<string, string>()
  for (const dim of data.groupings ?? []) for (const group of dim.groups) {
    const key = `${dim.id}/${group.id}`
    groups.set(key, group.parent && `${dim.id}/${group.parent}`)
    if (!byShortId.has(group.id)) byShortId.set(group.id, key)
  }
  const open = new Set<string>()
  const ancestors = new Set<string>()
  let node = nodes.get(hit.id)
  while (node) {
    for (const [dim, id] of Object.entries(node.groups ?? {})) {
      let key: string | undefined = `${dim}/${id}`
      while (key && !open.has(key)) {
        open.add(key)
        key = groups.get(key)
      }
    }
    if (node.parent === undefined || ancestors.has(node.parent)) break
    ancestors.add(node.parent)
    node = nodes.get(node.parent)
  }
  const folded = strata.collapsedGroups
  const remaining = folded.filter((id) => {
    const key = groups.has(id) ? id : byShortId.get(id)
    return !key || !open.has(key)
  })
  strata.setLayerVisible(hit.layer, true)
  if (remaining.length !== folded.length) strata.setView({ collapsedGroups: remaining })
  if (ancestors.size) strata.setExpanded(new Set([...strata.expanded, ...ancestors]))
  strata.select(hit.id)
  const selected = strata.selected
  if (selected !== null) strata.fitNodes([selected])
}

/** Search across layers, including hidden layers, collapsed groups and folded children. */
export function NodeSearch(props: NodeSearchProps) {
  const strata = useStrataOr(props.strata)
  const locale = useLocale(strata, props.locale)
  const t = { ...(locale.toLowerCase().startsWith('zh') ? ZH : EN), ...props.messages }
  // 同层、同规模的两次换图也要更新，不能仅比较层数或布局耗时。
  const subscribe = useCallback((notify: () => void) => strata?.on('layers', notify) ?? (() => {}), [strata])
  const live = useSyncExternalStore(subscribe, () => strata?.data ?? null, () => null)
  const data = props.data === undefined ? live : props.data
  const layout = useStrataState(strata, 'layout')
  const pending = data === live && !!layout?.pending
  const [own, setOwn] = useState<NodeSearchValue>(props.defaultValue ?? {})
  const value = props.value ?? own
  const { query = '', layer, type } = value
  const [more, setMore] = useState(0)
  const [cursor, setCursor] = useState(0)
  const [folded, setFolded] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const batch = props.limit && Number.isSafeInteger(props.limit) && props.limit > 0 ? props.limit : 20
  const layers = useMemo(() => new Map(data?.layers.map((l) => [l.id, pickText(l.name, locale) ?? l.id])), [data, locale])
  const types = useMemo(() => new Set(data?.nodes.flatMap((n) => n.type ? [n.type] : [])), [data])
  const { hits, total } = useMemo(() => data && !pending ? searchNodes(data, {
    query, locale, layers: layer ? [layer] : undefined, types: type ? [type] : undefined, limit: batch * (1 + more),
  }) : { hits: [], total: 0 }, [data, pending, query, locale, layer, type, batch, more])
  const active = Math.min(cursor, hits.length - 1)
  useEffect(() => {
    setCursor(0)
    setMore(0)
    setFolded(false)
    if (list.current) list.current.scrollTop = 0
  }, [query, layer, type, data])
  // 只移动列表自身，避免用方向键或翻页时牵动宿主页面。
  useEffect(() => {
    const box = list.current
    const item = box?.children[active]
    if (!box || !item) return
    const bounds = box.getBoundingClientRect()
    const row = item.getBoundingClientRect()
    if (row.top < bounds.top) box.scrollTop += row.top - bounds.top
    else if (row.bottom > bounds.bottom) box.scrollTop += row.bottom - bounds.bottom
  }, [active])
  const change = (next: NodeSearchValue) => {
    if (!props.value) setOwn(next)
    props.onChange?.(next)
  }
  const reset = () => {
    change({})
    setFolded(false)
    setCursor(0)
    setMore(0)
    input.current?.focus({ preventScroll: true })
  }
  const pick = (hit: SearchHit) => {
    if (strata && data && strata.data === data) {
      if (strata.layoutInfo?.pending) return
      revealSearchHit(strata, data, hit)
      setFolded(strata.selected !== hit.id)
    }
    props.onPick?.(hit)
  }
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || !hits.length) return
    if (event.key === 'Enter') {
      event.preventDefault()
      pick(hits[active])
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = (active + (event.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length
      setCursor(next)
    }
  }
  return (
    <div className={cx('kgs-search', props.className)} style={props.style} role="search" aria-label={t.search}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
        event.preventDefault()
        event.stopPropagation()
        if (props.onDismiss) props.onDismiss()
        else reset()
      }}>
      <input ref={input} autoFocus={props.autoFocus} role="combobox" aria-label={t.search} placeholder={t.placeholder}
        autoComplete="off" aria-autocomplete="list" aria-controls={id} aria-expanded={hits.length > 0}
        aria-activedescendant={active < 0 ? undefined : `${id}-${active}`}
        value={query} onChange={(e) => change({ ...value, query: e.target.value })} onKeyDown={keys} />
      <div className="kgs-search-filters">
        <select aria-label={t.layer} value={layer ?? ''} onChange={(e) => change({ ...value, layer: e.target.value || undefined })}>
          <option value="">{t.allLayers}</option>
          {[...layers].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select aria-label={t.type} value={type ?? ''} onChange={(e) => change({ ...value, type: e.target.value || undefined })}>
          <option value="">{t.allTypes}</option>
          {[...types].map((key) => <option key={key} value={key}>{key}</option>)}
        </select>
      </div>
      <div className="kgs-search-summary">
        <span role="status">{pending ? t.loading : folded ? t.folded : total ? t.count.replace('{n}', String(total)) : t.empty}</span>
        <button type="button" onClick={reset}>{t.reset}</button>
      </div>
      <div ref={list} id={id} className="kgs-search-list" role="listbox" aria-label={t.results} hidden={!hits.length}>
        {hits.map((hit, i) => (
          <div key={hit.id} id={`${id}-${i}`} role="option" aria-selected={active === i}
            onMouseDown={(e) => e.preventDefault()} onClick={() => { setCursor(i); pick(hit) }}>
            <span>{hit.label}</span><small>{layers.get(hit.layer) ?? hit.layer}</small>
            <code>{[hit.id, hit.type].filter(Boolean).join(' · ')}</code>
          </div>
        ))}
      </div>
      {hits.length < total && <button type="button" className="kgs-search-more" onClick={() => {
        setMore(more + 1)
        setCursor(hits.length)
        input.current?.focus({ preventScroll: true })
      }}>{t.more}</button>}
    </div>
  )
}
