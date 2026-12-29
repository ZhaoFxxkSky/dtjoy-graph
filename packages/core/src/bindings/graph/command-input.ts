import type { GraphCommandState, GraphCommandTarget, GraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import { commandPanel, hint } from './command-panel.js'

type Target = GraphCommandTarget
type Commands = readonly GraphCommandState[]

function chord(e: KeyboardEvent) {
  if (e.ctrlKey && e.metaKey || e.getModifierState('AltGraph')) return
  const mod = e.ctrlKey || e.metaKey
  if (mod === e.altKey) return
  // Option and Shift may change the character even on a Latin keyboard.
  const key = /^[a-z0-9]$/i.test(e.key) ? e.key.toUpperCase() : /^(?:Key|Digit)([A-Z0-9])$/.exec(e.code)?.[1]
  if (key) return (mod ? 'Mod' : 'Alt') + (e.shiftKey ? '+Shift+' : '+') + key
}

function hit(el: Element): Target {
  const item = el.closest<SVGElement>('[data-node-id],[data-edge-id],[data-port-id],[data-input-id]')?.dataset
  const id = item?.nodeId ?? item?.portId ?? item?.inputId
  if (id !== undefined) return { kind: 'node', id }
  return item?.edgeId !== undefined ? { kind: 'edge', id: item.edgeId } : { kind: 'canvas' }
}

export function attachCommandInput(root: HTMLElement, bar: HTMLElement, host: GraphPluginHost,
  run: (id: string, target?: Target) => void, failure: (error: unknown) => void) {
  const doc = root.ownerDocument
  const mac = /Mac|iPhone|iPad/.test(doc.defaultView?.navigator.platform ?? '')
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'dg-palette'
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.setAttribute('aria-expanded', 'false')
  trigger.setAttribute('aria-keyshortcuts', 'Control+k Meta+k')
  const key = doc.createElement('kbd')
  key.textContent = hint('Mod+K', mac)
  let commands: Commands = []
  let customMenu = false, zh = false
  let panel: ReturnType<typeof commandPanel> | undefined
  let context: Target | undefined
  let revision = 0

  function show(origin: Element, items: Commands, target?: Target, point?: { x: number; y: number }) {
    panel?.close(false)
    context = target
    revision = host.instance.getSnapshot().revision
    trigger.setAttribute('aria-expanded', String(!context))
    panel = commandPanel({ root, origin, point, mac, trigger,
      run: id => run(id, target),
      closed() {
        panel = context = undefined
        trigger.setAttribute('aria-expanded', 'false')
      },
    })
    panel.sync(items, zh)
  }
  // WebKit focuses the graph before a mouse click reaches this button.
  // Keep the open panel focused until the click can toggle it exactly once.
  trigger.onmousedown = e => {
    if (e.button === 0 && panel && !context) e.preventDefault()
  }
  trigger.onclick = () => panel && !context ? panel.close() : show(trigger, commands)

  function source(e: Event) {
    const el = e.target as Element
    if (el.closest('.dg-graph') !== root || el.closest('input,textarea,select,[role="textbox"],.dg-command-panel') ||
        (el as HTMLElement).isContentEditable) return
    return el
  }

  function openMenu(e: KeyboardEvent | MouseEvent, el: Element, target: Target) {
    const items = host.menu(target, failure)
    if (!items.length) return
    const rect = root.getBoundingClientRect()
    const box = el.getBoundingClientRect()
    const keyboard = 'key' in e
    const x = keyboard ? box.left + box.width / 2 : e.clientX
    const y = keyboard ? box.top + box.height / 2 : e.clientY
    e.preventDefault()
    e.stopPropagation()
    show(el.closest('[tabindex]') ?? root, items, target, { x: x - rect.left, y: y - rect.top })
  }

  function menu(e: KeyboardEvent | MouseEvent) {
    if (customMenu || e.defaultPrevented || !commands.some(item => item.menu)) return
    const el = source(e)
    if (el && (el === root || el.closest('.ec-canvas'))) openMenu(e, el, hit(el))
  }

  function spatialMenu(event: MouseEvent, id?: string) {
    openMenu(event, root, id === undefined ? { kind: 'canvas' } : { kind: 'node', id })
  }

  function keyboard(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || e.repeat) return
    const el = source(e)
    if (!el) return
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) return menu(e)
    const key = chord(e)
    if (!key) return
    if (key === 'Mod+K' && trigger.parentNode) show(el, commands)
    else {
      const item = commands.find(item => item.shortcut === key)
      if (!item?.enabled) return
      run(item.id)
    }
    e.preventDefault()
    e.stopPropagation()
  }
  root.addEventListener('contextmenu', menu)
  root.addEventListener('keydown', keyboard)

  function sync(items: Commands, chinese: boolean, palette: boolean, override: boolean) {
    commands = items
    customMenu = override
    zh = chinese
    if (items.length && palette) {
      const title = zh ? '命令' : 'Commands'
      trigger.setAttribute('aria-label', title)
      trigger.replaceChildren(title, key)
      if (!trigger.parentNode) bar.prepend(trigger)
    } else trigger.remove()
    if (!panel) return
    if (context ? customMenu || revision !== host.instance.getSnapshot().revision : !palette) return panel.close()
    const rows = context ? host.menu(context, failure) : items
    if (rows.length) panel.sync(rows, zh)
    else panel.close()
  }

  return { sync, spatialMenu, dispose() {
    panel?.close(false)
    trigger.remove()
    root.removeEventListener('contextmenu', menu)
    root.removeEventListener('keydown', keyboard)
  } }
}
