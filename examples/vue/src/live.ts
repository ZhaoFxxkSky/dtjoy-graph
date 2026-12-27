import { computed, createApp, h, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import {
  createWorkspacePatchStore, createGraphWorkspace, pickText, relationId,
  type WorkspacePosition, type WorkspaceTheme, type GraphEdit,
} from '@dtjoy-graph/core/headless'
import {
  WorkspaceCanvas, WorkspaceOverview, workspaceTokens, type WorkspaceNodeRenderProps,
} from '@dtjoy-graph/vue/workspace'
import '@dtjoy-graph/vue/workspace.css'
import { anchors, narrowAnchors, original, readings, refundEdits, sample, title } from './fulfillment'
import './live.css'

const paths = {
  app:'M3 6h18v12H3zM3 10h18M9 10v8',
  queue:'M3 9v6m4-9v12m5-15v18m5-15v12m4-9v6',
  db:'M4 6c0-5 16-5 16 0s-16 5-16 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  pause:'M8 5v14M16 5v14',play:'m7 4 12 8-12 8z',step:'m5 5 10 7-10 7zM19 5v14',
  arrow:'M4 12h16m-6-6 6 6-6 6', change:'M4 8h16l-5-5M20 16H4l5 5',
  light:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M7 12a5 5 0 1010 0 5 5 0 10-10 0',
  dark:'M21 15a9 9 0 01-12-12A9.5 9.5 0 1021 15z',
  orthogonal:'M3 4h5v5H3zM16 15h5v5h-5zM8 6.5h5v11h3',
  snap:'M4 4h5v5H4zM15 15h5v5h-5zM12 2v4m0 4v4m0 4v4',
}
function icon(name:keyof typeof paths) {
  return h('svg',{viewBox:'0 0 24 24',width:17,height:17,fill:'none',stroke:'currentColor','stroke-width':1.8,
    'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'},[h('path',{d:paths[name]})])
}
const button = (label:string, action:()=>void, glyph?:keyof typeof paths, cls='') =>
  h('button',{type:'button',class:cls,onClick:action},[glyph && icon(glyph),label])
const themes = {default:'青绿',ocean:'海蓝',orchid:'兰紫',sunset:'暖橙'}
const numbers = (id:string)=>Array.from({length:15},(_,i)=>sample(id,i-14))

function card({node,name,color}:WorkspaceNodeRenderProps) {
  const value = Number(node.attrs?.p95)
  return [
    h('rect',{x:-61,y:-16,width:32,height:32,rx:9,fill:color,opacity:.12}),
    h('g',{transform:'translate(-55 -10) scale(.83)',fill:'none',stroke:color,'stroke-width':1.9,
      'stroke-linejoin':'round','stroke-linecap':'round'},[h('path',{d:paths[node.layer as 'app'|'db'|'queue']})]),
    h('text',{x:-19,y:-2,'font-size':14,'font-weight':650},name),
    h('circle',{cx:-15,cy:12,r:3.5,fill:value>200?'var(--warn)':'var(--ok)'}),
    h('text',{x:-6,y:16,fill:value>200?'var(--warn)':'var(--ec-muted)','font-size':12},value+' ms'),
  ]
}

function chart(values:number[]) {
  const max = Math.max(220,...values)*1.08
  const y=(v:number)=>95-86*v/max
  const curve=values.map((v,i)=>(i?'L':'M')+(6+i*20)+' '+y(v)).join(' ')
  return h('svg',{class:'lf-chart',viewBox:'0 0 292 108',role:'img','aria-label':'最近十五批延迟读数，毫秒 '+values.join('、')},[
    ...[0,100,200].map(t=>h('path',{d:'M0 '+y(t)+'h292',stroke:t===200?'var(--warn)':'var(--line)','stroke-dasharray':'4 4'})),
    h('path',{d:curve+' L286 95H6Z',fill:'currentColor',opacity:.09}),
    h('path',{d:curve,fill:'none',stroke:'currentColor','stroke-width':2.4,'stroke-linejoin':'round'}),
    h('circle',{cx:286,cy:y(values[14]),r:4.5,fill:'currentColor'}),
  ])
}

createApp({
  setup(){
    const store=createWorkspacePatchStore(original)
    const graph=shallowRef(store.data)
    const tick=ref(0), playing=ref(true), dark=ref(false), overview=ref(false)
    const orthogonal=ref(false), snap=ref(true)
    const routing=computed(()=>orthogonal.value?'orthogonal':'curve')
    const theme=ref<WorkspaceTheme>('default')
    const selected=ref('pay'), edge=ref<string>()
    const hasRefund=computed(()=>graph.value.nodes.some(n=>n.id==='refund'))
    const tokens=computed(()=>workspaceTokens(theme.value,!dark.value,theme.value==='default' && !dark.value ?
      {background:'#f9fbfd',grid:'#d9e5ec',accent:'#007d71',active:'#e1f8f2',border:'#c5d5df',edge:'#8da7b9',
        layerColors:['#007f73','#4c67c9','#9456bf']} : {}))
    const screen=window.matchMedia('(max-width: 615px)')
    const narrow=ref(screen.matches)
    const resize=()=>{narrow.value=screen.matches}
    const desktop=shallowRef(new Map(anchors)), phone=shallowRef(new Map(narrowAnchors))
    const coords=computed(()=>narrow.value?phone.value:desktop.value)
    function move(p:Map<string,WorkspacePosition>|null){
      const map=narrow.value?phone:desktop
      const defaults=narrow.value?narrowAnchors:anchors
      map.value=p?new Map([...defaults,...p]):new Map(defaults)
    }
    const history = new Map([...anchors.keys()].map(id=>[id,numbers(id)]))
    const log=shallowRef([{revision:0,text:'载入订单履约链路',info:'8 个节点 · 8 条关系'}])
    let timer:number|undefined
    const select=(id:string)=>{selected.value=id;edge.value=undefined}
    function apply(edits:GraphEdit[],text:string) {
      const {data,revision,stats:s}=store.apply(edits,store.revision)
      graph.value=data
      const info=s.nodesAdded ? '新增 '+s.nodesAdded+' 个节点 · '+s.relationsAdded+' 条关系' :
        s.nodesRemoved ? '移除 '+s.nodesRemoved+' 个节点 · '+s.relationsRemoved+' 条关系' :
        '更新 '+s.nodesUpdated+' 个节点'
      log.value=[{revision,text,info},...log.value].slice(0,3)
    }
    function advance() {
      tick.value++
      apply(readings(graph.value,tick.value),'同步第 '+tick.value+' 批延迟')
      for (const node of graph.value.nodes) {
        const series=history.get(node.id)!
        series.push(Number(node.attrs?.p95))
        series.shift()
      }
    }
    function toggle() {
      if(hasRefund.value) {
        if(selected.value==='refund') select('delivery')
        edge.value=undefined
        apply([{type:'removeNode',id:'refund'}],'移除退款分支')
      } else {
        apply(refundEdits(tick.value),'接入退款分支')
        history.set('refund',Array.from({length:15},(_,i)=>sample('refund',tick.value+i-14)))
        select('refund')
      }
    }
    const download=()=>{
      const data=graph.value
      const positions=new Map(data.nodes.map(n=>[n.id,coords.value.get(n.id)!]))
      const snapshot=createGraphWorkspace(data,{positions,theme:theme.value,routing:routing.value})
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'}))
      a.download='orders-r'+store.revision+'.json'
      a.click()
      window.setTimeout(()=>URL.revokeObjectURL(a.href),1500)
    }
    onMounted(()=>{screen.addEventListener('change',resize);timer=window.setInterval(()=>{if(playing.value && !document.hidden) advance()},3000)})
    onUnmounted(()=>{screen.removeEventListener('change',resize);window.clearInterval(timer)})
    return ()=>{
      const t=tokens.value, data=graph.value, id=selected.value
      const node=store.getNode(id)!, value=Number(node.attrs?.p95)
      const linked=data.relations.filter(r=>r.source===id || r.target===id)
      const slow=value>200
      const common={data,positions:coords.value,light:!dark.value,tokens:t,locale:'zh-CN' as const,selectedId:id,onSelect:select}
      return h('main',{class:'lf','data-dark':dark.value,style:{
        '--ink':t.text,'--dim':t.muted,'--ink-accent':t.accent,'--active':t.active,'--card':t.card,
        '--base':t.background,'--edge':t.border,'--solid':dark.value?t.text:t.accent,
      }},[
        h('header',[h('div',{class:'lf-wrap lf-bar'},[
          h('div',{class:'lf-brand'},[
            h('svg',{width:33,height:33,viewBox:'0 0 36 36',fill:'currentColor','aria-hidden':'true'},[
              h('path',{d:'M18 2 34 10 18 18 2 10ZM2 15 18 23 34 15V20L18 28 2 20ZM2 24 18 32 34 24V28L18 36 2 28Z'}),
            ]),'dtjoy-graph',h('span','Vue 3 · 二维组件'),
          ]),
          h('div',{class:'lf-tools'},[
            h('select',{'aria-label':'主题配色',value:theme.value,onChange:(e:Event)=>theme.value=(e.target as HTMLSelectElement).value as WorkspaceTheme},
              Object.entries(themes).map(([k,label])=>h('option',{value:k},label+'主题'))),
            button(dark.value?'浅色':'深色',()=>dark.value=!dark.value,dark.value?'light':'dark'),
            button('下载工作区',download,'download','lf-main'),
          ]),
        ])]),
        h('div',{class:'lf-wrap'},[
          h('div',{class:'lf-head'},[
            h('div',[h('h1',['订单履约链路',h('small','模拟数据')]),
              h('p',[data.nodes.length+' 个节点',h('b','·'),data.relations.length+' 条关系',h('b','·'),'每 3 秒更新一批'])]),
            h('div',{class:'lf-tools'},[
              button(playing.value?'暂停回放':'继续回放',()=>playing.value=!playing.value,playing.value?'pause':'play'),
              button('下一批',()=>{playing.value=false;advance()},'step'),
              button(hasRefund.value?'移除退款分支':'接入退款分支',toggle,'change','lf-main'),
            ]),
          ]),
          h('div',{class:'lf-layout'},[
            h('section',{class:'lf-map'},[
              h('div',{class:'lf-mapbar'},[
                h('div',{class:'lf-tabs'},['服务拓扑','全图浏览'].map((label,i)=>h('button',{
                  'aria-pressed':overview.value===!!i,onClick:()=>{overview.value=!!i;edge.value=undefined},
                },label))),
                !overview.value && h('div',{class:'lf-assist',role:'group','aria-label':'拓扑辅助'},[
                  h('button',{type:'button','aria-pressed':orthogonal.value,onClick:()=>orthogonal.value=!orthogonal.value},
                    [icon('orthogonal'),'正交连线']),
                  h('button',{type:'button','aria-pressed':snap.value,onClick:()=>snap.value=!snap.value,
                    title:'拖动时对齐邻近卡片，按住 Alt 可暂时关闭'},[icon('snap'),'智能吸附']),
                ]),
                h('span',{class:'lf-state','data-live':playing.value},[h('i'),playing.value?'回放中':'已暂停',h('code',{'data-revision':store.revision},'R'+store.revision)]),
              ]),
              h('div',{class:'lf-scene'},[
                overview.value?h(WorkspaceOverview,common):h(WorkspaceCanvas,{
                  ...common, key:narrow.value?'phone':'desktop', readOnly:false,showLabels:!narrow.value,edgeId:edge.value,
                  onPositions:move,routing:routing.value,snap:snap.value,
                  onEdge:(key:string)=>{edge.value=key;selected.value=store.getRelation(key)!.source},
                },{node:card}),
              ]),
              h('div',{class:'lf-legend'},[
                ...data.layers.map((l,i)=>h('span',[h('i',{style:{background:t.layerColors[i]}}),pickText(l.name,'zh-CN')])),
                h('span',overview.value?'Canvas 2D':snap.value?'拖动时按住 Alt 暂停吸附':'拖动节点调整布局'),
              ]),
            ]),
            h('aside',[
              h('div',{class:'lf-title'},[h('h2',title(id)),h('span',{class:slow?'lf-warn':''},slow?'延迟偏高':'正常')]),
              h('code',id),
              h('div',{class:'lf-reading'},[h('strong',String(value)), 'ms',h('span','P95 延迟')]),
              chart(history.get(id)!),
              h('div',{class:'lf-caption'},[h('span','最近 15 批'),h('span','阈值 200 ms')]),
              h('h3','相邻服务 · '+linked.length),
              h('div',{class:'lf-links'},linked.map(r=>{
                const incoming=r.target===id, other=incoming?r.source:r.target
                return h('button',{'aria-pressed':edge.value===relationId(r),onClick:()=>select(other)},[
                  h('span',title(other)),h('span',(incoming?'入向':'出向')+' · '+r.type),icon('arrow'),
                ])
              })),
            ]),
          ]),
          h('section',{class:'lf-log','aria-label':'近期增量记录'},[
            h('h3','近期变更'),
            ...log.value.map(item=>h('div',{key:item.revision},[h('code','R'+item.revision),h('div',[h('strong',item.text),h('p',item.info)])])),
          ]),
        ]),
      ])
    }
  },
}).mount('#app')
