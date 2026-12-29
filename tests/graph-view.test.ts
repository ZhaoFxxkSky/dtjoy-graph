import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { filterWorkspace, readGraphView, resolveGraphView, type GraphViewSnapshot, type StrataData } from 'dtjoy-graph/headless'
import { bookmarkLibrary } from '../packages/core/src/graph-view/library'
import { graphViews } from '../packages/core/src/bindings/graph/views'
import type { GraphFrame } from '../packages/core/src/bindings/graph/types'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'api', name: 'API' }],
  nodes: [{ id: 'a', layer: 'api', label: 'Order' }, { id: 'b', layer: 'api', parent: 'a', label: 'Stock' }],
  relations: [{ id: 'order', source: 'a', target: 'b' }],
}
function example(): GraphViewSnapshot {
  return {
    kind: 'dtjoy-graph/view', version: 1, mode: '3d',
    selectedIds: ['b'], edgeId: null, collapsedIds: ['a'],
    filter: { roots: ['a'], direction: 'outgoing', maxHops: 2, layers: ['api'], fuzzy: true },
    camera2d: { x: -20, y: 10, zoom: 0.65 },
    camera3d: { position: [8, 1, -4], target: [1, 0, 0] },
  }
}

describe('graph view contract', () => {
  it('detaches reactive values and round-trips without including graph data', () => {
    const source = reactive(example())
    const copy = readGraphView(source)
    source.selectedIds.push('a')
    source.collapsedIds!.pop()
    source.filter!.roots = ['b']
    source.camera2d!.x = 500
    source.camera3d!.position[0] = 300
    expect(copy).toEqual(example())
    expect(readGraphView(JSON.parse(JSON.stringify(copy)))).toEqual(example())
  })
  it.each([
    { version: 2 }, { kind: 'dtjoy-graph/workspace' }, { data }, { mode: 'map' },
    { collapsedIds: ['a', 42] }, { selectedIds: new Array(1) }, { edgeId: 5 },
    { filter: { roots: 'a' } }, { filter: { direction: 'in' } }, { filter: { maxHops: -1 } },
    { filter: { maxHops: 0.5 } }, { filter: { extra: 0 } }, { filter: { fuzzy: 'yes' } },
    { camera2d: { x: 0, y: 1, zoom: -1 } }, { camera2d: { x: NaN, y: 1, zoom: 2 } },
    { camera3d: { position: [1, 2, 3], target: [1, 2, 3] } },
    { camera3d: { position: [1, Infinity, 3], target: [4, 2, 0] } },
  ])('rejects invalid view fields %j', invalid => {
    expect(() => readGraphView({ ...example(), ...invalid })).toThrow(TypeError)
  })
  it('removes stale references without broadening an empty neighborhood or mutating the snapshot', () => {
    const source = { ...example(), selectedIds: ['b', 'gone'], edgeId: 'gone',
      collapsedIds: ['gone', 'b', 'a'], filter: { roots: ['gone'] } }
    const clean = resolveGraphView(data, source)
    expect(clean).toMatchObject({ selectedIds: ['b'], edgeId: null, collapsedIds: ['a'], filter: { roots: [] } })
    expect(filterWorkspace(data, clean.filter!).data.nodes).toHaveLength(0)
    expect(source.collapsedIds).toEqual(['gone', 'b', 'a'])
    expect(resolveGraphView(data, { ...example(), selectedIds: [], edgeId: 'order' }).edgeId).toBe('order')
  })
})

describe('view restoration', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => setTimeout(fn, 16))
    vi.stubGlobal('cancelAnimationFrame', clearTimeout)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  function setup() {
    const frame: GraphFrame = { mode: '2d', data, source: data, selectedIds: [], light: true }
    const setCamera = vi.fn(), selection = vi.fn(), clearSearch = vi.fn()
    const api = graphViews({
      current: () => frame, phase: () => frame.mode, spatial: () => null, apply: vi.fn(), clearSearch,
    }, {
      getCamera: () => null, setCamera, selection, reveal: () => true,
      choose: vi.fn(), phase: vi.fn(), focus: () => true, select: vi.fn(), fail: vi.fn(),
    })
    return { api, frame, view: api.captureView()!, selection, setCamera, clearSearch }
  }
  it('waits for controlled events without polling and never overrides a rejected update', async () => {
    const { api, frame, view, selection, setCamera } = setup()
    const pending = api.restoreView({ ...view, selectedIds: ['a'] })
    expect(api.captureView()).toBeNull()
    expect(selection).toHaveBeenCalledWith(['a'], null)
    vi.advanceTimersByTime(32)
    expect(vi.getTimerCount()).toBe(1)
    expect(setCamera).not.toHaveBeenCalled()
    frame.selectedIds = ['a']
    api.sync()
    vi.advanceTimersByTime(32)
    await expect(pending).resolves.toBe(true)
    expect(setCamera).toHaveBeenCalledOnce()
    const rejected = api.restoreView(view)
    vi.runAllTimers()
    await expect(rejected).resolves.toBe(false)
    expect(setCamera).toHaveBeenCalledOnce()
  })
  it('cancels superseded, stale and disposed requests without leaving active timers', async () => {
    const { api, frame, view, setCamera } = setup()
    const first = api.restoreView(view)
    const second = api.restoreView(view)
    await expect(first).resolves.toBe(false)
    frame.source = { ...data }
    vi.runAllTimers()
    await expect(second).resolves.toBe(false)
    const third = api.restoreView(view)
    api.cancel()
    await expect(third).resolves.toBe(false)
    expect(setCamera).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('rejects invalid or empty snapshots before changing current state', async () => {
    const { api, view, clearSearch, setCamera } = setup()
    await expect(api.restoreView({ ...view, camera2d: {x: 1, y: 2, zoom: 0} })).rejects.toThrow(TypeError)
    await expect(api.restoreView({ ...view, filter: {roots:['missing']} })).resolves.toBe(false)
    expect(clearSearch).not.toHaveBeenCalled()
    expect(setCamera).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('bookmark storage', () => {
  it('never accesses storage without a key and preserves independent copies', () => {
    const library = bookmarkLibrary(undefined, () => { throw Error('Unexpected read') })
    const view = example()
    expect(library.add(' Order ', view)).toBe(true)
    expect(library.add('Order', view)).toBe(false)
    view.selectedIds = []
    expect(library.items).toEqual([{ name: 'Order', view: example() }])
    expect(library.fallback).toBe(false)
  })
  it.each(['{', '{"version":2,"items":[]}', '{"version":1,"items":[{"name":"Bad","view":{}}]}'])(
    'leaves invalid saved data untouched', initial => {
      let saved = initial
      const lib = bookmarkLibrary('orders', () => ({
        getItem: () => saved, setItem: (_, value) => { saved = value },
      }))
      expect(lib.add('New', example())).toBe(true)
      expect(lib.fallback).toBe(true)
      expect(saved).toBe(initial)
    })
  it('retains unsaved changes locally when another tab edits the same key', () => {
    const values = new Map<string, string>()
    const storage = () => ({
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
    })
    const a = bookmarkLibrary('orders', storage), b = bookmarkLibrary('orders', storage)
    a.add('Order', example())
    b.add('Stock', example())
    expect(b.fallback).toBe(true)
    expect(bookmarkLibrary('orders', storage).items[0].name).toBe('Order')
    expect(bookmarkLibrary('stock', storage).items).toHaveLength(0)
  })
  it('handles both denied access and quota failure', () => {
    const deny = () => { throw new Error('blocked') }
    for (const lib of [bookmarkLibrary('orders', deny), bookmarkLibrary('orders', () => ({ getItem: () => null, setItem: deny }))]) {
      lib.add('Order', example())
      expect(lib.fallback).toBe(true)
      expect(lib.items).toHaveLength(1)
    }
  })
})
