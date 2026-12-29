import { WorkspaceFrameError, type WorkspaceSelectionEdit } from '../../workspace-selection/index.js'
import { toolbarPopover } from './popover.js'
import type { GraphFrame } from './types.js'

/** Local draft. Only the Apply button may publish a transaction. */
export function attachSelectionTools(host: HTMLElement) {
  const doc = host.ownerDocument
  let frame: GraphFrame
  let ids: string[] = []
  const text = (cn: string, en: string) => frame.locale === 'zh-CN' ? cn : en
  function button(click: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.onclick = click
    return el
  }
  const trigger = button(() => panel.hidden ? open() : popover.dismiss())
  const panel = doc.createElement('div')
  panel.className = 'dg-selection-panel'
  const popover = toolbarPopover(host, trigger, panel)
  host.replaceChildren(trigger, panel)

  function open() {
    panel.replaceChildren()
    const fields = doc.createElement('div')
    const footer = doc.createElement('div')
    footer.className = 'dg-filter-footer'
    const status = doc.createElement('span')
    status.setAttribute('role', 'status')
    function field(label: string, type: 'text' | 'color' | 'checkbox' | 'select') {
      const row = doc.createElement('label')
      const el = type === 'select' ? doc.createElement('select') : doc.createElement('input')
      if (el.tagName === 'INPUT') (el as HTMLInputElement).type = type
      el.setAttribute('aria-label', label)
      row.append(label, el)
      fields.append(row)
      return el
    }
    function select(label: string, items: [string, string][]) {
      const el = field(label, 'select') as HTMLSelectElement
      for (const [value, caption] of items) {
        const option = doc.createElement('option')
        option.value = value
        option.textContent = caption
        el.append(option)
      }
      return el
    }
    const keep: [string, string] = ['', text('保持不变', 'Keep')]
    const groups = [...frame.frames ?? []]
    const action = select(text('分组操作', 'Frame action'), [
      keep, ['create', text('新建分组', 'New frame')], ['add', text('加入分组', 'Add to frame')],
      ['update', text('修改整组', 'Edit whole frame')], ['remove', text('移出分组', 'Remove from frames')],
    ])
    const target = select(text('目标分组', 'Target frame'), groups.map(([key, value]) => [key, value.title]))
    const title = field(text('分组名称', 'Frame name'), 'text') as HTMLInputElement
    const color = field(text('分组颜色', 'Frame color'), 'color')
    color.value = '#087864'
    const transfer = field(text('允许跨组移动', 'Allow transfer'), 'checkbox') as HTMLInputElement
    const paint = select(text('节点颜色', 'Node color'), [
      keep, ['custom', text('自定义', 'Custom')], ['clear', text('恢复默认', 'Default')],
    ])
    const custom = field(text('自定义颜色', 'Custom color'), 'color')
    custom.value = '#4266bd'
    const shape = select(text('节点形状', 'Node shape'), [
      keep, ['rect', text('矩形', 'Rectangle')], ['round', text('圆角', 'Rounded')],
      ['pill', text('胶囊', 'Pill')], ['clear', text('恢复默认', 'Default')],
    ])
    const lock = select(text('节点位置', 'Position lock'), [
      keep, ['lock', text('锁定', 'Lock')], ['unlock', text('解锁', 'Unlock')],
    ])
    const apply = button(() => {
      if (!preview()) return
      const result = frame.editSelection?.(draft())
      if (result?.changedIds.length) close()
    })
    apply.textContent = text('应用更改', 'Apply edits')
    apply.className = 'dg-apply'
    const cancel = button(close)
    cancel.textContent = text('取消', 'Cancel')
    footer.append(status, cancel, apply)
    panel.append(fields, footer)

    function close() {
      popover.dismiss()
      trigger.focus({ preventScroll: true })
    }
    function draft(): WorkspaceSelectionEdit {
      const edit: WorkspaceSelectionEdit = {}
      const details = { title: title.value, color: color.value }
      const move = transfer.checked
      switch (action.value) {
        case 'create': edit.frame = { action: 'create', ...details, move }; break
        case 'add': edit.frame = { action: 'add', id: target.value, move }; break
        case 'update': edit.frame = { action: 'update', ...details }; break
        case 'remove': edit.frame = { action: 'remove' }; break
      }
      if (paint.value) edit.style = { color: paint.value === 'clear' ? null : custom.value }
      if (shape.value) {
        const value = shape.value
        edit.style = { ...edit.style, shape: value === 'rect' || value === 'round' || value === 'pill' ? value : null }
      }
      if (lock.value) edit.locked = lock.value === 'lock'
      return edit
    }
    function preview() {
      const details = action.value === 'create' || action.value === 'update'
      title.parentElement!.hidden = color.parentElement!.hidden = !details
      target.parentElement!.hidden = action.value !== 'add'
      transfer.parentElement!.hidden = !groups.length || (action.value !== 'add' && action.value !== 'create')
      custom.parentElement!.hidden = paint.value !== 'custom'
      apply.disabled = true
      if (action.value === 'add' && !groups.length) status.textContent = text('请先新建分组', 'Create a frame first')
      else if (details && !title.value.trim()) status.textContent = text('请填写分组名称', 'Enter a frame name')
      else {
        try {
          const count = frame.editSelection?.(draft(), { preview: true })?.changedIds.length ?? 0
          status.textContent = text('将修改 ' + count + ' 个节点', count === 1 ? '1 node affected' : count + ' nodes affected')
          apply.disabled = !count
        } catch (error) {
          status.textContent = error instanceof WorkspaceFrameError && error.code === 'conflict'
            ? text('成员已分组，请确认跨组移动', 'Already grouped. Allow transfer to move.')
            : text('请选择一个完整分组', 'Select one complete frame')
        }
      }
      return !apply.disabled
    }
    action.oninput = () => {
      transfer.checked = false
      const current = action.value === 'update' && groups.find(([, group]) => group.members.includes(ids[0]))?.[1]
      title.value = current ? current.title : ''
      color.value = current ? current.color : '#087864'
    }
    fields.oninput = preview
    preview()
    popover.show(action)
  }

  function sync(next: GraphFrame) {
    const selected = next.editSelection?.({}, { preview: true })?.ids ?? []
    if (!panel.hidden && (frame.source !== next.source || frame.frames !== next.frames || frame.locale !== next.locale ||
      JSON.stringify(ids) !== JSON.stringify(selected))) popover.dismiss()
    frame = next
    ids = selected
    trigger.disabled = !ids.length
    trigger.textContent = text('批量编辑', 'Edit selection')
    panel.setAttribute('aria-label', trigger.textContent)
  }
  return { host, sync, dispose: popover.dispose }
}
