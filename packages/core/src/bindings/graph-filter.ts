import { pickText } from '../locale.js'
import { filterWorkspace, type WorkspaceFilter } from '../workspace-filter.js'
import type { GraphFrame } from './graph.js'

type ListKey = 'layers' | 'types' | 'relationTypes'

// Both adapters provide a host. Keep the draft local until the user applies it.
export function attachGraphFilter(host: HTMLElement, initial: GraphFrame) {
  const doc = host.ownerDocument
  let frame = initial
  let zh = false
  let draft: WorkspaceFilter = {}
  let chosen: string[] = []
  const text = (cn:string, en:string) => zh ? cn : en
  function button(label: string, click: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.textContent = label
    el.onclick = click
    return el
  }
  const open = button('',() => panel.hidden ? edit() : dismiss())
  const isolate = button('',() => commit({ ...frame.filter, roots:chosen, direction:'both', maxHops:1 }))
  const restore = button('',() => commit(null))
  const count = doc.createElement('span')
  count.setAttribute('role','status')
  const panel = doc.createElement('div')
  panel.className = 'dg-filter-panel'
  panel.tabIndex = -1
  panel.setAttribute('role','group')
  const fields = doc.createElement('div')
  const footer = doc.createElement('div')
  footer.className = 'dg-filter-footer'
  const matches = doc.createElement('span')
  matches.setAttribute('role','status')
  panel.append(fields,footer)
  host.replaceChildren(open,isolate,count,restore,panel)

  function dismiss() {
    panel.hidden = true
    open.setAttribute('aria-expanded','false')
    doc.removeEventListener('pointerdown',outside,true)
  }
  function outside(e: Event) {
    if (!host.contains(e.target as Node)) dismiss()
  }
  function commit(filter: WorkspaceFilter | null) {
    dismiss()
    open.focus({preventScroll:true})
    frame.onFilterChange?.(filter)
  }
  function preview() {
    const { data } = filterWorkspace(frame.source,draft)
    matches.textContent = text(data.nodes.length+' 个节点 · '+data.relations.length+' 条关系',
      data.nodes.length+' nodes · '+data.relations.length+' links')
  }
  function group(label:string) {
    const el = doc.createElement('fieldset')
    const title = doc.createElement('legend')
    title.textContent = label
    el.append(title)
    fields.append(el)
    return el
  }
  function chips(key:ListKey, title:string, entries:Map<string,string>) {
    if (!entries.size) return
    const el = group(title)
    const selected = new Set(draft[key])
    function set() {
      if (selected.size) draft[key] = [...selected]
      else delete draft[key]
      for (const item of el.querySelectorAll('button')) {
        const active = item.value === '' ? !selected.size : selected.has(item.value)
        item.setAttribute('aria-pressed',String(active))
      }
      preview()
    }
    el.append(button(text('全部','All'),() => { selected.clear(); set() }))
    for (const [value,label] of entries) {
      const item = button(label,() => {
        if (selected.has(value)) selected.delete(value)
        else selected.add(value)
        set()
      })
      item.value = value
      item.title = value
      item.setAttribute('aria-pressed',String(selected.has(value)))
      el.append(item)
    }
    el.querySelector('button')!.setAttribute('aria-pressed',String(draft[key] === undefined))
  }
  function range() {
    const section = group(text('关联范围','Neighborhood'))
    const box = doc.createElement('input')
    box.type = 'checkbox'
    box.checked = draft.roots !== undefined
    box.disabled = !box.checked && !chosen.length
    const label = doc.createElement('label')
    const roots = draft.roots ?? chosen
    label.append(box,text(' 隔离选中',' Isolate selection')+' ('+roots.length+')')
    const direction = doc.createElement('select')
    direction.setAttribute('aria-label',text('关系方向','Direction'))
    for (const [value,name] of [['both',text('双向','Both')],['incoming',text('上游','Incoming')],['outgoing',text('下游','Outgoing')]]) {
      const option = doc.createElement('option')
      option.value = value
      option.textContent = name
      direction.append(option)
    }
    direction.value = draft.direction ?? 'both'
    const hops = doc.createElement('select')
    hops.setAttribute('aria-label',text('跳数','Hops'))
    for (const n of new Set([0,1,2,3,4,draft.maxHops ?? 1])) {
      const option = doc.createElement('option')
      option.value = String(n)
      option.textContent = n === 0 ? text('仅选中','Roots') : n + text(' 跳',n === 1 ? ' hop' : ' hops')
      hops.append(option)
    }
    hops.value = String(draft.maxHops ?? 1)
    direction.disabled = hops.disabled = !box.checked
    section.append(label,direction,hops)
    section.onchange = () => {
      direction.disabled = hops.disabled = !box.checked
      if (box.checked) {
        draft.roots = roots
        draft.direction = direction.value as WorkspaceFilter['direction']
        draft.maxHops = Number(hops.value)
      } else {
        delete draft.roots
        delete draft.direction
        delete draft.maxHops
      }
      preview()
    }
  }
  function edit() {
    draft = { ...frame.filter }
    panel.style.setProperty('--dg-panel-height',host.parentElement!.clientHeight+'px')
    const {source,locale} = frame
    fields.replaceChildren()
    const input = doc.createElement('input')
    input.type = 'search'
    input.placeholder = text('按名称或 ID 筛选','Filter by name or ID')
    input.setAttribute('aria-label',input.placeholder)
    input.value = draft.query ?? ''
    input.oninput = () => {
      if (input.value.trim()) draft.query = input.value.trim()
      else delete draft.query
      preview()
    }
    fields.append(input)
    range()
    chips('layers',text('图层','Layers'),new Map(source.layers.map(l => [l.id,pickText(l.name,locale) ?? l.id])))
    const types = (items: {type?:string}[]) => new Map(items.flatMap(i => i.type ? [[i.type,i.type] as const] : []))
    chips('types',text('节点类型','Node types'),types(source.nodes))
    chips('relationTypes',text('关系类型','Relation types'),types(source.relations))
    const apply = button(text('应用筛选','Apply'),() => {
      const active = draft.query || draft.layers || draft.types || draft.relationTypes || draft.roots
      commit(active ? draft : null)
    })
    apply.className = 'dg-apply'
    input.onkeydown = e => {
      if (!e.isComposing && e.key === 'Enter') { e.preventDefault(); apply.click() }
    }
    footer.replaceChildren(matches,button(text('取消','Cancel'),() => { dismiss(); open.focus() }),apply)
    preview()
    panel.hidden = false
    open.setAttribute('aria-expanded','true')
    doc.addEventListener('pointerdown',outside,true)
    const touch = doc.defaultView?.matchMedia?.('(pointer: coarse)').matches
    const target = touch ? panel : input
    target.focus({preventScroll:true})
  }
  host.onkeydown = e => {
    if (e.key !== 'Escape' || panel.hidden) return
    e.stopPropagation()
    e.preventDefault()
    dismiss()
    open.focus()
  }
  function focusOut(e: FocusEvent) {
    if (e.relatedTarget && !host.contains(e.relatedTarget as Node)) dismiss()
  }
  host.addEventListener('focusout',focusOut)
  function sync(next: GraphFrame) {
    if (frame.source !== next.source || frame.locale !== next.locale || frame.data !== next.data) dismiss()
    frame = next
    zh = frame.locale === 'zh-CN'
    const ids = new Set(frame.data.nodes.map(n => n.id))
    chosen = frame.edgeId === undefined ? frame.selectedIds.filter(id => ids.has(id)) : []
    count.textContent = ids.size + ' / ' + frame.source.nodes.length + text(' 节点',' nodes')
    open.textContent = text('筛选','Filter')
    panel.setAttribute('aria-label',text('筛选条件','Filter conditions'))
    isolate.textContent = text('隔离选中','Isolate')
    isolate.disabled = !chosen.length
    restore.textContent = text('恢复全图','Restore')
    restore.hidden = !frame.filter
    open.toggleAttribute('data-active',!!frame.filter)
  }
  dismiss()
  sync(initial)
  return { sync, dispose() {
    dismiss()
    host.onkeydown = null
    host.removeEventListener('focusout',focusOut)
    host.replaceChildren()
  } }
}
