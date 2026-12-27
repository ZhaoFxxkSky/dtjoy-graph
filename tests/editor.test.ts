import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEditor, relationId, validate,
  type GraphEdit, type GraphEditor, type GraphEditorOptions, type NodeSpec, type StrataData,
} from '../packages/core/src/headless'

function sample(): StrataData {
  return {
    version: 2,
    title: 'Source',
    layers: [{ id: 'L', name: { en: 'Main', zh: '主层' } }, { id: 'X', name: 'External' }],
    groupings: [{ id: 'dept', groups: [{ id: 'one', name: 'First' }] }],
    nodes: [
      { id: 'parent', layer: 'L', label: 'Parent', groups: { dept: 'one' } },
      { id: 'child', layer: 'L', label: 'Child', parent: 'parent', attrs: { flags: [1, 2] } },
      { id: 'grand', layer: 'L', label: 'Grandchild', parent: 'child' },
      { id: 'other', layer: 'L', label: 'Other' },
      { id: 'external', layer: 'X', label: 'External' },
    ],
    relations: [
      { source: 'parent', target: 'other', type: 'uses' },
      { id: 'incoming', source: 'external', target: 'parent' },
      { id: 'self', source: 'parent', target: 'parent' },
      { id: 'parallel', source: 'parent', target: 'other', type: 'uses' },
      { source: 'child', target: 'external', attrs: { value: 'kept' } },
    ],
  }
}

const rename = (label: string): GraphEdit => ({ type: 'updateNode', id: 'other', changes: { label } })
const node = (id: string): NodeSpec => ({ id, layer: 'L', label: id })

describe('createGraphEditor', () => {
  it('隔离输入与补丁，复用未变数组和记录，返回稳定不可变快照', () => {
    const data = sample()
    const initial = structuredClone(data)
    const editor: GraphEditor = createGraphEditor(data)
    const start = editor.data
    expect(start).toEqual(initial)
    expect(start).not.toBe(data)
    expect(editor.data).toBe(start)
    expect(Object.isFrozen(data)).toBe(false)
    data.nodes[0].groups!.dept = 'external'
    data.relations.pop()
    data.layers[0].name = 'Mutable'
    const changes = { label: { en: 'New', zh: '新' }, groups: { dept: 'one' }, attrs: { list: [{ value: 2 }] } }
    const next = editor.apply({ type: 'updateNode', id: 'other', changes })
    const copy = structuredClone(changes)
    changes.label.en = 'Changed elsewhere'
    changes.attrs.list[0].value = 4
    changes.groups.dept = 'different'
    expect(next.nodes[3]).toMatchObject(copy)
    expect(start).toEqual(initial)
    expect(next.relations).toBe(start.relations)
    expect(next.layers).toBe(start.layers)
    expect(next.nodes[0]).toBe(start.nodes[0])
    expect(next.nodes[3]).not.toBe(start.nodes[3])
    expect(() => next.nodes.push(node('forbidden'))).toThrow(TypeError)
    expect(() => { next.nodes[3].groups!.dept = 'changed' }).toThrow(TypeError)
    expect(Object.isFrozen(next.nodes[3].attrs!.list)).toBe(true)
    expect(editor.undo()).toBe(start)
    expect(editor.redo()).toBe(next)
  })

  it('一批修改按顺序执行，提交时检查引用，整批只有一步历史', () => {
    const editor = createGraphEditor(sample())
    const start = editor.data
    const added = node('added')
    const batch: readonly GraphEdit[] = [
      { type: 'addRelation', relation: { source: 'added', target: 'parent' } },
      { type: 'addNode', node: added },
      { type: 'updateNode', id: 'added', changes: { parent: 'parent' } },
      { type: 'updateRelation', id: 'added||parent', changes: { label: 'Connected' } },
      { type: 'removeRelation', id: 'self' },
    ]
    const next = editor.apply(batch)
    expect(next.nodes.at(-1)).toEqual({ ...added, parent: 'parent' })
    expect(added.parent).toBeUndefined()
    expect(next.relations.at(-1)).toEqual({ source: 'added', target: 'parent', label: 'Connected' })
    expect(validate(next)).toEqual([])
    expect(editor.canUndo).toBe(true)
    expect(editor.canRedo).toBe(false)
    expect(editor.undo()).toBe(start)
    expect(editor.undo()).toBe(start)
    expect(editor.canUndo).toBe(false)
    expect(editor.canRedo).toBe(true)
    expect(editor.redo()).toBe(next)
    expect(editor.redo()).toBe(next)
  })

  it('关系标签不强加 id，改端点或类型时保留隐式 id，显式改名不改变顺序', () => {
    const editor = createGraphEditor(sample())
    const id = 'parent|uses|other'
    const start = editor.data
    const first = editor.apply({ type: 'updateRelation', id, changes: { label: 'Edited' } })
    expect(first.relations[0]).not.toHaveProperty('id')
    expect(first.nodes).toBe(start.nodes)
    expect(first.relations[1]).toBe(start.relations[1])
    const second = editor.apply({ type: 'updateRelation', id, changes: { source: 'child', type: undefined } })
    expect(second.relations[0]).toEqual({ id, source: 'child', target: 'other', label: 'Edited' })
    const third = editor.apply([
      { type: 'updateRelation', id, changes: { id: 'renamed' } },
      { type: 'updateRelation', id: 'renamed', changes: { target: 'external', id: undefined } },
    ])
    expect(third.relations.map(relationId)).toEqual(['renamed', 'incoming', 'self', 'parallel', 'child||external'])
    expect(() => editor.apply({ type: 'removeRelation', id })).toThrow(RangeError)
    expect(editor.apply({ type: 'removeRelation', id: 'renamed' }).relations).toEqual(third.relations.slice(1))
  })

  it('删除节点移除双向边、并行边和自环，只解除直接子节点，允许删除到空图', () => {
    const editor = createGraphEditor(sample())
    const start = editor.data
    const next = editor.apply({ type: 'removeNode', id: 'parent' })
    expect(next.relations).toEqual([start.relations[4]])
    expect(next.nodes[0]).not.toHaveProperty('parent')
    expect(next.nodes[0].attrs).toEqual({ flags: [1, 2] })
    expect(next.nodes[1].parent).toBe('child')
    expect(start.nodes[1].parent).toBe('parent')
    const empty = editor.apply(next.nodes.map(({ id }) => ({ type: 'removeNode', id })))
    expect(empty.nodes).toEqual([])
    expect(empty.relations).toEqual([])
    expect(empty.layers).toEqual(start.layers)
    expect(editor.undo()).toBe(next)
    expect(editor.undo()).toBe(start)
  })

  it('删除使用事务内的实时端点和父级，重建同一 id 不复活旧边', () => {
    const editor = createGraphEditor(sample())
    const next = editor.apply([
      { type: 'updateNode', id: 'child', changes: { parent: 'other' } },
      { type: 'updateNode', id: 'other', changes: { parent: 'parent' } },
      { type: 'updateRelation', id: 'incoming', changes: { target: 'other' } },
      { type: 'updateRelation', id: 'child||external', changes: { source: 'parent' } },
      { type: 'removeNode', id: 'parent' },
      { type: 'addNode', node: node('parent') },
      { type: 'addRelation', relation: { source: 'other', target: 'parent' } },
      { type: 'removeNode', id: 'parent' },
    ])
    expect(next.relations).toEqual([{ id: 'incoming', source: 'external', target: 'other' }])
    expect(next.nodes.find(n => n.id === 'other')).not.toHaveProperty('parent')
    expect(next.nodes.find(n => n.id === 'child')?.parent).toBe('other')
  })

  it('空字符串、带分隔符和特殊名字都用完整 id 查找', () => {
    const editor = createGraphEditor({
      version: 2, layers: [{ id: 'L', name: 'L' }], nodes: ['', '__proto__', 'a|b'].map(node),
      relations: [{ id: '', source: '', target: '__proto__' }, { source: 'a|b', target: '' }],
    })
    const next = editor.apply([
      { type: 'updateRelation', id: '', changes: { source: 'a|b' } },
      { type: 'updateNode', id: '__proto__', changes: { parent: '' } },
      { type: 'removeRelation', id: 'a|b||' },
      { type: 'removeNode', id: '' },
    ])
    expect(next.nodes).toEqual([node('__proto__'), node('a|b')])
    expect(next.relations).toEqual([{ id: '', source: 'a|b', target: '__proto__' }])
  })
})

describe('编辑历史', () => {
  it('默认 50 步，0 禁用历史，较小上限只保留最近几步', () => {
    const standard = createGraphEditor(sample())
    for (let i = 0; i < 52; i++) standard.apply(rename(String(i)))
    for (let i = 0; i < 50; i++) standard.undo()
    expect(standard.canUndo).toBe(false)
    expect(standard.data.nodes[3].label).toBe('1')
    const editor = createGraphEditor(sample(), { historyLimit: 1 })
    const a = editor.apply(rename('One'))
    const b = editor.apply(rename('Two'))
    expect(editor.undo()).toBe(a)
    expect(editor.undo()).toBe(a)
    expect(editor.redo()).toBe(b)
    editor.undo()
    const c = editor.apply(rename('Three'))
    expect(editor.canRedo).toBe(false)
    expect(editor.redo()).toBe(c)
    const disabled = createGraphEditor(sample(), { historyLimit: 0 })
    const next = disabled.apply(rename('changed'))
    expect(disabled.canUndo || disabled.canRedo).toBe(false)
    expect(disabled.undo()).toBe(next)
    expect(disabled.redo()).toBe(next)
  })

  it('空编辑、相同的嵌套值和互相抵消的编辑都不改历史或调用校验钩子', () => {
    const beforeCommit = vi.fn()
    const editor = createGraphEditor(sample(), { beforeCommit })
    expect(beforeCommit).not.toHaveBeenCalled()
    const modified = editor.apply(rename('Changed'))
    const start = editor.undo()
    expect(editor.apply([])).toBe(start)
    expect(editor.apply({ type: 'updateNode', id: 'child', changes: { attrs: { flags: [1, 2] } } })).toBe(start)
    expect(editor.apply({ type: 'updateRelation', id: 'self', changes: {} })).toBe(start)
    expect(editor.apply([rename('Temp'), rename('Other')])).toBe(start)
    expect(editor.apply([{ type: 'addNode', node: node('t') }, { type: 'removeNode', id: 't' }])).toBe(start)
    expect(editor.redo()).toBe(modified)
    expect(beforeCommit).toHaveBeenCalledTimes(1)
  })

  it('应用校验只看完整、合法、冻结的候选版，抛错保留两个历史栈且不能重入', () => {
    const rejection = new Error('Application limit')
    const examined: StrataData[] = []
    let editor: GraphEditor
    const options: GraphEditorOptions = {
      beforeCommit(next) {
        examined.push(next)
        expect(Object.isFrozen(next)).toBe(true)
        expect(editor.data).not.toBe(next)
        expect(() => editor.apply(rename('Nested'))).toThrow(/re-enter/)
        expect(() => editor.undo()).toThrow(/re-enter/)
        expect(() => editor.redo()).toThrow(/re-enter/)
        if (next.nodes.length > 5) throw rejection
      },
    }
    editor = createGraphEditor(sample(), options)
    const a = editor.apply(rename('One'))
    const b = editor.apply(rename('Two'))
    expect(editor.undo()).toBe(a)
    expect(() => editor.apply([rename('Bad reference'), { type: 'addRelation', relation: { source: 'bad', target: 'other' } }])).toThrow(TypeError)
    expect(examined).toEqual([a, b])
    expect(() => editor.apply([rename('Too many'), { type: 'addNode', node: node('sixth') }])).toThrow(rejection)
    expect(examined).toHaveLength(3)
    expect(examined[2].nodes[3].label).toBe('Too many')
    expect(editor.data).toBe(a)
    expect(editor.canUndo && editor.canRedo).toBe(true)
    expect(editor.redo()).toBe(b)
    expect(editor.apply(rename('Accepted')).nodes[3].label).toBe('Accepted')
  })
})

describe('编辑校验和规模', () => {
  it('拒绝图错误和重复关系，包括隐式 id 重号', () => {
    const g = sample()
    for (const bad of [null, {}, { ...g, version: 1 }, { ...g, nodes: [] },
      { ...g, relations: [g.relations[0], g.relations[0]] },
      { ...g, relations: [g.relations[1], g.relations[1]] }]) {
      expect(() => createGraphEditor(bad as StrataData)).toThrow(TypeError)
    }
    for (const historyLimit of [-1, NaN, 1.1, Infinity, Number.MAX_SAFE_INTEGER + 1, null, '1']) {
      expect(() => createGraphEditor(g, { historyLimit: historyLimit as number })).toThrow(RangeError)
    }
    expect(() => createGraphEditor(g, { beforeCommit: 1 } as never)).toThrow(TypeError)
  })

  it('批次中任一错误撤销整个批次，引用、顺序与重做栈保持不变', () => {
    const editor = createGraphEditor(sample())
    const changed = editor.apply(rename('Will redo'))
    const start = editor.undo()
    const bad: unknown[] = [
      null, [], {}, { type: 'something' },
      { type: 'addNode', node: node('child') }, { type: 'addNode', node: { ...node('x'), layer: 'bad' } },
      { type: 'updateNode', id: 'child', changes: { id: 'other' } },
      { type: 'updateNode', id: 'parent', changes: { parent: 'grand' } },
      { type: 'updateNode', id: 'child', changes: { parent: 'external' } },
      { type: 'updateNode', id: 'child', changes: null },
      { type: 'removeNode', id: 3 },
      { type: 'addRelation', relation: start.relations[0] },
      { type: 'updateRelation', id: 'incoming', changes: { id: 'parent|uses|other' } },
      { type: 'updateRelation', id: 'incoming', changes: { source: 'missing' } },
      { type: 'updateRelation', id: 'incoming', changes: [] },
    ]
    for (const edit of bad) {
      expect(() => editor.apply([rename('Temporary'), edit as GraphEdit])).toThrow(TypeError)
      expect(editor.data).toBe(start)
      expect(editor.canUndo).toBe(false)
      expect(editor.canRedo).toBe(true)
    }
    expect(() => editor.apply({ type: 'removeNode', id: 'missing' })).toThrow(RangeError)
    expect(() => editor.apply([{ type: 'removeNode', id: 'parent' }, { type: 'removeRelation', id: 'incoming' }])).toThrow(RangeError)
    expect(editor.redo()).toBe(changed)
  })

  it('万点链批量删除一次提交，剩余节点、边和撤销顺序准确', () => {
    const nodes = Array.from({ length: 10000 }, (_, i) => node(String(i)))
    const relations = nodes.slice(1).map(({ id }, i) => ({ source: String(i), target: id }))
    const beforeCommit = vi.fn()
    const editor = createGraphEditor({ version: 2, layers: [{ id: 'L', name: 'L' }], nodes, relations }, { beforeCommit })
    const start = editor.data
    const next = editor.apply(nodes.slice(0, 2000).map(n => ({ type: 'removeNode', id: n.id })))
    expect(next.nodes).toHaveLength(8000)
    expect(next.nodes[0]).toBe(start.nodes[2000])
    expect(next.relations).toHaveLength(7999)
    expect(next.relations[0]).toBe(start.relations[2000])
    expect(beforeCommit).toHaveBeenCalledTimes(1)
    expect(editor.undo()).toBe(start)
    expect(editor.redo()).toBe(next)
  })
})
