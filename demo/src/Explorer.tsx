import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { type WorkspaceView, createNeighborhoodIndex, LIGHT, pickText, validate, type NeighborhoodQuery, type StrataData } from 'dtjoy-graph/headless'
import { NodeSearch, themeVars } from 'dtjoy-graph/react'
import { downloadJSON, exampleJSON, exportGraph } from './explorer-data'
import { MAX_GRAPH_BYTES, parseGraph } from './import-graph'
import { GraphImport, GraphWarnings, type GraphSource } from './GraphImport'
import { NeighborhoodCanvas } from './NeighborhoodCanvas'
import { RelationList } from './RelationList'
import { EditSpace } from './EditSpace'
import { fullJSON } from './edit-data'
import { advance, blankView, packWorkspace, startSession, studioView, type Command } from './workspace-data'
import { useWorkspaceDraft, WorkspaceFiles } from './WorkspaceTools'
import { AnalysisSpace } from './AnalysisSpace'
import type { Analysis } from './analysis-view'
import './explorer.css'
import './analysis.css'

const params = new URLSearchParams(location.search)
const paths = {
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  edit: 'M14 5l5 5M3 21l5-1 13-13a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
  up: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
  down: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  back: 'M21 12H4m7-7-7 7 7 7',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon: 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
  close: 'M6 6l12 12M6 18 18 6',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  route: 'M5 6a2 2 0 1 0 0-4 2 2 0 1 0 0 4zm14 16a2 2 0 1 0 0-4 2 2 0 1 0 0 4zM7 4h9a4 4 0 0 1 0 8H8a4 4 0 0 0 0 8h9',
  cycle: 'M20 11A8 8 0 0 0 6 6L3 9M3 4v5h5M4 13a8 8 0 0 0 14 5l3-3m0 5v-5h-5',
  impact: 'M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0M6.5 6.5a8 8 0 0 0 0 11m11 0a8 8 0 0 0 0-11M4 4a11 11 0 0 0 0 16m16 0a11 11 0 0 0 0-16',
  graph: 'M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM10.5 8l-4 7m7-7 4 7M8 18h8',
  next: 'M9 6l6 6-6 6',
  focus: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 1v5m0 12v5M1 12h5m12 0h5M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
}
function Icon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}

type Direction = NeighborhoodQuery['direction']
type Panel = 'search' | 'target' | 'import' | 'export' | 'warnings' | 'save' | 'workspace'
type Mode = 'neighborhood' | 'edit' | Analysis['mode']
const tabs = [
  ['neighborhood', 'graph', '邻域探索', 'Neighbors'],
  ['path', 'route', '最短路径', 'Shortest path'],
  ['impact', 'impact', '影响分析', 'Impact'],
  ['cycles', 'cycle', '环路检测', 'Cycles'],
  ['edit', 'edit', '图谱编辑', 'Edit'],
] as const
const initialMode: Mode = tabs.find(([id]) => id === params.get('analysis'))?.[0] ?? 'neighborhood'
interface Visit { id: string; target: string; hops: number; direction: Direction; type: string }
const maxNodes = 60

export default function Explorer({ start = initialMode }: { start?: Mode }) {
  const [zh, setZh] = useState(() => (params.get('lang') ?? navigator.language).toLowerCase().startsWith('zh'))
  const [light, setLight] = useState(params.get('theme') === 'light')
  const [source, setSource] = useState<GraphSource | null>(null)
  const [session, setSession] = useState<ReturnType<typeof startSession>>()
  const [empty] = useState(blankView)
  const studio = start === 'edit' && (params.get('studio') ?? (document.body.dataset.start === 'edit' ? '1' : '0')) === '1'
  const exampleView = useMemo(() => studio ? studioView(zh) : empty, [studio, zh, empty])
  const workspace = session?.frame.view ?? (source ? empty : exampleView)
  const [saveError, setSaveError] = useState('')
  const [mode, setMode] = useState<Mode>(start)
  const [withCycles, setWithCycles] = useState(start === 'cycles')
  const [revision, setRevision] = useState(0)
  const [root, setRoot] = useState('payment')
  const [target, setTarget] = useState('archive')
  const [history, setHistory] = useState<Visit[]>([])
  const [direction, setDirection] = useState<Direction>('both')
  const [hops, setHops] = useState(2)
  const [type, setType] = useState('')
  const [table, setTable] = useState(false)
  const [panel, setPanel] = useState<Panel>()
  const dialog = useRef<HTMLDialogElement>(null)
  const view = useRef<HTMLElement>(null)
  const locale = zh ? 'zh-CN' : 'en'
  const data = useMemo(() => source?.data ?? parseGraph(exampleJSON(zh, withCycles), locale).data, [source, zh, locale, withCycles])
  const draft = useWorkspaceDraft(data, workspace, zh)
  const dirty = !!session && !draft.current && (session.saved.data !== session.frame.data || session.saved.view !== workspace)
  const types = useMemo(() => [...new Set(data.relations.flatMap(edge => edge.type ? [edge.type] : []))].sort(), [data])
  const index = useMemo(() => createNeighborhoodIndex(data), [data])
  const { data: graph, nodes, truncated } = useMemo(() => index.query({
    root, direction, maxHops: hops, maxNodes, types: type ? [type] : undefined,
  }), [index, direction, hops, root, type])
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const layers = new Map(graph.layers.map(layer => [layer.id, pickText(layer.name, locale) ?? layer.id]))
  const name = (id: string) => pickText(byId.get(id)?.label, locale) ?? id
  const names = new Map<string, number>()
  for (const { id } of nodes) names.set(name(id), (names.get(name(id)) ?? 0) + 1)
  const dense = graph.relations.length > 800
  const showTable = table || dense
  const file = panel === 'export' ? JSON.stringify(exportGraph(graph, locale)) : ''
  const oversized = file && new Blob([file]).size > MAX_GRAPH_BYTES
  const title = zh ? '图谱分析' : 'Graph analysis'
  const count = (g: StrataData) => zh ? g.nodes.length + ' 个节点 · ' + g.relations.length + ' 条关系'
    : g.nodes.length + ' nodes · ' + g.relations.length + ' edges'
  const directions = zh ? ['双向', '入向', '出向'] : ['Both', 'In', 'Out']
  const subtitles = zh ? { both: '沿任意方向查找', incoming: '逆箭头查找来源', outgoing: '顺箭头查找去向' }
    : { both: 'Follow either direction', incoming: 'Trace sources', outgoing: 'Trace targets' }

  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
    document.documentElement.lang = locale
    document.title = title + ' · dtjoy-graph'
  }, [light, locale, title])

  function open(next: Panel) {
    setSaveError('')
    setPanel(next)
    dialog.current?.showModal()
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (mode === 'edit' || e.key !== '/' || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || document.querySelector('dialog[open]')) return
      e.preventDefault()
      open('search')
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [mode])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const pick = useCallback((id: string, expand = false) => {
    dialog.current?.close()
    if (window.innerWidth <= 900) view.current?.scrollIntoView({ block: 'nearest' })
    const depth = expand ? Math.min(3, hops + 1) : hops
    if (root === id && depth === hops) return
    setHistory(previous => [...previous.slice(-49), { id: root, target, hops, direction, type }])
    setRoot(id)
    setHops(depth)
  }, [root, target, hops, direction, type])
  const expand = useCallback((id: string) => pick(id, true), [pick])
  const back = () => {
    const last = history.at(-1)
    if (!last) return
    setHistory(history.slice(0, -1))
    setRoot(last.id)
    setTarget(last.target)
    setHops(last.hops)
    setDirection(last.direction)
    setType(last.type)
  }
  function commit(change: Command, focus?: string) {
    const before = session ?? startSession(data, false, workspace)
    const after = advance(before, change)
    if (after === before) return
    const next = after.frame.data
    setSession(after)
    if (next !== data) setSource({ data: next, format: 'v2', warnings: validate(next, { locale }).map(i => i.message) })
    if (next === before.frame.data) return
    const exists = (id: string) => next.nodes.some(n => n.id === id)
    setRoot(focus && exists(focus) ? focus : exists(root) ? root : next.nodes[0].id)
    if (!exists(target)) setTarget((next.nodes[1] ?? next.nodes[0]).id)
    setHistory([])
    setType('')
  }
  function replace(next: GraphSource | null, fresh = false, restored?: WorkspaceView) {
    if (dirty && !window.confirm(zh ? '有尚未保存的编辑。放弃这些修改并替换图谱？' : 'Discard unsaved edits and replace the graph?')) return
    const initial = (restored || fresh) && next ? startSession(next.data, fresh, restored) : undefined
    draft.stop()
    setSession(initial)
    setSource(initial && next ? { ...next, data: initial.frame.data } : next)
    setWithCycles(false)
    setRevision(n => n + 1)
    setRoot(next?.data.nodes[0].id ?? 'payment')
    setTarget(next ? (next.data.nodes[1] ?? next.data.nodes[0]).id : 'archive')
    setHistory([])
    setDirection('both')
    setHops(2)
    setType('')
    setTable(false)
    dialog.current?.close()
  }
  function saveWorkspace() {
    try {
      downloadJSON(packWorkspace(data, workspace, zh), 'dtjoy-workspace.json')
      if (session) setSession({ ...session, saved: session.frame })
      dialog.current?.close()
    } catch (error) { setSaveError((error as Error).message) }
  }
  const workspaceTitle = zh ? '工作区' : 'Workspace'
  const saveTitle = zh ? '保存图谱' : 'Save graph'
  const exportTitle = zh ? '导出子图' : 'Export subgraph'
  const warningTitle = zh ? '导入提示' : 'Import warnings'
  const importTitle = zh ? '导入 JSON' : 'Import JSON'
  const searchTitle = zh ? '查找节点' : 'Find nodes'
  const targetTitle = zh ? '选择终点' : 'Choose target'
  const themeTitle = light ? (zh ? '切换深色主题' : 'Use dark theme') : (zh ? '切换浅色主题' : 'Use light theme')

  return (
    <main className="explorer" data-light={light} style={themeVars(light ? LIGHT : null) as CSSProperties}>
      <header className="ex-header">
        <div className="ex-brand"><Icon name="layers" />dtjoy-graph</div>
        <h1>{title}</h1>
        <nav>
          {location.protocol !== 'file:' && (
            <a href={'?data=dependency&lang=' + (zh ? 'zh' : 'en') + (light ? '&theme=light' : '')}>{zh ? '返回演示' : 'Demos'}</a>
          )}
          <button onClick={() => setZh(!zh)}>{zh ? 'EN' : '中文'}</button>
          <button aria-label={themeTitle} title={themeTitle} onClick={() => setLight(!light)}><Icon name={light ? 'moon' : 'sun'} /></button>
        </nav>
      </header>

      <div className="ex-summary">
        <div>
          <h2>{data.title?.trim() || (zh ? '本地图谱' : 'Local graph')}</h2>
          <p><span>{source ? (source.format === 'v2' ? 'StrataData v2' : 'nodes + edges') : zh ? '示例数据' : 'Sample'}</span>{count(data)}
            {!!source?.warnings.length && <button className="ex-link ex-review" onClick={() => open('warnings')}>
              {warningTitle} ({source.warnings.length})
            </button>}
          </p>
        </div>
        <div className="ex-actions" data-editor={mode === 'edit'}>
          {mode === 'edit' && <button className="ex-btn ws-button" onClick={() => open('workspace')}><Icon name="layers" />{workspaceTitle}
            {draft.stored && <i className="ws-dot" data-active={draft.enabled} aria-hidden="true" />}
          </button>}
          {mode === 'edit' && <button className="ex-btn ex-primary" onClick={() => open('save')}><Icon name="down" />{saveTitle}</button>}
          {mode === 'neighborhood' && <button className="ex-btn" onClick={() => open('export')}><Icon name="down" />{exportTitle}</button>}
          {!source && mode === 'cycles' && <button className="ex-btn" onClick={() => { setWithCycles(!withCycles); setType('') }}>
            <Icon name="cycle" />{withCycles ? (zh ? '还原示例' : 'Original sample') : (zh ? '载入环路示例' : 'Try cyclic sample')}
          </button>}
          <button className={mode === 'edit' ? "ex-btn" : "ex-btn ex-primary"} onClick={() => open('import')}><Icon name="up" />{importTitle}</button>
        </div>
      </div>

      {mode === 'edit' && draft.error && <p role="alert" className="ex-warning">{draft.error}</p>}
      {mode === 'edit' && draft.stored && !draft.current && !draft.enabled && !session && <button className="ws-resume" onClick={() => open('workspace')}>
        {zh ? '本机有一份草稿，打开工作区可恢复' : 'A local draft is available. Open workspace to restore it.'} →
      </button>}
      <div className="ex-tabs" role="group" aria-label={zh ? '分析方式' : 'Analysis mode'}>
        {tabs.map(([id, icon, cn, en]) => <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>
          <Icon name={icon} />{zh ? cn : en}{id === 'edit' && dirty && <i aria-hidden="true" className="ed-dirty" title={zh ? '未保存' : 'Unsaved'} />}
        </button>)}
      </div>

      {mode === 'edit' ? <EditSpace key={revision} data={data} index={index} root={root} zh={zh} light={light}
        dirty={dirty} onPick={setRoot} commit={commit} canUndo={!!session?.past.length} canRedo={!!session?.future.length}
        workspace={workspace} autoSaved={draft.current}
        onSave={() => open('save')} onCreate={graph => replace(graph, true)} />
      : mode !== 'neighborhood' ? <AnalysisSpace key={revision} data={data} mode={mode} zh={zh} light={light}
        root={root} target={target} type={type} types={types} setType={setType} pick={pick} setTarget={setTarget}
        search={field => open(field === 'root' ? 'search' : 'target')} back={history.length ? back : undefined} />
      : <div className="ex-work">
        <section ref={view} className="ex-view" aria-label={zh ? '子图' : 'Subgraph'}>
          <div className="ex-toolbar">
            <div className="ex-seg" role="group" aria-label={zh ? '视图' : 'View'}>
              <button disabled={dense} aria-pressed={!showTable} onClick={() => setTable(false)}><Icon name="graph" />{zh ? '关系图' : 'Graph'}</button>
              <button aria-pressed={showTable} onClick={() => setTable(true)}><Icon name="list" />{zh ? '关系列表' : 'Edges'}</button>
            </div>
            <select aria-label={zh ? '关系类型' : 'Relation type'} value={type} onChange={e => setType(e.target.value)}>
              <option value="">{zh ? '所有关系' : 'All types'}</option>
              {types.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <div className="ex-seg" role="group" aria-label={zh ? '探索方向' : 'Direction'}>
              {(['both', 'incoming', 'outgoing'] as const).map((d, i) =>
                <button key={d} aria-pressed={direction === d} title={subtitles[d]} onClick={() => setDirection(d)}>{directions[i]}</button>)}
            </div>
            <div className="ex-seg" role="group" aria-label={zh ? '跳数' : 'Hops'}>
              {[1, 2, 3].map(n => <button key={n} aria-pressed={hops === n} onClick={() => setHops(n)}>{n}{zh ? ' 跳' : n === 1 ? ' hop' : ' hops'}</button>)}
            </div>
          </div>
          {dense && <p className="ex-warning">{zh ? '超过 800 条关系，已切换到列表。可缩小范围后查看关系图。' : 'Over 800 edges. Narrow the search to enable the graph.'}</p>}
          <div className="ex-stage">
            {showTable ? <RelationList key={JSON.stringify([root, direction, hops, type])} graph={graph} zh={zh} name={name} pick={pick} />
              : <NeighborhoodCanvas data={graph} root={root} locale={locale} light={light} onPick={pick} onExpand={expand} />}
            {!source && !showTable && <div className="ex-key" aria-hidden="true">
              {graph.layers.map(layer => <span key={layer.id} data-kind={graph.nodes.find(n => n.layer === layer.id)?.type}>{layers.get(layer.id)}</span>)}
            </div>}
          </div>
          <div className="ex-status" role="status">
            <strong>{count(graph)}</strong>
            <span>{subtitles[direction]}{truncated && (zh ? ' · 范围外还有节点' : ' · More nodes beyond this view')}</span>
          </div>
        </section>

        <aside className="ex-side">
          <button className="ex-search" aria-haspopup="dialog" onClick={() => open('search')}>
            <Icon name="search" />{searchTitle}<kbd aria-hidden="true">/</kbd>
          </button>
          <div className="ex-center" aria-live="polite">
            <div><Icon name="focus" />{zh ? '中心节点' : 'Center node'}
              {history.length > 0 && <button onClick={back}><Icon name="back" />{zh ? '上一步' : 'Back'}</button>}
            </div>
            <h2>{name(root)}</h2>
            <p>{layers.get(byId.get(root)!.layer)} <code>{root}</code></p>
          </div>
          <div className="ex-neighbors" key={JSON.stringify([root, direction, hops, type])}>
            {nodes.length === 1 && <p>{zh ? '没有匹配的相邻节点。试试其他方向或关系类型。' : 'No matching neighbors. Try another direction or relation type.'}</p>}
            {[1, 2, 3].map(n => {
              const hits = nodes.filter(item => item.distance === n)
              if (!hits.length) return null
              return <section key={n}>
                <h3>{n}{zh ? ' 跳' : n === 1 ? ' hop' : ' hops'} <span>{hits.length}</span></h3>
                {hits.map(({ id }) =>
                  <button key={id} title={id} data-kind={source ? undefined : byId.get(id)?.type} onClick={() => pick(id)}>
                    <span>{name(id)}{names.get(name(id))! > 1 && <code> · {id}</code>}</span><small>{layers.get(byId.get(id)!.layer)}</small><Icon name="next" />
                  </button>)}
              </section>
            })}
          </div>
          <div className="ex-note">
            {hops < 3 && truncated && <button className="ex-link" onClick={() => expand(root)}>{zh ? '再展开一跳' : 'Expand one hop'}</button>}
            <p>{zh ? '单击切换中心，双击多展开一跳。最多 3 跳、60 个节点。' : 'Click to recenter, double-click to expand. Up to 3 hops and 60 nodes.'}</p>
          </div>
        </aside>
      </div>}

      <dialog className="ex-dialog" ref={dialog} aria-labelledby="ex-title" onClose={() => { if (!dialog.current?.open) setPanel(undefined) }}>
        <div className="ex-dialog-head">
          <h2 id="ex-title">{panel && { search: searchTitle, target: targetTitle, import: importTitle, export: exportTitle, warnings: warningTitle, save: saveTitle, workspace: workspaceTitle }[panel]}</h2>
          <button onClick={() => dialog.current?.close()} aria-label={zh ? '关闭' : 'Close'}><Icon name="close" /></button>
        </div>
        {(panel === 'search' || panel === 'target') && <NodeSearch key={panel} data={data} autoFocus locale={locale} onPick={hit => {
          if (panel === 'target') { setTarget(hit.id); dialog.current?.close() }
          else { if (mode === 'cycles') setMode('neighborhood'); pick(hit.id) }
        }} onDismiss={() => dialog.current?.close()} />}
        {panel === 'import' && <GraphImport zh={zh} onApply={replace} />}
        {panel === 'warnings' && <GraphWarnings zh={zh} warnings={validate(data, { locale }).map(i => i.message)} />}
        {panel === 'workspace' && <>
          <WorkspaceFiles zh={zh} draft={draft} onSave={saveWorkspace} onLoad={({ graph, view }) => replace(graph, false, view)} />
          {saveError && <p role="alert">{saveError}</p>}
        </>}
        {panel === 'save' && <>
          <p>{count(data)} · StrataData v2</p>
          <p>{zh ? '完整 JSON 保存节点、关系、属性、分组和多语言名称。工作区还会保存布局、分组、主题与节点和连线样式。两种文件都不包含撤销记录，分享前请检查敏感信息。'
            : 'Full JSON includes graph data, attributes, groups and translations. Workspaces also include layouts, groups, themes and node and edge styles. Both omit undo history. Review sensitive data before sharing.'}</p>
          {saveError && <p role="alert">{saveError}</p>}
          <button className="ex-btn ex-primary" onClick={() => {
            try {
              downloadJSON(fullJSON(data, zh), 'dtjoy-graph.json')
              if (session) setSession({ ...session, saved: { ...session.saved, data: session.frame.data } })
              dialog.current?.close()
            } catch (error) { setSaveError((error as Error).message) }
          }}><Icon name="down" />{zh ? '下载完整 JSON' : 'Download full JSON'}</button>
          <button className="ex-btn ws-save" onClick={saveWorkspace}><Icon name="layers" />{zh ? '下载工作区' : 'Download workspace'}</button>
        </>}
        {panel === 'export' && <>
          <p>{count(graph)} · StrataData v2</p>
          <p>{zh ? '文件包含当前子图的 ID、名称、类型、图层、包含和连接关系。属性与分组会移除。分享前请核对名称和 ID。'
            : 'Includes IDs, displayed names, types, layers, containment and edges in this view. Attributes and groups are omitted. Check names and IDs before sharing.'}</p>
          {oversized ? <p role="alert">{zh ? '导出会超过 2 MiB，请先缩小查询范围。' : 'Over 2 MiB. Narrow the view before export.'}</p>
            : <button className="ex-btn ex-primary" onClick={() => {
              downloadJSON(file, 'dtjoy-subgraph.json')
              dialog.current?.close()
            }}><Icon name="down" />{zh ? '下载 JSON' : 'Download JSON'}</button>}
        </>}
      </dialog>
    </main>
  )
}
