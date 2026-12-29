import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEditor, createGraphWorkspace, readGraphWorkspace,
  type WorkspaceCanvasSettings, type WorkspaceEdgeStyle, type WorkspaceFrame, type WorkspaceTheme,
  type GraphWorkspace, type StrataData, type WorkspaceNodeStyle, type WorkspacePosition, type WorkspaceView,
} from '../packages/core/src/headless'

function sample(): StrataData {
  return {
    version: 2, title: '工作台',
    layers: [{ id: 'services', name: { en: 'Services', 'zh-CN': '服务' } }, { id: 'tables', name: 'Tables' }],
    groupings: [{ id: 'area', groups: [{ id: 'orders', name: 'Orders', color: '#aabbff' }] }],
    nodes: [
      { id: '__proto__', label: 'Order', layer: 'services', groups: { area: 'orders' }, attrs: { items: [true, null, { n: 0 }] } },
      { id: 'constructor', label: 'orders', layer: 'tables' },
      { id: '', label: 'Order id', layer: 'tables', parent: 'constructor' },
    ],
    relations: [
      { source: '__proto__', target: '', label: { en: 'Stored', zh: '落地' }, attrs: { details: ['id'] } },
      { id: 'parallel', source: '__proto__', target: '', weight: 2, primary: true },
      { id: 'self', source: 'constructor', target: 'constructor' },
    ],
  }
}

function view(): WorkspaceView {
  const positions = new Map<string, WorkspacePosition>([['', { x: -3, y: 0.25 }], ['__proto__', { x: 2, y: -1 }]])
  const nodeStyles = new Map<string, WorkspaceNodeStyle>([
    ['constructor', { shape: 'pill' }], ['__proto__', { shape: 'round', color: '#aB12CD' }], ['', { shape: 'rect' }],
  ])
  return { positions, nodeStyles }
}

describe('工作区画布偏好', () => {
  it('按白名单复制全部画布字段，保留 false，不保存权限和额外字段', () => {
    const settings: WorkspaceCanvasSettings = {
      mode: 'radial', direction: 'TB', light: false, snap: true, showEdges: false, showLabels: true,
    }
    const input = { ...settings, editable: true, readOnly: false, ['__proto__']: { admin: true } }
    const file = createGraphWorkspace(sample(), { canvas: input, routing: 'orthogonal', theme: 'sunset' })
    input.light = true
    expect(file.canvas).toStrictEqual(settings)
    const parsed = JSON.parse(JSON.stringify(file))
    parsed.canvas.readOnly = true
    parsed.canvas.editable = true
    const decoded = readGraphWorkspace(parsed)
    parsed.canvas.mode = 'grid'
    expect(decoded.view.canvas).toStrictEqual(settings)
    expect(createGraphWorkspace(decoded.data, decoded.view)).toStrictEqual(file)
    decoded.view.canvas!.snap = false
    expect(file.canvas!.snap).toBe(true)
    expect(parsed.canvas.snap).toBe(true)
  })

  it('区分未设置、显式空对象和局部值，不写入默认选项', () => {
    const old = createGraphWorkspace(sample(), { canvas: undefined })
    expect(old).not.toHaveProperty('canvas')
    expect(readGraphWorkspace(old).view).not.toHaveProperty('canvas')
    expect(readGraphWorkspace({ ...old, canvas: undefined }).view).not.toHaveProperty('canvas')
    for (const canvas of [{}, { mode: undefined }, { readOnly: true }]) {
      expect(readGraphWorkspace({ ...old, canvas }).view.canvas).toStrictEqual({})
    }
    for (const canvas of [{}, { mode: 'grid' }, { mode: 'layered', direction: 'LR' }, { mode:'tree', direction:'RL' }, { mode:'force', direction:'BT' }, { snap: false }] as const) {
      const snapshot = createGraphWorkspace(old.data, { canvas })
      expect(snapshot.canvas).toStrictEqual(canvas)
      expect(readGraphWorkspace(snapshot).view.canvas).toStrictEqual(canvas)
    }
  })

  it('创建和读取时均拒绝非法对象、枚举和伪布尔值，不执行受支持字段的 getter', () => {
    const old = createGraphWorkspace(sample())
    function reject(view: object, path: string) {
      const message = 'Invalid graph workspace: ' + path
      expect(() => createGraphWorkspace(old.data, view)).toThrow(message)
      // Copy descriptors without evaluating a top-level canvas accessor.
      const file = Object.defineProperties({ ...old }, Object.getOwnPropertyDescriptors(view))
      expect(() => readGraphWorkspace(file)).toThrow(message)
    }
    for (const canvas of [null, [], new Map(), 1, 'grid', Object.create({ light: true })]) reject({ canvas }, 'canvas')
    for (const key of ['mode', 'direction', 'light', 'snap', 'showEdges', 'showLabels']) {
      for (const value of [null, 1, 'false', 'lr', {}, []]) reject({ canvas: { [key]: value } }, 'canvas.' + key)
      const read = vi.fn()
      reject({ canvas: Object.defineProperty({}, key, { enumerable: true, get: read }) }, 'canvas.' + key)
      expect(read).not.toHaveBeenCalled()
    }
    const read = vi.fn()
    reject(Object.defineProperty({}, 'canvas', { enumerable: true, get: read }), 'canvas')
    const canvas = Object.defineProperty({ snap: false }, 'editable', { enumerable: true, get: read })
    expect(createGraphWorkspace(old.data, { canvas }).canvas).toStrictEqual({ snap: false })
    expect(readGraphWorkspace({ ...old, canvas }).view.canvas).toStrictEqual({ snap: false })
    expect(read).not.toHaveBeenCalled()
  })
})

describe('工作台快照', () => {
  it('完整图与视图按原顺序往返，保留隐式关系、多语言、折叠子项和特殊键', () => {
    const data = sample()
    data.nodes[1].attrs = JSON.parse('{"__proto__":{"label":"safe"},"constructor":42}')
    const original = view()
    const workspace: GraphWorkspace = createGraphWorkspace(data, original)
    expect(workspace).toStrictEqual({
      schema: 'dtjoy-graph/workspace-v1', data,
      positions: [{ id: '', x: -3, y: 0.25 }, { id: '__proto__', x: 2, y: -1 }],
      nodeStyles: [
        { id: 'constructor', shape: 'pill' }, { id: '__proto__', shape: 'round', color: '#aB12CD' }, { id: '', shape: 'rect' },
      ],
    })
    const restored = readGraphWorkspace(JSON.parse(JSON.stringify(workspace)))
    expect(restored.data).toStrictEqual(data)
    expect([...restored.view.positions]).toStrictEqual([...original.positions])
    expect([...restored.view.nodeStyles]).toStrictEqual([...original.nodeStyles])
    expect(Object.hasOwn(restored.data.nodes[1].attrs!, '__proto__')).toBe(true)
    expect(Object.getPrototypeOf(restored.data.nodes[1].attrs!)).toBe(Object.prototype)
    expect(createGraphWorkspace(restored.data, restored.view)).toStrictEqual(workspace)
  })

  it('原图、调用方的 Map、可序列化快照及每次读回的结果互相独立', () => {
    const data = sample(), styles = view()
    const snapshot = createGraphWorkspace(data, styles)
    const first = readGraphWorkspace(snapshot)
    data.nodes[0].groups!.area = 'reassigned'
    data.relations.pop()
    styles.positions.get('')!.x = 99
    styles.nodeStyles.get('constructor')!.shape = 'rect'
    expect(snapshot.data).toStrictEqual(sample())
    expect(snapshot.positions[0].x).toBe(-3)
    expect(snapshot.nodeStyles[0].shape).toBe('pill')
    snapshot.data.layers[0].name = 'Changed'
    snapshot.positions[0].x = 123
    snapshot.nodeStyles[0].color = '#000000'
    expect(first).toStrictEqual({ data: sample(), view: view() })
    const second = readGraphWorkspace(snapshot)
    second.data.nodes[0].groups!.area = 'changed'
    second.view.positions.get('')!.x = 12
    second.view.nodeStyles.clear()
    expect(snapshot.data.nodes[0].groups!.area).toBe('orders')
    expect(snapshot.positions[0].x).toBe(123)
    expect(snapshot.nodeStyles).toHaveLength(3)
    expect(first.data.nodes[0].attrs).not.toBe(second.data.nodes[0].attrs)
  })

  it('省略视图或只给一个 Map，允许空图和空样式；原图可选字段显式 undefined 遵循 JSON 语义', () => {
    const data: StrataData = { version: 2, layers: [], nodes: [], relations: [] }
    const bare = createGraphWorkspace(data)
    expect(bare.positions).toEqual([])
    expect(bare.nodeStyles).toEqual([])
    expect(readGraphWorkspace(bare)).toEqual({ data, view: { positions: new Map(), nodeStyles: new Map() } })
    const full = sample()
    full.nodes[0].type = undefined
    full.relations[0].id = undefined
    const editor = createGraphEditor(full)
    const snapshot = createGraphWorkspace(editor.data, { nodeStyles: new Map([['', {}]]) })
    expect(snapshot.positions).toEqual([])
    expect(snapshot.nodeStyles).toEqual([{ id: '' }])
    expect(snapshot.data.nodes[0]).not.toHaveProperty('type')
    expect(snapshot.data.relations[0]).not.toHaveProperty('id')
    expect(readGraphWorkspace(snapshot).view.nodeStyles.get('')).toEqual({})
  })

  it('只写出允许的视图字段，Map 键决定 id；原图附带的 JSON 字段仍保留', () => {
    const data = { ...sample(), metadata: { source: 'orders' } }
    const p = { id: 'wrong', x: 1, y: 2, z: 3, private: true }
    const style = { id: 'wrong', color: '#123abc', extra: 7 }
    const snapshot = createGraphWorkspace(data, {
      positions: new Map([['__proto__', p]]), nodeStyles: new Map([['constructor', style]]),
    })
    expect(snapshot.data).toStrictEqual(data)
    expect(snapshot.positions).toStrictEqual([{ id: '__proto__', x: 1, y: 2 }])
    expect(snapshot.nodeStyles).toStrictEqual([{ id: 'constructor', color: '#123abc' }])
    const restored = readGraphWorkspace({
      ...snapshot, extra: 'ignored', positions: [{ ...p, id: '__proto__' }], nodeStyles: [{ ...style, id: 'constructor' }],
    })
    expect(restored.view.positions.get('__proto__')).toStrictEqual({ x: 1, y: 2 })
    expect(restored.view.nodeStyles.get('constructor')).toStrictEqual({ color: '#123abc' })
  })
})

describe('工作台边界校验', () => {
  it('要求解码后的正确版本、两个数组和完整的自有数据字段', () => {
    const good = createGraphWorkspace(sample())
    for (const input of [
      null, [], JSON.stringify(good), {}, Object.create(good),
      { ...good, schema: 'dtjoy-graph/workspace-v2' }, { ...good, data: undefined },
      { ...good, positions: null }, { ...good, positions: new Map() }, { ...good, nodeStyles: {} },
      { ...good, nodeStyles: undefined }, { ...good, positions: new Array(2) }, { ...good, nodeStyles: [null] },
      { ...good, nodeStyles: [{ color: '#000000' }] }, { ...good, positions: [{ id: 0, x: 1, y: 2 }] },
    ]) expect(() => readGraphWorkspace(input)).toThrow(TypeError)
    for (const bad of [null, [], new Map(), { positions: [] }, { nodeStyles: {} }, { nodeStyles: null }]) {
      expect(() => createGraphWorkspace(sample(), bad as Partial<WorkspaceView>)).toThrow(TypeError)
    }
  })

  it('逐个拒绝未知或重复的节点 id，允许同一节点同时有位置和样式', () => {
    const data = sample()
    const good = createGraphWorkspace(data, view())
    for (const key of ['positions', 'nodeStyles'] as const) {
      const row = good[key][0]
      expect(() => readGraphWorkspace({ ...good, [key]: [row, { ...row }] })).toThrow(/duplicate/)
      expect(() => readGraphWorkspace({ ...good, [key]: [{ ...row, id: 'absent' }] })).toThrow(/unknown/)
      expect(() => createGraphWorkspace(data, { [key]: new Map([['absent', row]]) })).toThrow(/unknown/)
    }
    const restored = readGraphWorkspace(good)
    expect(restored.view.nodeStyles.has('')).toBe(true)
    expect(restored.view.positions.has('')).toBe(true)
  })

  it('创建和读回都拒绝无效坐标、样式颜色及形状', () => {
    const data = sample()
    const good = createGraphWorkspace(data)
    for (const position of [
      {}, { x: 1 }, { x: '1', y: 2 }, { x: NaN, y: 0 }, { x: 0, y: -Infinity }, { x: null, y: 0 },
    ]) {
      expect(() => createGraphWorkspace(data, { positions: new Map([['', position as WorkspacePosition]]) })).toThrow(TypeError)
      expect(() => readGraphWorkspace({ ...good, positions: [{ id: '', ...position }] })).toThrow(TypeError)
    }
    for (const style of [
      { color: null }, { color: '#123' }, { color: '#00112233' }, { color: 'ffffff' }, { color: '#ff000z' }, { color: 3 },
      { shape: null }, { shape: 'circle' }, { shape: ['rect'] }, { shape: '' },
    ]) {
      expect(() => createGraphWorkspace(data, { nodeStyles: new Map([['', style as WorkspaceNodeStyle]]) })).toThrow(TypeError)
      expect(() => readGraphWorkspace({ ...good, nodeStyles: [{ id: '', ...style }] })).toThrow(TypeError)
    }
  })

  it('拒绝损坏的图、隐式重号和无法无损写成 JSON 的值', () => {
    const valid = sample()
    const good = createGraphWorkspace(valid)
    const invalid: unknown[] = [
      null, {}, { ...valid, version: 1 }, { ...valid, nodes: [...valid.nodes, valid.nodes[0]] },
      { ...valid, relations: [{ source: '', target: 'missing' }] },
      { ...valid, relations: [valid.relations[0], valid.relations[0]] },
      { ...valid, groupings: [...valid.groupings!, ...valid.groupings!] },
      { ...valid, relations: [{ ...valid.relations[0], primary: 'yes' }] },
      { ...valid, relations: [{ ...valid.relations[0], weight: -1 }] },
      { ...valid, relations: [{ ...valid.relations[0], attrs: ['bad'] }] },
    ]
    const cycle: Record<string, unknown> = {}
    cycle.self = cycle
    for (const detail of [Infinity, NaN, 1n, [undefined], new Array(2), new Map(), cycle]) {
      invalid.push({ ...valid, relations: [{ ...valid.relations[0], attrs: { detail } }] })
    }
    for (const data of invalid) {
      expect(() => createGraphWorkspace(data as StrataData)).toThrow(TypeError)
      expect(() => readGraphWorkspace({ ...good, data })).toThrow(TypeError)
    }
  })

  it('读入时不调用 getter 或自定义序列化方法', () => {
    const good = createGraphWorkspace(sample())
    const fn = vi.fn()
    const position = Object.defineProperty({ id: '', y: 3 }, 'x', { enumerable: true, get: fn })
    const graph = Object.defineProperty(sample(), 'title', { enumerable: true, get: fn })
    expect(() => readGraphWorkspace({ ...good, positions: [position] })).toThrow(TypeError)
    expect(() => readGraphWorkspace({ ...good, data: graph })).toThrow(TypeError)
    expect(() => readGraphWorkspace({ ...good, data: { ...good.data, toJSON: fn } })).toThrow(TypeError)
    expect(fn).not.toHaveBeenCalled()
  })
})

describe('工作台 v1 可选视图字段', () => {
  const frame: WorkspaceFrame = { title: '订单服务', color: '#10aB28', members: ['__proto__', ''] }

  it('智能避障沿用 v1，往返后保留路由选择与旧文件的缺省行为', () => {
    const data = sample()
    const file = createGraphWorkspace(data, { routing: 'smart' })
    expect(file.schema).toBe('dtjoy-graph/workspace-v1')
    const restored = readGraphWorkspace(JSON.parse(JSON.stringify(file)))
    expect(restored.view.routing).toBe('smart')
    expect(createGraphWorkspace(restored.data, restored.view)).toStrictEqual(file)
    expect(readGraphWorkspace(createGraphWorkspace(data)).view).not.toHaveProperty('routing')
  })

  it('位置锁独立于坐标和样式，按图中节点顺序复制，空集合与旧版省略字段一致', () => {
    const data = sample(), lockedIds = ['', 'constructor', '__proto__']
    const legacy = createGraphWorkspace(data)
    expect(createGraphWorkspace(data, { lockedIds: [] })).toStrictEqual(legacy)
    expect(readGraphWorkspace({ ...legacy, lockedIds: [] })).toStrictEqual(readGraphWorkspace(legacy))
    const file = createGraphWorkspace(data, { lockedIds })
    expect(file).toStrictEqual({ ...legacy, lockedIds: ['__proto__', 'constructor', ''] })
    lockedIds.pop()
    const first = readGraphWorkspace(file), second = readGraphWorkspace(JSON.parse(JSON.stringify(file)))
    expect(createGraphWorkspace(first.data, first.view)).toStrictEqual(file)
    first.view.lockedIds!.pop()
    expect(file.lockedIds).toEqual(['__proto__', 'constructor', ''])
    file.lockedIds!.shift()
    expect(second.view.lockedIds).toEqual(['__proto__', 'constructor', ''])
  })

  it('读写位置锁均拒绝重复、未知或非法节点，访问器不会被执行', () => {
    const data = sample(), file = createGraphWorkspace(data), getter = vi.fn()
    for (const lockedIds of [
      null, new Set(), {}, '', ['missing'], ['self'], [0], [null], [{ id: '' }], ['', ''],
      new Array(1), Object.defineProperty([''], 0, { get: getter }),
    ]) {
      expect(() => createGraphWorkspace(data, { lockedIds } as Partial<WorkspaceView>)).toThrow(TypeError)
      expect(() => readGraphWorkspace({ ...file, lockedIds })).toThrow(TypeError)
    }
    const lockGetter = { get: getter, enumerable: true }
    expect(() => createGraphWorkspace(data, Object.defineProperty({}, 'lockedIds', lockGetter))).toThrow(TypeError)
    expect(() => readGraphWorkspace(Object.defineProperty(file, 'lockedIds', lockGetter))).toThrow(TypeError)
    expect(getter).not.toHaveBeenCalled()
  })

  it('旧文件和缺省视图不增加字段，显式空映射与默认主题可往返', () => {
    const data = sample()
    const before = { schema: 'dtjoy-graph/workspace-v1', data, positions: [], nodeStyles: [] }
    expect(createGraphWorkspace(data)).toStrictEqual(before)
    const old = readGraphWorkspace(before)
    expect(old.view).toStrictEqual({ positions: new Map(), nodeStyles: new Map() })
    expect(createGraphWorkspace(old.data, old.view)).toStrictEqual(before)
    const explicit = createGraphWorkspace(data, { edgeStyles: new Map(), frames: new Map(), theme: 'default' })
    expect(explicit).toStrictEqual({ ...before, edgeStyles: [], frames: [], theme: 'default' })
    expect(readGraphWorkspace(explicit).view).toStrictEqual({ ...old.view, edgeStyles: new Map(), frames: new Map(), theme: 'default' })
  })

  it('原始隐式边、平行关系、自环和分组分别按 id 往返，保留顺序和成员顺序', () => {
    const data = sample()
    data.relations[2].id = '__proto__'
    const theme: WorkspaceTheme = 'orchid'
    const edgeStyles = new Map<string, WorkspaceEdgeStyle>([
      ['__proto__||', { color: '#f6Aa08', pattern: 'dotted', width: 2.5, flow: 'fast' }],
      ['parallel', { pattern: 'dashed', width: 1, flow: 'slow' }],
      ['__proto__', { pattern: 'solid', width: 6, flow: 'off' }],
    ])
    const frames = new Map<string, WorkspaceFrame>([
      ['__proto__', { ...frame, members: [...frame.members] }],
      ['constructor', { title: 'Tables', color: '#98ab00', members: ['constructor'] }],
    ])
    const input: WorkspaceView = { ...view(), edgeStyles, frames, theme }
    input.nodeStyles.set('', { template: 'detail', icon: 'database', shape: 'pill', color: '#77bb66' })
    const file = createGraphWorkspace(data, input)
    expect(file.schema).toBe('dtjoy-graph/workspace-v1')
    expect(file.edgeStyles).toStrictEqual([...edgeStyles].map(([id, style]) => ({ id, ...style })))
    expect(file.frames).toStrictEqual([...frames].map(([id, group]) => ({ id, ...group })))
    const reopened = readGraphWorkspace(JSON.parse(JSON.stringify(file)))
    expect(reopened).toStrictEqual({ data, view: input })
    expect(createGraphWorkspace(data, reopened.view)).toStrictEqual(file)
    frames.get('__proto__')!.members.pop()
    edgeStyles.get('parallel')!.width = 3
    expect(file.frames![0].members).toStrictEqual(['__proto__', ''])
    expect(file.edgeStyles![1].width).toBe(1)
    const other = readGraphWorkspace(file)
    other.view.frames!.get('__proto__')!.members.reverse()
    other.view.edgeStyles!.get('parallel')!.color = '#123456'
    expect(file.frames![0].members).toStrictEqual(['__proto__', ''])
    expect(file.edgeStyles![1]).not.toHaveProperty('color')
    file.frames![1].members.length = 0
    expect(other.view.frames!.get('constructor')!.members).toStrictEqual(['constructor'])
  })

  it('仅保留允许的字段，Map 的 key 优先于值中附带的 id', () => {
    const edge = { id: 'wrong', color: '#001122', flow: 'normal', note: 'private' } as const
    const group = { id: 'wrong', ...frame, note: 'private' }
    const data = sample()
    const snapshot = createGraphWorkspace(data, {
      edgeStyles: new Map([['self', edge]]), frames: new Map([['one', group]]),
    })
    expect(snapshot.edgeStyles).toStrictEqual([{ id: 'self', color: '#001122', flow: 'normal' }])
    expect(snapshot.frames).toStrictEqual([{ id: 'one', ...frame }])
    const { view } = readGraphWorkspace({ ...snapshot, edgeStyles: [{ ...edge, id: 'self' }], frames: [{ ...group, id: 'one' }] })
    expect(view.edgeStyles!.get('self')).toStrictEqual({ color: '#001122', flow: 'normal' })
    expect(view.frames!.get('one')).toStrictEqual(frame)
  })

  it('接受每种公开节点模板、图标和主题', () => {
    const templates = ['card', 'compact', 'detail'] as const
    const icons = ['auto', 'app', 'service', 'database', 'people', 'chart', 'cloud'] as const
    const themes = ['default', 'ocean', 'sunset', 'orchid'] as const
    for (const [i, icon] of icons.entries()) {
      const template = templates[i % templates.length]
      const theme = themes[i % themes.length]
      const nodeStyles = new Map([['constructor', { template, icon }]])
      const restored = readGraphWorkspace(createGraphWorkspace(sample(), { nodeStyles, theme }))
      expect(restored.view.nodeStyles).toStrictEqual(nodeStyles)
      expect(restored.view.theme).toBe(theme)
      expect(restored.view).not.toHaveProperty('edgeStyles')
      expect(restored.view).not.toHaveProperty('frames')
    }
  })

  it('拒绝未知关系、错误的模板、图标、连线属性与主题，读取和写出规则一致', () => {
    const data = sample(), base = createGraphWorkspace(data)
    const invalid = (key: 'edgeStyles' | 'nodeStyles', id: string, value: object) => {
      expect(() => createGraphWorkspace(data, { [key]: new Map([[id, value]]) })).toThrow(TypeError)
      expect(() => readGraphWorkspace({ ...base, [key]: [{ id, ...value }] })).toThrow(TypeError)
    }
    for (const style of [{ icon: 'unknown' }, { icon: null }, { template: 'box' }, { template: ['card'] }]) {
      invalid('nodeStyles', '__proto__', style)
    }
    for (const style of [
      { pattern: 'dots' }, { pattern: 1 }, { color: '#ccc' }, { color: 'red' }, { color: null },
      { flow: 'medium' }, { flow: true }, { width: '3' }, { width: 0.999 }, { width: 6.001 },
      { width: NaN }, { width: Infinity }, { width: null },
    ]) invalid('edgeStyles', 'parallel', style)
    invalid('edgeStyles', 'missing', {})
    invalid('edgeStyles', 'constructor', { color: '#132435' })
    expect(() => readGraphWorkspace({ ...base, edgeStyles: [{ id: 'self' }, { id: 'self', width: 2 }] })).toThrow(/duplicate/)
    for (const theme of ['none', '', 'Ocean', 2, null, ['ocean']]) {
      expect(() => createGraphWorkspace(data, { theme: theme as WorkspaceTheme })).toThrow(TypeError)
      expect(() => readGraphWorkspace({ ...base, theme })).toThrow(TypeError)
    }
    for (const key of ['edgeStyles', 'frames']) {
      for (const value of [null, 0, {}, new Set()]) {
        expect(() => createGraphWorkspace(data, { [key]: value })).toThrow(TypeError)
        expect(() => readGraphWorkspace({ ...base, [key]: value })).toThrow(TypeError)
      }
    }
  })

  it('拒绝空白框名与框 id、无效颜色、未知成员、空列表、组内和跨组重复', () => {
    const data = sample(), base = createGraphWorkspace(data)
    for (const id of ['', ' \t', null, 5]) {
      expect(() => createGraphWorkspace(data, { frames: new Map([[id as string, frame]]) })).toThrow(TypeError)
      expect(() => readGraphWorkspace({ ...base, frames: [{ id, ...frame }] })).toThrow(TypeError)
    }
    for (const bad of [
      { title: ' ' }, { title: 1 }, { color: '#ffee' }, { color: '' }, { color: null }, { color: undefined },
      { members: [] }, { members: new Array(1) }, { members: 'constructor' }, { members: [null] },
      { members: ['missing'] }, { members: ['self'] }, { members: ['', ''] },
    ]) {
      const group = { ...frame, ...bad }
      expect(() => createGraphWorkspace(data, { frames: new Map([['one', group as WorkspaceFrame]]) })).toThrow(TypeError)
      expect(() => readGraphWorkspace({ ...base, frames: [{ id: 'one', ...group }] })).toThrow(TypeError)
    }
    const other = { ...frame, members: ['constructor', ''] }
    expect(() => createGraphWorkspace(data, { frames: new Map([['one', frame], ['two', other]]) })).toThrow(/duplicate/)
    expect(() => readGraphWorkspace({ ...base, frames: [{ id: 'one', ...frame }, { id: 'two', ...other }] })).toThrow(/duplicate/)
    expect(() => readGraphWorkspace({ ...base, frames: [{ id: 'one', ...frame }, { id: 'one', ...frame, members: ['constructor'] }] })).toThrow(/duplicate/)
  })

  it('嵌套成员和新增字段的访问器不被执行', () => {
    const base = createGraphWorkspace(sample())
    const getter = vi.fn()
    const members = Object.defineProperty([''], 0, { get: getter })
    const edge = Object.defineProperty({ id: 'self' }, 'flow', { get: getter, enumerable: true })
    expect(() => readGraphWorkspace({ ...base, frames: [{ id: 'frame', ...frame, members }] })).toThrow(TypeError)
    expect(() => readGraphWorkspace({ ...base, edgeStyles: [edge] })).toThrow(TypeError)
    expect(() => readGraphWorkspace(Object.defineProperty(base, 'theme', { get: getter }))).toThrow(TypeError)
    expect(getter).not.toHaveBeenCalled()
  })
})
