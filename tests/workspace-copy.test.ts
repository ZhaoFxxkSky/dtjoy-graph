import { describe, expect, it } from 'vitest'
import { advance, packWorkspace, startSession, unpackWorkspace } from '../demo/src/workspace-data'
import {
  copyWorkspaceSelection, createGraphWorkspace, readGraphWorkspace, relationId, workspaceNodeTemplates,
  type StrataData, type WorkspaceView,
} from '../packages/core/src/headless'

function fixture() {
  const data: StrataData = {
    version: 2,
    layers: [{ id: 'api', name: '服务' }],
    groupings: [{ id: 'domain', groups: [{ id: 'trade', name: '交易' }] }],
    nodes: [
      { id: 'a', label: { en: 'Order', 'zh-CN': '订单' }, layer: 'api', groups: { domain: 'trade' } },
      { id: 'b', label: '明细', layer: 'api', parent: 'a', attrs: { meta: { columns: ['price'] } } },
      { id: 'a-copy', label: '旧副本', layer: 'api' },
      { id: 'outside', label: '外部服务', layer: 'api' },
    ],
    relations: [
      { source: 'a', target: 'b', type: 'has', attrs: { tags: ['internal'] } },
      { id: 'read', source: 'b', target: 'a', type: 'reads', label: { en: 'reads', 'zh-CN': '读取' } },
      { id: 'read-copy', source: 'outside', target: 'a', type: 'calls' },
      { source: 'b', target: 'outside', type: 'writes' },
    ],
  }
  const view: WorkspaceView = {
    routing: 'orthogonal', theme: 'ocean',
    positions: new Map([
      ['a', { x: 0, y: 0 }], ['b', { x: 232, y: 0 }],
      ['a-copy', { x: 464, y: 0 }], ['outside', { x: 0, y: 120 }],
    ]),
    nodeStyles: new Map([['a', { color: '#137a70', icon: 'app' }], ['b', { template: 'detail' }]]),
    edgeStyles: new Map([
      ['a|has|b', { pattern: 'dashed', width: 2 }], ['read', { flow: 'slow' }], ['read-copy', { width: 4 }],
    ]),
    frames: new Map([
      ['core', { title: '订单域', color: '#233baa', members: ['a', 'b'] }],
      ['core-copy', { title: '其他', color: '#aa3388', members: ['outside', 'a-copy'] }],
    ]),
  }
  return { data, view }
}

describe('工作区选区复制', () => {
  it('保留原有位置锁并让新节点可移动，副本中的锁列表独立可编辑', () => {
    const { data, view } = fixture()
    view.lockedIds = ['a', 'outside']
    const batch = copyWorkspaceSelection(data, view, ['a', 'b'])
    expect(batch.view.lockedIds).toEqual(['a', 'outside'])
    batch.view.lockedIds!.push(...batch.ids)
    expect(view.lockedIds).toEqual(['a', 'outside'])
  })

  it('按选中顺序去重，避开已有节点、关系和分组 ID，只重连内部关系', () => {
    const { data, view } = fixture()
    const batch = copyWorkspaceSelection(data, view, ['b', 'a', 'b'], ' 副本')
    expect(batch.ids).toEqual(['b-copy', 'a-copy-2'])
    expect(batch.edits).toMatchObject([
      { type: 'addNode', node: { id: 'b-copy', label: '明细 副本', parent: 'a-copy-2' } },
      { type: 'addNode', node: { id: 'a-copy-2', label: { en: 'Order 副本', 'zh-CN': '订单 副本' }, groups: { domain: 'trade' } } },
      { type: 'addRelation', relation: { id: 'a|has|b-copy', source: 'a-copy-2', target: 'b-copy', type: 'has' } },
      { type: 'addRelation', relation: { id: 'read-copy-2', source: 'b-copy', target: 'a-copy-2', type: 'reads' } },
    ])
    expect(batch.view.frames?.size).toBe(3)
    expect(batch.view.frames?.get('core-copy-2')).toEqual({
      title: '订单域 副本', color: '#233baa', members: ['a-copy-2', 'b-copy'],
    })
    expect(batch.view.edgeStyles?.size).toBe(5)
    expect(batch.view.edgeStyles?.get('a|has|b-copy')).toEqual(view.edgeStyles?.get('a|has|b'))
    expect(batch.view.edgeStyles?.get('read-copy-2')).toEqual({ flow: 'slow' })
    expect(batch.view.nodeStyles.get('b-copy')).toEqual({ template: 'detail' })
    expect(batch.view).toMatchObject({ theme: 'ocean', routing: 'orthogonal' })
    const a = batch.view.positions.get('a-copy-2')!, b = batch.view.positions.get('b-copy')!
    expect({ x: b.x - a.x, y: b.y - a.y }).toEqual({ x: 232, y: 0 })
    for (const p of [a, b]) for (const q of view.positions.values()) {
      expect(Math.abs(p.x - q.x) >= 146 || Math.abs(p.y - q.y) >= 60).toBe(true)
    }
  })

  it('新节点的多语言名称、属性、分组、关系与样式均可独立编辑', () => {
    const { data, view } = fixture()
    const original = structuredClone({ data, view })
    const { edits, view: next } = copyWorkspaceSelection(data, view, ['a', 'b'])
    const [parent, child] = edits.flatMap(e => e.type === 'addNode' ? [e.node] : [])
    const [implicit, explicit] = edits.flatMap(e => e.type === 'addRelation' ? [e.relation] : [])
    expect(child.attrs).toEqual(data.nodes[1].attrs)
    expect(implicit.attrs).toEqual(data.relations[0].attrs)
    Object.assign(parent.label, { en: 'Changed' })
    parent.groups!.domain = 'changed'
    const meta = child.attrs!.meta as { columns: string[] }
    meta.columns.push('total')
    const tags = implicit.attrs!.tags as string[]
    tags.push('edited')
    Object.assign(explicit.label!, { en: 'Changed' })
    next.positions.get('a-copy-2')!.x = 900
    next.nodeStyles.get('a-copy-2')!.icon = 'cloud'
    next.edgeStyles!.get('read-copy-2')!.flow = 'off'
    next.frames!.get('core-copy-2')!.members.reverse()
    expect({ data, view }).toEqual(original)
  })

  it('只复制子节点时脱离外部父节点，不创建残缺分组、跨区边或不存在的坐标', () => {
    const { data, view } = fixture()
    view.positions.delete('b')
    const batch = copyWorkspaceSelection(data, view, ['b'])
    expect(batch.edits).toEqual([{
      type: 'addNode', node: { id: 'b-copy', layer: 'api', label: '明细 copy', attrs: data.nodes[1].attrs },
    }])
    expect(batch.view.positions).toEqual(view.positions)
    expect(batch.view.frames).toEqual(view.frames)
    expect(batch.view.edgeStyles).toEqual(view.edgeStyles)
    expect(() => copyWorkspaceSelection(data, view, [])).toThrow(RangeError)
    expect(() => copyWorkspaceSelection(data, view, ['a', 'missing'])).toThrow(/missing/)
  })

  it('一次插入同时提交图和视图，撤销及重做各只需一步', () => {
    const { data, view } = fixture()
    const base = startSession(data, false, view)
    const batch = copyWorkspaceSelection(base.frame.data, view, ['b', 'a'])
    const inserted = advance(base, { kind: 'insert', ...batch })
    expect(inserted.past).toEqual([base.frame])
    expect(inserted.frame.data.nodes.slice(-2).map(n => n.id)).toEqual(batch.ids)
    expect(inserted.frame.data.relations.slice(-2).map(relationId)).toEqual(['a|has|b-copy', 'read-copy-2'])
    expect(inserted.frame.view).toEqual(batch.view)
    const file = unpackWorkspace(packWorkspace(inserted.frame.data, inserted.frame.view, true), true)
    expect(file.graph.data).toEqual(inserted.frame.data)
    expect(file.view).toEqual(inserted.frame.view)
    const undone = advance(inserted, 'undo')
    expect(undone.frame).toBe(base.frame)
    expect(undone.editor.data).toBe(base.frame.data)
    expect(undone.editor.canUndo).toBe(false)
    const redone = advance(undone, 'redo')
    expect(redone.frame).toBe(inserted.frame)
    expect(redone.editor.data).toBe(inserted.frame.data)
    expect(redone.editor.canRedo).toBe(false)
  })

  it('拒绝含非法关系的批次，之前的成功编辑仍可重做', () => {
    const { data, view } = fixture()
    const base = startSession(data, false, view)
    const changed = advance(base, { type: 'updateNode', id: 'b', changes: { label: '已修改' } })
    const undone = advance(changed, 'undo')
    const batch = copyWorkspaceSelection(data, view, ['a', 'b'])
    expect(() => advance(undone, {
      kind: 'insert', view: batch.view,
      edits: [...batch.edits, { type: 'addRelation', relation: { source: 'b-copy', target: 'missing' } }],
    })).toThrow()
    expect(undone.frame).toBe(base.frame)
    expect(undone.frame.view).toEqual(fixture().view)
    expect(undone.editor.data).toBe(base.frame.data)
    expect(undone.editor.canUndo).toBe(false)
    expect(undone.editor.canRedo).toBe(true)
    expect(advance(undone, 'redo').frame).toBe(changed.frame)
  })
})

describe('工作区路由与节点模板', () => {
  it('旧文件保持缺省路由，显式路由可往返，非法值在读写时均被拒绝', () => {
    const { data } = fixture()
    const old = createGraphWorkspace(data)
    expect(old).not.toHaveProperty('routing')
    const { view } = readGraphWorkspace(old)
    expect(view).not.toHaveProperty('routing')
    const session = startSession(data, false, view)
    expect(advance(session, { kind: 'routing', value: 'curve' })).toBe(session)
    const routed = advance(session, { kind: 'routing', value: 'orthogonal' })
    expect(routed.frame.view.routing).toBe('orthogonal')
    expect(advance(routed, 'undo').frame).toBe(session.frame)
    for (const routing of ['curve', 'orthogonal'] as const) {
      expect(readGraphWorkspace(createGraphWorkspace(data, { routing })).view.routing).toBe(routing)
    }
    for (const routing of ['straight', null, true, 1]) {
      expect(() => readGraphWorkspace({ ...old, routing })).toThrow(/routing/)
      expect(() => createGraphWorkspace(data, { routing } as unknown as WorkspaceView)).toThrow(/routing/)
    }
  })

  it('中英文模板使用相同的类型和默认配置，每次都返回独立的可编辑记录', () => {
    const en = workspaceNodeTemplates(), zh = workspaceNodeTemplates('zh-CN')
    expect(en.map(t => t.type)).toEqual(['app', 'gateway', 'service', 'queue', 'database', 'cache', 'team', 'dashboard'])
    const defaults = ({ type, attrs, style }: typeof en[number]) => ({ type, attrs, style })
    expect(zh.map(defaults)).toEqual(en.map(defaults))
    expect(zh.every((t, i) => t.label !== en[i].label)).toBe(true)
    const pristine = structuredClone(zh)
    zh[0].label = '定制'
    zh[0].style.color = '#112233'
    Object.assign(zh[0].attrs, { platform: 'mobile' })
    zh.pop()
    expect(workspaceNodeTemplates('zh-CN')).toEqual(pristine)
    expect(en.map(defaults)).toEqual(pristine.map(defaults))
  })
})
