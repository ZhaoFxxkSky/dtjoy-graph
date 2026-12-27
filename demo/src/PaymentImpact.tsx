import { pickText, impactPath, relationId, type StrataData } from 'dtjoy-graph'
import { ImpactFiles } from './ImpactFiles'
import type { analyzePayments, Preview } from './payment'
import './impact-list.css'

interface Props {
  graphs: readonly [StrataData, StrataData]
  analysis: ReturnType<typeof analyzePayments>
  selection: Preview
  zh: boolean
  onChoose: (next: Preview | null, reveal?: boolean) => void
  collapsed?: string[]
  hidden?: string[]
  onToggle?: (id: string) => void
}

export function PaymentImpact({
  graphs, analysis, selection: { version, id, changesOnly = false }, zh, onChoose, collapsed = [], hidden = [], onToggle,
}: Props) {
  const { results, diff, views } = analysis
  const graph = graphs[version]
  const result = results[version]
  const view = views[version]
  const locale = zh ? 'zh-CN' : 'en'
  const name = (node: string, v = version) =>
    pickText(graphs[v].nodes.find(n => n.id === node)?.label, locale) ?? node
  const path = impactPath(result, id).reverse()
  const verbs: Record<string, string> = zh
    ? { reads: '读取', depends: '依赖', 'maps-to': '映射到' }
    : { reads: 'reads', depends: 'depends on', 'maps-to': 'maps to' }
  const evidence = path.slice(0, -1).map(node => {
    const edge = result.hits.find(hit => hit.id === node)!.relation
    return graph.relations.find(r => relationId(r) === edge)!
  })
  const titles = zh ? ['变更前', '变更后'] : ['Before', 'After']
  const changeCount = diff.added.length + diff.removed.length + diff.changed.length
  const visible = new Set(changesOnly ? view.changes : view.all)
  const switchTo = (v: 0 | 1, filter: boolean) => {
    // A newly introduced dependent only exists in the later revision.
    if (filter && !views[v].changes.length) v = v === 0 ? 1 : 0
    const ids = filter ? views[v].changes : views[v].all
    if (ids.length) onChoose({ version: v, id: ids.includes(id) ? id : ids[0], changesOnly: filter }, false)
  }

  const defs = graph.groupings!.find(dim => dim.id === 'domain')!.groups
  const folded = (key: string) => collapsed.includes(key) || collapsed.includes('domain/' + key)
  const rows = view.groups.flatMap(group => {
    const spec = defs.find(g => g.id === group.id)!
    let parent = spec.parent
    while (parent) {
      if (folded(parent)) return []
      parent = defs.find(g => g.id === parent)?.parent
    }
    const closed = folded(group.id)
    const ids = (closed ? group.hits : group.direct).filter(key => visible.has(key))
    if (!ids.length) return []
    const title = pickText(spec.name, locale) ?? group.id
    return [{ title, ids, closed, spec }]
  })
  return (
    <section className="impact" aria-label={zh ? '支付表影响' : 'Payments table impact'}>
      <div className="impact-head">
        <strong>{zh ? '支付表影响' : 'Payments table impact'}</strong>
        <button type="button" onClick={() => onChoose(null)}>{zh ? '关闭' : 'Close'}</button>
      </div>
      <p className="impact-change">
        <b>{results[0].hits.length} → {results[1].hits.length}</b>
        <span>{zh ? '新增' : 'Added '}{diff.added.map(key => name(key, 1)).join(', ')}{zh ? '服务' : ' service'}</span>
      </p>
      <div className="kgs-seg" role="group" aria-label={zh ? '图谱版本' : 'Graph version'}>
        {([0, 1] as const).map(v => (
          <button type="button" key={v} aria-pressed={version === v} disabled={changesOnly && !views[v].changes.length}
            onClick={() => switchTo(v, changesOnly)}>
            {titles[v]} · {changesOnly ? views[v].changes.length : views[v].all.length}
          </button>
        ))}
      </div>
      <div className="impact-filter">
        <span>{zh ? `影响对象 · ${visible.size}` : `Dependents · ${visible.size}`}</span>
        <button type="button" aria-pressed={changesOnly} disabled={!changeCount} onClick={() => switchTo(version, !changesOnly)}>
          <i aria-hidden="true" />{zh ? '只看变化' : 'Changes only'} · {changeCount}
        </button>
      </div>
      <div className="impact-rows">
        {rows.map(({ title, ids, closed, spec }) => {
          const action = zh ? (closed ? '展开' : '收起') : (closed ? 'Expand ' : 'Collapse ')
          const label = zh ? `${action}${title}，命中 ${ids.length} 项` : `${action}${title}, ${ids.length} ${ids.length === 1 ? 'hit' : 'hits'}`
          return (
            <div className="impact-row" key={spec.id}>
              {onToggle ? (
                <button type="button" className="impact-group" aria-label={label} title={label}
                  aria-pressed={closed} onClick={() => onToggle('domain/' + spec.id)}>
                  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
                  <span>{title}</span><b>{ids.length}</b>
                </button>
              ) : <span className="impact-group">{title}<b>{ids.length}</b></span>}
              <div className="impact-hits">
                {ids.map(key => {
                  const layer = graph.nodes.find(node => node.id === key)!.layer
                  const badge = diff.added.includes(key) ? (zh ? '新增' : 'New')
                    : diff.removed.includes(key) ? (zh ? '移除' : 'Removed')
                    : diff.changed.includes(key) ? (zh ? '路径变化' : 'Path changed') : ''
                  return (
                    <button type="button" key={key} aria-pressed={key === id} onClick={() => onChoose({ version, id: key, changesOnly })}>
                      {name(key)}{badge && <small>{badge}</small>}
                      {hidden.includes(layer) && <small>{zh ? '层已隐藏' : 'Hidden layer'}</small>}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
      <p className="impact-path" aria-live="polite">{titles[version]} · {path.map(node => name(node)).join(' → ')}</p>
      <details className="impact-evidence">
        <summary>{zh ? `查看 ${evidence.length} 条依赖依据` : `Show evidence (${evidence.length})`}</summary>
        <ol>
          {evidence.map(edge => (
            <li key={relationId(edge)}>
              {name(edge.source)} <strong>{verbs[edge.type!]}</strong> {name(edge.target)}
              <code>{relationId(edge)}</code>
            </li>
          ))}
        </ol>
      </details>
      <ImpactFiles graphs={graphs} selection={{ id, version }} zh={zh} onChoose={onChoose} />
    </section>
  )
}
