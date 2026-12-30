import type { GraphCommandState, GraphCommandTarget, GraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import type { attachCommandInput } from './command-input.js'
import type { GraphFrame } from './types.js'

/** Own the buttons and the subscription, never the shared plugin host. */
export function graphCommands(root: HTMLElement) {
  let host: GraphPluginHost | undefined
  let bar: HTMLElement | null = null
  let unsubscribe: (() => void) | undefined
  let locale: GraphFrame['locale']
  let report: GraphFrame['onGraphError']
  let palette = false, override = false
  let items: readonly GraphCommandState[] = []
  let input: ReturnType<typeof attachCommandInput> | undefined
  let loading: Promise<typeof import('./command-input.js')> | undefined
  const buttons = new Map<string, HTMLButtonElement>()

  function failure(error: unknown) {
    if (report) report(error)
    else console.error(error)
  }

  async function run(id: string, target?: GraphCommandTarget) {
    const active = host
    try { await active?.run(id, target) } catch (error) { if (active === host) failure(error) }
  }
  function invoke(event: Event) {
    void run((event.currentTarget as HTMLButtonElement).dataset.command!)
  }

  function detachInput() {
    loading = undefined
    input?.dispose()
    input = undefined
  }

  // Plain toolbars stay synchronous. Only opted-in viewers load the keyboard and menu UI.
  function syncInput() {
    if (!items.length || !(palette || items.some(item => item.menu || item.shortcut))) return detachInput()
    if (input) return input.sync(items, locale === 'zh-CN', palette, override)
    if (loading) return
    const request = loading = import('./command-input.js')
    request.then(({ attachCommandInput }) => {
      if (loading !== request || !host || !bar) return
      input = attachCommandInput(root, bar, host, run, failure)
      syncInput()
    }).catch(error => { if (loading === request) failure(error) })
  }

  function render() {
    if (!host || !bar) return
    items = host.commands(failure)
    const commands = items.filter(item => item.toolbar !== false)
    bar.dataset.bar = String(!!(commands.length || (palette && items.length)))
    const keep = new Set(commands.map(item => item.id))
    for (const [id, button] of buttons) {
      if (keep.has(id)) continue
      button.removeEventListener('click', invoke)
      button.remove()
      buttons.delete(id)
    }
    bar.setAttribute('aria-label', locale === 'zh-CN' ? '插件操作' : 'Plugin actions')
    for (const { id, label, enabled, busy } of commands) {
      let button = buttons.get(id)
      if (!button) {
        button = bar.ownerDocument.createElement('button')
        button.type = 'button'
        button.dataset.command = id
        button.addEventListener('click', invoke)
        buttons.set(id, button)
        bar.append(button)
      }
      const name = typeof label === 'string' ? label : label[locale ?? 'en']
      // Keep the accessible name stable while CSS adds a busy indicator.
      if (button.textContent !== name) {
        button.textContent = name
        button.setAttribute('aria-label', name)
      }
      button.disabled = !enabled
      if (busy) button.setAttribute('aria-busy', 'true')
      else button.removeAttribute('aria-busy')
    }
    syncInput()
  }

  function dispose() {
    unsubscribe?.()
    unsubscribe = undefined
    items = []
    detachInput()
    for (const button of buttons.values()) button.removeEventListener('click', invoke)
    buttons.clear()
    bar?.replaceChildren()
    bar = null
    host = undefined
  }
  function sync(frame: GraphFrame) {
    report = frame.onGraphError
    const element = frame.plugins ? root.querySelector<HTMLElement>('.dg-commands') : null
    if (host === frame.plugins && bar === element && locale === frame.locale &&
        palette === !!frame.commandPalette && override === !!frame.onMenu) return
    if (host !== frame.plugins || bar !== element) {
      dispose()
      host = frame.plugins
      bar = element
      if (bar) unsubscribe = host?.subscribe(render)
    }
    locale = frame.locale
    palette = !!frame.commandPalette
    override = !!frame.onMenu
    render()
  }
  return { sync, dispose, menu: (event: MouseEvent, node?: string) => input?.spatialMenu(event, node) }
}
