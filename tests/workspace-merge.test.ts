import { describe, expect, it } from 'vitest'
import { createGraphWorkspace, readGraphWorkspace, type GraphWorkspace } from '../packages/core/src/workspace'
import { mergeGraphWorkspaces } from '../packages/core/src/workspace-merge'

function sample(): GraphWorkspace {
  return createGraphWorkspace({
    version: 2, title: 'Services',
    layers: [{ id: 'app', name: 'Applications' }, { id: 'db', name: 'Tables' }, { id: 'log', name: 'Events' }],
    groupings: [{ id: 'team', groups: [{ id: 'one', name: 'First' }, { id: 'two', name: 'Second' }] }],
    nodes: [
      { id: 'a', layer: 'app', label: 'A', attrs: { owner: 'A', enabled: true, number: 1 } },
      { id: 'b', layer: 'db', label: 'B' },
      { id: 'c', layer: 'app', label: 'C' },
    ],
    relations: [{ source: 'a', target: 'b', type: 'reads', label: 'Reads' }],
  }, {
    positions: new Map([['a', { x: 10, y: 20 }]]),
    nodeStyles: new Map([['a', { shape: 'pill' }]]),
    frames: new Map([['main', { title: 'Main', color: '#010203', members: ['a'] }]]),
  })
}

const versions = () => {
  const base = sample()
  return { base, local: structuredClone(base), remote: structuredClone(base) }
}

describe('mergeGraphWorkspaces', () => {
  it('merges position locks per surviving id independently of ordering, styles and coordinates', () => {
    const { base, local, remote } = versions()
    base.lockedIds = ['a']
    local.lockedIds = ['b']
    remote.lockedIds = ['c', 'a']
    local.positions.push({ id: 'c', x: 4, y: 16 })
    remote.nodeStyles.push({ id: 'b', shape: 'rect' })
    const result = mergeGraphWorkspaces(base, local, remote)
    expect(result.conflicts).toEqual([])
    expect(result.workspace!.lockedIds).toEqual(['b', 'c'])
    expect(result.workspace!.positions).toEqual(local.positions)
    expect(result.workspace!.nodeStyles).toEqual(remote.nodeStyles)
    result.workspace!.lockedIds!.pop()
    expect(remote.lockedIds).toEqual(['c', 'a'])
    expect(local.lockedIds).toEqual(['b'])
    local.lockedIds = []
    remote.lockedIds = ['a']
    expect(mergeGraphWorkspaces(base, local, remote).workspace).toStrictEqual({
      ...sample(), positions: local.positions, nodeStyles: remote.nodeStyles,
    })
  })

  it.each([false, true])('resolves node deletion and a concurrent lock toggle as one choice (initial lock %s)', locked => {
    const { base, local, remote } = versions()
    base.lockedIds = locked ? ['c'] : []
    local.data.nodes.pop()
    remote.lockedIds = locked ? [] : ['c']
    const result = mergeGraphWorkspaces(base, local, remote)
    expect(result.workspace).toBeUndefined()
    expect(result.conflicts).toMatchObject([{ section: 'nodes', id: 'c', local: undefined }])
    const key = result.conflicts[0].key
    const drop = mergeGraphWorkspaces(base, local, remote, new Map([[key, 'local']]))
    expect(drop.workspace).toStrictEqual(local)
    const keep = mergeGraphWorkspaces(base, local, remote, new Map([[key, 'remote']]))
    expect(keep.workspace!.lockedIds).toEqual(locked ? undefined : ['c'])
    expect(keep.workspace!.data.nodes).toStrictEqual(remote.data.nodes)
    expect(mergeGraphWorkspaces(base, local, base).workspace).toStrictEqual(local)
    expect(mergeGraphWorkspaces(base, base, local).workspace).toStrictEqual(local)
  })

  it('keeps locks with the chosen branch when both sides add the same node id', () => {
    const { base, local, remote } = versions()
    for (const file of [local, remote]) file.data.nodes.push({ id: 'new', label: 'New', layer: 'app' })
    local.lockedIds = ['new']
    const { conflicts } = mergeGraphWorkspaces(base, local, remote)
    expect(conflicts).toMatchObject([{ section: 'nodes', id: 'new' }])
    const resolve = (side: 'local' | 'remote') => mergeGraphWorkspaces(base, local, remote, new Map([[conflicts[0].key, side]]))
    expect(resolve('local').workspace).toStrictEqual(local)
    expect(resolve('remote').workspace).toStrictEqual(remote)
  })

  it('merges canvas preferences by field, including first edits and explicit false values', () => {
    const { base, local, remote } = versions()
    local.canvas = { mode: 'radial', snap: false }
    remote.canvas = { direction: 'TB', showEdges: false, snap: false }
    const result = mergeGraphWorkspaces(base, local, remote)
    expect(result.conflicts).toEqual([])
    expect(result.workspace!.canvas).toStrictEqual({ mode: 'radial', direction: 'TB', snap: false, showEdges: false })
    result.workspace!.canvas!.snap = true
    expect(local.canvas.snap).toBe(false)
    expect(remote.canvas.snap).toBe(false)
  })

  it('exposes separate canvas choices for incompatible edits and a deletion against a change', () => {
    const { base, local, remote } = versions()
    base.canvas = { mode: 'grid', snap: true }
    local.canvas = { mode: 'layered', showLabels: false }
    remote.canvas = { mode: 'radial', snap: false, showLabels: true, direction: 'LR' }
    const result = mergeGraphWorkspaces(base, local, remote)
    expect(result.workspace).toBeUndefined()
    expect(result.conflicts).toMatchObject([
      { section: 'canvas', field: 'mode', base: 'grid', local: 'layered', remote: 'radial' },
      { section: 'canvas', field: 'snap', base: true, local: undefined, remote: false },
      { section: 'canvas', field: 'showLabels', base: undefined, local: false, remote: true },
    ])
    expect(new Set(result.conflicts.map(c => c.key)).size).toBe(3)
    const choices = new Map(result.conflicts.map(c => [c.key, c.field === 'mode' ? 'remote' : 'local'] as const))
    const resolved = mergeGraphWorkspaces(base, local, remote, choices)
    expect(resolved.conflicts).toEqual(result.conflicts)
    expect(resolved.workspace!.canvas).toStrictEqual({ mode: 'radial', direction: 'LR', showLabels: false })
  })

  it('distinguishes absent canvas settings from an explicit empty object when fields are removed', () => {
    const { base, local, remote } = versions()
    expect(mergeGraphWorkspaces(base, local, remote).workspace).not.toHaveProperty('canvas')
    local.canvas = {}
    expect(mergeGraphWorkspaces(base, local, remote).workspace!.canvas).toStrictEqual({})
    base.canvas = { mode: 'grid', light: true }
    local.canvas = { mode: 'grid' }
    remote.canvas = { light: true }
    expect(mergeGraphWorkspaces(base, local, remote).workspace!.canvas).toStrictEqual({})
    delete local.canvas
    remote.canvas = { ...base.canvas }
    expect(mergeGraphWorkspaces(base, local, remote).workspace).not.toHaveProperty('canvas')
    remote.canvas.snap = false
    expect(mergeGraphWorkspaces(base, local, remote).workspace!.canvas).toStrictEqual({ snap: false })
    remote.canvas.mode = 'radial'
    const result = mergeGraphWorkspaces(base, local, remote)
    expect(result.conflicts).toMatchObject([{ section: 'canvas', field: 'mode', local: undefined, remote: 'radial' }])
  })

  it('merges disjoint fields on one node, an implicit edge, a frame and newly created styles', () => {
    const { base, local, remote } = versions()
    local.data.nodes[0].label = { en: 'Checkout', zh: '结算' }
    local.data.nodes[0].attrs = { owner: 'Team A', enabled: true, number: 1 }
    remote.data.nodes[0].attrs = { owner: 'A', enabled: false, note: null }
    local.data.relations[0].label = 'Connection'
    remote.data.relations[0].weight = 3
    local.frames![0].title = 'Group'
    remote.frames![0].members.push('b')
    local.nodeStyles.push({ id: 'b', color: '#123456' })
    remote.nodeStyles.push({ id: 'b', shape: 'round' })
    local.edgeStyles = [{ id: 'a|reads|b', pattern: 'dotted' }]
    remote.edgeStyles = [{ id: 'a|reads|b', flow: 'fast' }]
    local.theme = 'ocean'
    remote.routing = 'orthogonal'
    const inputs = structuredClone([base, local, remote])
    const { workspace, conflicts } = mergeGraphWorkspaces(base, local, remote)
    expect(conflicts).toEqual([])
    expect(workspace!.data.nodes[0]).toMatchObject({ label: local.data.nodes[0].label })
    expect(workspace!.data.nodes[0].attrs).toEqual({ owner: 'Team A', enabled: false, note: null })
    expect(workspace!.data.relations).toEqual([{ ...local.data.relations[0], weight: 3 }])
    expect(workspace!.nodeStyles[1]).toEqual({ id: 'b', color: '#123456', shape: 'round' })
    expect(workspace!.edgeStyles).toEqual([{ id: 'a|reads|b', pattern: 'dotted', flow: 'fast' }])
    expect(workspace!.frames![0]).toMatchObject({ title: 'Group', members: ['a', 'b'] })
    expect(workspace).toMatchObject({ theme: 'ocean', routing: 'orthogonal' })
    workspace!.frames![0].members.pop()
    workspace!.data.nodes[0].label = 'Changed'
    expect([base, local, remote]).toEqual(inputs)
  })

  it('keeps the full conflict list across partial and complete choices, treating positions atomically', () => {
    const { base, local, remote } = versions()
    local.data.nodes[0].label = 'Local'
    remote.data.nodes[0].label = 'Remote'
    local.positions[0].x = 50
    remote.positions[0].y = 60
    local.data.relations[0].label = 'A'
    remote.data.relations[0].label = 'B'
    local.theme = 'sunset'
    remote.theme = 'orchid'
    const { conflicts, workspace } = mergeGraphWorkspaces(base, local, remote)
    expect(workspace).toBeUndefined()
    expect(conflicts).toHaveLength(4)
    expect(conflicts).toEqual(expect.arrayContaining([
      expect.objectContaining({ section: 'nodes', id: 'a', field: 'label', base: 'A', local: 'Local', remote: 'Remote' }),
      expect.objectContaining({ section: 'positions', id: 'a', local: local.positions[0], remote: remote.positions[0] }),
      expect.objectContaining({ section: 'relations', id: 'a|reads|b', field: 'label' }),
      expect.objectContaining({ section: 'theme', base: undefined }),
    ]))
    const choices = new Map<string, 'local' | 'remote'>([[conflicts[0].key, 'local']])
    expect(mergeGraphWorkspaces(base, local, remote, choices)).toEqual({ conflicts })
    for (const c of conflicts) choices.set(c.key, c.section === 'nodes' ? 'local' : 'remote')
    const resolved = mergeGraphWorkspaces(base, local, remote, choices)
    expect(resolved.conflicts).toEqual(conflicts)
    expect(resolved.workspace!.positions).toEqual([{ id: 'a', x: 10, y: 60 }])
    expect(resolved.workspace!.data.nodes[0].label).toBe('Local')
    expect(resolved.workspace!.theme).toBe('orchid')
    expect(resolved.workspace!.data.relations[0].label).toBe('B')
    resolved.workspace!.positions[0].x = 999
    expect(resolved.conflicts.find(c => c.section === 'positions')!.remote).toEqual(remote.positions[0])
  })

  it('distinguishes attribute deletion from null and ignores dictionary key order', () => {
    const { base, local, remote } = versions()
    local.data.nodes[0].attrs = { enabled: true, number: 1, nested: { k: 1, l: 'A' } }
    remote.data.nodes[0].attrs = { number: 1, owner: null, enabled: true, nested: { l: 'A', k: 1 } }
    const { conflicts } = mergeGraphWorkspaces(base, local, remote)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({ section: 'nodes', id: 'a', field: 'attrs.owner', local: undefined, remote: null })
    const choose = (side: 'local' | 'remote') => mergeGraphWorkspaces(base, local, remote, new Map([[conflicts[0].key, side]])).workspace!
    expect(choose('local').data.nodes[0].attrs).not.toHaveProperty('owner')
    expect(choose('remote').data.nodes[0].attrs!.owner).toBeNull()
  })

  it('compares groups within their dimensions and handles per-layer changes and explicit reordering', () => {
    const { base, local, remote } = versions()
    local.data.groupings![0].groups[0].name = 'Local'
    remote.data.groupings![0].groups[1].name = 'Remote'
    local.data.layers.reverse()
    remote.data.layers[0].name = 'Changed'
    const automatic = mergeGraphWorkspaces(base, local, remote).workspace!
    expect(automatic.data.layers.map(l => l.name)).toEqual(['Events', 'Tables', 'Changed'])
    expect(automatic.data.groupings![0].groups.map(g => g.name)).toEqual(['Local', 'Remote'])
    remote.data.layers.push(remote.data.layers.shift()!)
    const { conflicts } = mergeGraphWorkspaces(base, local, remote)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({ section: 'layers', field: 'order' })
    const chosen = mergeGraphWorkspaces(base, local, remote, new Map([[conflicts[0].key, 'remote']]))
    expect(chosen.workspace!.data.layers).toEqual(remote.data.layers)
  })

  it('compares deeply nested attribute values without recursing and treats nested arrays as atomic', () => {
    const { base, local, remote } = versions()
    const nested = (leaf: string) => JSON.parse('['.repeat(1800) + JSON.stringify(leaf) + ']'.repeat(1800))
    base.data.relations[0].attrs = { list: nested('a'), order: [1, 2] }
    local.data.relations[0].attrs = { list: nested('a'), order: [2, 1] }
    remote.data.relations[0].attrs = { list: nested('b'), order: [2, 3] }
    const { conflicts } = mergeGraphWorkspaces(base, local, remote)
    expect(conflicts.map(c => c.field)).toEqual(['attrs.order'])
    const result = mergeGraphWorkspaces(base, local, remote, new Map([[conflicts[0].key, 'local']]))
    expect(JSON.stringify(result.workspace!.data.relations[0].attrs!.list)).toBe(JSON.stringify(nested('b')))
  })

  it('preserves insertion order around unchanged entities and treats concurrent entity creation as a conflict', () => {
    const { base, local, remote } = versions()
    local.data.nodes.splice(1, 0, { id: 'new', label: 'New', layer: 'app' })
    remote.data.nodes.splice(1, 0, { id: 'new', label: 'New', layer: 'app' })
    local.data.nodes.push({ id: 'ours', label: 'Ours', layer: 'app' })
    remote.data.nodes.push({ id: 'theirs', label: 'Theirs', layer: 'app' })
    local.data.relations.push({ source: 'c', target: 'b', label: 'Local' })
    remote.data.relations.push({ source: 'c', target: 'b', label: 'Remote' })
    const unresolved = mergeGraphWorkspaces(base, local, remote)
    expect(unresolved.workspace).toBeUndefined()
    expect(unresolved.conflicts.map(c => c.id)).toEqual(['new', 'c||b'])
    const choices = new Map(unresolved.conflicts.map(c => [c.key, 'remote'] as const))
    const chosen = mergeGraphWorkspaces(base, local, remote, choices).workspace!
    expect(chosen.data.nodes.map(n => n.id)).toEqual(['a', 'new', 'b', 'c', 'ours', 'theirs'])
    expect(chosen.data.relations.at(-1)!.label).toBe('Remote')
  })

  it('detects delete versus edit, merging double deletes and identical edits without conflicts', () => {
    const { base, local, remote } = versions()
    local.data.nodes.pop()
    remote.data.nodes[2].label = 'Changed'
    local.data.nodes[0].label = remote.data.nodes[0].label = 'Same'
    local.positions.length = remote.positions.length = 0
    const { conflicts } = mergeGraphWorkspaces(base, local, remote)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]).toMatchObject({ id: 'c', local: undefined, remote: remote.data.nodes[2] })
    const result = mergeGraphWorkspaces(base, local, remote, new Map([[conflicts[0].key, 'local']]))
    expect(result.workspace).toEqual(local)
  })

  it('distinguishes hostile-looking ids, dots and nested key boundaries without changing prototypes', () => {
    const data = sample().data
    data.nodes = ['', '__proto__', 'a.b', 'a'].map(id => ({ id, layer: 'app', label: id }))
    data.relations = []
    const base = createGraphWorkspace(data)
    const local = structuredClone(base), remote = structuredClone(base)
    for (const branch of [local, remote]) for (const node of branch.data.nodes) {
      const value = branch === local ? 'left' : 'right'
      node.attrs = { ['__proto__']: value, ['x.y']: value }
      Object.assign(node, { 'attrs.x.y': value })
    }
    const { conflicts } = mergeGraphWorkspaces(base, local, remote)
    expect(new Set(conflicts.map(c => c.key)).size).toBe(12)
    const choices = new Map(conflicts.map(c => [c.key, 'remote'] as const))
    const result = mergeGraphWorkspaces(base, local, remote, choices).workspace!
    expect(result.data).toEqual(remote.data)
    expect(Object.getPrototypeOf(result.data.nodes[0].attrs!)).toBe(Object.prototype)
    expect(Object.hasOwn(result.data.nodes[0].attrs!, '__proto__')).toBe(true)
  })

  it('withholds invalid results for dangling graph and workspace references and conflicting frame membership', () => {
    const edits: ((s: GraphWorkspace) => void)[] = [
      s => s.data.relations.push({ source: 'b', target: 'c' }),
      s => { s.data.nodes[0].parent = 'c' },
      s => s.positions.push({ id: 'c', x: 1, y: 2 }),
      s => s.nodeStyles.push({ id: 'c', shape: 'round' }),
      s => s.frames![0].members.push('c'),
    ]
    for (const edit of edits) {
      const { base, local, remote } = versions()
      local.data.nodes.pop()
      edit(remote)
      const result = mergeGraphWorkspaces(base, local, remote)
      expect(result.workspace).toBeUndefined()
      expect(result.invalid).toBeTruthy()
      expect(result.conflicts).toEqual([])
    }
    const { base, local, remote } = versions()
    local.frames![0].members.push('b')
    remote.frames!.push({ id: 'other', title: 'Other', members: ['b'], color: '#123456' })
    expect(mergeGraphWorkspaces(base, local, remote).invalid).toBeTruthy()
  })

  it('revalidates resolved choices, including group references and parent cycles', () => {
    const { base, local, remote } = versions()
    local.data.groupings![0].groups.pop()
    remote.data.nodes[0].groups = { team: 'two' }
    expect(mergeGraphWorkspaces(base, local, remote).invalid).toBeTruthy()
    const second = versions()
    second.local.data.nodes[0].parent = 'c'
    second.remote.data.nodes[2].parent = 'a'
    second.local.data.title = 'Ours'
    second.remote.data.title = 'Theirs'
    const { conflicts } = mergeGraphWorkspaces(second.base, second.local, second.remote)
    const result = mergeGraphWorkspaces(second.base, second.local, second.remote, new Map([[conflicts[0].key, 'local']]))
    expect(result.conflicts).toEqual(conflicts)
    expect(result.invalid).toBeTruthy()
    expect(result.workspace).toBeUndefined()
  })

  it('round-trips old optional fields and rejects a malformed input snapshot before merging', () => {
    const base = createGraphWorkspace(sample().data)
    expect(mergeGraphWorkspaces(base, base, base)).toEqual({ workspace: base, conflicts: [] })
    const withEmpty: GraphWorkspace = { ...base, frames: [], edgeStyles: [] }
    const next = mergeGraphWorkspaces(base, withEmpty, base)
    expect(next.workspace).toEqual(withEmpty)
    expect(readGraphWorkspace(next.workspace).view.frames).toEqual(new Map())
    const broken = { ...base, positions: [{ id: 'missing', x: 0, y: 1 }] }
    expect(() => mergeGraphWorkspaces(base, broken, base)).toThrow(TypeError)
  })

  it('rejects group-parent cycles and missing parents introduced by merging independent edits', () => {
    const { base, local, remote } = versions()
    local.data.groupings![0].groups[0].parent = 'two'
    remote.data.groupings![0].groups[1].parent = 'one'
    expect(mergeGraphWorkspaces(base, local, remote).invalid).toMatch(/cycle/)
    remote.data.groupings![0].groups.pop()
    expect(mergeGraphWorkspaces(base, local, remote).invalid).toMatch(/Unknown parent/)
  })
})
