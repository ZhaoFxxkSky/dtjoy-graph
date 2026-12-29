import { toolbarPopover } from './popover.js'
import { bookmarkLibrary } from '../../graph-view/library.js'
import type { GraphFrame, GraphViewHandle } from './types.js'

export function attachBookmarks(host: HTMLElement, key: string | undefined, views: GraphViewHandle) {
  const doc = host.ownerDocument
  const library = bookmarkLibrary(key, () => doc.defaultView!.localStorage)
  let locale: GraphFrame['locale']
  let busy = false
  let disposed = false
  const text = (cn: string, en: string) => locale === 'zh-CN' ? cn : en
  function button(label: string, click: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.textContent = label
    el.onclick = click
    return el
  }
  const trigger = button('', () => panel.hidden ? open() : close())
  const panel = doc.createElement('div')
  panel.className = 'dg-bookmark-panel'
  const popover = toolbarPopover(host, trigger, panel)
  const close = popover.dismiss
  const fields = doc.createElement('div')
  const input = doc.createElement('input')
  input.maxLength = 64
  input.autocomplete = 'off'
  const save = button('', add)
  save.className = 'dg-apply'
  const status = doc.createElement('div')
  status.setAttribute('role', 'status')
  const list = doc.createElement('div')
  const warning = doc.createElement('div')
  fields.append(input, save)
  panel.append(fields, status, list, warning)
  host.replaceChildren(trigger, panel)

  function open() {
    status.textContent = ''
    popover.show(input)
  }
  function add() {
    if (busy) return
    const view = views.captureView()
    if (!view) {
      status.textContent = text('请等待切换完成，并确保有可见节点。', 'Wait for a stable view with visible nodes.')
      return
    }
    if (!library.add(input.value, view)) {
      status.textContent = text('请填写未使用的名称。', 'Enter a unique view name.')
      input.focus()
      return
    }
    input.value = ''
    status.textContent = text('已收藏', 'Saved')
    render()
  }
  function render() {
    list.replaceChildren()
    warning.textContent = library.fallback
      ? text('存储不可用或已变更，本次修改仅保留在当前组件。', 'Storage unavailable or changed. Changes stay in this session.')
      : key ? text('保存在此浏览器', 'Saved in this browser') : text('刷新后清空', 'Cleared on reload')
    for (const { name, view } of library.items) {
      const row = doc.createElement('div')
      const restore = button(name, async () => {
        if (busy) return
        busy = true
        status.textContent = text('正在恢复…', 'Restoring…')
        const ok = await views.restoreView(view).catch(() => false)
        busy = false
        if (disposed) return
        if (!ok) status.textContent = text('无法恢复，请检查数据和受控状态。', 'Check the data and controlled state.')
        else if (!panel.hidden) {
          close()
          trigger.focus({ preventScroll: true })
        }
      })
      restore.title = name
      restore.setAttribute('aria-label', text('恢复 ', 'Restore ') + name)
      const mode = doc.createElement('span')
      mode.textContent = view.mode.toUpperCase()
      const remove = button(text('删除', 'Delete'), () => {
        if (busy) return
        library.remove(name)
        status.textContent = text('已删除', 'Deleted')
        render()
        input.focus({ preventScroll: true })
      })
      remove.setAttribute('aria-label', text('删除 ', 'Delete ') + name)
      row.append(restore, mode, remove)
      list.append(row)
    }
  }
  function sync(next: GraphFrame['locale']) {
    if (locale === next && trigger.textContent) return
    locale = next
    trigger.textContent = text('视图收藏', 'Views')
    panel.setAttribute('aria-label', trigger.textContent)
    input.placeholder = text('视图名称', 'View name')
    input.setAttribute('aria-label', input.placeholder)
    save.textContent = text('保存', 'Save')
    render()
  }
  input.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    add()
  }
  return { host, key, sync, dispose() {
    disposed = true
    popover.dispose()
  } }
}
