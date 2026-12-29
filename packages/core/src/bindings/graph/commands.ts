import type { GraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import type { GraphFrame } from './types.js'

/** Own the buttons and the subscription, never the shared plugin host. */
export function graphCommands(root: HTMLElement) {
  let host: GraphPluginHost | undefined
  let bar: HTMLElement | null = null
  let unsubscribe: (() => void) | undefined
  let locale: GraphFrame['locale']
  let report: GraphFrame['onGraphError']
  const buttons = new Map<string, HTMLButtonElement>()

  function failure(error: unknown) {
    if (report) report(error)
    else console.error(error)
  }

  async function invoke(event: Event) {
    const id = (event.currentTarget as HTMLButtonElement).dataset.command!
    const active = host
    try { await active?.run(id) } catch (error) { if (active === host) failure(error) }
  }

  function render() {
    if (!host || !bar) return
    const commands = host.commands(failure)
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
      if (button.textContent !== name) button.textContent = name
      button.disabled = !enabled
      if (busy) button.setAttribute('aria-busy', 'true')
      else button.removeAttribute('aria-busy')
    }
  }

  function dispose() {
    unsubscribe?.()
    unsubscribe = undefined
    for (const button of buttons.values()) button.removeEventListener('click', invoke)
    buttons.clear()
    bar?.replaceChildren()
    bar = null
    host = undefined
  }
  function sync(frame: GraphFrame) {
    report = frame.onGraphError
    const element = frame.plugins ? root.querySelector<HTMLElement>('.dg-commands') : null
    if (host === frame.plugins && bar === element && locale === frame.locale) return
    if (host !== frame.plugins || bar !== element) {
      dispose()
      host = frame.plugins
      bar = element
      if (bar) unsubscribe = host?.subscribe(render)
    }
    locale = frame.locale
    render()
  }
  return { sync, dispose }
}
