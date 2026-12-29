import { searchNodes, type SearchHit } from '../../search.js'
import { foldWorkspace } from '../../workspace-fold.js'
import { locateWorkspaceNode, type WorkspaceLocation } from '../../workspace-locate.js'
import type { GraphFrame } from './types.js'

let sequence = 0

/** One combobox per mounted graph. The framework owns the host and all graph state. */
export function attachGraphSearch(host: HTMLElement, initial: GraphFrame,
  choose: (plan: WorkspaceLocation) => void, onClear: () => void) {
  const doc = host.ownerDocument
  const input = doc.createElement('input')
  const clear = doc.createElement('button')
  const list = doc.createElement('div')
  const status = doc.createElement('span')
  const box = doc.createElement('div')
  let frame = initial
  let hits: SearchHit[] = []
  let index = -1
  let zh = false
  list.id = 'dg-hits-' + ++sequence
  list.setAttribute('role','listbox')
  input.setAttribute('role','combobox')
  input.setAttribute('aria-controls', list.id)
  input.setAttribute('aria-autocomplete','list')
  input.autocomplete = 'off'
  input.spellcheck = false
  input.maxLength = 160
  input.enterKeyHint = 'search'
  status.setAttribute('role','status')
  clear.type = 'button'
  clear.textContent = '×'
  box.className = 'dg-results'
  box.append(status,list)
  host.replaceChildren(input,clear,box)

  function close() {
    box.hidden = true
    list.replaceChildren()
    hits = []
    index = -1
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
  }
  const fuzzy = (search: GraphFrame['search']) => typeof search === 'object' ? search.fuzzy ?? true : true
  const source = (search: GraphFrame['search']) => typeof search === 'object' ? search.from : undefined
  function sync(next: GraphFrame) {
    const changed = frame.data !== next.data || frame.locale !== next.locale ||
      fuzzy(frame.search) !== fuzzy(next.search) ||
      JSON.stringify(frame.collapsedIds) !== JSON.stringify(next.collapsedIds)
    frame = next
    zh = frame.locale === 'zh-CN'
    input.placeholder = zh ? '搜索节点或 ID' : 'Find node or ID'
    input.setAttribute('aria-label',input.placeholder)
    list.setAttribute('aria-label',zh ? '匹配节点' : 'Matching nodes')
    clear.setAttribute('aria-label',zh ? '清除搜索' : 'Clear search')
    if (changed && !box.hidden) show()
  }
  function highlight(i:number) {
    if (!hits.length) return
    list.children[index]?.setAttribute('aria-selected','false')
    index = (i + hits.length) % hits.length
    const row = list.children[index] as HTMLElement
    row.setAttribute('aria-selected','true')
    input.setAttribute('aria-activedescendant',row.id)
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
    else if (row.offsetTop+row.offsetHeight > list.scrollTop+list.clientHeight) {
      list.scrollTop = row.offsetTop+row.offsetHeight-list.clientHeight
    }
  }
  function show() {
    close()
    clear.hidden = !input.value
    if (!input.value.trim()) return
    const {data,locale,collapsedIds,search} = frame
    hits = searchNodes(data,{query:input.value,locale,fuzzy:fuzzy(search)}).hits
    const fold = collapsedIds?.length ? foldWorkspace(data,collapsedIds) : undefined
    status.textContent = hits.length ? hits.length + (zh ? ' 个匹配节点' : ' matches') : zh ? '没有匹配的节点' : 'No matching nodes'
    box.hidden = false
    input.setAttribute('aria-expanded','true')
    hits.forEach(({id,label},i) => {
      const row = doc.createElement('div')
      row.setAttribute('role','option')
      row.setAttribute('aria-selected','false')
      row.id = list.id + '-' + i
      const name = doc.createElement('strong'), detail = doc.createElement('small')
      name.textContent = label
      detail.textContent = id
      row.append(name,detail)
      if (fold?.hiddenBy.has(id)) {
        const badge = doc.createElement('span')
        badge.textContent = zh ? '已折叠' : 'Folded'
        row.append(badge)
      }
      row.onmousedown = e => e.preventDefault()
      row.onclick = () => pick(i)
      list.append(row)
    })
    highlight(0)
  }
  function pick(i:number) {
    const hit = hits[i]
    if (!hit) return
    const {data,search,collapsedIds} = frame
    const plan = locateWorkspaceNode(data,hit.id,{from:source(search),collapsedIds})
    if (!plan) return show()
    input.value = hit.label
    close()
    choose(plan)
    input.select()
  }
  function reset() {
    input.value = ''
    clear.hidden = true
    close()
  }
  input.onfocus = show
  input.onclick = () => { if (box.hidden) show() }
  clear.onclick = () => {
    onClear()
    input.focus({preventScroll:true})
  }
  input.oninput = () => {
    if (input.value) show()
    else clear.click()
  }
  input.onblur = close
  input.onkeydown = e => {
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      if (box.hidden) show()
      else highlight(index + (e.key === 'ArrowDown' ? 1 : -1))
    } else if (e.key === 'Enter') {
      if (box.hidden) show()
      pick(index)
    } else if (e.key === 'Escape') {
      if (!box.hidden) close()
      else clear.click()
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  reset()
  sync(initial)
  return {
    sync, reset,
    stale: (next: GraphFrame) => frame.data !== next.data || source(frame.search) !== source(next.search),
    unavailable() {
      status.textContent = zh ? '节点已折叠，请先展开父节点' : 'Expand the parent to reveal this node'
      box.hidden = false
      input.setAttribute('aria-expanded','true')
    },
    dispose:() => host.replaceChildren(),
  }
}
