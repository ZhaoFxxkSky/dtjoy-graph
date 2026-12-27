import { useMemo, useRef, useState } from 'react'
import { createAnalysisIndex, pickText, relationId, type GraphPath, type RelationSpec, type StrataData } from 'dtjoy-graph/headless'
import { analysisReport, analyze, drawing, printable, proof, type Analysis, type Settings } from './analysis-view'
import { downloadJSON, downloadText } from './explorer-data'
import { MAX_GRAPH_BYTES } from './import-graph'
import { NeighborhoodCanvas } from './NeighborhoodCanvas'
import { RelationList } from './RelationList'

interface Props {
  data: StrataData
  mode: Analysis['mode']
  zh: boolean
  light: boolean
  root: string
  target: string
  type: string
  types: string[]
  setType: (type: string) => void
  pick: (id: string) => void
  setTarget: (id: string) => void
  search: (field: 'root' | 'target') => void
  back?: () => void
}

type Name = (id: string) => string
const hops = (n: number, zh: boolean) => n + (zh ? ' 跳' : n === 1 ? ' hop' : ' hops')

function Evidence({ route, edges, name, zh }: {
  route: GraphPath; edges: Map<string, RelationSpec>; name: Name; zh: boolean
}) {
  const [limit, setLimit] = useState(40)
  return <div className="an-proof">
    <h3>{zh ? '路径证据' : 'Path evidence'} <span>{hops(route.relations.length, zh)}</span></h3>
    <ol>
      {route.nodes.slice(0, limit).map((id, i) => {
        const edge = i ? edges.get(route.relations[i - 1]) : undefined
        const reverse = edge && edge.source !== route.nodes[i - 1]
        return <li key={i}>
          {edge && <div className="an-step" data-reverse={reverse}>
            <span>{reverse ? (zh ? '逆向' : 'Reversed') : (zh ? '正向' : 'Forward')}{edge.type && ' · ' + edge.type}</span>
            <code>{relationId(edge)}</code>
          </div>}
          <div className="an-point"><b>{i + 1}</b><strong>{name(id)}</strong>{id !== name(id) && <code>{id}</code>}</div>
        </li>
      })}
    </ol>
    {limit < route.nodes.length && <button className="ex-link" onClick={() => setLimit(limit + 40)}>{zh ? '更多步骤' : 'More steps'}</button>}
  </div>
}

function Results({ analysis, zh, name, route, choose }: {
  analysis: Analysis; zh: boolean; name: Name; route?: GraphPath; choose: (id: string) => void
}) {
  const [limit, setLimit] = useState(40)
  if (analysis.mode === 'path') return <div className="an-outcome" role="status">
    {!route ? (zh ? '当前方向和关系类型下不可达。试试双向或所有关系。' : 'Unreachable with these filters. Try both directions or all types.')
      : !route.relations.length ? (zh ? '起点与终点相同，路径为 0 跳。' : 'Same source and target, zero hops.')
      : (zh ? '全图最少经过 ' : 'Shortest route across the graph · ') + hops(route.relations.length, zh)}
  </div>
  const more = (length: number) => length > limit && <button className="ex-link" onClick={() => setLimit(limit + 40)}>
    {zh ? '显示更多' : 'Show more'} ({length - limit})
  </button>
  if (analysis.mode === 'impact') {
    const { hits, truncated } = analysis.result
    const direct = hits.filter(h => h.distance === 1).length
    const incoming = analysis.query.direction === 'incoming'
    return <>
      <div className="an-stats" role="status">
        {[zh ? '可达节点' : 'Reachable', zh ? '直接' : 'Direct', zh ? '间接' : 'Indirect'].map((label, i) =>
          <div key={label}><strong>{[hits.length, direct, hits.length - direct][i]}</strong>{label}</div>)}
      </div>
      <p className="an-hint">{incoming ? (zh ? '沿入边反查来源。' : 'Tracing incoming sources. ') : (zh ? '沿出边查找去向。' : 'Following outgoing targets. ')}
        {truncated && (zh ? '范围外还有可达节点。' : 'More nodes beyond the hop limit.')}</p>
      <div className="an-results" aria-label={zh ? '影响范围' : 'Reachable nodes'}>
        {hits.slice(0, limit).map(hit => <button key={hit.id} aria-pressed={route?.nodes.at(-1) === hit.id}
          onClick={() => choose(hit.id)}><span>{name(hit.id)}<code>{hit.id}</code></span><small>{hops(hit.distance, zh)}</small></button>)}
        {more(hits.length)}
      </div>
    </>
  }
  const groups = analysis.result
  return <>
    <div className="an-outcome" role="status">{groups.length
      ? zh ? groups.length + ' 个循环依赖组' : 'Cyclic components · ' + groups.length
      : zh ? '当前关系中没有有向环。' : 'No directed cycles in these relations.'}</div>
    {groups.length > 0 && <p className="an-hint">{zh ? '每组互相可达，选组查看一条闭环。' : 'Select a component to inspect one cycle.'}</p>}
    <div className="an-results">
      {groups.slice(0, limit).map(({ members, witness }) => <button key={members[0]} aria-pressed={route === witness}
        onClick={() => choose(members[0])}>
        <span>{members.slice(0, 3).map(name).join(' · ')}{members.length > 3 && '…'}<code>{members[0]}</code></span>
        <small>{members.length === 1 ? (zh ? '自环' : 'Self-loop') : members.length + (zh ? ' 个节点' : ' nodes')}</small>
      </button>)}
      {more(groups.length)}
    </div>
  </>
}

function ExportAnalysis({ data, analysis, zh }: { data: StrataData; analysis: Analysis; zh: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const report = useMemo(() => open ? analysisReport(data, analysis, zh ? 'zh-CN' : 'en') : null, [open, data, analysis, zh])
  const graph = report && JSON.stringify(report.graph)
  const title = zh ? '导出分析' : 'Export analysis'
  const prefix = 'dtjoy-' + analysis.mode
  return <>
    <button className="ex-btn an-export" aria-haspopup="dialog" onClick={() => { setOpen(true); dialog.current?.showModal() }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 15V3m-5 7 5 5 5-5M4 15v5h16v-5" /></svg>{title}
    </button>
    <dialog className="ex-dialog an-export-dialog" ref={dialog} aria-label={title} onClose={() => setOpen(false)}>
      <div className="ex-dialog-head"><h2>{title}</h2><button aria-label={zh ? '关闭' : 'Close'} onClick={() => dialog.current?.close()}>×</button></div>
      {report && graph && <>
        <p>{zh ? '按当前筛选导出全部结果及原始方向的关系证据，包含名称与 ID。已去除属性和分组。'
          : 'All filtered results and evidence in original edge direction. Includes names and IDs, omits attributes and groups.'}</p>
        <button className="ex-btn ex-primary" onClick={() => downloadText(printable(report, zh), prefix + '.html', 'text/html;charset=utf-8')}>
          {zh ? '可打印报告 HTML' : 'Printable HTML report'}</button>
        <button className="ex-btn" onClick={() => downloadJSON(JSON.stringify(report), prefix + '.json')}>
          {zh ? '分析报告 JSON' : 'Analysis JSON'}</button>
        {!!report.graph.nodes.length && (new Blob([graph]).size <= MAX_GRAPH_BYTES
          ? <button className="ex-btn" onClick={() => downloadJSON(graph, prefix + '-evidence.json')}>
            {zh ? '证据子图 JSON' : 'Evidence graph JSON'} · {report.graph.nodes.length} {zh ? '个节点' : 'nodes'}</button>
          : <p>{zh ? '证据子图超过 2 MiB，请缩小范围。' : 'Evidence graph exceeds 2 MiB. Narrow the query.'}</p>)}
      </>}
    </dialog>
  </>
}

export function AnalysisSpace({ data, mode, zh, light, root, target, type, types, setType, pick, setTarget, search, back }: Props) {
  const [pathDirection, setPathDirection] = useState<Settings['pathDirection']>('outgoing')
  const [impactDirection, setImpactDirection] = useState<Settings['impactDirection']>('incoming')
  const [depth, setDepth] = useState(0)
  const [table, setTable] = useState(false)
  const [selected, setSelected] = useState<{ key: string; id: string }>()
  const locale = zh ? 'zh-CN' : 'en'
  const index = useMemo(() => createAnalysisIndex(data), [data])
  const names = useMemo(() => new Map(data.nodes.map(n => [n.id, pickText(n.label, locale) ?? n.id])), [data, locale])
  const edges = useMemo(() => new Map(data.relations.map(e => [relationId(e), e])), [data])
  const name = (id: string) => names.get(id) ?? id
  const analysis = useMemo(() => analyze(index, { mode, root, target, type, pathDirection, impactDirection, depth }),
    [index, mode, root, target, type, pathDirection, impactDirection, depth])
  const key = JSON.stringify([mode, root, target, type, pathDirection, impactDirection, depth])
  const choose = (id: string) => setSelected({ key, id })
  const route = useMemo(() => proof(analysis, selected?.key === key ? selected.id : undefined), [analysis, selected, key])
  const { graph, scope } = useMemo(() => drawing(data, analysis, route), [data, analysis, route])
  const dense = graph.nodes.length > 60 || graph.relations.length > 800
  const center = route?.nodes[0] ?? root
  const canDraw = graph.nodes.length > 0 && !dense
  const click = (id: string) => {
    if (mode === 'path') setTarget(id)
    if (mode === 'impact' && id !== root) choose(id)
    if (analysis.mode === 'cycles') {
      const group = analysis.result.find(g => g.members.includes(id))
      if (group) choose(group.members[0])
    }
  }
  const options = (['incoming', 'outgoing'] as const).map(d =>
    <button key={d} aria-pressed={(mode === 'path' ? pathDirection : impactDirection) === d}
      onClick={() => mode === 'path' ? setPathDirection(d) : setImpactDirection(d)}>
      {d === 'incoming' ? (zh ? '入向' : 'In') : (zh ? '出向' : 'Out')}
    </button>)
  function endpoint(isRoot: boolean) {
    const id = isRoot ? root : target
    const caption = isRoot ? (zh ? '起点' : 'Source') : (zh ? '终点' : 'Target')
    return <button className="an-endpoint" onClick={() => search(isRoot ? 'root' : 'target')} aria-haspopup="dialog"
      aria-label={(zh ? '选择' : 'Choose ') + caption.toLowerCase()} title={name(id) + ' · ' + id}>
      <small>{caption}</small><span>{name(id)}<code>{id}</code></span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6"/></svg>
    </button>
  }
  const switchText = zh ? '交换起点和终点' : 'Swap source and target'
  return <div className="ex-work an-work">
    <section className="ex-view" aria-label={zh ? '分析结果' : 'Analysis results'}>
      <div className="ex-toolbar">
        <div className="ex-seg" role="group" aria-label={zh ? '视图' : 'View'}>
          <button disabled={!canDraw} aria-pressed={canDraw && !table} onClick={() => setTable(false)}>{zh ? '关系图' : 'Graph'}</button>
          <button aria-pressed={table || !canDraw} onClick={() => setTable(true)}>{zh ? '关系列表' : 'Edges'}</button>
        </div>
        <select aria-label={zh ? '关系类型' : 'Relation type'} value={type} onChange={e => setType(e.target.value)}>
          <option value="">{zh ? '所有关系' : 'All types'}</option>
          {types.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        {mode !== 'cycles' && <div className="ex-seg" role="group" aria-label={zh ? '遍历方向' : 'Direction'}>
          {options}
          {mode === 'path' && <button aria-pressed={pathDirection === 'both'} onClick={() => setPathDirection('both')}>{zh ? '双向' : 'Both'}</button>}
        </div>}
        {mode === 'impact' && <select aria-label={zh ? '影响深度' : 'Impact depth'} value={depth} onChange={e => setDepth(Number(e.target.value))}>
          <option value={0}>{zh ? '不限跳数' : 'All hops'}</option>
          {[1, 2, 3].map(n => <option key={n} value={n}>{hops(n, zh)}</option>)}
        </select>}
        <ExportAnalysis data={data} analysis={analysis} zh={zh} />
      </div>
      {dense && <p className="ex-warning">{zh ? '超过 60 个节点或 800 条关系，已显示列表。' : 'Over 60 nodes or 800 edges. Showing the list.'}</p>}
      <div className="ex-stage">
        {!graph.nodes.length ? <div className="an-empty">{zh ? '未找到闭环。可以切换关系类型或导入其他数据。' : 'No cycles. Try another relation type or graph.'}</div>
          : table || dense ? <RelationList key={key + JSON.stringify(route?.nodes[0])} graph={graph} zh={zh} name={name} pick={click} />
          : <NeighborhoodCanvas key={mode} layout={mode === 'impact' ? 'hierarchy' : 'force'} data={graph} root={center} locale={locale} light={light} onPick={click} route={route?.nodes} />}
      </div>
      <div className="ex-status">
        <strong>{graph.nodes.length}{zh ? ' 个节点 · ' : ' nodes · '}{graph.relations.length}{zh ? ' 条关系' : ' edges'}</strong>
        <span>{scope === 'route' ? (zh ? '仅展示所选路径' : 'Selected path only')
          : mode === 'path' ? (zh ? '点击节点更换终点' : 'Click a node to change target')
          : mode === 'impact' ? (zh ? '每个命中保留一条最短证据' : 'One shortest path per hit') : (zh ? '当前循环依赖组' : 'Selected component')}</span>
      </div>
    </section>
    <aside className="ex-side an-side">
      <div className="an-heading"><h2>{mode === 'path' ? (zh ? '最短路径' : 'Shortest path')
        : mode === 'impact' ? (zh ? '影响分析' : 'Impact analysis') : (zh ? '环路检测' : 'Directed cycles')}</h2>
        {back && mode !== 'cycles' && <button className="ex-link" onClick={back}>{zh ? '上一步' : 'Back'}</button>}
      </div>
      {mode !== 'cycles' && <div className="an-endpoints">
        {endpoint(true)}
        {mode === 'path' && <>
          <button className="an-swap" aria-label={switchText} title={switchText} onClick={() => { pick(target); setTarget(root) }}>⇅</button>
          {endpoint(false)}
        </>}
      </div>}
      <Results key={key} analysis={analysis} zh={zh} name={name} route={route} choose={choose} />
      {route && <Evidence key={JSON.stringify([key, route.nodes[0], route.nodes.at(-1)])} route={route} edges={edges} name={name} zh={zh} />}
    </aside>
  </div>
}
