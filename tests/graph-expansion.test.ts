import { describe, expect, it, vi } from 'vitest'
import { createGraphInstance, type StrataData } from '@dtjoy-graph/interaction'
import { createGraphPluginHost, navigationHistoryPlugin } from 'dtjoy-graph/plugins'
import { graphExpansionPlugin, type GraphExpansionOptions, type GraphFragment } from 'dtjoy-graph/expansion'

const node = (id: string, layer = 'app') => ({ id, layer, label: id })
const edge = (source: string, target: string) => ({ source, target })
const data: StrataData = {
  version: 2, layers: [{ id: 'app', name: 'Services' }],
  nodes: [node('a'), node('b')], relations: [edge('a', 'b')],
}
const neighbors = (from: string, id: string): GraphFragment => ({ nodes: [node(id)], relations: [edge(from, id)] })
const target = (id: string) => ({ kind: 'node', id } as const)

function setup(options: GraphExpansionOptions) {
  const graph = createGraphInstance(data, { selectedIds: ['a'] })
  const host = createGraphPluginHost(graph)
  const plugin = graphExpansionPlugin(options)
  const api = host.use(plugin)
  const ids = () => graph.getSnapshot().data.nodes.map(item => item.id)
  return { graph, host, plugin, api, ids }
}

function deferred() {
  const requests: { id: string; signal: AbortSignal; resolve(fragment: GraphFragment): void; reject(reason: Error): void }[] = []
  const session = setup({ load: (id, { signal }) => new Promise<GraphFragment>((resolve, reject) => {
    requests.push({ id, signal, resolve, reject })
  }) })
  return { ...session, requests }
}

describe('graph expansion', () => {
  it('publishes a detached delta in one revision and restores the original source on last collapse', async () => {
    const item = { ...node('c'), attrs: { color: 'green' } }
    const fragment = { nodes: [{ ...node('a'), label: 'Remote' }, item], relations: [edge('a', 'b'), edge('a', 'c')] }
    const { graph, host, api } = setup({ load: () => fragment })
    const navigation = host.use(navigationHistoryPlugin())
    graph.update({ mode: '3d' })
    const before = graph.getSnapshot()
    const observed = vi.fn(() => api.status('a'))
    graph.subscribe(observed)
    expect(await api.expand('unknown')).toBe(false)
    expect(await api.expand('a')).toBe(true)
    expect(await api.expand('a')).toBe(false)
    const state = graph.getSnapshot()
    expect(state).toMatchObject({ revision: before.revision + 1, selectedIds: ['a'], mode: '3d' })
    expect(navigation.length).toBe(1)
    expect(state.data.nodes[0]).toBe(data.nodes[0])
    expect(state.data.relations).toEqual([edge('a', 'b'), edge('a', 'c')])
    expect(observed).toHaveReturnedWith('expanded')
    item.attrs.color = 'red'
    expect(state.data.nodes[2].attrs?.color).toBe('green')
    graph.update({ edgeId: 'a||c' })
    expect(api.collapse('a')).toBe(true)
    expect(graph.getSnapshot().data).toBe(data)
    expect(graph.getSnapshot().edgeId).toBeNull()
    expect(api.collapse('a')).toBe(false)
  })

  it('shares in-flight work for a node and merges independent responses in completion order', async () => {
    const { graph, api, requests, ids } = deferred()
    const a = api.expand('a')
    expect(api.expand('a')).toBe(a)
    const b = api.expand('b')
    expect(api.loadingIds).toEqual(['a', 'b'])
    graph.update({ selectedIds: ['b'], filter: { roots: ['b'] } })
    await Promise.resolve()
    expect(requests.map(item => item.id)).toEqual(['a', 'b'])
    requests[1].resolve(neighbors('b', 'shared'))
    expect(await b).toBe(true)
    requests[0].resolve(neighbors('a', 'shared'))
    expect(await a).toBe(true)
    expect(ids()).toEqual(['a', 'b', 'shared'])
    expect(graph.getSnapshot()).toMatchObject({ selectedIds: ['b'], filter: { roots: ['b'] } })
    expect(api.collapse('a')).toBe(true)
    expect(ids()).toEqual(['a', 'b', 'shared'])
    expect(graph.getSnapshot().data.relations).toEqual([edge('a', 'b'), edge('b', 'shared')])
    expect(api.expandedIds).toEqual(['b'])
    api.collapseAll()
    expect(graph.getSnapshot().data).toBe(data)
  })

  it('retains shared edges, their endpoints, parent chains and layers, then prunes unreachable cycles', async () => {
    const fragments: Record<string, GraphFragment> = {
      a: { layers: [{ id: 'db', name: 'Data' }], nodes: [node('table', 'db'), { ...node('col', 'db'), parent: 'table' }],
        relations: [edge('a', 'table'), edge('b', 'col')] },
      b: { nodes: [], relations: [edge('b', 'col')] },
      col: neighbors('col', 'log'),
      log: { nodes: [], relations: [edge('log', 'col')] },
    }
    const { api, graph, ids } = setup({ load: id => fragments[id] })
    for (const id of ['a', 'b', 'col', 'log']) expect(await api.expand(id)).toBe(true)
    expect(graph.getSnapshot().revision).toBe(3)
    api.collapse('a')
    expect(ids()).toEqual(['a', 'b', 'table', 'col', 'log'])
    expect(graph.has('edge', 'a||table')).toBe(false)
    expect(graph.has('edge', 'b||col')).toBe(true)
    expect(graph.getSnapshot().data.layers).toHaveLength(2)
    graph.update({ selectedIds: ['col', 'b'], collapsedIds: ['table'] })
    api.collapse('b')
    expect(api.expandedIds).toEqual([])
    expect(graph.getSnapshot()).toMatchObject({ selectedIds: ['b'], collapsedIds: [] })
    expect(graph.getSnapshot().data).toBe(data)
  })

  it('settles cancelled promises immediately and isolates replacement requests from late failures', async () => {
    const { api, requests, ids } = deferred()
    const first = api.expand('a')
    await Promise.resolve()
    expect(api.cancel('a')).toBe(true)
    expect(requests[0].signal.aborted).toBe(true)
    const next = api.expand('a')
    expect(await first).toBe(false)
    requests[0].reject(new Error('late'))
    await Promise.resolve()
    expect(api.status('a')).toBe('loading')
    requests[1].resolve(neighbors('a', 'next'))
    expect(await next).toBe(true)
    expect(ids()).toEqual(['a', 'b', 'next'])
    expect(api.error('a')).toBeUndefined()
    const skipped = api.expand('b')
    expect(api.collapse('b')).toBe(true)
    expect(await skipped).toBe(false)
    expect(requests).toHaveLength(2)
  })

  it('aborts pruned descendants, resets on external replacement and never rolls back a newer graph', async () => {
    const { graph, api, requests, ids } = deferred()
    const first = api.expand('a')
    await Promise.resolve()
    requests[0].resolve(neighbors('a', 'c'))
    await first
    const child = api.expand('c')
    const other = api.expand('b')
    await Promise.resolve()
    api.collapse('a')
    expect(await child).toBe(false)
    expect(requests[1].signal.aborted).toBe(true)
    expect(requests[2].signal.aborted).toBe(false)
    const next = { ...data, nodes: [...data.nodes, node('outside')] }
    graph.update({ data: next })
    expect(await other).toBe(false)
    expect(requests[2].signal.aborted).toBe(true)
    requests[1].resolve(neighbors('c', 'stale'))
    requests[2].resolve(neighbors('b', 'late'))
    expect(api.collapseAll()).toBe(false)
    expect(ids()).toEqual(['a', 'b', 'outside'])
    expect(graph.getSnapshot().data).toBe(next)
  })

  it('keeps committed graph data when removed and invalidates the old API', async () => {
    const { host, plugin, api, graph, requests } = deferred()
    const pending = api.expand('a')
    await Promise.resolve()
    requests[0].resolve(neighbors('a', 'c'))
    await pending
    const other = api.expand('b')
    await Promise.resolve()
    host.remove(plugin)
    expect(requests[1].signal.aborted).toBe(true)
    expect(await other).toBe(false)
    expect(await api.expand('b')).toBe(false)
    expect(api.collapseAll()).toBe(false)
    expect(graph.has('node', 'c')).toBe(true)
    expect(host.use(plugin).status('a')).toBe('idle')
  })

  it('rejects inconsistent responses atomically and allows a clean retry', async () => {
    const load = vi.fn<GraphExpansionOptions['load']>()
    const { api, graph } = setup({ load, maxNodes: 3, maxRelations: 2 })
    const before = graph.getSnapshot()
    for (const fragment of [
      { nodes: [node('a', 'other')], relations: [] },
      { nodes: [], relations: [{ id: 'a||b', ...edge('b', 'a') }] },
      { nodes: [node('c')], relations: [edge('c', 'missing')] },
      { nodes: [node('c'), node('d')], relations: [] },
      { nodes: [node('c')], relations: [edge('c', 'a'), edge('c', 'b')] },
      { nodes: null, relations: [] } as unknown as GraphFragment,
    ]) {
      load.mockReturnValueOnce(fragment)
      await expect(api.expand('a')).rejects.toThrow()
      expect(api.status('a')).toBe('error')
      expect(api.error('a')).toBeInstanceOf(Error)
      expect(graph.getSnapshot()).toBe(before)
      expect(api.expandedIds).toEqual([])
    }
    load.mockReturnValueOnce(neighbors('a', 'c'))
    expect(await api.expand('a')).toBe(true)
    expect(api.error('a')).toBeUndefined()
    expect(graph.has('node', 'c')).toBe(true)
    expect(() => graphExpansionPlugin({ load, maxNodes: 0 })).toThrow(RangeError)
    expect(() => graphExpansionPlugin({ load, maxRelations: -1 })).toThrow(RangeError)
  })

  it('keeps ownership when a listener throws after commit', async () => {
    const { graph, api } = setup({ load: () => neighbors('a', 'c') })
    const off = graph.subscribe(() => { throw new Error('observer') })
    await expect(api.expand('a')).rejects.toMatchObject({ errors: [expect.objectContaining({ message: 'observer' })] })
    expect(api.status('a')).toBe('expanded')
    expect(api.error('a')).toBeUndefined()
    off()
    expect(api.collapseAll()).toBe(true)
    expect(graph.getSnapshot().data).toBe(data)
  })

  it('guards concurrent commands per clicked node and per selected node across viewers', async () => {
    const { host, graph, api, requests } = deferred()
    const name = 'expansion.expand'
    const a = host.run(name, target('a'))
    expect(host.run(name)).toBe(false)
    expect(host.commands()[0].busy).toBe(true)
    expect(host.menu(target('b'))[0].enabled).toBe(true)
    const b = host.run(name, target('b'))
    graph.update({ selectedIds: ['b'] })
    expect(host.commands()[0].busy).toBe(true)
    expect(host.menu(target('a'))[1].enabled).toBe(true)
    await Promise.resolve()
    host.run('expansion.cancel', target('a'))
    await a
    expect(host.menu(target('a'))[0].enabled).toBe(true)
    expect(host.commands()[0].busy).toBe(true)
    requests[1].resolve(neighbors('b', 'd'))
    expect(await b).toBe(true)
    expect(api.expandedIds).toEqual(['b'])
    expect(host.run('expansion.collapseAll', { kind: 'canvas' })).toBe(true)
    expect(graph.getSnapshot().data).toBe(data)
  })

  it('skips leaves, rechecks eligibility and remembers successful empty responses without a revision', async () => {
    const load = vi.fn(() => ({ nodes: [], relations: [] }))
    let allowed = true
    const { graph, api, host } = setup({ load, canExpand: id => allowed && id === 'a', toolbar: false })
    expect(await api.expand('b')).toBe(false)
    expect(host.menu(target('b'))[0].enabled).toBe(false)
    expect(host.commands().every(command => !command.toolbar)).toBe(true)
    const first = api.expand('a')
    await Promise.resolve()
    allowed = false
    expect(await first).toBe(false)
    allowed = true
    expect(await api.expand('a')).toBe(true)
    expect(await api.expand('a')).toBe(false)
    expect(api.status('a')).toBe('expanded')
    expect(load).toHaveBeenCalledTimes(2)
    expect(graph.getSnapshot().revision).toBe(0)
    expect(api.collapseAll()).toBe(true)
    expect(graph.getSnapshot().revision).toBe(0)
  })
})
