import { useEffect, useMemo, useRef, useState } from 'react'
import {
  createAnalysisIndex, createGraphEditor, createGraphWorkspace, createWorkspaceHistory,
  readGraphWorkspace, relationId, type GraphWorkspace, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import { WorkspaceCanvas, type WorkspaceNodeRenderProps } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import { historyOf, initialPositions, kinds, services, start, type Service } from './sample'
import './style.css'
import { LargeGraph } from './LargeGraph'
import { SyncDemo } from './SyncDemo'

const paths = {
  app:'M5 4h14v16H5z M5 9h14 M10 9v11',
  storage:'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
  gateway:'M3 8h17l-4-4M21 16H4l4 4',
  service:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  stream:'M3 10v4M7.5 6v12M12 3v18M16.5 8v8M21 10v4',
  code:'m7 6-5 6 5 6m10-12 5 6-5 6M14 3l-4 18',
  graph:'M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4M5 16v-4h14v4',
  save:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  undo:'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
  redo:'m15 4 6 6-6 6m6-6H10a6 6 0 0 0-6 6v3',
  eye:'M2 12Q12-4 22 12 12 28 2 12zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  edit:'m4 16 12-12q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',
  copy:'M9 9h12v12H9zM15 6V3H3v12h3',
  alert:'M12 3 2 21h20zM12 10v4m0 3v.25',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
}
function Icon({ name, size = 17 }: { name: keyof typeof paths, size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d={paths[name]} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
}

const palette = {
  app:['#2861cf','#e7efff'], gateway:['#6a46cd','#f0ebff'], service:['#007c6a','#ddf6f0'],
  storage:['#40608a','#e9f0fa'], stream:['#a16c13','#fff1cf'],
}
function NodeCard({ node, name, width, small, incident }: WorkspaceNodeRenderProps & { incident: boolean }) {
  const s = services[node.id]
  const p95 = historyOf(node.id, incident).at(-1)!
  const slow = p95 > 200
  const [ink, bg] = slow ? ['#b44905','#fff0da'] : palette[s.kind]
  const left = -width / 2
  const x = left + (small ? 9 : 52)
  return <g>
    {!small && <g transform={`translate(${left + 12} -15)`}>
      <rect width="30" height="30" fill={bg} rx="8" />
      <path d={paths[s.kind]} transform="translate(5 5) scale(.83)" stroke={ink} strokeWidth="1.9" fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </g>}
    <text x={x} y="-2" fontSize={small ? 12 : 14} fontWeight="650" fill="#132d42">{name}</text>
    <circle cx={x+3} cy="12" r="3" fill={slow ? '#e47813' : '#128473'} />
    <text x={x+11} y="16" fontSize={small ? 10.8 : 12} fill={slow ? '#ac4400' : '#526477'}>{p95} ms</text>
  </g>
}

function Trend({ samples, slow }: { samples: number[], slow: boolean }) {
  const max = Math.ceil(Math.max(...samples) * 1.12 / 10) * 10
  const points = samples.map((v, i) => [8 + 18*i, 86 - v/max*73])
  const line = 'M' + points.map(p => p.join(' ')).join('L')
  const y = 86 - 200/max*73
  return <div className="tp-trend">
    <svg viewBox="0 0 268 94" role="img" aria-label={'最近 15 分钟 P95 延迟，单位毫秒，' + samples.join('、')}>
      {[14,50,86].map(y => <path key={y} d={'M8 '+y+'h252'} stroke="#dce5eb" strokeDasharray="3 3" />)}
      {slow && <g><path d={'M8 '+y+'h252'} stroke="#cf7d34" strokeDasharray="5 4" />
        <text x="8" y={y-5} fill="#9b520d" fontSize="10">阈值 200 ms</text></g>}
      <path d={line+'V86H8Z'} fill="currentColor" fillOpacity=".09" />
      <path d={line} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" fill="none" />
      <circle cx="260" cy={points.at(-1)![1]} r="4" fill="currentColor" stroke="white" strokeWidth="1.5" />
    </svg>
    <div><span>15 分钟前</span><span>当前</span></div>
  </div>
}

function ServiceTitle({ id }: { id: string }) {
  const s: Service = services[id]
  return <div className="tp-service">
    <span style={{color:palette[s.kind][0],background:palette[s.kind][1]}}><Icon name={s.kind} size={22} /></span>
    <div><h3>{s.name}</h3><code>{id}</code></div>
  </div>
}

const demos = {
  'React · SVG': `import { useState } from 'react'
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import type { StrataData } from 'dtjoy-graph/headless'
import 'dtjoy-graph/react/workspace.css'

export function Preview({ data }: { data: StrataData }) {
  const [ids, setIds] = useState<string[]>([])
  return <WorkspaceCanvas data={data} locale="zh-CN" light
    style={{ height: 480 }} selectedIds={ids}
    onSelect={setIds} readOnly />
}`,
  'React · Canvas': `import { WorkspaceOverview } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import type { StrataData } from 'dtjoy-graph/headless'

export function FullGraph({ data }: { data: StrataData }) {
  return <WorkspaceOverview data={data} light locale="zh-CN"
    style={{ height: 560 }} layout={{ mode: 'layered' }}
    onSelect={id => console.log(id)}
    onMetrics={({ drawMs }) => console.log(drawMs)} />
}`,
  'Vue 3 · SVG': `<script setup lang="ts">
import { WorkspaceCanvas, workspaceTokens } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import type { StrataData } from 'dtjoy-graph/headless'
defineProps<{ data: StrataData }>()
const tokens = workspaceTokens('ocean', true)
</script>

<template>
  <WorkspaceCanvas :data="data" locale="zh-CN"
    :tokens="tokens" style="height:480px" />
</template>`,
  'Vue 3 · WebGL': `<script setup lang="ts">
import { StrataCanvas } from 'dtjoy-graph/vue'
import type { StrataData } from 'dtjoy-graph/headless'
defineProps<{ data: StrataData }>()
</script>

<template>
  <StrataCanvas :data="data" style="height: 480px"
    :options="{ locale: 'zh-CN' }">
    <template #fallback>无法创建 3D 画布</template>
  </StrataCanvas>
</template>`,
  '工作区历史': `import { createWorkspaceHistory, createGraphWorkspace,
  type StrataData } from 'dtjoy-graph/headless'

export function startSession(data: StrataData) {
  const h = createWorkspaceHistory(createGraphWorkspace(data))
  const next = h.snapshot()
  next.theme = 'ocean'
  h.commit(next, h.revision)
  // 保存前记录版本，持久化成功后调用 h.markSaved(revision)
  return h
}`,
}
function Guide() {
  const [tab, setTab] = useState<keyof typeof demos>('React · SVG')
  const [copied,setCopied] = useState('')
  const code = useRef<HTMLElement>(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(demos[tab])
      setCopied('已复制')
    } catch {
      const range = document.createRange()
      range.selectNodeContents(code.current!)
      const s = window.getSelection()
      s?.removeAllRanges()
      s?.addRange(range)
      setCopied('已选中，请手动复制')
    }
  }
  const rows = tab === 'React · SVG'
    ? [['data / view','传入图数据和可选的坐标与样式。替换引用来更新画面。'],['readOnly','默认只读。拖动和连线需要显式开启编辑。'],['onPositions / onConnect','宿主接收坐标或起止节点，检查业务规则后再提交。'],['renderNode','以卡片中心为原点绘制 SVG 内容。']]
    : tab === 'React · Canvas'
    ? [['layout / positions','可选分层、径向和网格布局，或传入自定义位置。'],['focusId / focusKey','定位节点，再次定位同一个节点时递增 focusKey。'],['onMetrics','接收本次绘制耗时、布局耗时、视口内节点和已绘连线数量。'],['onSelect','选中后用邻域查询提取可编辑子图。']]
    : tab === 'Vue 3 · SVG'
    ? [['data / positions','用新的图或 Map 更新节点与坐标。'],['readOnly','默认只读。设为 false 后可以拖动或用方向键移动节点。'],['@positions','接收可见节点的新坐标，null 表示恢复布局。'],['#node','用 SVG 插槽定制节点内容。']]
    : tab === 'Vue 3 · WebGL'
    ? [['data','传入 v2 图数据，替换对象更新画布。'],['options / plugins','初始化时生效。更换 key 可重建实例。'],['@ready','实例创建完成，异步布局另等 strata.ready()。'],['#fallback','在不支持 WebGL 的环境显示替代内容。']]
    : [['commit(next, revision)','提交完整工作区。修订号过期会被拒绝。'],['canChange','同步返回 true 才放行。撤销与重做也重新检查。'],['undo / redo','恢复数据和样式，修订号继续递增。'],['markSaved(revision)','确认当前修订已保存，旧响应无法清除新修改。']]
  return <section className="tp-guide">
    <h1>组件接入</h1>
    <p>用 Canvas 浏览整图，用 SVG 编辑局部关系。三维场景由 Three.js 渲染。</p>
    <div className="tp-pills">{(Object.keys(demos) as (keyof typeof demos)[]).map(key =>
      <button key={key} aria-pressed={tab===key} onClick={() => {setTab(key);setCopied('')}}>{key}</button>)}</div>
    <div className="tp-docs"><div className="tp-code">
      <div><span>{tab.startsWith('Vue') ? 'Preview.vue' : tab === '工作区历史' ? 'session.ts' : 'Preview.tsx'}</span>
        <button onClick={copy}><Icon name="copy" size={15} />{copied || '复制代码'}</button></div>
      <pre><code ref={code}>{demos[tab]}</code></pre></div>
      <dl>{rows.map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    </div>
  </section>
}

function exportFile(snapshot: GraphWorkspace) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], {type:'application/json'}))
  a.href = url
  a.download = 'payment-topology.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export default function Topology() {
  const [panel, setPanel] = useState(() => {
    if (typeof location==='undefined') return 'preview'
    const name=location.hash.slice(1) || new URLSearchParams(location.search).get('panel')
    return name==='sync' || name==='scale' || name==='guide' ? name : 'preview'
  })
  function changePanel(next:string) {
    // Keep the selected demo on reload so a saved tab draft can be restored.
    const url=new URL(location.href)
    url.hash=next
    try { window.history.replaceState(null,'',url.href) } catch { /* restricted file URL */ }
    setPanel(next)
  }
  const [hasSync, setHasSync] = useState(panel === 'sync')
  const [hasScale, setHasScale] = useState(panel === 'scale')
  const [editing, setEditing] = useState(false)
  const role = useRef(false)
  const [history] = useState(() => createWorkspaceHistory(start, { canChange: () => role.current }))
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState(['payment'])
  const [link,setLink] = useState<string>()
  const [incident,setIncident] = useState(true)
  const [motion,setMotion] = useState(true)
  const [notice,setNotice] = useState('')
  const [phone,setPhone] = useState(false)
  const scene = useRef<HTMLDivElement>(null)
  const { data,view } = useMemo(() => readGraphWorkspace(history.snapshot()), [history,revision])
  const index = useMemo(() => createAnalysisIndex(data), [data])
  const edge = data.relations.find(r => relationId(r) === link)
  const id = selected[0] ?? edge?.source ?? 'payment'
  const service = services[id]
  const samples = historyOf(id,incident)
  const p95 = samples.at(-1)!
  const slow = p95 > 200
  const incoming = index.impact({ root:id, direction:'incoming' }).hits
  const displayed = useMemo(() => {
    const edgeStyles = new Map(view.edgeStyles)
    for (const r of data.relations) {
      const key = relationId(r)
      const hot = incident && r.target === 'payment'
      edgeStyles.set(key, { ...edgeStyles.get(key), color:hot ? '#d87814' : '#209480',
        flow:!motion ? 'off' : hot ? 'slow' : edgeStyles.get(key)?.flow ?? 'normal' })
    }
    return { ...view, edgeStyles, positions:view.positions.size ? view.positions : initialPositions(phone) }
  }, [data, view, motion, incident, phone])
  useEffect(() => {
    const el = scene.current
    if (!el) return
    const resize = () => setPhone(el.clientWidth < 580)
    resize()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize',resize)
      return () => window.removeEventListener('resize',resize)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [panel])

  function select(ids: string[]) {
    setSelected(ids)
    setLink(undefined)
    setNotice('')
  }
  function changeRole() {
    role.current = !editing
    setEditing(!editing)
    setNotice('')
  }
  function change(perform: () => number, message: string) {
    try {
      const next = perform()
      setRevision(next)
      setNotice(next === revision ? '当前布局没有变化' : message)
    } catch {
      setNotice('修改未通过校验，已保留原图')
    }
  }
  function positions(updates: Map<string,WorkspacePosition> | null) {
    if (editing) change(() => history.commit(createGraphWorkspace(data, { ...view, positions:updates ?? new Map() }), revision),
      updates ? '布局已调整' : '已恢复初始布局')
  }
  function connect(source: string, target: string) {
    if (!editing) return
    if (data.relations.some(r => r.source === source && r.target === target)) return setNotice('已存在该方向的关系')
    if (index.shortestPath({source:target, target:source})) return setNotice('已拦截会形成环路的连接')
    change(() => {
      const graph = createGraphEditor(data, { historyLimit:0 }).apply({
        type:'addRelation', relation:{ id:source+'-'+target, source,target,type:'调用' },
      })
      return history.commit(createGraphWorkspace(graph,view), revision)
    }, '已连接' + services[source].name + '与' + services[target].name)
  }
  function restore(action: 'undo' | 'redo') {
    change(() => history[action](revision), action === 'undo' ? '已撤销上次修改' : '已重做')
    setLink(undefined)
    setSelected([id])
  }
  const mode = editing ? '编辑' : '只读'
  return <main className="tp">
    <header className="tp-header"><div className="tp-limit">
      <div className="tp-logo">
        <svg viewBox="0 0 32 32" width="31" height="31" fill="none" aria-hidden="true">
          <path d="M16 1 31 9 16 17 1 9Z" fill="#119b82" />
          <path d="M1 14 16 22 31 14v5L16 27 1 19z" fill="#146053" />
          <path d="M1 22 16 30 31 22" stroke="#119b82" strokeWidth="2.4"/>
        </svg>dtjoy-graph <span>组件示例</span>
      </div>
      <nav aria-label="示例导航">
        <button aria-current={panel === 'preview' ? 'page' : undefined} onClick={() => changePanel('preview')}><Icon name="graph" />业务预览</button>
        <button aria-current={panel === 'scale' ? 'page' : undefined} onClick={() => {setHasScale(true);changePanel('scale')}}><Icon name="pulse" />万点全景</button>
        <button aria-current={panel === 'sync' ? 'page' : undefined} onClick={() => {setHasSync(true);changePanel('sync')}}><Icon name="save" />版本同步</button>
        <button aria-current={panel === 'guide' ? 'page' : undefined} onClick={() => changePanel('guide')}><Icon name="code" />接入代码</button>
      </nav>
    </div></header>
    <div className="tp-limit">
      {hasSync && <div hidden={panel !== 'sync'}><SyncDemo /></div>}
      {hasScale && <div hidden={panel !== 'scale'}><LargeGraph /></div>}
      {panel === 'guide' ? <Guide /> : panel === 'preview' && <>
        <div className="tp-heading">
          <div><h1>支付链路拓扑 <small>模拟数据</small></h1>
            <p>{data.nodes.length} 个节点 <b>·</b> {data.relations.length} 条关系 <b>·</b> 最近 15 分钟</p></div>
          <div className="tp-actions">
            <button onClick={changeRole} className="tp-btn" aria-pressed={editing}>
              <Icon name={editing ? 'eye' : 'edit'} />{editing ? '结束编辑' : '编辑拓扑'}</button>
            <button className="tp-btn tp-primary" onClick={() => {
              exportFile(createGraphWorkspace(data, { ...view, positions:displayed.positions }))
              setNotice('已请求下载工作区')
            }}><Icon name="save" />导出工作区</button>
          </div>
        </div>
        <div className="tp-layout">
          <section className="tp-map">
            <div className="tp-tools">
              <div className="tp-mode"><Icon name={editing ? 'edit' : 'eye'} size={16}/>{mode}</div>
              {editing && <div className="tp-undo">
                <button title="撤销" aria-label="撤销" disabled={!history.canUndo} onClick={() => restore('undo')}><Icon name="undo"/></button>
                <button title="重做" aria-label="重做" disabled={!history.canRedo} onClick={() => restore('redo')}><Icon name="redo"/></button>
              </div>}
              <div className="tp-switches">
                <button role="switch" aria-checked={motion} onClick={() => setMotion(!motion)}>粒子流<i/></button>
                <button role="switch" aria-checked={incident} onClick={() => {setIncident(!incident);select(['payment'])}}>模拟延迟<i/></button>
              </div>
            </div>
            <div className="tp-scene" ref={scene}>
              <WorkspaceCanvas locale="zh-CN" light data={data} view={displayed} readOnly={!editing}
                tokens={{ active:'#ebfaf6', accent:'#008c76' }}
                renderNode={props => <NodeCard {...props} incident={incident} />}
                renderBadge={({node,small}) => node.id === 'payment' && incident
                  ? <path d={paths.alert} stroke="#b44905" strokeWidth="2" strokeLinecap="round"
                    transform={small ? 'translate(-21 4) scale(.6)' : 'translate(-22 11) scale(.63)'} fill="none" />
                  : null}
                selectedIds={selected} onSelect={select} edgeId={link} onEdge={key => {
                  setLink(key);setSelected([]);setNotice('')
                }}
                onConnect={connect} onPositions={positions}/>
            </div>
            <div className="tp-status">
              <div><span>正常</span><span>延迟升高</span></div>
              <span role="status">{notice || (editing ? '拖动节点调整位置，从右侧端口连线'
                : phone && edge ? services[edge.source].name + ' → ' + services[edge.target].name
                : phone && selected.length === 1 ? service.name + ' · ' + p95 + ' ms'
                : '点选节点或关系查看详情')}</span>
            </div>
          </section>
          <aside aria-label="拓扑详情" className="tp-aside">
            {edge ? <>
              <h2>关系详情</h2>
              <div className="tp-section"><h4>来源</h4><ServiceTitle id={edge.source}/></div>
              <div className="tp-section"><h4>去向</h4><ServiceTitle id={edge.target}/></div>
              <div className="tp-section"><h4>关系类型</h4><strong>{edge.type}</strong>
              <p><code>{relationId(edge)}</code></p></div>
              {[edge.source,edge.target].map(key =>
                <button className="tp-link" key={key} onClick={() => select([key])}>查看{services[key].name}<Icon name="arrow"/></button>)}
            </> : !selected.length ? <>
              <h2>全部节点</h2>
              {Object.entries(services).map(([key,s]) => <button className="tp-link" key={key} onClick={() => select([key])}>
                {s.name}<Icon name="arrow"/></button>)}
            </> : selected.length > 1 ? <>
              <h2>已选 {selected.length} 个节点</h2>
              {selected.map(key => <button className="tp-link" key={key} onClick={() => select([key])}>
                {services[key].name}<Icon name="arrow"/></button>)}
            </> : <>
              <h2>节点详情<span className={'tp-tag'+(slow ? ' is-slow' : '')}>{slow ? '延迟升高' : '正常'}</span></h2>
              <div className="tp-identity"><ServiceTitle id={id}/>
                <p>{kinds[service.kind]} <b>·</b> {service.owner}团队</p></div>
              <div className={'tp-section tp-metrics'+(slow ? ' is-slow' : '')}>
                <div className="tp-values">
                  <div><span>P95 延迟</span><strong>{p95} <small>ms</small></strong></div>
                  <div><span>每分钟请求</span><strong>{service.rpm.toLocaleString('en-US')}</strong></div>
                </div>
                <Trend samples={samples} slow={slow} />
              </div>
              <div className="tp-section"><h4>上游依赖 <span>{incoming.length}</span></h4>
                {!incoming.length && <p>没有上游调用方</p>}
                {incoming.map(({ id:key,distance }) => <button className="tp-link" key={key} onClick={() => select([key])}>
                  {services[key].name} <span>{distance === 1 ? '直接' : distance + ' 跳'}</span><Icon name="arrow" size={15} /></button>)}
              </div>
              <button className="tp-clear" onClick={() => select([])}>查看全部节点</button>
            </>}
          </aside>
        </div>
      </>}
    </div>
  </main>
}
