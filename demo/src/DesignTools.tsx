import { workspaceNodeTemplates, type WorkspaceAlignment, type WorkspaceNodeTemplate } from 'dtjoy-graph/headless'

const glyphs:Record<string,string> = {
  app:'M3 4h18v16H3zM3 9h18M10 9v11',
  gateway:'M3 8h18l-5-5M21 16H3l5 5',
  service:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  database:'M4 6c0-5 16-5 16 0s-16 5-16 0V6M4 12c0 5 16 5 16 0',
  queue:'M3 10v4M7.5 6v12M12 3v18M16.5 8v8M21 10v4',
  team:'M4 20v-2a6 5 0 0 1 12 0v2M6 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M18 5q4 3 0 6M18 14q4 1 3 6',
  cache:'M14 2 5 14h6l-1 8 9-13h-6z',
  dashboard:'M3 20h18M6 16v-5M12 16V4M18 16V8',
  left:'M4 3v18M8 6h12v4H8zM8 14h8v4H8z',
  center:'M12 2v20M3 6h18v4H3zM6 14h12v4H6z',
  right:'M20 3v18M4 6h12v4H4zM8 14h8v4H8z',
  top:'M3 4h18M6 8h4v12H6zM14 8h4v8h-4z',
  middle:'M2 12h20M6 3h4v18H6zM14 6h4v12h-4z',
  bottom:'M3 20h18M6 4h4v12H6zM14 8h4v8h-4z',
  distributeX:'M3 4v16M21 4v16M7 8h3v8H7zM14 6h3v12h-3z',
  distributeY:'M4 3h16M4 21h16M8 7h8v3H8zM6 14h12v3H6z',
}

function Mark({glyph}:{glyph:string}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={glyphs[glyph]} /></svg>
}

export function Library({zh,pick}:{zh:boolean,pick:(template:WorkspaceNodeTemplate)=>void}) {
  const list=workspaceNodeTemplates(zh?'zh-CN':'en')
  return <>
    <p>{zh?'选择起点，下一步可修改名称、图层和属性。':'Choose a template, then edit the name, layer and attributes.'}</p>
    <div className="ed-library">{list.map(item=>
      <button key={item.type} type="button" aria-label={item.label} onClick={()=>pick(item)}>
        <i style={{color:item.style.color}}><Mark glyph={item.type}/></i>
        <span>{item.label}<code>{item.type}</code></span>
      </button>)}</div>
  </>
}

const alignments:Record<WorkspaceAlignment,[string,string]> = {
  left:['左对齐','Align left'], center:['水平居中','Center horizontally'], right:['右对齐','Align right'],
  top:['顶端对齐','Align top'], middle:['垂直居中','Center vertically'], bottom:['底端对齐','Align bottom'],
  distributeX:['水平等间距','Distribute horizontally'],distributeY:['垂直等间距','Distribute vertically'],
}

export function AlignTools({zh,count,align}:{zh:boolean,count:number,align:(command:WorkspaceAlignment)=>void}) {
  return <section className="ed-align">
    <h3>{zh?'对齐与分布':'Align and distribute'}</h3>
    <div>{(Object.keys(alignments) as WorkspaceAlignment[]).map(key=>{
      const label=alignments[key][zh?0:1]
      return <button type="button" key={key} disabled={count < (key.startsWith('distribute') ? 3 : 2)}
        onClick={()=>align(key)} aria-label={label} title={label}><Mark glyph={key}/></button>
    })}</div>
  </section>
}

export function KeyGuide({zh}:{zh:boolean}) {
  const lines=[
    ['N  /  L','添加节点 / 添加关系','Add a node / an edge'],
    ['F2','编辑所选节点或关系','Edit selected node or edge'],
    ['Ctrl + D','复制节点和内部关系','Duplicate nodes and internal edges'],
    ['Ctrl + A','全选可见节点','Select visible nodes'],
    ['Shift + Click','增减选择','Toggle selection'],
    ['← ↑ → ↓','画布微移 1 单位，按 Shift 移动 10','Nudge by 1 unit, or by 10 with Shift'],
    ['Alt','拖动时暂时关闭吸附','Bypass snapping while dragging'],
    ['+  /  −  /  0','画布放大、缩小、适应','Zoom in, zoom out, fit'],
    ['Ctrl + Z / Y','撤销 / 重做','Undo / redo'],
    ['Ctrl + S','保存图谱','Save graph'],
    ['Delete','确认后删除所选内容','Confirm removal'],
    ['/    ?','搜索 / 快捷键','Search / shortcuts'],
    ['Esc','取消操作或关闭面板','Cancel or close'],
  ]
  return <><p>{zh?'在画布上选中节点后可以微调位置。Mac 上用 ⌘ 代替 Ctrl。':'Focus the canvas to nudge a selection. Use ⌘ on macOS.'}</p>
    <dl className="ed-key-guide">{lines.map(([key,cn,en])=>
      <div key={key}><dt>{zh?cn:en}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl></>
}
