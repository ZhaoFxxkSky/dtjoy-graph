import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import type { WorkspaceEdgeStyle, WorkspaceFrame, WorkspaceNodeStyle, WorkspaceTheme, WorkspaceView } from 'dtjoy-graph/headless'
import type { Command } from './workspace-data'
import './visual-tools.css'

interface Controls {
  zh: boolean
  view: WorkspaceView
  commit: (action: Command) => void
}

const themes = [
  ['default', '青瓷', 'Jade', '#62dfc7'],
  ['ocean', '深海', 'Ocean', '#64bdff'],
  ['orchid', '紫藤', 'Orchid', '#c29eff'],
  ['sunset', '日落', 'Sunset', '#ff9966'],
] as const

export function ThemePicker({ zh, view, commit }: Controls) {
  const key = view.theme ?? 'default'
  const current = themes.find(t => t[0] === key)!
  return <label className="vt-theme" style={{ '--vt-color': current[3] } as CSSProperties}
    title={zh ? '画布主题' : 'Canvas theme'}>
    <i aria-hidden="true" />
    <select aria-label={zh ? '画布主题' : 'Canvas theme'} value={key}
      onChange={e => commit({ kind: 'theme', value: e.target.value as WorkspaceTheme })}>
      {themes.map(([id, cn, en]) => <option value={id} key={id}>{zh ? cn : en}</option>)}
    </select>
  </label>
}

const tones = ['#57d9c2', '#73b8ff', '#b39bff', '#ef93be', '#ff987a', '#f6c769']
export function TonePicker({ zh, color, onPick }: { zh: boolean; color?: string; onPick: (color: string) => void }) {
  return <div className="ws-tones">
    {tones.map(tone => <button key={tone} aria-label={(zh ? '颜色 ' : 'Color ') + tone} style={{ background: tone }}
      aria-pressed={color?.toLowerCase() === tone} onClick={() => onPick(tone)} />)}
    <input type="color" aria-label={zh ? '自定义颜色' : 'Custom color'} value={color ?? '#8497ad'} onChange={e => onPick(e.target.value)} />
  </div>
}

const icons = [
  ['auto', '自动', 'Auto'], ['app', '应用', 'App'], ['service', '服务', 'Service'], ['database', '数据库', 'Database'],
  ['people', '用户', 'People'], ['chart', '报表', 'Chart'], ['cloud', '云', 'Cloud'],
] as const

export function TemplateTools({ ids, view, zh, commit }: Controls & { ids: string[] }) {
  function value<K extends 'template' | 'icon'>(key: K, fallback: WorkspaceNodeStyle[K]) {
    const values = new Set(ids.map(id => view.nodeStyles.get(id)?.[key] ?? fallback))
    return values.size === 1 ? [...values][0] : ''
  }
  const template = value('template', 'card')
  const icon = value('icon', 'auto')
  return <div className="vt-pair">
    <label>{zh ? '节点模板' : 'Template'}
      <select value={template} onChange={e => commit({ kind:'styles', ids, style:{ template:e.target.value as WorkspaceNodeStyle['template'] } })}>
        {!template && <option disabled value="">{zh ? '混合' : 'Mixed'}</option>}
        <option value="card">{zh ? '标准卡片' : 'Standard'}</option>
        <option value="compact">{zh ? '精简卡片' : 'Compact'}</option>
        <option value="detail">{zh ? '详细卡片' : 'Detailed'}</option>
        <option value="business">{zh ? '业务卡片' : 'Business'}</option>
      </select>
    </label>
    <label>{zh ? '节点图标' : 'Icon'}
      <select value={icon} onChange={e => commit({ kind:'styles', ids, style:{ icon:e.target.value as WorkspaceNodeStyle['icon'] } })}>
        {!icon && <option disabled value="">{zh ? '混合' : 'Mixed'}</option>}
        {icons.map(([id, cn, en]) => <option value={id} key={id}>{zh ? cn : en}</option>)}
      </select>
    </label>
  </div>
}

export function EdgeTools({ id, view, zh, commit }: Controls & { id: string }) {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const style = view.edgeStyles?.get(id)
  const apply = (next?: WorkspaceEdgeStyle) => commit({ kind:'edgeStyle', id, style:next })
  const heading = zh ? '连线样式' : 'Edge style'
  return <section className="ws-styles vt-edge" aria-label={heading}>
    <div><h3>{heading}</h3>
      <button className="ex-link" disabled={!style} onClick={() => apply()}>{zh ? '恢复默认' : 'Reset style'}</button>
    </div>
    <TonePicker zh={zh} color={style?.color} onPick={color => apply({ color })} />
    <div className="ws-shapes">
      {(['solid','dashed','dotted'] as const).map((pattern, i) =>
        <button key={pattern} aria-pressed={(style?.pattern ?? 'solid') === pattern} onClick={() => apply({ pattern })}>
          <span style={{ borderTopStyle: pattern }} />{(zh ? ['实线','虚线','点线'] : ['Solid','Dash','Dot'])[i]}
        </button>)}
    </div>
    <div className="vt-pair">
      <label>{zh ? '线宽' : 'Width'}
        <select value={style?.width ?? 2} onChange={e => apply({ width:Number(e.target.value) })}>
          {[...new Set([1,2,3,4,5,6,style?.width ?? 2])].sort((a,b) => a-b).map(w => <option key={w} value={w}>{w} px</option>)}
        </select>
      </label>
      <label>{zh ? '粒子流速' : 'Particle speed'}
        <select value={style?.flow ?? 'off'} onChange={e => apply({ flow:e.target.value as WorkspaceEdgeStyle['flow'] })}>
          {(['off','slow','normal','fast'] as const).map((flow, i) =>
            <option key={flow} value={flow}>{(zh ? ['关闭','慢速','常速','快速'] : ['Off','Slow','Normal','Fast'])[i]}</option>)}
        </select>
      </label>
    </div>
    {reduced && style?.flow && style.flow !== 'off' && <small>{zh ? '系统已开启减少动态效果，粒子动画已暂停。' : 'Reduced motion is on. Particles are paused.'}</small>}
  </section>
}

function newFrameId(groups?: WorkspaceView['frames']) {
  let index = 1
  while (groups?.has('frame-' + index)) index++
  return 'frame-' + index
}

export function FrameTools({ ids, zh, view, commit }: Controls & { ids: string[] }) {
  const t = (cn: string, en: string) => zh ? cn : en
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const selected = new Set(ids)
  const groups = [...(view.frames ?? [])]
  const touched = groups.filter(([, group]) => group.members.some(id => selected.has(id)))
  const single = touched.length === 1 && ids.every(id => touched[0][1].members.includes(id)) ? touched[0] : undefined
  const active = target ? view.frames?.get(target) : undefined
  const editing = !!single && target === single[0]
  const heading = single || touched.length ? t('管理分组', 'Manage group') : t('创建分组', 'Create group')
  function close() { dialog.current?.close() }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const title = String(form.get('name')).trim()
    if (!title) { setError(t('请填写分组名称。','Enter a group name.')); return }
    const frame: WorkspaceFrame = {
      title, color:String(form.get('color')), members:[...new Set([...(active?.members ?? []), ...ids])],
    }
    commit({ kind:'frame', id:target || newFrameId(view.frames), frame })
    close()
  }
  return <div className="vt-frame">
    <button className="vt-launch" aria-label={heading} onClick={() => {
      setOpen(true)
      setError('')
      setTarget(single?.[0] ?? '')
      dialog.current?.showModal()
    }}>
      <i style={{ borderColor: single?.[1].color }} />
      <span>{single?.[1].title ?? (touched.length ? t('多个分组','Multiple groups') : heading)}</span>
      <small>{touched.length ? heading : '+'}</small>
    </button>
    <dialog ref={dialog} aria-label={heading} className="ex-dialog ed-dialog" onClose={() => setOpen(false)}>
      <div className="ex-dialog-head">
        <h2>{heading}</h2><button aria-label={t('关闭','Close')} onClick={close}>×</button>
      </div>
      {open && <form onSubmit={save}>
        <p>{zh ? '已选 ' + ids.length + ' 个节点。分组只改变画布，不改变图谱中的关系。'
          : ids.length + ' selected. Canvas groups leave graph relations unchanged.'}</p>
        {!!groups.length && <label>{t('目标分组','Destination group')}
          <select value={target} onChange={e => { setTarget(e.target.value); setError('') }}>
            <option value="">{t('新建分组','New group')}</option>
            {groups.map(([id, group]) => <option value={id} key={id}>{group.title} ({group.members.length})</option>)}
          </select>
        </label>}
        <div key={target} className="vt-name">
          <label>{t('分组名称','Group name')}<input name="name" autoFocus required defaultValue={active?.title ?? ''} /></label>
          <label>{t('分组颜色','Group color')}<input name="color" type="color" defaultValue={active?.color ?? '#73b8ff'} /></label>
        </div>
        {touched.some(([id]) => id !== target) && <p>{t('选中节点将移出原分组，空分组会自动移除。','Selected nodes will leave their previous groups. Empty groups will be removed.')}</p>}
        {active && <p>{zh ? '组内共 ' + active.members.length + ' 个节点。名称与颜色对整组生效。'
          : active.members.length + ' existing members. Name and color apply to the entire group.'}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="ed-actions vt-actions">
          {!!touched.length && <button type="button" className="ex-link" onClick={() => {
            commit({ kind:'detach', ids }); close()
          }}>{t('移出分组','Detach selection')}</button>}
          {editing && <button type="button" className="ex-link" onClick={() => {
            commit({ kind:'frame', id:target }); close()
          }}>{t('解散分组','Ungroup all')}</button>}
          <button className="ex-btn ex-primary" type="submit">{active && !editing ? t('加入分组','Join group') : t('保存分组','Save group')}</button>
        </div>
      </form>}
    </dialog>
  </div>
}
