import { describe, expect, it, vi } from 'vitest'
import { createGraphInstance, type GraphChange, type StrataData } from '@dtjoy-graph/interaction'
import {
  createGraphPluginHost, navigationHistoryPlugin, type GraphPlugin, type GraphPluginContext,
} from 'dtjoy-graph/plugins'
import { bindGraphState } from '../packages/core/src/bindings/graph/state'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'app', name: 'App' }],
  nodes: [{ id: 'a', label: 'Order', layer: 'app' }, { id: 'b', label: 'Pay', layer: 'app' },
    { id: 'child', label: 'Refund', layer: 'app', parent: 'a' }],
  relations: [{ id: 'call', source: 'a', target: 'b' }],
}

describe('graph plugin host', () => {
  it('reserves footer space only for visible commands without evaluating predicates during render', () => {
    const host = createGraphPluginHost(createGraphInstance(data))
    const enabled = vi.fn(() => true)
    const toolbar: GraphPlugin = { name: 'visible', install(ctx) {
      ctx.command({ id: 'open', label: 'Open', enabled, run() {} })
    } }
    expect(host.hasToolbar?.(true)).toBe(false)
    host.use({ name: 'hidden', install(ctx) {
      ctx.command({ id: 'find', label: 'Find', toolbar: false, enabled, run() {} })
    } })
    expect(host.hasToolbar?.()).toBe(false)
    expect(host.hasToolbar?.(true)).toBe(true)
    host.use(toolbar)
    expect(host.hasToolbar?.()).toBe(true)
    host.remove(toolbar)
    expect(host.hasToolbar?.()).toBe(false)
    host.dispose()
    expect(host.hasToolbar?.(true)).toBe(false)
    expect(enabled).not.toHaveBeenCalled()
  })

  it('keeps menu targets independent of selection and validates membership again at execution', () => {
    const graph = createGraphInstance({ ...data, relations: [{ source: 'a', target: 'b' }] }, { selectedIds: ['a'] })
    const host = createGraphPluginHost(graph)
    const menu: ('node' | 'edge')[] = ['node', 'edge']
    const run = vi.fn()
    const other = vi.fn(() => true)
    let ready = true
    host.use({ name: 'inspect', install(ctx) {
      ctx.command({ id: 'open', label: 'Inspect', toolbar: false, menu, shortcut: ' shift + mod + u ',
        enabled: (state, target) => ready && target?.kind !== 'canvas' && target?.id !== state.selectedIds[0], run })
      ctx.command({ id: 'clear', label: 'Clear', menu: ['canvas'], enabled: other, run })
    } })
    menu.pop()
    const node = { kind: 'node', id: 'b' } as const
    const edge = { kind: 'edge', id: 'a||b' } as const
    const rows = host.menu(node)
    expect(rows).toEqual([{ id: 'open', label: 'Inspect', plugin: 'inspect', toolbar: false, menu: ['node', 'edge'],
      shortcut: 'Mod+Shift+U', enabled: true, busy: false }])
    expect(Object.isFrozen(rows[0].menu)).toBe(true)
    expect(other).not.toHaveBeenCalled()
    expect(host.menu({ kind: 'node', id: 'a' })[0].enabled).toBe(false)
    expect(host.menu({ kind: 'canvas' }).map(item => item.id)).toEqual(['clear'])
    expect(host.run('clear', node)).toBe(false)
    ready = false
    expect(host.run('open', node)).toBe(false)
    ready = true
    expect(host.run('open', node)).toBe(true)
    expect(run).toHaveBeenCalledWith(graph.getSnapshot(), node)
    expect(Object.isFrozen(run.mock.calls[0][1])).toBe(true)
    expect(graph.getSnapshot().revision).toBe(0)
    expect(host.menu(edge)).toHaveLength(1)
    graph.update({ data: { ...data, nodes: data.nodes.slice(0, 1), relations: [] } })
    for (const stale of [node, edge]) {
      expect(host.menu(stale)).toEqual([])
      expect(host.run('open', stale)).toBe(false)
    }
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('rejects malformed or conflicting chords atomically and releases shortcuts on removal', () => {
    const host = createGraphPluginHost(createGraphInstance(data))
    function keys(name: string, ...chords: string[]): GraphPlugin {
      return { name, install(ctx) {
        chords.forEach((shortcut, i) => ctx.command({ id: name + i, label: name, shortcut, run() {} }))
      } }
    }
    for (const key of ['', 'Q', 'Shift+T', 'Mod++U', 'Alt+Mod+K', 'Alt+Alt+L', 'Ctrl+P', 'Mod+ArrowRight']) {
      expect(() => host.use(keys('bad', key))).toThrow(/Invalid graph shortcut/)
    }
    expect(() => host.use(keys('bad', 'mod+k'))).toThrow(/reserved/)
    expect(() => host.use(keys('bad', 'Alt+J', ' alt + j '))).toThrow(/Duplicate graph shortcut/)
    expect(() => host.use({ name: 'bad', install(ctx) {
      ctx.command({ id: 'none', label: 'None', menu: [], run() {} })
    } })).toThrow(/Invalid graph command menu/)
    expect(() => host.use({ name: 'bad', install(ctx) {
      // @ts-expect-error Invalid input from untyped clients must fail during registration.
      ctx.command({ id: 'bad', label: 'Invalid', toolbar: 'false', run() {} })
    } })).toThrow(/Invalid graph command toolbar/)
    expect(host.commands()).toEqual([])
    const first = keys('first', 'Alt+J')
    const next = keys('next', 'Mod+Shift+1', 'Alt+j')
    host.use(first)
    expect(() => host.use(next)).toThrow(/Duplicate graph shortcut/)
    expect(host.commands()).toHaveLength(1)
    host.remove(first)
    host.use(next)
    expect(host.commands().map(item => item.shortcut)).toEqual(['Mod+Shift+1', 'Alt+J'])
  })

  it('shares pending and error states across menu and untargeted calls', async () => {
    const host = createGraphPluginHost(createGraphInstance(data))
    const canvas = { kind: 'canvas' } as const
    const failure = vi.fn()
    host.use({ name: 'export', install(ctx) {
      ctx.command({ id: 'export', label: 'Export', menu: ['canvas'], run: async () => {} })
      ctx.command({ id: 'broken', label: 'Broken', menu: ['canvas'],
        enabled(_, target) { if (target) throw Error('menu error'); return true }, run() {} })
    } })
    const request = host.run('export', canvas)
    expect(host.commands()[0].busy).toBe(true)
    expect(host.run('export')).toBe(false)
    expect(host.menu(canvas, failure).map(item => item.enabled)).toEqual([false, false])
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({ message: 'menu error' }))
    expect(await request).toBe(true)
    expect(host.commands()[0].enabled).toBe(true)
  })

  it('shares one installation, rechecks commands, and releases stale APIs on removal', () => {
    const graph = createGraphInstance(data)
    const host = createGraphPluginHost(graph)
    const changed = vi.fn(), refreshed = vi.fn()
    const unsubscribe = host.subscribe(refreshed)
    const plugin: GraphPlugin<GraphPluginContext> = {
      name: 'selection',
      install(ctx) {
        ctx.onChange(changed)
        ctx.command({ id: 'clear', label: 'Clear', enabled: s => !!s.selectedIds.length,
          run: () => ctx.update({ selectedIds: [] }) })
        return ctx
      },
    }
    const api = host.use(plugin)
    expect(host.use(plugin)).toBe(api)
    expect(host.get(plugin)).toBe(api)
    expect(host.get({ ...plugin })).toBeUndefined()
    expect(host.remove({ ...plugin })).toBe(false)
    expect(() => host.use({ ...plugin })).toThrow(/Duplicate graph plugin/)
    expect(() => api.onChange(vi.fn())).toThrow(/during install/)
    expect(host.commands()).toEqual([{ id: 'clear', plugin: 'selection', label: 'Clear', enabled: false, busy: false }])
    expect(host.run('clear')).toBe(false)
    api.update({ selectedIds: ['a'] })
    expect(host.commands()[0].enabled).toBe(true)
    expect(host.run('clear')).toBe(true)
    expect(graph.getSnapshot().selectedIds).toEqual([])
    expect(changed).toHaveBeenCalledTimes(2)
    expect(refreshed).toHaveBeenCalledTimes(3)
    unsubscribe()
    expect(host.remove(plugin)).toBe(true)
    expect(api.signal.aborted).toBe(true)
    expect(host.remove(plugin)).toBe(false)
    expect(host.run('clear')).toBe(false)
    expect(host.commands()).toEqual([])
    expect(host.use(plugin)).not.toBe(api)
    expect(() => api.update({ mode: '3d' })).toThrow(/Inactive/)
    expect(refreshed).toHaveBeenCalledTimes(3)
    host.dispose()
    expect(host.commands()).toEqual([])
    expect(() => host.use(plugin)).toThrow(/disposed/)
    expect(graph.update({ mode: '3d' }).mode).toBe('3d')
    expect(changed).toHaveBeenCalledTimes(2)
  })

  it('stages commands and unwinds partial installation before retrying', () => {
    const graph = createGraphInstance(data)
    const host = createGraphPluginHost(graph)
    const cleanup: string[] = []
    const changed = vi.fn(), notify = vi.fn()
    host.use(navigationHistoryPlugin())
    host.subscribe(notify)
    expect(() => host.use({
      name: 'bad',
      install(ctx) {
        ctx.signal.addEventListener('abort', () => cleanup.push('abort'))
        ctx.onDispose(() => cleanup.push('first'))
        ctx.onDispose(() => cleanup.push('second'))
        ctx.onChange(changed)
        ctx.command({ id: 'new', label: 'New', run: vi.fn() })
        expect(host.run('new')).toBe(false)
        expect(() => ctx.update({ mode: '3d' })).toThrow(/Inactive/)
        ctx.command({ id: 'navigation.back', label: 'Conflict', run: vi.fn() })
      },
    })).toThrow(/Duplicate graph command/)
    expect(cleanup).toEqual(['abort', 'second', 'first'])
    expect(host.commands()).toHaveLength(2)
    expect(notify).not.toHaveBeenCalled()
    host.use({ name: 'bad', install: ctx => ctx.command({ id: 'new', label: 'Retry', run: vi.fn() }) })
    expect(host.run('new')).toBe(true)
    graph.update({ selectedIds: ['a'] })
    expect(changed).not.toHaveBeenCalled()
  })

  it('keeps plugins isolated across hosts and rejects an unrelated instance on a canvas', () => {
    const graph = createGraphInstance(data)
    const plugins = createGraphPluginHost(graph)
    const other = createGraphInstance(data)
    const second = createGraphPluginHost(other)
    const plugin = navigationHistoryPlugin()
    const firstApi = plugins.use(plugin), secondApi = second.use(plugin)
    graph.update({ selectedIds: ['a'] })
    expect(firstApi.canBack).toBe(true)
    expect(secondApi.canBack).toBe(false)
    expect(() => bindGraphState({ plugins, instance: other }, other.getSnapshot(), {}, vi.fn(), vi.fn())).toThrow(/same graph/)
    expect(() => bindGraphState({ plugins, data }, undefined, {}, vi.fn(), vi.fn())).toThrow(/same graph/)
    second.dispose()
    expect(firstApi.back()).toBe(true)
  })

  it('keeps notifying independent plugins after errors and tears down in reverse order exactly once', () => {
    const graph = createGraphInstance(data)
    const host = createGraphPluginHost(graph)
    const calls: string[] = []
    const notify = vi.fn()
    host.use({ name: 'one', install(ctx) {
      ctx.onChange(() => ctx.update({ mode: '3d' }))
      ctx.onDispose(() => calls.push('last'))
    } })
    host.use({ name: 'two', install(ctx) {
      ctx.onChange(notify)
      ctx.onDispose(() => { calls.push('first'); throw new Error('cleanup') })
    } })
    const history = host.use(navigationHistoryPlugin())
    expect(() => graph.update({ selectedIds: ['a'] })).toThrow(AggregateError)
    expect(history.canBack).toBe(true)
    expect(notify).toHaveBeenCalledTimes(1)
    expect(() => host.dispose()).toThrow('cleanup')
    expect(calls).toEqual(['first', 'last'])
    expect(history.length).toBe(0)
    expect(history.back()).toBe(false)
    host.dispose()
    graph.update({ mode: '3d' })
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('rejects invalid declarations before publishing contributions', () => {
    const host = createGraphPluginHost(createGraphInstance(data))
    expect(() => host.use({ name: ' ', install() {} })).toThrow(TypeError)
    expect(() => host.use({ name: 'async', install: async () => 1 })).toThrow(/synchronous/)
    for (const id of ['', '  ']) {
      expect(() => host.use({ name: 'bad', install: ctx => ctx.command({ id, label: 'X', run() {} }) })).toThrow(TypeError)
    }
    expect(host.commands()).toEqual([])
  })

  it('blocks duplicate async runs and ignores stale completions after reinstalling the same command', async () => {
    const graph = createGraphInstance(data)
    const host = createGraphPluginHost(graph)
    const requests: Array<(id: string) => void> = []
    const plugin: GraphPlugin = {
      name: 'resolve',
      install(ctx) {
        ctx.command({ id: 'load', label: 'Load', async run() {
          const id = await new Promise<string>(resolve => requests.push(resolve))
          ctx.update({ selectedIds: [id] })
        } })
      },
    }
    host.use(plugin)
    const first = host.run('load')
    expect(host.commands()[0]).toMatchObject({ busy: true, enabled: false })
    expect(host.run('load')).toBe(false)
    expect(requests).toHaveLength(1)
    host.remove(plugin)
    host.use(plugin)
    const second = host.run('load')
    requests[0]('a')
    expect(await first).toBe(false)
    expect(graph.getSnapshot().revision).toBe(0)
    expect(host.commands()[0].busy).toBe(true)
    requests[1]('b')
    expect(await second).toBe(true)
    expect(graph.getSnapshot().selectedIds).toEqual(['b'])
    expect(host.commands()[0]).toMatchObject({ busy: false, enabled: true })
  })

  it('isolates faulty predicates and releases busy commands when requests reject', async () => {
    const host = createGraphPluginHost(createGraphInstance(data))
    host.use({ name: 'fail', install(ctx) {
      ctx.command({ id: 'bad', label: 'Bad', enabled() { throw new Error('predicate') }, run() {} })
      ctx.command({ id: 'retry', label: 'Retry', async run() { throw new Error('request') } })
    } })
    const report = vi.fn()
    expect(host.commands(report).map(item => item.enabled)).toEqual([false, true])
    expect(report).toHaveBeenCalledTimes(1)
    await expect(host.run('retry')).rejects.toThrow('request')
    expect(host.commands(report)[1].busy).toBe(false)
  })

  it('returns observer failures through the same promise without losing the original request error', async () => {
    const host = createGraphPluginHost(createGraphInstance(data))
    const request = new Error('request')
    const observer = new Error('observer')
    host.use({ name: 'sync', install(ctx) {
      ctx.command({ id: 'sync', label: 'Sync', run: () => Promise.reject(request) })
    } })
    const stop = host.subscribe(() => { throw observer })
    const result = host.run('sync')
    expect(host.commands()[0].busy).toBe(true)
    stop()
    await expect(result).rejects.toMatchObject({ errors: [observer, request] })
    expect(host.commands()[0].busy).toBe(false)
  })
})

describe('navigation history', () => {
  it('restores an entire position with a single commit, including folds, filter, edge and mode', () => {
    const graph = createGraphInstance(data, { collapsedIds: ['a'] })
    const plugins = createGraphPluginHost(graph)
    const history = plugins.use(navigationHistoryPlugin())
    const events: GraphChange[] = []
    graph.subscribe(event => events.push(event))
    expect(history.length).toBe(1)
    expect(history.back()).toBe(false)
    graph.update({ mode: '3d', selectedIds: ['child'], collapsedIds: [], filter: { roots: ['a'], maxHops: 1 } }, 'canvas')
    graph.update({ edgeId: 'call', mode: '2d', filter: null })
    graph.update({ edgeId: 'call' })
    expect(history.length).toBe(3)
    expect(plugins.run('navigation.back')).toBe(true)
    expect(graph.getSnapshot()).toMatchObject({
      mode: '3d', selectedIds: ['child'], edgeId: null, collapsedIds: [], filter: { roots: ['a'], maxHops: 1 },
    })
    expect(history.back()).toBe(true)
    expect(graph.getSnapshot()).toMatchObject({ selectedIds: [], filter: null, mode: '2d', collapsedIds: ['a'] })
    expect(plugins.run('navigation.back')).toBe(false)
    expect(history.forward()).toBe(true)
    expect(plugins.run('navigation.forward')).toBe(true)
    expect(graph.getSnapshot()).toMatchObject({ mode: '2d', selectedIds: [], edgeId: 'call', filter: null })
    expect(events).toHaveLength(6)
    expect(history.length).toBe(3)
    expect(events.map(event => event.source)).toEqual(['canvas','api','api','api','api','api'])
  })

  it('bounds history, branches after going back, and forgets both directions on data replacement', () => {
    for (const limit of [NaN, Infinity, -1, 0, 1.2]) expect(() => navigationHistoryPlugin({ limit })).toThrow(RangeError)
    const graph = createGraphInstance(data)
    const plugins = createGraphPluginHost(graph)
    const history = plugins.use(navigationHistoryPlugin({ limit: 2 }))
    for (const id of ['a','b','child']) graph.update({ selectedIds: [id] })
    expect(history.length).toBe(3)
    history.back()
    history.back()
    expect(graph.getSnapshot().selectedIds).toEqual(['a'])
    expect(history.back()).toBe(false)
    graph.update({ edgeId: 'call' })
    expect(history.canForward).toBe(false)
    expect(history.length).toBe(2)
    history.back()
    graph.update({ data: { ...data, nodes: data.nodes.slice(0, 1), relations: [] } })
    expect(history.length).toBe(1)
    expect(history.canForward).toBe(false)
    expect(history.canBack).toBe(false)
    graph.update({ selectedIds: [] })
    const current = graph.getSnapshot()
    const onChange = vi.fn()
    plugins.subscribe(onChange)
    history.clear()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(graph.getSnapshot()).toBe(current)
    expect(history.canBack).toBe(false)
  })

  it('keeps the cursor aligned with committed state when a graph subscriber throws', () => {
    const graph = createGraphInstance(data)
    const host = createGraphPluginHost(graph)
    const history = host.use(navigationHistoryPlugin())
    graph.update({ selectedIds: ['a'] })
    const stop = graph.subscribe(() => { throw new Error('host error') })
    expect(() => history.back()).toThrow(AggregateError)
    stop()
    expect(history.canBack).toBe(false)
    expect(history.forward()).toBe(true)
    expect(graph.getSnapshot().selectedIds).toEqual(['a'])
  })
})
