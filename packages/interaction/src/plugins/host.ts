import type { GraphChange, GraphInstance } from '../graph-instance/index.js'
import type { GraphCommand, GraphCommandState, GraphCommandTarget, GraphPlugin, GraphPluginContext, GraphPluginHost } from './types.js'
import { presentation, validTarget } from './command.js'

type Plugin = GraphPlugin<unknown>
interface Installation {
  name: string
  api: unknown
  commands: Map<string, GraphCommand>
  changes: ((event: GraphChange) => void)[]
  cleanup: (() => void)[]
  controller: AbortController
}

function text(value: string) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Expected a non-empty plugin name, command id or label')
  return value
}

function attempt(errors: unknown[], fn: () => void) {
  try { fn() } catch (error) { errors.push(error) }
}

function finish(errors: unknown[]) {
  if (errors.length === 1) throw errors[0]
  if (errors.length) throw new AggregateError(errors, 'Graph plugin callbacks failed')
}

function thenable(value: unknown): value is PromiseLike<unknown> {
  return !!value && typeof (value as { then?: unknown }).then === 'function'
}

function release(slot: Installation, errors: unknown[]) {
  slot.controller.abort()
  for (const cleanup of slot.cleanup.reverse()) attempt(errors, cleanup)
  slot.cleanup.length = slot.changes.length = 0
  slot.commands.clear()
}

/** One host can serve multiple viewers. Only the host owns plugin lifetimes. */
export function createGraphPluginHost(instance: GraphInstance): GraphPluginHost {
  const installed = new Map<Plugin, Installation>()
  const actions = new Map<string, GraphCommand>()
  const pending = new Map<GraphCommand, Set<string | undefined>>()
  const listeners = new Set<() => void>()
  let stop: (() => void) | undefined
  let disposed = false, busy = false

  function available() {
    if (disposed) throw new Error('Graph plugin host is disposed')
    if (busy) throw new Error('Cannot change plugins during installation, cleanup or publication')
  }

  function publish(errors: unknown[] = [], event?: GraphChange) {
    busy = true
    try {
      if (event) for (const slot of installed.values()) {
        for (const listener of slot.changes) attempt(errors, () => listener(event))
      }
      for (const listener of [...listeners]) attempt(errors, listener)
    } finally {
      busy = false
    }
    finish(errors)
  }

  function use<Api>(plugin: GraphPlugin<Api>): Api {
    available()
    const existing = installed.get(plugin)
    if (existing) return existing.api as Api
    const name = text(plugin.name)
    for (const slot of installed.values()) {
      if (slot.name === name) throw new Error('Duplicate graph plugin: ' + name)
    }
    const controller = new AbortController()
    const slot: Installation = { name, controller, api: undefined, commands: new Map(), changes: [], cleanup: [] }
    let installing = true
    function setup() {
      if (!installing) throw new Error('Register graph plugin callbacks during install')
    }
    function active() {
      if (installing || controller.signal.aborted) throw new Error('Inactive graph plugin: ' + name)
    }
    const context: GraphPluginContext = {
      signal: controller.signal,
      getSnapshot: () => instance.getSnapshot(),
      has: (kind, id) => instance.has(kind, id),
      update(patch) {
        active()
        available()
        return instance.update(patch)
      },
      onChange(listener) { setup(); slot.changes.push(listener) },
      onDispose(cleanup) { setup(); slot.cleanup.push(cleanup) },
      command(command) {
        setup()
        const id = text(command.id)
        if (actions.has(id) || slot.commands.has(id)) throw new Error('Duplicate graph command: ' + id)
        if (typeof command.run !== 'function' || (command.enabled !== undefined && typeof command.enabled !== 'function') ||
            (command.pendingKey !== undefined && typeof command.pendingKey !== 'function')) {
          throw new TypeError('Invalid graph command: ' + id)
        }
        const label = typeof command.label === 'string' ? text(command.label) :
          Object.freeze({ en: text(command.label.en), 'zh-CN': text(command.label['zh-CN']) })
        const display = presentation(command, actions, slot.commands)
        slot.commands.set(id, { id, label, ...display, run: command.run, enabled: command.enabled, pendingKey: command.pendingKey })
      },
      refresh() {
        active()
        if (!busy) publish()
      },
    }
    // Stage all contributions privately. A failed install never exposes a partial toolbar.
    busy = true
    try {
      const api = plugin.install(Object.freeze(context))
      if (thenable(api)) {
        // A rejected async setup must not also leak an unhandled rejection.
        void Promise.resolve(api).catch(() => {})
        throw new TypeError('Graph plugin install must be synchronous')
      }
      slot.api = api
      stop ??= instance.subscribe(event => publish([], event))
      installed.set(plugin, slot)
      for (const [id, command] of slot.commands) actions.set(id, command)
    } catch (error) {
      installing = false
      const errors = [error]
      release(slot, errors)
      finish(errors)
    } finally {
      busy = installing = false
    }
    publish()
    return slot.api as Api
  }

  function remove(plugin: Plugin) {
    if (disposed || !installed.has(plugin)) return false
    available()
    const slot = installed.get(plugin)!
    installed.delete(plugin)
    for (const [id, command] of slot.commands) {
      pending.delete(command)
      actions.delete(id)
    }
    const errors: unknown[] = []
    busy = true
    if (!installed.size) {
      if (stop) attempt(errors, stop)
      stop = undefined
    }
    release(slot, errors)
    publish(errors)
    return true
  }

  function dispose() {
    if (disposed) return
    available()
    disposed = true
    const errors: unknown[] = []
    if (stop) attempt(errors, stop)
    stop = undefined
    const slots = [...installed.values()].reverse()
    installed.clear()
    pending.clear()
    actions.clear()
    for (const slot of slots) release(slot, errors)
    try { publish(errors) } finally { listeners.clear() }
  }

  // Command identity, not just its id, distinguishes a new installation from
  // an earlier request that finishes after the plugin has been replaced.
  async function settle(action: GraphCommand, key: string | undefined, result: PromiseLike<unknown>) {
    const errors: unknown[] = []
    if (actions.get(action.id) === action) {
      const keys = pending.get(action) ?? new Set<string | undefined>()
      pending.set(action, keys.add(key))
      // A faulty observer must not strand the command or orphan its promise.
      attempt(errors, publish)
    }
    try { await result } catch (error) { errors.push(error) }
    const keys = pending.get(action)
    if (!keys?.delete(key)) return false
    if (!keys.size) pending.delete(action)
    publish(errors)
    return true
  }

  function list(onError?: (cause: unknown) => void, target?: GraphCommandTarget) {
    const state = instance.getSnapshot()
    const commands: GraphCommandState[] = []
    for (const slot of installed.values()) {
      for (const action of slot.commands.values()) {
        if (target && !action.menu?.includes(target.kind)) continue
        const { run, enabled: check, pendingKey, ...display } = action
        let busy = false, enabled = false
        try {
          busy = pending.get(action)?.has(pendingKey?.(state, target)) ?? false
          enabled = !busy && (check?.(state, target) ?? true)
        } catch (error) {
          if (!onError) throw error
          onError(error)
        }
        commands.push({ ...display, plugin: slot.name, enabled, busy })
      }
    }
    return commands
  }

  const host: GraphPluginHost = {
    instance, use, remove, dispose, commands: list,
    hasToolbar(palette = false) {
      for (const action of actions.values()) if (palette || action.toolbar !== false) return true
      return false
    },
    get: <Api>(plugin: GraphPlugin<Api>) => installed.get(plugin)?.api as Api | undefined,
    menu(target, onError) {
      return validTarget(instance, target) ? list(onError, Object.freeze({ ...target })) : []
    },
    run(id, target) {
      const action = actions.get(id)
      if (!action) return false
      available()
      if (target) {
        if (!action.menu?.includes(target.kind) || !validTarget(instance, target)) return false
        target = Object.freeze({ ...target })
      }
      const state = instance.getSnapshot()
      const key = action.pendingKey?.(state, target)
      if (pending.get(action)?.has(key) || (action.enabled && !action.enabled(state, target))) return false
      const result = action.run(state, target)
      return thenable(result) ? settle(action, key, result) : true
    },
    subscribe(listener) {
      if (!disposed) listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
  return Object.freeze(host)
}
