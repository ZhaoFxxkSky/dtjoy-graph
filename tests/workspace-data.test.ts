import { createAnalysisIndex } from '../packages/core/src/headless'
import { exampleJSON } from '../demo/src/explorer-data'
import { describe, expect, it } from 'vitest'
import { advance, studioView, blankView, packWorkspace, startSession, unpackWorkspace, WORKSPACE_BYTES } from '../demo/src/workspace-data'
import { parseGraph } from '../demo/src/import-graph'

const data = parseGraph(JSON.stringify({
  nodes: [{ id:'a' }, { id:'b' }, { id:'c' }],
  edges: [{ from:'a', to:'b' }, { from:'b', to:'c' }],
})).data
const ids = ['a', 'b']
const updates = new Map([['a', { x: -30, y: 0 }], ['b', { x: 120, y: 150 }]])
const paint = { kind:'styles', ids, style: { color: '#31acf0' } } as const
const move = { kind:'positions', ids, updates } as const
const remove = ids.map(id => ({ type:'removeNode' as const, id }))

describe('工作台编辑历史', () => {
  it('一次锁定选区和可见坐标，保留画布外的锁与位置，重做只需一步', () => {
    const hidden = { x: 500, y: 300 }
    const initial = { ...blankView(), lockedIds: ['c'], positions: new Map([['c', hidden]]) }
    const base = startSession(data, false, initial)
    const positions = structuredClone(updates)
    const lock = { kind: 'lock', ids: ['b', 'a', 'b'], locked: true, positions } as const
    const next = advance(base, lock)
    positions.get('a')!.x = 1000
    expect(next.frame.view.lockedIds).toEqual(['a', 'b', 'c'])
    expect(next.frame.view.positions).toEqual(new Map([...updates, ['c', hidden]]))
    expect(next.past).toEqual([base.frame])
    expect(next.frame.data).toBe(base.frame.data)
    expect(advance(next, lock)).toBe(next)
    expect(() => advance(next, { ...lock, ids: ['missing'] })).toThrow(/Unknown workspace node/)
    const undone = advance(next, 'undo')
    expect(undone.frame.view).toBe(initial)
    expect(advance(undone, 'redo').frame).toBe(next.frame)
    const restored = unpackWorkspace(packWorkspace(data, next.frame.view, true), false)
    expect(restored.view).toStrictEqual(next.frame.view)
    expect(restored.view.lockedIds).not.toBe(next.frame.view.lockedIds)
  })
  it('混合选区只移动和重排未锁定节点，解锁后仍保留原位置', () => {
    const lock = { kind: 'lock', ids: ['a'], locked: true, positions: updates } as const
    const pinned = advance(startSession(data), lock)
    const moved = advance(pinned, { ...move, updates: new Map(ids.map(id => [id, { x: 75, y: 90 }])) })
    expect(moved.frame.view.positions.get('a')).toEqual(updates.get('a'))
    expect(moved.frame.view.positions.get('b')).toEqual({ x: 75, y: 90 })
    const reset = advance(moved, { ...move, updates: null })
    expect([...reset.frame.view.positions.keys()]).toEqual(['a'])
    const unlocked = advance(reset, { ...lock, ids, locked: false })
    expect(unlocked.frame.view).not.toHaveProperty('lockedIds')
    expect(unlocked.frame.view.positions).toBe(reset.frame.view.positions)
    expect(advance(unlocked, { ...move, updates: null }).frame.view).toEqual(blankView())
    expect(advance(unlocked, 'undo').frame).toBe(reset.frame)
  })
  it('批删按节点 ID 清理位置锁，撤销恢复，不会锁定之后重用相同 ID 的节点', () => {
    const base = startSession(data, false, { ...blankView(), lockedIds: ['a', 'b', 'c'] })
    const deleted = advance(base, remove)
    expect(deleted.frame.view.lockedIds).toEqual(['c'])
    const restored = advance(deleted, 'undo')
    expect(restored.frame).toBe(base.frame)
    const added = advance(advance(restored, 'redo'), { type: 'addNode', node: data.nodes[0] })
    expect(added.frame.view.lockedIds).toEqual(['c'])
    const unpinned = advance(added, { type: 'removeNode', id: 'c' })
    expect(unpinned.frame.view).toStrictEqual(blankView())
  })
  it('批删和撤销同时处理节点、边、位置及样式，重复绘制不消耗历史', () => {
    const base = startSession(data)
    const moved = advance(base, move)
    const styled = advance(advance(moved, paint), { kind:'styles', ids:['b'], style:{ shape:'pill' } })
    expect(styled.frame.view.nodeStyles.get('b')).toEqual({ color:'#31acf0', shape:'pill' })
    const deleted = advance(styled, remove)
    expect(deleted.frame.view).toEqual(blankView())
    expect(deleted.frame.data.relations).toHaveLength(0)
    const restored = advance(deleted, 'undo')
    expect(restored.frame).toBe(styled.frame)
    expect(restored.frame.view.positions).toEqual(updates)
    expect(advance(restored, paint)).toBe(restored)
    expect(advance(restored, move)).toBe(restored)
    expect(advance(restored, 'redo').frame).toBe(deleted.frame)
  })
  it('视图修改可以从撤销点分支，拒绝修改时不会丢失重做历史', () => {
    let s = advance(startSession(data), { type:'updateNode', id:'b', changes:{label:'B'} })
    s = advance(advance(advance(s, paint), remove), 'undo')
    expect(() => advance(s, [...remove, { type:'removeNode', id:'c' }])).toThrow()
    expect(() => advance(s, { ...paint, ids:['bad'] })).toThrow()
    expect(s.future).toHaveLength(1)
    s = advance(s, move)
    expect(advance(s, 'redo')).toBe(s)
    s = advance(s, { type:'removeRelation', id:'a||b' })
    for (let i = 0; i < 4; i++) s = advance(s, 'undo')
    expect(s.frame.data).toEqual(data)
    expect(s.frame.view).toEqual(blankView())
    for (let i = 0; i < 4; i++) s = advance(s, 'redo')
    expect(s.frame.data.relations).toHaveLength(1)
    expect(s.frame.data.nodes[1].label).toBe('B')
    expect(s.editor.data).toBe(s.frame.data)
  })
  it('历史最多保留 50 步，局部重置不影响范围外节点', () => {
    let s = advance(startSession(data), move)
    s = advance(s, { kind:'positions', ids:['b'], updates:null })
    expect([...s.frame.view.positions.keys()]).toEqual(['a'])
    for (let i = 0; i < 80; i++) s = advance(s, i % 2
      ? { ...paint, style: { color: '#' + String(i).padStart(6,'0') } }
      : { type:'updateNode', id:'a', changes:{label:String(i)} })
    expect(s.past).toHaveLength(50)
    for (let i = 0; i < 60; i++) s = advance(s, 'undo')
    expect(s.frame.data.nodes[0].label).toBe('28')
    expect(s.future).toHaveLength(50)
    expect(s.editor.data).toBe(s.frame.data)
  })
})

describe('工作区文件', () => {
  it('恢复完整图谱和视觉属性，不写入历史栈', () => {
    const s = advance(advance(startSession(data), move), paint)
    const text = packWorkspace(s.frame.data, s.frame.view, true)
    expect(JSON.parse(text)).not.toHaveProperty('past')
    const result = unpackWorkspace('\uFEFF' + text, false)
    expect(result.graph.data).toEqual(data)
    expect(result.view).toEqual(s.frame.view)
    expect(result.view.positions).not.toBe(s.frame.view.positions)
  })
  it('损坏文件、空图和超过体积上限的文件不会被接受', () => {
    expect(() => unpackWorkspace('bad', true)).toThrow(/JSON/)
    expect(() => unpackWorkspace(JSON.stringify(data), false)).toThrow()
    expect(() => unpackWorkspace(JSON.stringify({ schema:'dtjoy-graph/workspace-v1', data:{ ...data, nodes:[], relations:[] }, positions:[], nodeStyles:[] }), true)).toThrow()
    expect(() => unpackWorkspace('a'.repeat(WORKSPACE_BYTES + 1), false)).toThrow(/4 MiB/)
  })
})

describe('画布主题、分组与连线样式', () => {
  it('批量移动组员时清理空组，切换历史不会丢失框与自定义样式', () => {
    let s = startSession(data)
    s = advance(s, { kind:'frame', id:'left', frame:{ title:'入口', color:'#123456', members:['a','b'] } })
    s = advance(s, { kind:'frame', id:'right', frame:{ title:'末端', color:'#345678', members:['b','c'] } })
    expect(s.frame.view.frames?.get('left')?.members).toEqual(['a'])
    s = advance(s, { kind:'detach', ids:['a'] })
    expect(s.frame.view.frames?.has('left')).toBe(false)
    s = advance(s, 'undo')
    s = advance(s, { kind:'theme', value:'ocean' })
    expect(s.future).toHaveLength(0)
    s = advance(s, { kind:'styles', ids, style:{ template:'detail', icon:'app' } })
    const view = s.frame.view
    const changed = advance(s, { kind:'styles', ids:['a'], style:{ icon:'cloud' } })
    expect(changed.frame.view.nodeStyles.get('a')).toEqual({ template:'detail', icon:'cloud' })
    expect(changed.frame.view.nodeStyles.get('b')).toEqual({ template:'detail', icon:'app' })
    expect(advance(changed, 'undo').frame.view).toBe(view)
    expect(unpackWorkspace(packWorkspace(data, view, true), true).view).toEqual(view)
  })
  it('只移除已删除的关系样式，撤销整批删除能完整找回', () => {
    let s = advance(startSession(data), { kind:'edgeStyle', id:'a||b', style:{ pattern:'dotted', flow:'fast' } })
    s = advance(s, { kind:'edgeStyle', id:'a||b', style:{ width:3 } })
    s = advance(s, { kind:'edgeStyle', id:'b||c', style:{ color:'#cc5500' } })
    s = advance(s, { kind:'frame', id:'f', frame:{ title:'B', color:'#ff9900', members:['a','b'] } })
    const previous = s.frame
    s = advance(s, { type:'updateRelation', id:'a||b', changes:{ type:'calls' } })
    expect(s.frame.view.edgeStyles?.get('a||b')).toEqual({ pattern:'dotted', flow:'fast', width:3 })
    s = advance(s, { type:'removeNode', id:'a' })
    expect([...s.frame.view.edgeStyles!.keys()]).toEqual(['b||c'])
    expect(s.frame.view.frames?.get('f')?.members).toEqual(['b'])
    s = advance(s, { type:'removeNode', id:'b' })
    expect(s.frame.view.frames?.size).toBe(0)
    expect(s.frame.view.edgeStyles?.size).toBe(0)
    expect(() => advance(s, { kind:'edgeStyle', id:'none', style:{ width:2 } })).toThrow()
    s = advance(advance(advance(s, 'undo'),'undo'),'undo')
    expect(s.frame).toBe(previous)
    s = advance(s, remove)
    expect(s.frame.view.frames?.size).toBe(0)
    expect(advance(s,'undo').frame).toBe(previous)
  })
  it('新版示例往返后仍能从原始关系查证路径，v2 数据与画布样式相互独立', () => {
    for (const zh of [true,false]) {
      const sample = parseGraph(exampleJSON(zh)).data
      const view = studioView(zh)
      const loaded = unpackWorkspace(packWorkspace(sample,view,zh),zh)
      expect(loaded.view).toEqual(view)
      expect(loaded.graph.data).toStrictEqual(sample)
      const path = createAnalysisIndex(loaded.graph.data).shortestPath({ source:'payment', target:'archive' })!
      expect(path.relations).toHaveLength(4)
      expect(path.relations.every(id => loaded.view.edgeStyles?.get(id)?.flow)).toBe(true)
      expect(loaded.view.positions.size).toBe(0)
    }
  })
})
