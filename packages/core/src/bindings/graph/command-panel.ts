import type { GraphCommandState } from '@dtjoy-graph/interaction/plugins'

let sequence = 0

export function hint(chord: string, mac: boolean) {
  return chord.replace('Mod', mac ? '⌘' : 'Ctrl').replace('Alt', mac ? '⌥' : 'Alt')
}

interface Options {
  root: HTMLElement
  trigger: HTMLButtonElement
  origin: Element
  point?: { x: number; y: number }
  mac: boolean
  run(id: string): void
  closed(): void
}

/** The menu and combobox keep focus on a stable element while commands change. */
export function commandPanel({ root, origin, point, mac, run, closed, trigger }: Options) {
  const doc = root.ownerDocument
  const panel = doc.createElement('div')
  panel.className = 'dg-command-panel'
  panel.setAttribute('role', point ? 'menu' : 'dialog')
  const list = doc.createElement('div')
  list.id = 'dg-options-' + ++sequence
  const empty = doc.createElement('div')
  empty.setAttribute('role', 'status')
  const input = doc.createElement('input')
  if (point) {
    panel.tabIndex = -1
  } else {
    input.type = 'text'
    input.autocomplete = 'off'
    input.spellcheck = false
    input.setAttribute('role', 'combobox')
    input.setAttribute('aria-autocomplete', 'list')
    input.setAttribute('aria-expanded', 'true')
    input.setAttribute('aria-controls', list.id)
    list.setAttribute('role', 'listbox')
    panel.append(input)
  }
  const focus = point ? panel : input
  panel.append(list, empty)
  root.append(panel)
  let items: readonly GraphCommandState[] = []
  let rows: readonly GraphCommandState[] = []
  let current = -1
  let zh = false

  function position() {
    if (!point) return
    const within = (value: number, space: number) => Math.max(8, Math.min(value, space - 8)) + 'px'
    panel.style.left = within(point.x, root.clientWidth - panel.offsetWidth)
    panel.style.top = within(point.y, root.clientHeight - panel.offsetHeight)
  }
  const observer = point ? new ResizeObserver(position) : undefined
  observer?.observe(root)

  function active(index: number, scroll = true) {
    const mark = point ? 'data-active' : 'aria-selected'
    list.children[current]?.setAttribute(mark, 'false')
    current = index
    const el = list.children[index] as HTMLElement | undefined
    if (!el) return focus.removeAttribute('aria-activedescendant')
    el.setAttribute(mark, 'true')
    focus.setAttribute('aria-activedescendant', el.id)
    if (scroll) {
      const top = el.offsetTop, bottom = top + el.offsetHeight
      if (top < list.scrollTop) list.scrollTop = top
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
    }
  }

  function select(index: number) {
    const item = rows[index]
    if (!item?.enabled) return
    close()
    run(item.id)
  }

  function render(previous?: string) {
    const query = input.value.trim().toLowerCase()
    rows = query ? items.filter(({ id, plugin, label, shortcut }) => {
      const names = typeof label === 'string' ? label : Object.values(label).join(' ')
      return [names, plugin, id, shortcut].join(' ').toLowerCase().includes(query)
    }) : items
    list.replaceChildren()
    empty.hidden = !!rows.length
    rows.forEach(({ id, enabled, busy, label, shortcut }, index) => {
      const el = doc.createElement('div')
      el.id = list.id + '-' + index
      el.dataset.command = id
      el.setAttribute('role', point ? 'menuitem' : 'option')
      el.setAttribute('aria-disabled', String(!enabled))
      if (busy) el.setAttribute('aria-busy', 'true')
      const title = doc.createElement('span')
      title.textContent = typeof label === 'string' ? label : label[zh ? 'zh-CN' : 'en']
      el.append(title)
      if (shortcut && !point) {
        const key = doc.createElement('kbd')
        key.textContent = hint(shortcut, mac)
        el.append(key)
      }
      el.onpointermove = () => active(index, false)
      el.onclick = () => select(index)
      list.append(el)
    })
    const found = rows.findIndex(row => row.id === previous)
    active(found < 0 ? Math.max(0, rows.findIndex(row => row.enabled)) : found)
    position()
  }

  function sync(commands: readonly GraphCommandState[], chinese: boolean) {
    const opening = !items.length
    zh = chinese
    items = commands
    const title = zh ? '命令' : 'Commands'
    panel.setAttribute('aria-label', title)
    list.setAttribute('aria-label', title)
    input.placeholder = zh ? '搜索命令…' : 'Search commands…'
    input.setAttribute('aria-label', input.placeholder)
    empty.textContent = zh ? '没有匹配的命令' : 'No matching commands'
    render(rows[current]?.id)
    if (opening) focus.focus({ preventScroll: true })
  }

  function close(restore = true) {
    observer?.disconnect()
    doc.removeEventListener('pointerdown', outside, true)
    doc.removeEventListener('focusin', outside, true)
    panel.remove()
    closed()
    if (restore) {
      const target = origin.isConnected && root.contains(origin) ? origin as HTMLElement : root
      target.focus({ preventScroll: true })
    }
  }
  function outside(e: Event) {
    if (!point && trigger.contains(e.target as Node)) return
    if (!panel.contains(e.target as Node)) close(false)
  }
  input.oninput = () => render()
  list.onmousedown = e => e.preventDefault()
  panel.onkeydown = e => {
    if (e.isComposing || e.defaultPrevented) return
    const n = rows.length
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter' || (point && e.key === ' ')) {
      if (!e.repeat) select(current)
    } else if (n && e.key === 'ArrowDown') active((current + 1) % n)
    else if (n && e.key === 'ArrowUp') active((current + n - 1) % n)
    else if (point && e.key === 'Home') active(0)
    else if (point && e.key === 'End') active(n - 1)
    else if (e.key === 'Tab') return close()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  doc.addEventListener('pointerdown', outside, true)
  doc.addEventListener('focusin', outside, true)
  return { sync, close }
}
