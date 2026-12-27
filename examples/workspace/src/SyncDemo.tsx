import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  createGraphWorkspace, mergeGraphWorkspaces, pickText, readGraphWorkspace,
  type GraphWorkspace, type WorkspaceMergeConflict, type WorkspaceSyncState,
} from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import { initialPositions } from './sample'
import { connectWorkspace, type Connection, type Controls } from './sync-store'
import './sync.css'

const icons = {
  retry:'M20 11a8 8 0 1 0-2 6M20 4v7h-7',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  save:'M4 3h12l4 4v14H4zM8 3v6h8V3M8 21v-8h8v8',
  edit:'m4 16 12-12q2-2 4 0t0 4L8 20l-5 1zM14 20h7',
  cloud:'M6 18a4.5 4.5 0 0 1 0-9 6.5 6.5 0 0 1 12.6.7A4.2 4.2 0 0 1 18 18H6Z',
  split:'M5 20V8M2 11l3-3 3 3M5 16q12 0 12-8V3M14 6l3-3 3 3',
  open:'M13 4h7v7M20 4 10 14M10 5H4v15h15v-6',
  check:'m4 12 5 5L20 6',
}
function Icon({name}:{name:keyof typeof icons}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
}
const revision=(version:string)=>version.replace(/^"|"$/g,'')
const names:Record<string,string>={nodes:'节点',label:'节点名称','attrs.owner':'负责团队',positions:'节点坐标',routing:'连线',theme:'主题'}
function describe(conflict:WorkspaceMergeConflict) {
  const key=conflict.field ?? conflict.section
  return [conflict.id,names[key] ?? key].filter(Boolean).join(' · ')
}
function print(value:unknown) {
  return value===undefined ? '未设置' : typeof value==='string' ? value || '（空）' : JSON.stringify(value)
}

function Changes({base,file,title}:{base:GraphWorkspace,file:GraphWorkspace,title:string}) {
  const rows:string[]=[]
  for(const n of file.data.nodes) {
    const old=base.data.nodes.find(v=>v.id===n.id)
    const label=pickText(n.label,'zh-CN') ?? n.id
    if (n.label!==old?.label) rows.push(n.id+' · '+label)
    if (old?.attrs?.owner!==n.attrs?.owner) rows.push(label+' · 负责团队改为 '+print(n.attrs?.owner))
  }
  if(JSON.stringify(base.positions)!==JSON.stringify(file.positions)) rows.push('节点布局已调整')
  return <div><small>{title}</small>{rows.map((row,i)=><div key={i}>{row}</div>)}</div>
}

function Differences({state,resolve,disabled}:{
  state:WorkspaceSyncState, resolve:(choice:GraphWorkspace)=>void, disabled:boolean,
}) {
  const [choices,setChoices]=useState(new Map<string,'local'|'remote'>())
  const remote=state.remote!
  const result=useMemo(()=>mergeGraphWorkspaces(state.base.workspace,state.local,remote.workspace,choices),[state,remote,choices])
  return <section className="sc-review" aria-label="版本比较">
    <div className="sc-row"><h2><Icon name="split"/>对比更改</h2>
      <span>基准 {revision(state.base.version)}　→　共享 {revision(remote.version)}</span>
    </div>
    <p>{result.conflicts.length ? '同一处有不同修改，请逐项选择。其他修改将自动合并。' : '修改互不冲突，可以同时保留双方的更改。'}</p>
    {!result.conflicts.length && <div className="sc-summary">
      <Changes title="本地修改" base={state.base.workspace} file={state.local}/>
      <Changes title="共享修改" base={state.base.workspace} file={remote.workspace}/>
    </div>}
    {result.conflicts.map(item=><div className="sc-compare" key={item.key}>
      <div><strong>{describe(item)}</strong><small>原值　{print(item.base)}</small></div>
      {(['local','remote'] as const).map(side=><button key={side} disabled={disabled} aria-pressed={choices.get(item.key)===side}
        onClick={()=>setChoices(new Map(choices).set(item.key,side))}>
        <span>{side==='local'?'本地修改':'共享修改'}{choices.get(item.key)===side && <Icon name="check"/>}</span>{print(item[side])}
      </button>)}
    </div>)}
    {result.invalid && <p role="alert">合并结果存在无效引用，请调整选择，或先导出本地副本再采用共享版本。</p>}
    <div className="sc-row sc-decide">
      <p>应用后仍需手动保存。</p>
      <button className="tp-btn" disabled={disabled} onClick={()=>{
        if (window.confirm('将放弃当前本地修改并载入共享版本。需要保留时请先导出副本。确定继续？')) resolve(remote.workspace)
      }}>采用共享版本</button>
      <button className="tp-btn tp-primary" disabled={disabled || !result.workspace}
        onClick={()=>result.workspace && resolve(result.workspace)}>应用合并</button>
    </div>
  </section>
}

function download(documentToSave:GraphWorkspace) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(documentToSave)],{type:'application/json'}))
  const link=document.createElement('a')
  link.href=url
  link.download='payment-draft.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1500)
}

export function SyncDemo() {
  const http=new URLSearchParams(location.search).get('store')==='http'
  const controls=useRef<Controls>({offline:false,readOnly:false})
  const [attempt,setAttempt]=useState(0)
  const [connection,setConnection]=useState<Connection>()
  const [error,setError]=useState(false)
  useEffect(()=>{
    let active=true, current:Connection|undefined
    // Strict Mode may cancel the first mount before it actually starts.
    queueMicrotask(async ()=>{
      if (!active) return
      try {
        const c=await connectWorkspace(controls.current,http)
        if (!active) return c.close()
        current=c
        setConnection(c)
      } catch { if (active) setError(true) }
    })
    return ()=>{active=false; current?.close()}
  },[http,attempt])
  if (!connection) return <section className="sc-pending">
    <p role="status">{error?'无法打开工作区。请检查示例服务和浏览器存储，再重试。':'正在读取共享版本…'}</p>
    {error && <button className="tp-btn" onClick={()=>{setError(false);setAttempt(n=>n+1)}}>重新连接</button>}
  </section>
  return <DocumentPanel connection={connection} controls={controls.current}/>
}

function DocumentPanel({connection,controls}:{connection:Connection,controls:Controls}) {
  const {sync,mode}=connection
  const [state,setState]=useState(()=>sync.snapshot())
  const [id,setId]=useState('payment')
  const [offline,setOffline]=useState(controls.offline)
  const [readOnly,setReadOnly]=useState(controls.readOnly)
  const [draftOk,setDraftOk]=useState(true)
  const [notice,setNotice]=useState(connection.damaged?'草稿损坏，已单独备份原文并载入共享版本。':connection.recovered?'已恢复本页草稿。刷新共享版本后可继续保存。':'')
  const [peerBusy,setPeerBusy]=useState(false)
  const [phone,setPhone]=useState(false)
  const scene=useRef<HTMLDivElement>(null)
  const changed=state.dirty
  const busy=peerBusy || state.status==='saving' || state.status==='loading'
  const blocked=!!state.remote || readOnly
  const {data,view}=useMemo(()=>readGraphWorkspace(state.local),[state.local])
  const displayPositions=useMemo(()=>new Map([...initialPositions(phone),...view.positions]),[phone,view])
  const node=data.nodes.find(n=>n.id===id) ?? data.nodes[0]
  const label=pickText(node.label,'zh-CN') ?? node.id
  const owner=String(node.attrs?.owner ?? '')
  const status=state.status==='saving'?'正在保存':state.status==='loading'?'正在检查':state.remote?'版本冲突':
    state.status==='denied'?'写入被拒绝':state.status==='error'?'同步失败':changed?'尚未保存':'已同步'
  // Attach before the first input event can reach the form.
  useLayoutEffect(()=>sync.subscribe(()=>{
    const next=sync.snapshot()
    setDraftOk(connection.keep(next))
    setState(next)
  }),[connection,sync])
  useEffect(()=>{
    const el=scene.current!
    const resize=()=>setPhone(el.clientWidth<580)
    resize()
    const observer=new ResizeObserver(resize)
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  function changeName(key:'name'|'owner',value:string) {
    if(blocked) return
    const latest=sync.snapshot().local
    const nodes=latest.data.nodes.map(n=>n.id!==node.id?n:key==='name'?{...n,label:value}:{...n,attrs:{...n.attrs,owner:value}})
    sync.edit({...latest,data:{...latest.data,nodes}})
    setNotice('')
  }
  async function request(save:boolean) {
    setNotice('')
    if (save) await sync.save()
    else await sync.refresh()
    const result=sync.snapshot()
    if(result.status==='ready') setNotice(save?(result.dirty?'上一版已保存，仍有新的修改。':'已保存到共享工作区。'):'已检查共享版本。')
  }
  async function simulatePeer() {
    if (busy || blocked || offline || mode==='http') return
    setPeerBusy(true)
    try {
      const {version,workspace}=await connection.storage.load()
      const other=workspace.data.nodes.find(n=>n.id===node.id)!
      const before=pickText(other.label,'zh-CN') ?? other.id
      other.label=before.endsWith(' · 灰度')?before.slice(0,-5):before+' · 灰度'
      const result=await connection.storage.save(workspace,version)
      setNotice(result.status==='saved'?'另一位编辑者更新了节点名称。点击刷新版本即可对比。':'共享版本已变化，请刷新版本。')
    } catch {setNotice('未能模拟写入，请检查存储。')}
    finally {setPeerBusy(false)}
  }
  const currentUrl=new URL(location.href)
  currentUrl.hash='sync'
  const hint=state.status==='denied'?'当前服务拒绝写入。修改仍在本地，可导出副本。':
    state.status==='error'?'连接中断或响应无效。已保留本地内容，请检查连接后重试。':
    notice || (offline?'模拟离线期间可继续编辑，恢复连接后请手动保存。':'点选卡片修改名称或团队，也可以拖动卡片调整布局。')
  return <div className="sc">
    <div className="tp-heading">
      <div><h1>支付链路工作区 <small>{mode==='http'?'HTTP 服务':mode==='indexedDB'?'浏览器共享':'临时内存'}</small></h1>
        <p>{data.nodes.length} 个节点 <b>·</b> {data.relations.length} 条关系 <b>·</b> 示例数据</p>
      </div>
      <div className="tp-actions">
        <button className="tp-btn" onClick={()=>download(state.local)}><Icon name="download"/>导出副本</button>
        <button className="tp-btn" disabled={busy || offline} onClick={()=>request(false)}><Icon name="retry"/>刷新版本</button>
        <button className="tp-btn tp-primary" disabled={blocked || busy || !changed} onClick={()=>request(true)}>
          <Icon name="save"/>{state.status==='error' && changed?'重试保存':'保存版本'}</button>
      </div>
    </div>
    {state.remote && <Differences key={state.remote.version} state={state} disabled={busy || readOnly}
      resolve={workspace=>{sync.resolve(workspace);setNotice(sync.snapshot().dirty?'合并完成，请保存新版本。':'已载入共享版本。')}}/>}
    <div className="tp-layout">
      <section className="tp-map">
        <div className="sc-bar sc-row"><span className="sc-version"><Icon name="cloud"/>基准版本 <code>{revision(state.base.version)}</code></span>
          <span className="sc-state" data-warn={!!state.remote || changed || state.status!=='ready'} role="status">{status}</span>
          <span className="sc-draft">{!draftOk?'草稿存储不可用，请导出':changed?'草稿已暂存于本页':'无待提交修改'}</span>
        </div>
        <div className="tp-scene" ref={scene}>
          <WorkspaceCanvas data={data} locale="zh-CN" light readOnly={blocked} snap
            view={{...view,positions:displayPositions}}
            selectedIds={[node.id]} onSelect={ids=>{if(ids.length)setId(ids.at(-1)!)}}
            onPositions={updates=>{
              if (blocked) return
              // Save moved cards only. Concurrent first drags of different nodes must merge.
              const latest=readGraphWorkspace(sync.snapshot().local)
              const positions=updates ? new Map(latest.view.positions) : new Map()
              for(const [key,point] of updates ?? []) {
                const old=displayPositions.get(key)
                if (!old || old.x!==point.x || old.y!==point.y) positions.set(key,point)
              }
              sync.edit(createGraphWorkspace(latest.data,{...latest.view,positions}))
              setNotice('')
            }}/>
        </div>
        <div className="sc-footer" aria-live="polite">{hint}</div>
      </section>
      <aside className="sc-side">
        <section>
          <h2><Icon name="edit"/>节点属性<code>{node.id}</code></h2>
          <label>节点名称<input disabled={blocked} maxLength={48} value={label} onChange={e=>changeName('name',e.target.value)}/></label>
          <label>负责团队<input disabled={blocked} maxLength={48} value={owner} onChange={e=>changeName('owner',e.target.value)}/></label>
        </section>
        <section>
          <h2><Icon name="split"/>同步演练</h2>
          <div className="tp-switches">
            <button role="switch" aria-checked={offline} disabled={busy} onClick={()=>{controls.offline=!offline;setOffline(!offline);setNotice('')}}>模拟离线<i/></button>
            <button role="switch" aria-checked={readOnly} disabled={busy} onClick={()=>{controls.readOnly=!readOnly;setReadOnly(!readOnly);setNotice('')}}>只读模式<i/></button>
          </div>
          {mode!=='http' && <button className="tp-btn" disabled={busy || blocked || offline} onClick={simulatePeer}>模拟他人修改</button>}
          <p>{mode==='http'?'在另一页保存不同修改，再回到本页刷新或保存。':mode==='indexedDB'?
            '先修改节点名称，再模拟他人修改。刷新版本查看双方改动。此操作会更新本机共享示例。':'浏览器共享存储不可用，刷新会丢失已保存的版本。请导出副本。'}</p>
          {mode!=='memory' && <a href={currentUrl.href} target="_blank" rel="noopener"><Icon name="open"/>另开一页编辑</a>}
        </section>
      </aside>
    </div>
  </div>
}
