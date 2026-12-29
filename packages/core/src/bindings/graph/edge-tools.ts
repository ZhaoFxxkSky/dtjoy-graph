import { pickText } from '../../locale.js'
import { relationId } from '../../resolve.js'
import { foldWorkspace } from '../../workspace-fold.js'
import { editWorkspaceEdges, WorkspaceReconnectError, type WorkspaceEdgeEdit } from '../../workspace-edge/edit.js'
import { editorFields } from './fields.js'
import { toolbarPopover } from './popover.js'
import type { GraphFrame } from './types.js'

// 折叠产生的代理端点无法改接。仅允许选择原始端点均可见的连线。
function targets(frame: GraphFrame) {
  const visible = frame.collapsedIds?.length ? foldWorkspace(frame.source, frame.collapsedIds).data : frame.source
  const nodes = new Set(visible.nodes.map(n => n.id))
  const selected = new Set(frame.selectedIds)
  const all = frame.source.relations.filter(r => nodes.has(r.source) && nodes.has(r.target))
  const inside = all.filter(r => selected.has(r.source) && selected.has(r.target))
  const current = all.find(r => relationId(r) === frame.edgeId)
  return { nodes: visible.nodes, all, inside, current }
}

export function attachEdgeTools(host: HTMLElement) {
  const doc = host.ownerDocument
  let frame: GraphFrame
  const text = (cn: string, en: string) => frame.locale === 'zh-CN' ? cn : en
  function button(click: () => void, label = '') {
    const el = doc.createElement('button')
    el.type = 'button'
    el.textContent = label
    el.onclick = click
    return el
  }
  const trigger = button(() => panel.hidden ? open() : popover.dismiss())
  const panel = doc.createElement('div')
  panel.className = 'dg-selection-panel dg-edge-panel'
  const popover = toolbarPopover(host, trigger, panel)
  host.replaceChildren(trigger, panel)
  function close() {
    popover.dismiss()
    trigger.focus({ preventScroll:true })
  }

  function open() {
    const { nodes, all, inside, current } = targets(frame)
    const fields = doc.createElement('div')
    const { field, select, options } = editorFields(fields)
    const scope = select(text('编辑范围', 'Edit scope'), [])
    if (current) options(scope, [['current', text('当前连线','Current edge')]])
    else if (inside.length) options(scope, [['inside', text('选区内部','Within selection') + ' (' + inside.length + ')']])
    const allOption = doc.createElement('option')
    allOption.value = 'all'
    allOption.textContent = text('全部可见连线', 'All visible edges') + ' (' + all.length + ')'
    scope.append(allOption)
    const choices: [string,string][] = nodes.map(n => [n.id, pickText(n.label, frame.locale ?? 'en') || n.id])
    function endpoint(source: boolean) {
      const node = select(source ? text('起点', 'Source node') : text('终点', 'Target node'), choices)
      const port = select(source ? text('起点端口', 'Source port') : text('终点端口', 'Target port'), [])
      const original = source ? current?.source : current?.target
      const originalPort = source ? current?.sourcePort : current?.targetPort
      if (original !== undefined) node.value = original
      function update() {
        const ports = nodes.find(n => n.id === node.value)?.ports
        const names = (source ? ports?.outputs : ports?.inputs) ?? []
        options(port, names.map(name => [name, name]))
        if (node.value === original && originalPort !== undefined) port.value = originalPort
      }
      node.oninput = update
      update()
      return { node, port, show(enabled: boolean) {
        node.parentElement!.hidden = !enabled
        port.parentElement!.hidden = !enabled || !port.options.length
      } }
    }
    const from = endpoint(true), to = endpoint(false)
    const reset = field(text('恢复自动路径','Reset path'), 'checkbox')
    const keep: [string, string] = ['', text('保持不变','Keep')]
    const clear: [string, string] = ['clear', text('恢复默认','Default')]
    const pattern = select(text('线型','Pattern'), [keep, ['solid',text('实线','Solid')], ['dashed',text('虚线','Dashed')],
      ['dotted',text('点线','Dotted')], clear])
    const width = select(text('线宽','Width'), [keep, ...[1,2,3,4,5,6].map((n): [string,string] => [String(n),n+' px']), clear])
    const flow = select(text('流动速度','Flow'), [keep, ['off',text('关闭','Off')], ['slow',text('慢','Slow')],
      ['normal',text('正常','Normal')], ['fast',text('快','Fast')], clear])
    const paint = select(text('连线颜色','Edge color'), [keep, ['custom', text('自定义','Custom')], clear])
    const color = field(text('自定义颜色','Custom color'), 'color')
    const originalStyle = current && frame.edgeStyles?.get(relationId(current))
    color.value = originalStyle?.color ?? '#087864'
    const footer = doc.createElement('div')
    footer.className = 'dg-filter-footer'
    const status = doc.createElement('span')
    status.setAttribute('role', 'status')
    const apply = button(() => {
      const result = preview()
      if (result?.changedIds.length) {
        close()
        frame.onEdgeEdit?.(result)
      }
    }, text('应用更改','Apply edits'))
    apply.className = 'dg-apply'
    footer.append(status, button(close, text('取消','Cancel')), apply)
    panel.replaceChildren(fields, footer)

    function preview() {
      const single = scope.value === 'current' && current
      const ids = single ? [relationId(single)] : (scope.value === 'inside' ? inside : all).map(relationId)
      from.show(!!single)
      to.show(!!single)
      reset.parentElement!.hidden = !single || !originalStyle?.waypoints
      color.parentElement!.hidden = paint.value !== 'custom'
      const style: NonNullable<WorkspaceEdgeEdit['style']> = {}
      if (paint.value) style.color = paint.value === 'clear' ? null : color.value
      if (width.value) style.width = width.value === 'clear' ? null : Number(width.value)
      if (pattern.value) style.pattern = pattern.value === 'clear' ? null : pattern.value as typeof style.pattern
      if (flow.value) style.flow = flow.value === 'clear' ? null : flow.value as typeof style.flow
      const edit: WorkspaceEdgeEdit = { style }
      if (single) {
        const source = from.node.value, target = to.node.value
        const sourcePort = from.port.value || undefined, targetPort = to.port.value || undefined
        if (source !== single.source || target !== single.target ||
            sourcePort !== (single.sourcePort ?? from.port.options[0]?.value) ||
            targetPort !== (single.targetPort ?? to.port.options[0]?.value)) {
          edit.reconnect = { source, target, sourcePort, targetPort }
        }
        if (reset.checked) edit.waypoints = null
      }
      try {
        const result = editWorkspaceEdges(frame.source, frame.edgeStyles, ids, edit, { locale:frame.locale, ...frame.connectionRules })
        const count = result.changedIds.length
        status.textContent = text('将修改 ' + count + ' 条连线', count === 1 ? '1 edge affected' : count + ' edges affected')
        apply.disabled = !count
        return result
      } catch (error) {
        apply.disabled = true
        status.textContent = error instanceof WorkspaceReconnectError ? error.message : text('请检查连线设置', 'Check edge settings')
      }
    }
    fields.oninput = () => { preview() }
    preview()
    popover.show(scope)
  }
  let key = ''
  function sync(next: GraphFrame) {
    const changed = JSON.stringify([next.selectedIds, next.edgeId, next.collapsedIds, next.locale])
    const enabled = !!next.onEdgeEdit && targets(next).all.length > 0
    if (!panel.hidden && (!enabled || changed !== key || next.source !== frame.source || next.edgeStyles !== frame.edgeStyles)) {
      popover.dismiss()
    }
    frame = next
    key = changed
    trigger.disabled = !enabled
    trigger.textContent = text('编辑连线', 'Edit edges')
    panel.setAttribute('aria-label', trigger.textContent)
  }
  return { host, sync, dispose: popover.dispose }
}
