import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  createGraphWorkspace, createNeighborhoodIndex, relationId, layoutWorkspace, searchNodes, pickText, workspaceTokens, type WorkspaceTheme,
  type WorkspaceLayout, type WorkspacePosition, type WorkspaceView,
} from 'dtjoy-graph/headless'
import {
  WorkspaceCanvas, WorkspaceOverview, type WorkspaceOverviewMetrics,
} from 'dtjoy-graph/react/workspace'
import { useLayout } from './useLayout'
import { colors as palette, domains, keyOf, network, sizes, type Size } from './network'
import { MAX_BYTES, readOverviewInput } from './load'
import './large.css'

const modes = { domain:'业务分区', layered:'分层布局', tree:'树形布局', force:'力导向布局', radial:'径向布局', grid:'网格布局' }
const num = (n:number) => n.toLocaleString('en-US')
const base = (n:Size) => keyOf(n / domains.length * domains.indexOf('支付'))
const themes = {default:'青绿',ocean:'海蓝',sunset:'暖橙',orchid:'兰紫'}
function Target() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
    <circle cx="10" cy="10" r="6.7"/><path d="M10 0v5m0 10v5M0 10h5m10 0h5"/><circle cx="10" cy="10" r="1.6"/>
  </svg>
}
function LayoutSelect({ value, change, local=false, custom }: {
  value:keyof typeof modes, change:(next:keyof typeof modes)=>void, local?:boolean, custom?:boolean
}) {
  return <select aria-label={local ? '局部布局' : '全图布局'} value={value}
    onChange={event=>change(event.currentTarget.value as keyof typeof modes)}>
    {(Object.keys(modes) as (keyof typeof modes)[]).filter(key => !(local || custom===false) || key !== 'domain')
      .map(key=><option key={key} value={key}>{key==='domain' && custom ? '文件坐标' : modes[key]}</option>)}
  </select>
}

type Positions = Map<string,WorkspacePosition>
type FileGraph = ReturnType<typeof readOverviewInput>

export function LargeGraph() {
  const [size,setSize] = useState<Size>(10000)
  const file = useRef<HTMLInputElement>(null)
  const map = useRef<HTMLElement>(null)
  const [uploaded,setUploaded] = useState<FileGraph>()
  const [fileVersion,setFileVersion] = useState(0)
  const [custom,setCustom] = useState(false)
  const [loading,setLoading] = useState(false)
  const [failure,setFailure] = useState('')
  const [mode,setMode] = useState<keyof typeof modes>('domain')
  const [localMode,setLocalMode] = useState<WorkspaceLayout>('radial')
  const [compact,setCompact] = useState(false)
  const [id,setId] = useState(base(size))
  const [localRoot,setLocalRoot] = useState<string>()
  const [focus, setFocus] = useState<{ id:string, seq:number }>()
  const [metrics,setMetrics] = useState<WorkspaceOverviewMetrics>()
  const [query,setQuery] = useState('')
  const [labels,setLabels] = useState(true)
  const [edges,setEdges] = useState(true)
  const [changes,setChanges] = useState(new Map<string,string>())
  const [moved,setMoved] = useState(new Map<string,Positions>())
  const [notice,setNotice] = useState('')
  // On narrow screens the search and edit controls sit below the canvas.
  // Bring the result into view without taking focus away from keyboard users.
  useEffect(()=>{
    if (!localRoot && !focus) return
    const el = map.current
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({block:'start'})
  },[localRoot,focus])
  const scope = custom ? 'file' : String(size)
  const fixture = useMemo(()=>custom && uploaded ? uploaded : network(size),[custom,uploaded,size])
  const [theme,setTheme] = useState<WorkspaceTheme>('default')
  const tokens = useMemo(()=>workspaceTokens(theme, true, theme === 'default' ? {
    layerColors:palette, accent:'#087d6a', active:'#dcf7ed', background:'#fbfdfd', grid:'#dfebf0',
    text:'#152f42', muted:'#446773', edge:'#7796a9', border:'#b7d5d1',
  } : {}),[theme])
  const colors = tokens.layerColors
  const layout = useLayout(fixture,mode)
  const data = useMemo(()=> {
    if (!changes.size) return fixture.data
    return { ...fixture.data, nodes:fixture.data.nodes.map(n => {
      const label = changes.get(scope + '/' + n.id)
      if (!label) return n
      return {...n,label:typeof n.label === 'object' ? {...n.label,'zh-CN':label} : label}
    }) }
  },[changes,fixture,scope])
  const layers = data.layers
  const info = useMemo(()=>{
    const all = new Map(data.nodes.map(n=>[n.id,{node:n,incoming:0,outgoing:0}]))
    for(const r of data.relations) {
      all.get(r.source)!.outgoing++
      all.get(r.target)!.incoming++
    }
    return all
  },[data])
  const index = useMemo(()=>createNeighborhoodIndex(data),[data])
  const selected = info.get(id)!
  const layer = layers.findIndex(l=>l.id===selected.node.layer)
  const results = useMemo(()=>query.trim() ? searchNodes(data,{query,limit:6,locale:'zh-CN'}) : null,[query,data])
  const subgraph = useMemo(()=>{
    if(!localRoot) return null
    const result = index.query({root:localRoot, direction:'both',maxHops:1,maxNodes:compact ? 7 : 12})
    if (result.data.relations.length > 200) {
      result.data.relations = result.data.relations.slice(0,200)
      result.truncated = true
    }
    return result
  },[localRoot,index,compact])
  const positionKey = [scope,localRoot,localMode,compact].join('/')
  const nameOf = (key:string) => pickText(info.get(key)?.node.label,'zh-CN') || key
  const view = useMemo<WorkspaceView | undefined>(()=> {
    if (!subgraph) return undefined
    let positions = moved.get(positionKey)
    if (!positions) {
      positions = layoutWorkspace(subgraph.data,{mode:localMode,root:localRoot})
      if (compact) {
        for (const p of positions.values()) {
          p.x *= 0.52
          p.y *= 0.86
        }
      }
    }
    const nodeStyles: WorkspaceView['nodeStyles'] = new Map()
    for (const node of subgraph.data.nodes) {
      const i = layers.findIndex(l=>l.id===node.layer)
      nodeStyles.set(node.id,{icon:custom ? 'auto' : i===2 ? 'database' : i===3 ? 'cloud' : i===1 ? 'app' : 'service',
        color:colors[i%colors.length],template:'card'})
    }
    const edgeStyles = new Map<string,{ color:string,flow:'normal' }>()
    for (const edge of subgraph.data.relations) {
      if (edge.source===localRoot || edge.target===localRoot) {
        edgeStyles.set(relationId(edge), {color:tokens.accent,flow:'normal'})
      }
    }
    return {positions,nodeStyles,edgeStyles,theme}
  },[subgraph,localRoot,localMode,positionKey,moved,compact,custom,layers,tokens,colors,theme])
  function choose(node:string) {
    setId(node)
    setQuery('')
    setNotice('')
  }
  function locate(node:string) {
    choose(node)
    setLocalRoot(undefined)
    setFocus(prev=>({id:node,seq:(prev?.seq ?? 0)+1}))
  }
  function overview() {
    setLocalRoot(undefined)
    setFocus(undefined)
    setNotice('')
    setQuery('')
    setFailure('')
  }
  function switchTo(input?:FileGraph) {
    overview()
    setMetrics(undefined)
    setCustom(!!input)
    setMode(input && !input.positions.size ? 'layered' : 'domain')
    setId(input ? input.data.nodes[0].id : base(size))
  }
  async function openGraph(next?:File) {
    if (!next || loading) return
    setLoading(true)
    setFailure('')
    try {
      if (next.size>MAX_BYTES) throw new Error('文件超过 16 MiB。')
      const parsed = readOverviewInput(await next.text())
      if (uploaded && [...changes.keys(), ...moved.keys()].some(k=>k.startsWith('file/')) &&
        !window.confirm('替换当前文件将清除本页对该文件的修改。继续打开新文件？')) return
      setChanges(prev=>new Map([...prev].filter(([key])=>!key.startsWith('file/'))))
      setMoved(prev=>new Map([...prev].filter(([key])=>!key.startsWith('file/'))))
      setUploaded(parsed)
      setFileVersion(current=>current+1)
      switchTo(parsed)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '文件读取失败')
    } finally {setLoading(false)}
  }
  function rename(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = String(new FormData(event.currentTarget).get('label') ?? '').trim()
    if(!value) return setNotice('名称不能为空')
    const next = new Map(changes)
    next.set(scope+'/'+id,value)
    setChanges(next)
    setNotice('名称已同步到本页全图')
  }
  function move(positions:Positions|null) {
    const next = new Map(moved)
    if(positions) next.set(positionKey,positions)
    else next.delete(positionKey)
    setMoved(next)
    setNotice(positions ? '已记录局部布局' : '已恢复自动布局')
  }
  function download(full=false) {
    if(!full && (!subgraph || !view)) return
    const snapshot = full ? data : createGraphWorkspace(subgraph!.data,view!)
    const a = document.createElement('a')
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'}))
    a.href=url
    a.download=full ? 'full-graph-v2.json' : 'neighborhood-'+localRoot!.replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,48)+'.json'
    a.click()
    window.setTimeout(()=>URL.revokeObjectURL(url),1500)
    if (!full) setNotice('已请求下载局部工作区')
  }
  return <section className="lg">
    <div className="tp-heading">
      <div><h1>{localRoot ? '局部关系编辑' : custom ? '图谱全景' : '服务依赖全景'} <small>{custom ? '本地文件' : '模拟数据'}</small></h1>
        <p>{subgraph ? <>1 跳邻域
          <b>·</b> {subgraph.nodes.length} 个节点 <b>·</b> {subgraph.data.relations.length} 条关系</>
          : <>{num(data.nodes.length)} 个节点 <b>·</b> {num(data.relations.length)} 条关系 <b>·</b> {custom ? layers.length+' 个图层' : domains.length+' 个业务域'}</>}</p></div>
      {localRoot ? <div className="tp-actions">
        <button className="tp-btn" onClick={overview}>返回全图</button>
        <button className="tp-btn tp-primary" onClick={()=>download()}>下载局部工作区</button></div>
        : <div className="lg-actions">{!custom && <div className="lg-sizes" role="group" aria-label="图谱规模">
          {sizes.map(n=><button key={n} aria-pressed={size===n} onClick={()=>{
            if(n!==size) {overview();setMetrics(undefined);setSize(n);setId(base(n))}
          }}>{num(n)} 点</button>)}
        </div>}
        {uploaded && <button className="tp-btn" onClick={()=>switchTo(custom ? undefined : uploaded)}>{custom ? '返回示例' : '我的图谱'}</button>}
        {custom && <button className="tp-btn" title="包含全图属性，不含画布样式" onClick={()=>download(true)}>下载全图 JSON</button>}
        <input hidden type="file" ref={file} accept=".json,application/json" aria-label="本地图谱文件"
          onChange={e=>{const next=e.target.files?.[0]; e.target.value=''; void openGraph(next)}} />
        <button className="tp-btn tp-primary" title="导入 v2 图谱或 v1 工作区，最多 16 MiB" disabled={loading}
          onClick={()=>file.current?.click()}>{loading ? '读取中…' : '导入 JSON'}</button>
        </div>}
    </div>
    {failure && <div className="lg-error" role="alert">{failure} 当前图谱已保留。<button onClick={()=>setFailure('')}>关闭</button></div>}
    <div className="tp-layout">
      <section className="tp-map" ref={map}>
        <div className="tp-tools">
          <select aria-label="画布主题" value={theme} onChange={e=>setTheme(e.target.value as WorkspaceTheme)}>
            {Object.entries(themes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select>
          {localRoot ? <>
            <LayoutSelect value={localMode} local change={v=>{if(v!=='domain') {setLocalMode(v);setNotice('')}}} />
            <span className="lg-muted">可拖动节点调整布局</span></> : <>
            <LayoutSelect value={mode} custom={custom ? !!fixture.positions.size : undefined} change={v=>{if(v!==mode){setMode(v);setMetrics(undefined);overview()}}}/>
            <div className="tp-switches">
              <button role="switch" aria-checked={edges} onClick={()=>setEdges(!edges)}>连线<i/></button>
              <button role="switch" aria-checked={labels} onClick={()=>setLabels(!labels)}>名称<i/></button>
            </div>
          </>}
        </div>
        <div className="tp-scene">
          {subgraph ? <WorkspaceCanvas key={positionKey} light locale="zh-CN" data={subgraph.data} view={view}
            tokens={tokens} readOnly={false} selectedIds={[id]} onSelect={ids=>choose(ids.at(-1) ?? localRoot!)}
            onPositions={move} onEdge={eid=>{
              const r=subgraph.data.relations.find(link=>relationId(link)===eid)
              if(r) setNotice(nameOf(r.source)+' → '+nameOf(r.target))
            }}
            renderNode={compact ? ({name,node})=><g textAnchor="middle"><text y="-2" fontSize="12" fontWeight="600">{Array.from(name).slice(0,6).join('')}</text>
              <text y="14" fontSize="10" fill={tokens.muted}>{Array.from(node.id).slice(-10).join('')}</text></g> : undefined}
            renderBadge={({node}) => node.id === localRoot
              ? <g><circle r="10" fill={tokens.accent} stroke="#fff" strokeWidth="2"/><path d="M-4 0h8M0-4v8" stroke="white" strokeWidth="1.5"/></g> : null}
            renderEdgeLabel={({label,near,width}) => near && !compact ? <g>
              <rect x={-width/2} y="-9" width={width} height="18" rx="5" stroke={tokens.border}/>
              <text y="4" textAnchor="middle">{Array.from(label).slice(0,4).join('')}</text>
            </g> : null}/>
          : !layout ? <div className="lg-pending" role="status">正在计算布局…</div>
          : <WorkspaceOverview key={custom ? 'file-'+fileVersion : size} light locale="zh-CN" data={data} tokens={tokens}
              positions={layout.positions}
              layout={mode==='domain' ? undefined : {mode}}
              selectedId={id} onSelect={choose} focusId={focus?.id} focusKey={focus?.seq}
              showLabels={labels} showEdges={edges} onMetrics={setMetrics} />}
        </div>
        <div className="lg-legend">
          {layers.slice(0,6).map((l,i)=><span key={l.id}><i style={{background:colors[i%colors.length]}}/>{pickText(l.name,'zh-CN')||l.id}</span>)}
          {layers.length>6 && <span>另 {layers.length-6} 层</span>}
          <span>{localRoot ? 'SVG' : 'Canvas 2D'}</span>
        </div>
      </section>
      <aside className="tp-aside lg-info" aria-label="节点和性能">
        {!localRoot && <div className="lg-search">
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.65"
            aria-hidden="true"><circle cx="8.5" cy="8.5" r="6"/><path d="m13 13 5 5"/></svg>
          <input type="search" aria-label="查找全图节点" placeholder="查找节点名称或 ID" value={query}
            onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
              if(e.key==='Escape') setQuery('')
              if(e.key==='Enter' && results?.hits.length && !e.nativeEvent.isComposing) locate(results.hits[0].id)
            }}/>
          {results && <div className="lg-results">
            <p role="status">{results.total ? '共 '+num(results.total)+' 项'+(results.total>6 ? '，显示前 6 项' : '') : '没有匹配的节点'}</p>
            {results.hits.map(n=><button key={n.id} className="tp-link" onClick={()=>locate(n.id)}>
              {n.label}<span>{n.id}</span>
            </button>)}
          </div>}
        </div>}
        <div className="lg-detail">
          <div className="lg-layer"><i style={{background:colors[layer%colors.length]}}/>{pickText(layers[layer].name,'zh-CN')||layers[layer].id}
            {!custom && <><b>·</b> {String(selected.node.attrs?.domain)}域</>}</div>
          <h3>{nameOf(id)}</h3>
          <code>{id}</code>
          <div className="lg-counts"><span>入向 <strong>{selected.incoming}</strong></span><span>出向 <strong>{selected.outgoing}</strong></span></div>
          {localRoot ? <form key={id} onSubmit={rename}>
            <label>节点名称<input name="label" required maxLength={120} defaultValue={nameOf(id)}/></label>
            <button className="tp-btn tp-primary">应用名称</button>
          </form> : <div className="tp-actions">
            <button className="tp-btn" onClick={()=>locate(id)}><Target/>定位节点</button>
            <button className="tp-btn tp-primary" onClick={()=>{
              setCompact(window.innerWidth < 620)
              setQuery('')
              setLocalRoot(id)
              setNotice('')
            }}>局部编辑</button>
          </div>}
        </div>
        {localRoot ? <div className="tp-section lg-neighbors">
          <h4>可编辑节点 <span>{subgraph!.nodes.length}</span></h4>
          <div role="status">{notice || (subgraph!.truncated ? '仅展示部分邻域。' : '')+'修改在本页生效，下载可保留副本。'}</div>
          <div className="lg-local-list">{subgraph!.nodes.map(n=><button className="tp-link" key={n.id}
            aria-pressed={id===n.id} onClick={()=>choose(n.id)}>{nameOf(n.id)}<span>{n.distance===0?'中心':'1 跳'}</span></button>)}</div>
        </div> : <div className="tp-section lg-metrics" data-engine={layout?.engine} data-metrics={metrics && layout && JSON.stringify({...metrics,engine:layout.engine,elapsed:layout.elapsed})}>
          <h4><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M1 11h4l3-7 4 12 3-8 2 3h2"/></svg>渲染性能</h4>
          <dl>
            <div><dt>视口节点</dt><dd data-stat="nodes">{metrics ? num(metrics.visibleNodes) : '—'}</dd></div>
            <div><dt>绘制连线</dt><dd data-stat="edges">{metrics ? num(metrics.drawnEdges) : '—'}</dd></div>
            <div><dt>场景准备</dt><dd data-stat="layout">{metrics ? metrics.layoutMs.toFixed(1) : '—'} <small>ms</small></dd></div>
            <div><dt>本帧绘制</dt><dd data-stat="draw">{metrics ? metrics.drawMs.toFixed(1) : '—'} <small>ms</small></dd></div>
          </dl>
          <div className="lg-engine" role="status">{layout ? layout.engine==='preset' ? '预设坐标' : layout.engine==='worker' ? 'Web Worker 布局' : '主线程布局' : '正在计算布局'}
            {!!layout?.elapsed && <b>{layout.elapsed.toFixed(1)} ms</b>}</div>
          <p>{layout?.elapsed ? '布局含启动与通信。' : ''}绘制耗时仅计 CPU，不含显卡显示时间。</p>
        </div>}
      </aside>
    </div>
  </section>
}
