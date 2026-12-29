import { describe, expect, it, vi } from 'vitest'
import {
  createGraphInstance, workspaceEditorPlugin, editWorkspaceSelection, editWorkspaceEdges,
  readGraphWorkspace, WorkspaceHistoryError, type StrataData, type WorkspaceEditorOptions,
} from 'dtjoy-graph/headless'
import { createGraphPluginHost } from 'dtjoy-graph/plugins'
import { graphContainerPlugin } from 'dtjoy-graph/containers'
import { workspaceEditorEvents } from '../packages/core/src/bindings/graph/workspace-editor'

function data(): StrataData {
  return {
    version: 2, layers: [{ id:'app', name:'App' }],
    nodes: ['a','b','c'].map(id => ({id, label:id, layer:'app'})),
    relations: [{ id:'ab', source:'a', target:'b' }],
  }
}

function setup(options: WorkspaceEditorOptions = {}) {
  const instance = createGraphInstance(data(), { selectedIds:['a','b'] })
  const plugins = createGraphPluginHost(instance)
  const plugin = workspaceEditorPlugin(instance, options)
  const editor = plugins.use(plugin)
  const containers = plugins.use(graphContainerPlugin(editor, { history:true }))
  return { instance, plugins, plugin, editor, containers }
}

const positions = (x: number) => new Map([['a',{ x, y:12 }]])
const group = { action:'group', ids:['a','b'], id:'box' } as const

describe('shared workspace editor', () => {
  it('does not resubmit a drop layout after the new selection changes permissions', () => {
    const { editor, containers } = setup({ canEdit: state => !state.selectedIds.includes('box') })
    const onPositions = vi.fn()
    const handlers = workspaceEditorEvents(editor, { onPositions })
    containers.apply(group, positions(50))
    expect(editor.writable).toBe(false)
    handlers.onPositions(positions(50))
    expect(onPositions).toHaveBeenCalledOnce()
    expect(editor.revision).toBe(1)
  })

  it('ignores navigation for persistence and rejects obsolete acknowledgements after another edit', () => {
    const { editor, instance, plugins } = setup()
    expect(editor.dirty).toBe(false)
    editor.onPositions(positions(1))
    const sent = editor.revision
    expect(editor.dirty).toBe(true)
    instance.update({ selectedIds:['c'] })
    editor.markSaved(sent)
    expect(editor.dirty).toBe(false)
    expect(editor.revision).toBe(sent)
    editor.onPositions(positions(2))
    expect(() => editor.markSaved(sent)).toThrow(/stale/)
    expect(editor.dirty).toBe(true)
    editor.undo()
    expect(editor.dirty).toBe(false)
    expect(editor.canRedo).toBe(true)
    editor.redo()
    expect(editor.dirty).toBe(true)
    plugins.dispose()
    expect(() => editor.markSaved(editor.revision)).toThrow(/stale/)
  })

  it('commits structure and coordinates once and exposes the new view during graph publication', () => {
    const { instance, editor, containers, plugins } = setup()
    const seen: number[] = []
    const changed = vi.fn()
    editor.subscribe(changed)
    instance.subscribe(() => seen.push(editor.getSnapshot().positions.get('a')?.x ?? 0))
    const start = editor.snapshot()
    containers.apply(group, positions(40))
    const after = editor.snapshot()
    editor.onPositions(positions(40))
    expect(editor.revision).toBe(1)
    expect(instance.getSnapshot().selectedIds).toEqual(['box'])
    expect(plugins.commands().filter(c => c.shortcut === 'Mod+Z')).toHaveLength(1)
    expect(plugins.run('workspace.undo')).toBe(true)
    expect(editor.snapshot()).toEqual(start)
    expect(instance.getSnapshot().selectedIds).toEqual(['a','b'])
    expect(plugins.run('workspace.redo')).toBe(true)
    expect(editor.snapshot()).toEqual(after)
    expect(seen).toEqual([40,0,40])
    expect(changed).toHaveBeenCalledTimes(3)
  })

  it('updates toolbars without graph publications and isolates caller-owned maps and snapshots', () => {
    const initial = positions(1)
    const { instance, editor, plugins } = setup({ view:{ positions:initial } })
    const graph = instance.getSnapshot()
    const host = vi.fn(), render = vi.fn()
    plugins.subscribe(host)
    const stop = editor.subscribe(render)
    initial.get('a')!.x = 100
    const update = positions(2)
    editor.onPositions(update)
    update.clear()
    editor.snapshot().positions[0].x = 0
    expect(editor.snapshot().positions[0].x).toBe(2)
    expect(instance.getSnapshot()).toBe(graph)
    expect(host).toHaveBeenCalledOnce()
    expect(render).toHaveBeenCalledOnce()
    stop()
    editor.undo()
    expect(editor.snapshot().positions[0].x).toBe(1)
    expect(render).toHaveBeenCalledOnce()
    expect(editor.canRedo).toBe(true)
    editor.onPositions(positions(1))
    expect(editor.canRedo).toBe(true)
    editor.onPositions(null)
    expect(editor.canRedo).toBe(false)
    expect(editor.revision).toBe(3)
  })

  it('removes dangling overrides, restores lost folds and keeps independent navigation', () => {
    const { instance, editor, containers } = setup()
    containers.apply(group)
    editor.commit({
      positions: positions(10), lockedIds:['a'], nodeStyles:new Map([['a',{ color:'#222222' }]]),
      edgeStyles:new Map([['ab',{ width:3 }]]),
      frames:new Map([['f',{ title:'Group', color:'#ababab', members:['a','c'] }]]),
    })
    instance.update({collapsedIds:['box']})
    const prior = editor.snapshot()
    editor.apply([{type:'removeNode',id:'a'}, {type:'removeNode',id:'b'}])
    expect(editor.snapshot()).toMatchObject({ positions:[], nodeStyles:[], edgeStyles:[], frames:[{members:['c']}] })
    expect(instance.getSnapshot().collapsedIds).toEqual([])
    editor.undo()
    expect(editor.snapshot()).toEqual(prior)
    expect(instance.getSnapshot().collapsedIds).toEqual(['box'])
    instance.update({collapsedIds:[],selectedIds:['c']})
    editor.undo()
    expect(instance.getSnapshot()).toMatchObject({collapsedIds:[],selectedIds:['c']})
  })

  it('records selection style, lock, frame, route and endpoint changes on the same stack', () => {
    const { instance, editor } = setup()
    const before = editor.snapshot()
    editor.onSelectionEdit(editWorkspaceSelection(instance.getSnapshot().data, editor.getSnapshot(), ['c'], {
      locked:true, style:{color:'#003399'}, frame:{action:'create',color:'#334455',title:'Audit'},
    }))
    const selected = editor.snapshot()
    editor.onEdgeEdit(editWorkspaceEdges(instance.getSnapshot().data, undefined, ['ab'], {
      reconnect:{source:'a',target:'c'}, waypoints:[{x:0,y:80}], style:{color:'#333333'},
    }))
    const connected = editor.snapshot()
    expect(connected.data.relations[0].target).toBe('c')
    expect(connected.edgeStyles?.[0].waypoints).toEqual([{x:0,y:80}])
    editor.undo()
    expect(editor.snapshot()).toEqual(selected)
    editor.undo()
    expect(editor.snapshot()).toEqual(before)
    editor.redo()
    editor.redo()
    expect(editor.snapshot()).toEqual(connected)
    expect(readGraphWorkspace(connected).data).toEqual(instance.getSnapshot().data)
  })

  it('preserves both stacks for invalid view patches, rejected graph transactions, and no-op commands', () => {
    const { editor, instance } = setup()
    editor.onPositions(positions(3))
    editor.undo()
    const graph = instance.getSnapshot()
    expect(() => editor.commit({ positions:positions(4) }, {type:'removeNode',id:'a'})).toThrow()
    expect(() => editor.commit({positions:positions(NaN)})).toThrow()
    expect(() => editor.apply({type:'removeNode',id:'missing'})).toThrow()
    editor.apply({type:'updateNode',id:'b',changes:{label:'b'}})
    expect(editor.revision).toBe(2)
    expect(editor.canRedo).toBe(true)
    expect(instance.getSnapshot()).toBe(graph)
  })

  it('resets after external replacement and ignores navigation', () => {
    const { editor, instance } = setup()
    editor.onPositions(positions(10))
    instance.update({ selectedIds:['b'] })
    expect(editor.revision).toBe(1)
    const updated = data()
    updated.nodes.shift()
    updated.relations = []
    instance.update({data:updated})
    expect(editor.getSnapshot().positions.size).toBe(0)
    expect(editor.canUndo || editor.canRedo).toBe(false)
    expect(editor.snapshot().data).toEqual(updated)
    expect(editor.revision).toBe(2)
  })

  it('enforces mode, permission and lifecycle guards even during undo and command execution', () => {
    let enabled = true
    const { editor, instance, plugin, plugins, containers } = setup({canEdit: () => enabled})
    editor.onPositions(positions(1))
    enabled = false
    expect(plugins.run('workspace.undo')).toBe(false)
    expect(() => editor.undo()).toThrow(WorkspaceHistoryError)
    expect(containers.canApply(group)).toBe(false)
    enabled = true
    instance.update({mode:'3d'})
    expect(() => editor.redo()).toThrow(/denied/)
    instance.update({ mode:'2d', filter:{layers:['app']} })
    expect(editor.writable).toBe(false)
    instance.update({ filter:null })
    plugins.remove(plugin)
    expect(() => editor.onPositions(null)).toThrow(/denied/)
    expect(containers.canApply(group)).toBe(false)
  })

  it('bounds history including zero and rejects the wrong plugin owner', () => {
    expect(() => setup({ historyLimit:-1 })).toThrow(RangeError)
    const { editor, plugins } = setup({ historyLimit:1, shortcuts:false })
    expect(() => plugins.use({ ...workspaceEditorPlugin(createGraphInstance(data())), name:'wrong' })).toThrow(/another graph/)
    editor.onPositions(positions(3))
    editor.onPositions(positions(4))
    editor.undo()
    expect(editor.canUndo).toBe(false)
    expect(editor.snapshot().positions[0].x).toBe(3)
    const zero = setup({historyLimit:0}).editor
    zero.apply({type:'removeNode',id:'a'})
    expect(zero.canUndo).toBe(false)
    expect(zero.revision).toBe(1)
  })

  it('rejects reentry and retains already published transactions when observers throw', () => {
    const { editor, instance } = setup()
    const stop = editor.subscribe(() => editor.undo())
    expect(() => editor.onPositions(positions(3))).toThrow(AggregateError)
    stop()
    const unsubscribe = instance.subscribe(() => { throw Error('after publication') })
    expect(() => editor.apply({type:'removeNode',id:'c'})).toThrow(AggregateError)
    unsubscribe()
    expect(editor.revision).toBe(2)
    expect(editor.snapshot().data.nodes).toHaveLength(2)
    editor.undo()
    expect(instance.getSnapshot().data.nodes).toHaveLength(3)
    editor.undo()
    expect(editor.canUndo).toBe(false)
  })
})
