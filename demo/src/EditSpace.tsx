import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { WorkspaceCanvasHandle } from 'dtjoy-graph/react/workspace'
import { AlignTools, KeyGuide, Library } from './DesignTools'
import {
  copyWorkspaceSelection, pickText, relationId, workspaceConnectionPorts,
  type NeighborhoodIndex, type StrataData, type WorkspaceNodeTemplate, type WorkspacePortSelection, type WorkspaceView,
} from 'dtjoy-graph/headless'
import { NodeSearch } from 'dtjoy-graph/react'
import type { GraphSource } from './GraphImport'
import { ContextMenu, StyleTools, type MenuTarget } from './WorkspaceTools'
import type { Command } from './workspace-data'
import { EdgeTools, FrameTools, ThemePicker } from './VisualTools'
import { EditCanvas } from './EditCanvas'
import { changeLabel, editView, fullJSON, readAttrs } from './edit-data'
import { parseGraph } from './import-graph'
import './edit-space.css'
import './design-tools.css'

interface Props {
  data: StrataData
  index: NeighborhoodIndex
  root: string
  zh: boolean
  light: boolean
  dirty: boolean
  autoSaved: boolean
  workspace: WorkspaceView
  canUndo: boolean
  canRedo: boolean
  onSave: () => void
  onCreate: (graph: GraphSource) => void
  onPick: (id: string) => void
  commit: (action: Command, focus?: string) => void
}

const symbols = {
  library: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7',
  route: 'M2 3h5v5H2zM17 16h5v5h-5zM7 5.5h6v13h4',
  smart: 'M2 12h4V5h12v7h4m-3-3 3 3-3 3M9 10h6v8H9z',
  snap: 'M5 3v18M19 3v18M2 12h20M8 9l-3 3 3 3m8-6 3 3-3 3',
  separate: 'M3 3h8v6H3zM13 15h8v6h-8zM15 9l6-6m-5 0h5v5M9 15l-6 6m0-5v5h5',
  keys: 'M2 5h20v14H2zM6 9h.5M10 9h.5M14 9h.5M18 9h.5M6 12h.5M10 12h.5M14 12h.5M18 12h.5M8 15h8',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  unlock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0M12 14v3',
  copy: 'M8 8h13v13H8zM16 5V3H3v13h2',
  node: 'M12 5v14M5 12h14',
  link: 'M3 9h5V4H3zM16 20h5v-5h-5zM8 7h5a5 5 0 0 1 5 5v3',
  undo: 'M9 4 3 10l6 6M3 10h12a6 6 0 0 1 0 12',
  redo: 'M15 4l6 6-6 6m6-6H9a6 6 0 0 0 0 12',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
  close: 'M6 6l12 12M6 18 18 6',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 14h6m-3-3v6',
  edit: 'M14 5l5 5M3 21l5-1 13-13a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z',
}

function Icon({ name }: { name: keyof typeof symbols }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={symbols[name]} /></svg>
}

type Endpoints = WorkspacePortSelection & { source: string; target: string }

function EdgeEndpoints({ initial, data, names, zh }: {
  initial: Endpoints; data: StrataData; names: ReadonlyMap<string, string>; zh: boolean
}) {
  const [ends, setEnds] = useState(initial)
  const source = data.nodes.find(n => n.id === ends.source)!
  const target = data.nodes.find(n => n.id === ends.target)!
  const ports = workspaceConnectionPorts(source, target, ends)
  const fields = [
    { id: 'source', key: 'sourcePort', label: zh ? '关系起点' : 'Edge source',
      title: zh ? '输出端口' : 'Output port', choices: source.ports?.outputs },
    { id: 'target', key: 'targetPort', label: zh ? '关系终点' : 'Edge target',
      title: zh ? '输入端口' : 'Input port', choices: target.ports?.inputs },
  ] as const
  return <>
    <div className="ed-cols">
      {fields.map(({ id, key, label }) => <label key={id}>{label}
        <select name={id} value={ends[id]} onChange={e => setEnds({ ...ends, [id]: e.target.value, [key]: undefined })}>
          {data.nodes.map(n => <option value={n.id} key={n.id}>{names.get(n.id)} · {n.id}</option>)}
        </select>
      </label>)}
    </div>
    {fields.some(f => f.choices) && <div className={fields.every(f => f.choices) ? 'ed-cols' : undefined}>
      {fields.map(({ key, title, choices }) => choices && <label key={key}>{title}
        <select name={key} value={ports[key]} onChange={e => setEnds({ ...ends, [key]: e.target.value })}>
          {choices.map(name => <option value={name} key={name}>{name}</option>)}
        </select>
      </label>)}
    </div>}
  </>
}

export function EditSpace({ data, index, root, zh, light, dirty, autoSaved, workspace, canUndo, canRedo, onSave, onCreate, onPick, commit }: Props) {
  const locale = zh ? 'zh-CN' : 'en'
  const t = (cn: string, en: string) => zh ? cn : en
  const canvas = useRef<WorkspaceCanvasHandle>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [snap,setSnap] = useState(true)
  const [preset,setPreset] = useState<WorkspaceNodeTemplate>()
  const orthogonal = workspace.routing==='orthogonal'
  const smart = workspace.routing === 'smart'
  const [routeSummary, setRouteSummary] = useState('')
  const titles = {
    library: t('节点库','Node library'), keys:t('快捷键','Keyboard shortcuts'),
    node: t('添加节点', 'Add node'), link: t('添加关系', 'Add edge'), create: t('新建图谱', 'New graph'),
    rename: t('编辑节点', 'Edit node'), update: t('编辑关系', 'Edit edge'), search: t('查找节点', 'Find nodes'),
    batch: t('删除所选节点', 'Delete selected nodes'),
    remove: t('删除节点', 'Delete node'), unlink: t('删除关系', 'Delete edge'),
  }
  const [panel, setPanel] = useState<keyof typeof titles>()
  const [edgeId, setEdgeId] = useState<string>()
  const [group, setGroup] = useState<string[]>([])
  const [menu, setMenu] = useState<MenuTarget>()
  const [ends, setEnds] = useState<Endpoints>()
  const [error, setError] = useState('')
  const [limit, setLimit] = useState(25)
  const [status, setStatus] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const names = useMemo(() => new Map(data.nodes.map(n => [n.id, pickText(n.label, locale) ?? n.id])), [data, locale])
  const node = data.nodes.find(n => n.id === root)!
  const edges = data.relations.filter(r => r.source === root || r.target === root)
  const edge = edgeId === undefined ? undefined : data.relations.find(r => relationId(r) === edgeId)
  const graph = useMemo(() => editView(data, index, root, edge), [data, index, root, edge])
  useEffect(() => {
    if (!smart || !stage.current) return
    const summarize = () => {
      const routes = canvas.current?.getRoutingReport() ?? []
      const blocked = routes.filter(r => r.blocked).length
      const detours = routes.filter(r => !r.blocked && r.obstacleIds.length).length
      setRouteSummary(zh ? `绕行 ${detours} 条 · 受阻 ${blocked} 条` : `Rerouted ${detours} · Blocked ${blocked}`)
    }
    summarize()
    // The canvas can switch card sizes when its parent resizes without a graph edit.
    if (typeof ResizeObserver === 'undefined') return
    let frame = 0
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(summarize)
    })
    observer.observe(stage.current)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [smart, graph, workspace.positions, workspace.nodeStyles, zh])
  const selectedIds = edge ? [] : group.length ? group : [root]
  const multi = selectedIds.length > 1
  const blockDelete = !edge && selectedIds.length === data.nodes.length
  const selected = new Set(selectedIds)
  const locked = useMemo(() => new Set(workspace.lockedIds), [workspace.lockedIds])
  const lockCount = selectedIds.filter(id => locked.has(id)).length
  const allLocked = lockCount === selectedIds.length
  const lockTitle = allLocked ? t('解锁位置', 'Unlock position') : t('锁定位置', 'Lock position')
  const partial = data.nodes.length > graph.nodes.length || data.relations.length > graph.relations.length
  const hint = partial
    ? t('局部画布', 'Local canvas') + ' · ' + graph.nodes.length + '/' + data.nodes.length + t(' 个节点', ' nodes') + ' · ' + graph.relations.length + '/' + data.relations.length + t(' 条关系', ' edges')
    : status || smart ? '' : t('按住 Shift 多选，右键打开菜单。', 'Shift-click to select several nodes. Right-click for actions.')
  const layerName = (id: string) => pickText(data.layers.find(l => l.id === id)?.name, locale) ?? id
  const sizeWarning = useMemo(() => {
    try { fullJSON(data, zh) } catch (error) { return (error as Error).message }
  }, [data, zh])
  const undo = t('撤销', 'Undo'), redo = t('重做', 'Redo')
  const editNode = panel === 'rename'
  const editEdge = panel === 'update'
  const endpoints = editEdge ? edge : ends
  const removing = panel === 'batch' || panel === 'remove' || panel === 'unlink'
  const attrs = editNode ? node.attrs : editEdge ? edge?.attrs : undefined
  const open = (action: keyof typeof titles, template?:WorkspaceNodeTemplate) => {
    setPreset(template)
    setError('')
    setPanel(action)
    dialog.current?.showModal()
  }
  function chooseNodes(ids: string[]) {
    setEdgeId(undefined)
    setStatus('')
    setGroup(ids.length > 1 ? ids : [])
    if (ids.length === 1) onPick(ids[0])
  }
  function chooseEdge(id: string) {
    setGroup([])
    setEdgeId(id)
    setStatus('')
  }
  function context(x: number, y: number, hit: { node?: string; edge?: string }) {
    if (hit.edge !== undefined) chooseEdge(hit.edge)
    else if (hit.node !== undefined && !selected.has(hit.node)) chooseNodes([hit.node])
    setMenu({ x, y, ...hit })
  }
  function select(id: string) {
    setGroup([])
    setLimit(25)
    setEdgeId(undefined)
    setStatus('')
    onPick(id)
    dialog.current?.close()
  }
  function connect(source: string, target: string, ports?: WorkspacePortSelection) {
    setEnds({ source, target, ...ports })
    open('link')
  }
  function toggleLock() {
    if (edge || !canvas.current) return
    commit({ kind: 'lock', ids: selectedIds, locked: !allLocked, positions: canvas.current.getPositions() })
    setStatus(allLocked ? t('已解锁位置', 'Positions unlocked') : t('已锁定位置，仍可编辑属性和连线', 'Positions locked. Properties and connections are still editable.'))
  }
  function resolveOverlaps() {
    if (!canvas.current) return
    try {
      const { movedIds, remaining } = canvas.current.resolveOverlaps()
      const count = movedIds.length
      const feedback = []
      if (count) feedback.push(t(`已移动 ${count} 个节点`, `Moved ${count} ${count === 1 ? 'node' : 'nodes'}`))
      if (remaining) feedback.push(t(`仍有 ${remaining} 对锁定节点重叠`,
        `${remaining} locked ${remaining === 1 ? 'pair still overlaps' : 'pairs still overlap'}`))
      setStatus(feedback.join(' · ') || t('可见节点没有重叠', 'No visible nodes overlap'))
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      setStatus(t('超出画布坐标范围，请先移回边缘节点。', 'Move nodes away from the canvas limits and try again.'))
    }
  }
  function duplicate() {
    if (edge || !canvas.current) return
    try {
      const positions = new Map([...workspace.positions,...canvas.current.getPositions()])
      const plan = copyWorkspaceSelection(data,{...workspace,positions},selectedIds,t(' 副本',' copy'))
      const n = data.nodes.length+plan.ids.length
      const m = data.relations.length+plan.edits.length-plan.ids.length
      commit({kind:'insert',edits:plan.edits,view:plan.view},plan.ids[0])
      setGroup(plan.ids.length>1 && n<=18 && m<=50 ? plan.ids : [])
      setStatus(t('已复制节点和内部关系','Copied nodes and internal edges'))
    } catch (err) {
      setStatus((err as Error).message)
    }
  }
  function travel(forward: boolean) {
    if (forward ? !canRedo : !canUndo) return
    commit(forward ? 'redo' : 'undo')
    setGroup([])
    setEdgeId(undefined)
    setStatus(forward ? t('已重做', 'Redone') : t('已撤销', 'Undone'))
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (menu || e.defaultPrevented || e.isComposing || e.altKey || document.querySelector('dialog[open]') ||
        (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]'))) return
      const k = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (k === 'a') chooseNodes(graph.nodes.map(n => n.id))
        else if (k === 'd') { if (!edge) duplicate() }
        else if (k === 's') onSave()
        else if (k === 'z' || k === 'y') travel(k === 'y' || e.shiftKey)
        else return
      } else if (k === '/') open('search')
      else if (k === '?') open('keys')
      else if (k === 'n') open('node')
      else if (k === 'l') connect(root,data.nodes.find(n => n.id!==root)?.id ?? root)
      else if (k === 'f2' && !multi && !sizeWarning) open(edge?'update':'rename')
      else if (k === 'escape' && (multi || edge)) select(root)
      else if (k === 'delete' && !blockDelete) open(multi ? 'batch' : edge ? 'unlink' : 'remove')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const get = (key: string) => String(fields.get(key) ?? '')
    const text = (key: string) => get(key).trim()
    const id = text('id')
    const title = text('title')
    const label = text('label')
    const type = text('kind') || undefined
    const layer = get('layer')
    let selected: string | undefined
    try {
      if (panel === 'create') {
        if (!title || !label || !id || !layer.trim()) throw new Error(t('请填写图谱和首个节点的信息。', 'Enter the graph and first node details.'))
        const key = layer.trim()
        onCreate(parseGraph(JSON.stringify({
          version: 2, title, layers: [{ id: key, name: key }], nodes: [{ id, label, layer: key }], relations: [],
        }), locale))
        return
      }
      if (panel === 'batch') {
        commit(selectedIds.map(id => ({ type: 'removeNode' as const, id })))
      } else if (panel === 'remove') {
        commit({ type: 'removeNode', id: root })
      } else if (panel === 'unlink' && edge) {
        commit({ type: 'removeRelation', id: relationId(edge) }, edge.source)
      } else if (panel === 'node' || editNode) {
        if (!label || (!editNode && !id)) throw new Error(t('请填写节点 ID 和名称。', 'Enter a node ID and name.'))
        if (!editNode && names.has(id)) throw new Error(t('节点 ID 已存在。', 'Node ID already exists.'))
        if (editNode && layer !== node.layer && (node.parent || data.nodes.some(n => n.parent === root)))
          throw new Error(t('存在包含关系的节点需要和父子节点保持同层。', 'Parents and children must remain in the same layer.'))
        const changes = { label: changeLabel(editNode ? node.label : undefined, label, zh) ?? label,
          type, layer, attrs: readAttrs(get('attrs'), zh) }
        if (editNode) commit({ type: 'updateNode', id: root, changes })
        else if (preset) {
          const nodeStyles = new Map(workspace.nodeStyles).set(id,{...preset.style})
          const positions = new Map([...workspace.positions,...(canvas.current?.getPositions() ?? [])])
          const added = { id, ...changes, ...(preset.ports && { ports: preset.ports }) }
          commit({ kind:'insert', edits:[{ type:'addNode', node:added }], view:{ ...workspace, nodeStyles, positions } }, id)
        } else commit({ type: 'addNode', node: { id, ...changes } }, id)
      } else {
        const source = get('source'), target = get('target')
        // An unnamed endpoint must clear any port left over from the previous node.
        const changes = { source, target, type, label: changeLabel(editEdge ? edge?.label : undefined, label, zh),
          sourcePort: get('sourcePort') || undefined, targetPort: get('targetPort') || undefined,
          attrs: readAttrs(get('attrs'), zh) }
        if (editEdge && edge) {
          selected = relationId(edge)
          commit({ type: 'updateRelation', id: selected, changes }, source)
        } else {
          const relation = { ...changes, id: id || undefined }
          selected = relationId(relation)
          if (data.relations.some(r => relationId(r) === selected))
            throw new Error(t('关系 ID 已存在。并行关系请填写不同的 ID。', 'Edge ID already exists. Use a unique ID for a parallel edge.'))
          commit({ type: 'addRelation', relation }, source)
        }
      }
      setGroup([])
      setEdgeId(selected)
      setStatus(removing ? t('已删除', 'Deleted') : t('已应用', 'Applied'))
      setLimit(25)
      dialog.current?.close()
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const latest = edge ?? node
  const attributes = latest.attrs && Object.keys(latest.attrs).length
  const attrsText = useMemo(() => {
    if (!latest.attrs || sizeWarning) return ''
    const compact = JSON.stringify(latest.attrs)
    return compact.length > 16000 ? compact : JSON.stringify(latest.attrs, null, 2)
  }, [latest.attrs, sizeWarning])
  const currentName = edge ? pickText(edge.label, locale) || edge.type || t('未命名关系', 'Untitled edge') : names.get(root)
  const remove = edge ? 'unlink' : 'remove'
  const update = edge ? 'update' : 'rename'
  const lastNode = !edge && data.nodes.length === 1
  const selectAll = () => chooseNodes(graph.nodes.map(n => n.id))
  const lockItem = { title: lockTitle, run: toggleLock }
  const menuItems = menu?.node === undefined && menu?.edge === undefined ? [
    { title: titles.node, run: () => open('node') },
    { title: t('全选可见节点', 'Select visible nodes'), run: selectAll },
    { title: undo, run: () => travel(false), disabled: !canUndo },
    { title: redo, run: () => travel(true), disabled: !canRedo },
  ] : multi ? [
    { title: t('取消多选', 'Clear selection'), run: () => select(root) },
    lockItem,
    { title: titles.batch, run: () => open('batch'), disabled: blockDelete },
  ] : [
    { title: titles[update], run: () => open(update), disabled: !!sizeWarning },
    ...(!edge ? [lockItem, { title: titles.link, run: () => connect(root, data.nodes.find(n => n.id !== root)?.id ?? root) },
      { title: t('全选可见节点', 'Select visible nodes'), run: selectAll }] : []),
    { title: titles[remove], run: () => open(remove), disabled: lastNode },
  ]
  const point = (id: string) => <button className="ed-point" onClick={() => select(id)}>{names.get(id)}<code>{id}</code></button>
  const actionTitles = { node:titles.node,link:titles.link,library:titles.library,route:t('正交连线','Orthogonal edges'),
    snap:t('智能吸附','Snap to guides'),undo,redo,file:titles.create,keys:titles.keys }
  const copyTitle=t('复制所选节点','Duplicate selected nodes')
  const copyButton=<button className="ex-btn ed-copy" aria-label={copyTitle} title={copyTitle+' (Ctrl+D)'} onClick={duplicate}><Icon name="copy"/></button>
  const lockButton = <button type="button" className="ex-link ed-lock" onClick={toggleLock}>
    <Icon name={allLocked ? 'unlock' : 'lock'} />{lockTitle}
  </button>
  let templateId=''
  if (preset) {
    let i=1
    while(names.has(preset.type+'-'+i)) i++
    templateId=preset.type+'-'+i
  }
  const templateLayer = preset && data.layers.find(l=> {
    const key = l.id+' '+layerName(l.id)
    if (['database','cache'].includes(preset.type)) return /表|存储|table|storage|database/i.test(key)
    if (['app','dashboard'].includes(preset.type)) return /应用|app/i.test(key)
    return /服务|service/i.test(key)
  })
  return <div className="ex-work ed-work">
    <section className="ex-view" aria-label={t('编辑画布', 'Editing canvas')}>
      <div className="ex-toolbar ed-bar">
        {(['node','link','library','route','snap','undo','redo','file','keys'] as const).map(action => (
          <button key={action} className={'ex-btn '+(action==='library'?'ed-library-button':action==='keys'?'ed-small':['undo','redo','file'].includes(action)?'ed-action':'')}
            aria-label={actionTitles[action]}
            aria-pressed={action==='route'?orthogonal:action==='snap'?snap:undefined}
            title={actionTitles[action] + (action === 'undo' ? ' (Ctrl+Z)' : action === 'redo' ? ' (Ctrl+Y)' : '')}
            disabled={action === 'undo' ? !canUndo : action === 'redo' ? !canRedo : false}
            onClick={() => {
              if (action === 'undo' || action === 'redo') travel(action === 'redo')
              else if (action === 'route') {
                commit({kind:'routing',value:orthogonal?'curve':'orthogonal'})
                setStatus(orthogonal?t('已切换为曲线','Curved edges'):t('已启用正交避障','Orthogonal routing on'))
              } else if (action === 'snap') {
                setSnap(!snap)
                setStatus(snap?t('已关闭吸附','Snapping off'):t('已开启吸附，按 Alt 临时关闭','Hold Alt to bypass snapping'))
              } else if (action === 'link') connect(root, data.nodes.find(n => n.id !== root)?.id ?? root)
              else open(action === 'file' ? 'create' : action)
            }}><Icon name={action} />{action!=='keys' && <span>{actionTitles[action]}</span>}</button>
        ))}
        <ThemePicker view={workspace} commit={commit} zh={zh} />
      </div>
      {sizeWarning && <p className="ex-warning" role="alert">{sizeWarning} {t('请精简原始文件后重新导入。', 'Reduce the source file and import again.')}</p>}
      <div className="ex-stage" ref={stage}>
        <EditCanvas handleRef={canvas} snap={snap} data={graph} zh={zh} light={light} onNode={select} onConnect={connect}
          nodeId={edge ? undefined : root} edgeId={edge && edgeId} onEdge={chooseEdge}
          selectedIds={selectedIds} onSelect={chooseNodes} onMenu={context}
          routing={workspace.routing} theme={workspace.theme} frames={workspace.frames} edgeStyles={workspace.edgeStyles}
          positions={workspace.positions} nodeStyles={workspace.nodeStyles} lockedIds={workspace.lockedIds}
          onPositions={updates => {
            setStatus('')
            commit({ kind: 'positions', updates, ids: graph.nodes.map(n => n.id) })
          }} />
        {menu && <ContextMenu at={menu} close={() => setMenu(undefined)} items={menuItems} zh={zh} />}
      </div>
      <div className="ex-status">
        <div className="ed-feedback" role="status">
          <strong>{autoSaved ? t('草稿已保存', 'Draft saved') : dirty ? t('未保存', 'Unsaved') : t('无待保存修改', 'No pending edits')}</strong>
          <span className={!status && !partial && !smart ? 'ed-hint' : undefined}>
            {[status, smart && routeSummary, hint].filter(Boolean).join(' · ')}
          </span>
        </div>
        <div className="ed-layout-tools">
          <button type="button" aria-pressed={smart}
            title={smart ? t('切换为曲线', 'Switch to curves') : t('自动绕开卡片并报告受阻连线', 'Route around cards and report blocked edges')}
            onClick={() => {
              commit({ kind: 'routing', value: smart ? 'curve' : 'smart' })
              setStatus(smart ? t('已切换为曲线', 'Curved edges') : '')
            }}>
            <Icon name="smart" />{t('智能避障', 'Smart routing')}
          </button>
          <button type="button" className="ed-separate" onClick={resolveOverlaps}
            title={t('整理当前画布中的重叠节点，保留锁定位置', 'Separate overlapping visible nodes, keeping locked positions')}>
            <Icon name="separate" />{t('整理重叠节点', 'Resolve overlaps')}
          </button>
        </div>
      </div>
    </section>
    <aside className="ex-side ed-side">
      <button className="ex-search" onClick={() => open('search')}><Icon name="search" />{titles.search}<kbd aria-hidden="true">/</kbd></button>
      {multi ? <div className="ed-info ws-group">
        <div className="ed-caption">
          <small>{t('批量编辑', 'Batch edit')}{lockCount > 0 && (zh ? ' · 已锁定 ' + lockCount : ' · ' + lockCount + ' locked')}</small>
          {lockButton}
        </div>
        <h2>{zh ? '已选 ' + selectedIds.length + ' 个节点' : selectedIds.length + ' nodes selected'}</h2>
        <div className="ed-actions">
          <button className="ex-btn" onClick={() => select(root)}>{t('取消多选', 'Clear selection')}</button>
          {copyButton}
          <button className="ex-link" disabled={blockDelete} onClick={() => open('batch')}>{titles.batch}</button>
        </div>
        {blockDelete && <small>{t('请至少保留一个节点。', 'Keep at least one node.')}</small>}
      </div> : <div className="ed-info">
        <div className="ed-caption">
          <small>{edge ? t('关系属性', 'Edge properties') : layerName(node.layer)}{latest.type && '  /  ' + latest.type}</small>
          {!edge && lockButton}
        </div>
        <h2>{currentName}</h2>
        <code>{edge ? relationId(edge) : root}</code>
        {edge && <div className="ed-pair">{point(edge.source)} → {point(edge.target)}</div>}
        {!!attributes && <details><summary>{t('自定义属性', 'Attributes')} ({attributes})</summary>
          <pre>{sizeWarning ?? attrsText}</pre></details>}
        <div className="ed-actions">
          <button className="ex-btn" disabled={!!sizeWarning} onClick={() => open(update)}><Icon name="edit" />{titles[update]}</button>
          {!edge && copyButton}
          <button className="ex-link" aria-label={titles[remove]} disabled={lastNode} onClick={() => open(remove)}>{t('删除', 'Delete')}</button>
        </div>
        {lastNode && <small>{t('图谱至少保留一个节点。', 'Keep at least one node.')}</small>}
      </div>}
      {multi && <AlignTools count={selectedIds.length - lockCount} zh={zh} align={command=>{
        const moved=canvas.current?.align(command)
        setStatus(moved?t('已调整所选节点','Selection arranged'):t('位置未变，请检查间距','No change. Check spacing.'))
      }}/>}
      {edge ? <EdgeTools id={relationId(edge)} view={workspace} commit={commit} zh={zh} /> : <>
        <StyleTools ids={selectedIds} view={workspace} commit={commit} zh={zh} />
        <FrameTools ids={selectedIds} view={workspace} commit={commit} zh={zh} />
      </>}
      {multi ? <div className="ed-edges ws-list">
        {selectedIds.map(id => <button key={id} onClick={() => chooseNodes(selectedIds.filter(x => x !== id))}>
          <span>{names.get(id)}</span><small>{id}</small><b aria-hidden="true">×</b>
        </button>)}
      </div> : edge ? <button className="ex-link" onClick={() => select(root)}>← {t('返回节点', 'Back to node')}</button>
        : <div className="ed-edges">
          <h3>{t('相连关系', 'Connected edges')} <span>{edges.length}</span></h3>
          {!edges.length && <p>{t('还没有关系。点击“添加关系”连接另一个节点。', 'Use Add edge to connect this node.')}</p>}
          {edges.slice(0, limit).map(r => <button key={relationId(r)} onClick={() => chooseEdge(relationId(r))} title={relationId(r)}>
            <b>{r.source === r.target ? '↻' : root === r.source ? '→' : '←'}</b>
            <span>{names.get(root === r.source ? r.target : r.source)}</span>
            <small>{r.type || pickText(r.label, locale) || t('未分类', 'Untyped')}</small>
          </button>)}
          {edges.length > limit && <button className="ex-link" onClick={() => setLimit(limit + 25)}>{t('显示更多', 'Show more')}</button>}
        </div>}
    </aside>

    <dialog ref={dialog} className="ex-dialog ed-dialog" aria-labelledby="ed-title"
      onClose={() => { if (!dialog.current?.open) setPanel(undefined) }}>
      <div className="ex-dialog-head">
        <h2 id="ed-title">{panel && titles[panel]}</h2>
        <button onClick={() => dialog.current?.close()} aria-label={t('关闭', 'Close')}><Icon name="close" /></button>
      </div>
      {panel==='library' ? <Library zh={zh} pick={item=>open('node',item)}/> : panel==='keys' ? <KeyGuide zh={zh}/> :
        panel === 'search' ? <NodeSearch data={data} autoFocus locale={locale} onPick={hit => select(hit.id)} onDismiss={() => dialog.current?.close()} />
        : panel && <form key={panel} onSubmit={submit}>
          {preset && <div className="ed-origin"><i style={{background:preset.style.color}}/>{preset.label}
            <button type="button" className="ex-link" onClick={()=>open('library')}>{t('更换模板','Change template')}</button>
          </div>}
          {panel === 'batch' ? <>
            <p>{selectedIds.map(id => names.get(id)).join(' · ')}</p>
            <p>{zh ? '将删除 ' + selectedIds.length + ' 个节点和 ' + data.relations.filter(r => selected.has(r.source) || selected.has(r.target)).length + ' 条相连关系。其余子节点会保留。'
              : 'Remove ' + selectedIds.length + ' nodes and ' + data.relations.filter(r => selected.has(r.source) || selected.has(r.target)).length + ' incident edges. Remaining children will be kept.'}</p>
          </> : removing ? <>
            <p>{currentName} · {edge ? relationId(edge) : root}</p>
            <p>{edge ? t('删除这条有向关系，保留两端节点。', 'Delete this directed edge and keep both endpoints.')
              : zh ? '将同时删除 ' + edges.length + ' 条相连关系，' + data.nodes.filter(n => n.parent === root).length + ' 个直属子节点会保留并解除包含关系。'
                : 'Also removes ' + edges.length + ' incident edges. Direct children will be kept without this parent.'}</p>
          </> : <>
            {panel === 'create' && <>
              <p>{t('从第一个节点开始。新图会替换当前图并清空编辑历史。', 'Start with one node. This replaces the graph and clears its history.')}</p>
              <label>{t('图谱名称', 'Graph name')}<input name="title" required autoFocus /></label>
            </>}
            {panel === 'link' || editEdge ? <>
              {endpoints && <EdgeEndpoints initial={endpoints} data={data} names={names} zh={zh} />}
              <div className="ed-cols">
                <label>{t('关系类型', 'Edge type')}<input name="kind" autoFocus defaultValue={editEdge ? edge?.type : ''} placeholder="calls" /></label>
                <label>{t('关系名称', 'Edge label')}<input name="label" defaultValue={editEdge ? pickText(edge?.label, locale) ?? '' : ''} /></label>
              </div>
              <label>{t('关系 ID', 'Edge ID')}
                <input name="id" readOnly={editEdge} defaultValue={editEdge && edge ? relationId(edge) : ''} placeholder={t('留空自动生成', 'Generated if empty')} />
              </label>
            </> : <>
              <div className="ed-cols">
                <label>{t('节点名称', 'Node name')}<input name="label" required autoFocus={panel !== 'create'} defaultValue={editNode ? names.get(root) : preset?.label ?? ''} /></label>
                <label>{t('节点 ID', 'Node ID')}<input name="id" readOnly={editNode} required defaultValue={editNode ? root : templateId} /></label>
              </div>
              {panel === 'create' ? <label>{t('图层名称', 'Layer name')}<input name="layer" required defaultValue={t('默认图层', 'Default')} /></label>
                : <div className="ed-cols">
                  <label>{t('图层', 'Layer')}<select name="layer" defaultValue={templateLayer?.id ?? node.layer}>
                    {data.layers.map(l => <option key={l.id} value={l.id}>{pickText(l.name, locale) ?? l.id}</option>)}
                  </select></label>
                  <label>{t('节点类型', 'Node type')}<input name="kind" defaultValue={editNode ? node.type : preset?.type ?? ''} placeholder="service" /></label>
                </div>}
            </>}
            {panel !== 'create' && <label>{t('自定义属性 JSON', 'Attributes JSON')}
              <textarea name="attrs" spellCheck={false} defaultValue={preset ? JSON.stringify(preset.attrs,null,2) : attrs ? attrsText : ''} placeholder={'{ "owner": "team" }'} />
            </label>}
          </>}
          {error && <p role="alert">{error}</p>}
          <div className="ed-actions">
            <button type="button" className="ex-btn" onClick={() => dialog.current?.close()}>{t('取消', 'Cancel')}</button>
            <button className={'ex-btn ex-primary' + (removing ? ' ed-danger' : '')} type="submit">
              {removing ? t('确认删除', 'Confirm deletion') : panel === 'create' ? t('创建图谱', 'Create graph') : t('应用更改', 'Apply changes')}
            </button>
          </div>
        </form>}
    </dialog>
  </div>
}
