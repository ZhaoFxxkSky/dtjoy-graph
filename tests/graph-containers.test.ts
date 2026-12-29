import { describe, expect, it, vi } from 'vitest'
import { foldWorkspace } from '@dtjoy-graph/algorithm'
import { bindGraphEditor, createGraphEditor, type StrataData } from '@dtjoy-graph/editor'
import { graphContainerPlugin, GraphContainerError, planGraphContainer, type GraphContainerEdit } from '@dtjoy-graph/editor/containers'
import { createGraphInstance } from '@dtjoy-graph/interaction'
import { createGraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import { createGraphWorkspace, readGraphWorkspace } from 'dtjoy-graph/headless'

function graph(): StrataData {
  return {
    version: 2, layers: [{ id: 'app', name: 'App' }, { id: 'db', name: 'DB' }],
    nodes: [
      { id: 'pay', label: 'Pay', layer: 'app' }, { id: 'stock', label: 'Stock', layer: 'app' },
      { id: 'api', label: 'API', layer: 'app' }, { id: 'log', label: 'Log', layer: 'db' },
    ],
    relations: [
      { id: 'one', source: 'api', target: 'pay' }, { id: 'two', source: 'api', target: 'stock' },
      { id: 'inside', source: 'pay', target: 'stock' }, { id: 'audit', source: 'pay', target: 'log' },
    ],
  }
}

const pair = ['pay', 'stock']
const group = { action: 'group', ids: pair, id: 'service', label: ' Services ' } as const

function setup() {
  const instance = createGraphInstance(graph(), { selectedIds: pair })
  const editor = bindGraphEditor(instance)
  const host = createGraphPluginHost(instance)
  const plugin = graphContainerPlugin(editor, { history: true })
  const api = host.use(plugin)
  return { instance, editor, host, api, plugin, state: instance.getSnapshot }
}

describe('container transactions', () => {
  it('can plan a batch outside the viewer, keep parallel external edges and persist hierarchy', () => {
    const data = graph()
    const editor = createGraphEditor(data)
    const { edits, selectedIds } = planGraphContainer(data, { ...group, ids: [...pair, 'pay'] })
    expect(edits).toHaveLength(3)
    const next = editor.apply(edits)
    expect(selectedIds).toEqual(['service'])
    expect(next.nodes.at(-1)).toEqual({ id: 'service', type: 'container', layer: 'app', label: 'Services' })
    expect(readGraphWorkspace(JSON.parse(JSON.stringify(createGraphWorkspace(next)))).data).toEqual(next)
    expect(foldWorkspace(next, selectedIds).data.relations).toEqual([
      { id: 'one', source: 'api', target: 'service' }, { id: 'two', source: 'api', target: 'service' },
      { id: 'audit', source: 'service', target: 'log' },
    ])
    expect(data).toEqual(graph())
    expect(editor.undo()).toEqual(data)
  })

  it('wraps siblings and promotes children on dissolve without flattening inner branches', () => {
    const { api, instance, editor, state } = setup()
    const listener = vi.fn()
    instance.subscribe(listener)
    api.apply(group)
    expect(listener).toHaveBeenCalledOnce()
    expect(state()).toMatchObject({ revision: 1, selectedIds: ['service'] })
    const outer = api.apply({ action: 'group', ids: ['api', 'service'], id: 'outer' })
    expect(outer.data.nodes.find(n => n.id === 'pay')?.parent).toBe('service')
    instance.update({ collapsedIds: ['service'] })
    const result = api.apply({ action: 'ungroup', id: 'service' })
    expect(result.selectedIds).toEqual(pair)
    expect(result.data.nodes.filter(n => n.parent === 'outer')).toHaveLength(3)
    expect(result.data.relations).toEqual(graph().relations)
    expect(editor.undo()).toMatchObject({ data: outer.data, collapsedIds: ['service'], selectedIds: ['outer'] })
    expect(editor.redo()).toMatchObject({ data: result.data, collapsedIds: [], selectedIds: pair })
  })

  it('preserves navigation on existing parents when undoing a different transaction', () => {
    const { api, instance, editor } = setup()
    api.apply(group)
    api.apply({ action: 'group', ids: ['api'], id: 'other' })
    instance.update({ collapsedIds: ['service'] })
    expect(editor.undo().collapsedIds).toEqual(['service'])
    expect(editor.redo().collapsedIds).toEqual(['service'])
  })

  it('registers context actions, shared history and removable shortcuts', () => {
    const { host, plugin, api, instance, state } = setup()
    expect(host.commands().find(item => item.id === 'containers.group')).toMatchObject({ shortcut: 'Mod+G', enabled: true })
    expect(host.run('containers.group')).toBe(true)
    const id = state().selectedIds[0]
    instance.update({ selectedIds: ['api'], collapsedIds: [id] })
    expect(host.run('containers.moveHere', { kind: 'node', id })).toBe(true)
    expect(state().selectedIds).toEqual([id])
    instance.update({ collapsedIds: [], selectedIds: ['pay'] })
    expect(host.run('containers.lift')).toBe(true)
    expect(state().data.nodes[0].parent).toBeUndefined()
    expect(host.run('containers.undo')).toBe(true)
    expect(state().data.nodes[0].parent).toBe(id)
    expect(host.run('containers.redo')).toBe(true)
    expect(host.run('containers.ungroup', { kind: 'node', id })).toBe(true)
    expect(state().data).toEqual(graph())
    host.remove(plugin)
    expect(host.commands()).toEqual([])
    expect(api.canApply(group)).toBe(false)
    expect(() => api.apply(group)).toThrow(GraphContainerError)
  })

  it('blocks invalid plans before touching history or selection', () => {
    const { api, editor, state } = setup()
    api.apply(group)
    api.apply({ action: 'group', ids: ['service'], id: 'outer' })
    const before = state()
    const checks: [GraphContainerEdit, string][] = [
      [{ ...group, ids: [] }, 'empty'], [{ ...group, ids: ['missing'] }, 'missing'],
      [{ ...group, ids: ['log', 'pay'] }, 'layer'], [{ ...group, ids: ['pay', 'service'] }, 'siblings'],
      [{ ...group, id: 'outer' }, 'duplicate'], [{ ...group, label: '   ', id: 'invalid' }, 'label'],
      [{ action: 'ungroup', id: 'pay' }, 'container'],
      [{ action: 'move', ids: ['outer'], parent: 'service' }, 'cycle'],
      [{ action: 'move', ids: ['log'], parent: 'service' }, 'layer'],
      [{ action: 'move', ids: ['api'], parent: 'api' }, 'container'],
      [{ action: 'move', ids: ['pay'], parent: 'service' }, 'unchanged'],
    ]
    for (const [edit, code] of checks) {
      expect(api.canApply(edit)).toBe(false)
      expect(() => api.apply(edit)).toThrow('Graph container edit: ' + code)
    }
    expect(state()).toBe(before)
    expect(editor.undo().selectedIds).toEqual(['service'])
  })

  it('never drops an edge attached directly to a container', () => {
    const { api, editor, state } = setup()
    api.apply(group)
    editor.apply({ type: 'addRelation', relation: { source: 'service', target: 'log' } })
    const before = state()
    expect(() => api.apply({ action: 'ungroup', id: 'service' })).toThrow('connected')
    expect(state()).toBe(before)
  })

  it('refuses hidden and filtered selections, 3D, disabled editing, mismatched graphs and overflow', () => {
    const { instance, editor, host, api, plugin } = setup()
    api.apply(group)
    instance.update({ selectedIds: pair, collapsedIds: ['service'] })
    expect(host.run('containers.group')).toBe(false)
    instance.update({ collapsedIds: [], mode: '3d' })
    expect(host.run('containers.undo')).toBe(false)
    instance.update({ mode: '2d', filter: { layers: ['app'] } })
    expect(host.run('containers.group')).toBe(false)
    instance.update({ filter: null })
    host.remove(plugin)
    expect(() => host.use(graphContainerPlugin(setup().editor))).toThrow('another graph')
    const restricted = graphContainerPlugin(editor, { canEdit: () => false })
    host.use(restricted)
    expect(host.run('containers.group')).toBe(false)
    host.remove(restricted)
    const small = host.use(graphContainerPlugin(editor, { maxNodes: 5, shortcuts: false }))
    expect(() => small.apply({ action: 'group', ids: pair })).toThrow('limit')
    expect(host.commands().every(item => !item.shortcut)).toBe(true)
  })
})
