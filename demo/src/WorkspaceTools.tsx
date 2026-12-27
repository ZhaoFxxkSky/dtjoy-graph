import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { StrataData, WorkspaceNodeStyle, WorkspaceView } from 'dtjoy-graph/headless'
import { packWorkspace, unpackWorkspace, WORKSPACE_BYTES, type Command } from './workspace-data'
import { TemplateTools, TonePicker } from './VisualTools'
import './workspace.css'

export function useWorkspaceDraft(data: StrataData, view: WorkspaceView, zh: boolean) {
  const key = 'dtjoy-graph/workspace-v1:' + location.pathname
  const [enabled, setEnabled] = useState(false)
  const [error, setError] = useState('')
  const [stored, setStored] = useState(() => {
    try { return localStorage.getItem(key) } catch { return null }
  })
  const [last, setLast] = useState<{ data: StrataData; view: WorkspaceView }>()
  const current = last?.data === data && last.view === view
  const conflict = zh ? '另一页面已更改本机草稿，自动保存已暂停。' : 'Draft changed in another tab. Autosave paused.'
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return
      setStored(event.newValue)
      setLast(undefined)
      if (enabled) { setEnabled(false); setError(conflict) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key, enabled, conflict])
  function save(first: boolean) {
    try {
      const text = packWorkspace(data, view, zh)
      const old = localStorage.getItem(key)
      if (old !== stored) {
        setStored(old)
        setLast(undefined)
        setError(conflict)
        setEnabled(false)
        return
      }
      if (first && old && text !== old && !confirm(zh ? '用当前工作区覆盖本机已有草稿？' : 'Replace this browser’s draft with the current workspace?')) return
      localStorage.setItem(key, text)
      setStored(text)
      setLast({ data, view })
      setEnabled(true)
      setError('')
    } catch {
      setEnabled(false)
      setError(zh ? '本机保存失败。请检查工作区大小、浏览器存储权限和剩余空间，或下载文件。'
        : 'Autosave failed. Check workspace size, storage permissions or free space, or download a file.')
    }
  }
  useEffect(() => {
    if (enabled && !current) save(false)
  }, [enabled, current, data, view])
  function clear() {
    if (!confirm(zh ? '删除本机草稿并关闭自动保存？当前画布会保留。' : 'Delete this local draft and stop autosaving? Your canvas will stay open.')) return
    try {
      const latest = localStorage.getItem(key)
      if (latest === stored) localStorage.removeItem(key)
      setStored(latest === stored ? null : latest)
      setError(latest === stored ? '' : conflict)
      setLast(undefined)
      setEnabled(false)
    } catch { setError(zh ? '无法删除草稿。' : 'Could not delete the draft.') }
  }
  function stop() { setEnabled(false); setError(''); setLast(undefined) }
  return { enabled, current, error, stored, clear, stop, toggle: () => enabled ? setEnabled(false) : save(true) }
}

interface FileProps {
  zh: boolean
  draft: ReturnType<typeof useWorkspaceDraft>
  onLoad: (next: ReturnType<typeof unpackWorkspace>) => void
  onSave: () => void
}
export function WorkspaceFiles({ zh, draft, onLoad, onSave }: FileProps) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const t = (cn: string, en: string) => zh ? cn : en
  function load(text: string) {
    try { onLoad(unpackWorkspace(text, zh)) }
    catch (err) { setError(t('无法打开工作区。', 'Cannot open workspace. ') + (err as Error).message) }
  }
  async function read(file: File) {
    setBusy(true)
    setError('')
    try {
      if (file.size > WORKSPACE_BYTES) throw new Error(t('工作区不能超过 4 MiB。', 'Workspace limit is 4 MiB.'))
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (picker.current?.closest('dialog')?.open) load(text)
    } catch (err) { setError((err as Error).message) }
    finally { setBusy(false) }
  }
  return <section className="ws-files">
    <p>{t('工作区包含完整图谱、布局、分组、主题和节点与连线样式。分享前请检查属性和名称。', 'Workspaces contain the full graph, layout, canvas groups, theme, node and edge styles. Review names and attributes before sharing.')}</p>
    <div className="ws-buttons">
      <button className="ex-btn ex-primary" onClick={onSave}>{t('下载工作区', 'Download workspace')}</button>
      <button className="ex-btn" disabled={busy} onClick={() => picker.current?.click()}>{t('打开工作区', 'Open workspace')}</button>
      <input hidden ref={picker} aria-label={t('工作区文件', 'Workspace file')} type="file" accept=".json,application/json"
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void read(file) }} />
    </div>
    <label className="ws-switch">
      <input type="checkbox" checked={draft.enabled} onChange={draft.toggle} />
      {t('自动保存到本机', 'Autosave in this browser')}
    </label>
    <p>{t('开启后立即在当前浏览器中保存一份草稿，同一浏览器的其他使用者可能读取。关闭开关会保留草稿。刷新或换图后需重新开启。',
      'Enabling this stores one draft now. Others using this browser may read it. Turning it off keeps the draft. Enable again after reload or replacement.')}</p>
    {draft.stored ? <div className="ws-buttons">
      <button className="ex-btn" disabled={busy} onClick={() => load(draft.stored!)}>{t('恢复草稿', 'Restore draft')}</button>
      <button className="ex-link" onClick={draft.clear}>{t('删除草稿', 'Delete draft')}</button>
    </div> : <small>{t('此浏览器没有工作区草稿。', 'No draft in this browser.')}</small>}
    {(error || draft.error) && <p role="alert">{error || draft.error}</p>}
  </section>
}

export function StyleTools({ ids, zh, view, commit }: {
  ids: string[]; zh: boolean; view: WorkspaceView; commit: (action: Command) => void
}) {
  const t = (cn: string, en: string) => zh ? cn : en
  const first = view.nodeStyles.get(ids[0])
  const common = (key: keyof WorkspaceNodeStyle) =>
    ids.every(id => view.nodeStyles.get(id)?.[key] === first?.[key]) ? first?.[key] : undefined
  const color = common('color')
  const shape = common('shape')
  const change = (style?: WorkspaceNodeStyle) => commit({ kind: 'styles', ids, style })
  return <section className="ws-styles" aria-label={t('节点样式', 'Node styles')}>
    <div><h3>{t('节点样式', 'Node styles')}</h3>
      <button className="ex-link" onClick={() => change()} disabled={!ids.some(id => view.nodeStyles.has(id))}>{t('恢复默认', 'Reset style')}</button>
    </div>
    <TonePicker zh={zh} color={color} onPick={color => change({ color })} />
    <div className="ws-shapes">
      {(['rect', 'round', 'pill'] as const).map((value, i) => <button key={value} aria-pressed={shape === value}
        onClick={() => change({ shape: value })}><i style={{ borderRadius: [1,4,10][i] }} />
        {(zh ? ['直角', '圆角', '胶囊'] : ['Square', 'Round', 'Pill'])[i]}</button>)}
    </div>
    <TemplateTools ids={ids} view={view} zh={zh} commit={commit} />
  </section>
}

export type MenuTarget = { x: number; y: number; node?: string; edge?: string }
export function ContextMenu({ at, close, items, zh }: {
  at: MenuTarget; close: () => void; items: { title: string; run: () => void; disabled?: boolean }[]; zh: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = ref.current!
    menu.style.left = Math.max(6, Math.min(at.x, innerWidth - menu.offsetWidth - 8)) + 'px'
    menu.style.top = Math.max(6, Math.min(at.y, innerHeight - menu.offsetHeight - 8)) + 'px'
    menu.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
    const outside = (e: Event) => { if (!menu.contains(e.target as Node)) close() }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', close)
    document.addEventListener('scroll', outside, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('resize', close)
      document.removeEventListener('scroll', outside, true)
    }
  }, [at])
  return <div className="ws-menu" ref={ref} role="menu" aria-label={zh ? '快捷菜单' : 'Actions'}
    onContextMenu={e => e.preventDefault()} onKeyDown={e => {
      if (e.key === 'Escape' || e.key === 'Tab') { close(); return }
      if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
      e.preventDefault()
      const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')]
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
      buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
    }}>
    {items.map(({ title, run, disabled }) => <button key={title} role="menuitem" disabled={disabled}
      onClick={() => { close(); run() }}>{title}</button>)}
  </div>
}
