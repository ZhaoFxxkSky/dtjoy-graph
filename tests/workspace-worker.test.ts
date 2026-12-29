import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import {
  createWorkspaceLayoutRunner, layoutWorkspace, type StrataData, type WorkspaceLayoutOptions,
} from '../packages/core/src/headless'
import type { LayoutReply, LayoutRequest } from '../packages/core/src/workspace-layout.worker'
import { network } from '../examples/workspace/src/network'

// Run the actual module worker entry in an isolated scope. Delivery is manual
// so late replies, worker reuse and termination can be checked deterministically.
const scope = {
  onmessage: null as null | ((event: { data: LayoutRequest }) => void),
  postMessage(_reply: LayoutReply, _transfer?: ArrayBuffer[]) {},
}

beforeAll(async () => {
  vi.stubGlobal('self', scope)
  try {
    await import('../packages/core/src/workspace-layout.worker')
  } finally {
    vi.unstubAllGlobals()
  }
})
afterEach(() => vi.useRealTimers())

class ControlledWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null
  onmessageerror: (() => void) | null = null
  onerror: ((event: { preventDefault(): void }) => void) | null = null
  terminate = vi.fn()
  messages: LayoutRequest[] = []
  postMessage(request: LayoutRequest) {
    this.messages.push(structuredClone(request))
  }
  deliver(index = 0) {
    scope.postMessage = (reply, transfer = []) => {
      const data = structuredClone(reply, { transfer })
      if ('coordinates' in reply) expect(reply.coordinates.buffer.byteLength).toBe(0)
      this.onmessage?.({ data })
    }
    scope.onmessage!({ data: this.messages[index] })
  }
}

function harness(timeoutMs?: number) {
  const workers: ControlledWorker[] = []
  const createWorker = vi.fn(() => {
    const w = new ControlledWorker()
    workers.push(w)
    return w as unknown as Worker
  })
  const runner = createWorkspaceLayoutRunner({ createWorker, timeoutMs })
  return { workers, createWorker, runner }
}

function graph(): StrataData {
  return {
    version: 2, title: 'private title',
    layers: [{ id: 'layer', name: 'private layer' }],
    nodes: ['', 'a', 'a|b', 'd', 'c|d', '__proto__'].map(id => ({
      id, layer: 'layer', label: { zh: 'private label' }, attrs: { note: 'private metadata' },
    })),
    relations: [
      { source: 'a|b', type: 'c', target: 'd' },
      { source: 'a', type: 'b', target: 'c|d' }, // same implicit id, only the first survives
      { id: 'parallel', source: 'a|b', target: 'd' },
      { source: 'd', target: '__proto__' },
      { source: '__proto__', target: 'a|b' },
      { source: 'a', target: '' },
      { source: '', target: '' },
    ],
  }
}

describe('createWorkspaceLayoutRunner', () => {
  it('runs without Worker, supersedes same-turn requests and rejects after disposal', async () => {
    const runner = createWorkspaceLayoutRunner()
    const stale = runner.run(graph())
    const latest = runner.run(graph(), { mode: 'grid' })
    await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
    await expect(latest).resolves.toEqual({ positions: layoutWorkspace(graph(), { mode: 'grid' }), engine: 'main' })
    const pending = runner.run(graph())
    runner.dispose()
    runner.dispose()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await expect(runner.run(graph())).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('reuses a healthy worker, strips proxies and metadata and matches all synchronous layouts', async () => {
    const { runner, workers, createWorker } = harness()
    const data = reactive(graph() as object) as StrataData
    const attrs = new Proxy({}, { ownKeys() { throw new Error('do not clone business attributes') } })
    data.nodes[0].attrs = attrs
    const modes = ['layered', 'radial', 'grid', 'tree', 'force'] as const
    for (const [i, mode] of modes.entries()) {
      const options = reactive({ mode, root: '', direction: 'TB' as const, gapX: 189, gapY: 91, unused: () => {} })
      const pending = runner.run(data, options)
      await Promise.resolve()
      const { input } = workers[0].messages[i]
      expect(input.ids).toEqual(data.nodes.map(node => node.id))
      expect(Array.from(input.links)).toEqual(mode === 'grid' ? [] : [2, 3, 2, 3, 3, 5, 5, 2, 1, 0])
      expect(JSON.stringify(input)).not.toMatch(/private|parallel|layer"|unused|attrs/)
      workers[0].deliver(i)
      await expect(pending).resolves.toEqual({ positions: layoutWorkspace(data, options), engine: 'worker' })
      expect(workers[0].onmessage).toBeNull()
    }
    expect(createWorker).toHaveBeenCalledTimes(1)
    runner.dispose()
    runner.dispose()
    expect(workers[0].terminate).toHaveBeenCalledTimes(1)
  })

  it('copies only relevant prior coordinates before yielding to a worker', async () => {
    const { runner, workers } = harness()
    const previous = reactive(new Map([['a', { x:-500, y:180 }], ['private id', { x:0, y:0 }]]))
    const options = { mode:'tree', direction:'BT', previous } as const
    const expected = layoutWorkspace(graph(), options)
    const pending = runner.run(graph(), options)
    previous.get('a')!.x = 700
    await Promise.resolve()
    expect(JSON.stringify(workers[0].messages)).not.toContain('private id')
    workers[0].deliver()
    await expect(pending).resolves.toEqual({ positions:expected, engine:'worker' })
    runner.dispose()
  })

  it('cancels in-flight work and ignores a late response, error and timeout from the retired worker', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { runner, workers } = harness()
    const old = runner.run(graph())
    await Promise.resolve()
    const staleMessage = workers[0].onmessage!, staleError = workers[0].onerror!
    const latest = runner.run(graph(), { mode: 'grid' })
    await expect(old).rejects.toMatchObject({ name: 'AbortError' })
    expect(workers[0].terminate).toHaveBeenCalledTimes(1)
    expect(workers[0].onmessageerror).toBeNull()
    staleMessage({ data: { id: 1, failed: true } })
    staleError({ preventDefault() {} })
    expect(workers[1].terminate).not.toHaveBeenCalled()
    workers[1].deliver()
    await expect(latest).resolves.toMatchObject({ engine: 'worker' })
    expect(vi.getTimerCount()).toBe(0)
    const cancelled = runner.run(graph())
    await Promise.resolve()
    runner.dispose()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    expect(vi.getTimerCount()).toBe(0)
    expect(workers[1].terminate).toHaveBeenCalledTimes(1)
  })

  it('coalesces same-turn calls before starting the worker and ignores stale ids on a reused channel', async () => {
    const { runner, workers } = harness()
    const old = runner.run(graph())
    const latest = runner.run(graph())
    await expect(old).rejects.toMatchObject({ name: 'AbortError' })
    expect(workers).toHaveLength(1)
    expect(workers[0].messages).toHaveLength(1)
    workers[0].deliver()
    await latest
    const again = runner.run(graph(), { mode: 'radial', root: 'd' })
    await Promise.resolve()
    workers[0].deliver(0)
    workers[0].deliver(1)
    await expect(again).resolves.toEqual({ engine: 'worker', positions: layoutWorkspace(graph(), { mode: 'radial', root: 'd' }) })
    runner.dispose()
  })

  it.each(['error', 'messageerror', 'timeout', 'malformed', 'wrong length', 'non-finite', 'failed'])(
    'recovers the submitted snapshot on %s, clears listeners and stays on the main thread', async failure => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      const { runner, workers } = harness(10)
      const data = graph(), options: WorkspaceLayoutOptions = { mode: 'radial', root: 'a' }
      const positions = layoutWorkspace(data, options)
      const pending = runner.run(data, options)
      data.nodes[1].id = 'changed'
      data.relations.length = 0
      options.mode = 'grid'
      await Promise.resolve()
      const w = workers[0]
      const { id } = w.messages[0]
      if (failure === 'error') w.onerror?.({ preventDefault() {} })
      if (failure === 'messageerror') w.onmessageerror?.()
      if (failure === 'timeout') vi.advanceTimersByTime(10)
      if (failure === 'malformed') w.onmessage?.({ data: null })
      if (failure === 'wrong length') w.onmessage?.({ data: { id, coordinates: new Float64Array(2) } })
      if (failure === 'non-finite') w.onmessage?.({ data: { id, coordinates: new Float64Array(positions.size * 2).fill(Infinity) } })
      if (failure === 'failed') w.onmessage?.({ data: { id, failed: true } })
      await expect(pending).resolves.toEqual({ engine: 'main', positions })
      expect(w.terminate).toHaveBeenCalledTimes(1)
      expect([w.onmessage, w.onerror, w.onmessageerror]).toEqual([null, null, null])
      expect(vi.getTimerCount()).toBe(0)
      await expect(runner.run(graph())).resolves.toMatchObject({ engine: 'main' })
      expect(workers).toHaveLength(1)
      runner.dispose()
    },
  )

  it('falls back on factory or postMessage exceptions and handles disposal from the factory', async () => {
    const broken = createWorkspaceLayoutRunner({ createWorker() { throw new Error('blocked') } })
    await expect(broken.run(graph())).resolves.toMatchObject({ engine: 'main' })
    broken.dispose()
    const w = new ControlledWorker()
    w.postMessage = () => { throw new Error('clone') }
    const runner = createWorkspaceLayoutRunner({ createWorker: () => w as unknown as Worker })
    await expect(runner.run(graph())).resolves.toMatchObject({ engine: 'main' })
    expect(w.terminate).toHaveBeenCalledTimes(1)
    runner.dispose()
    const reentrant = createWorkspaceLayoutRunner({ createWorker() {
      reentrant.dispose()
      return w as unknown as Worker
    } })
    await expect(reentrant.run(graph())).rejects.toMatchObject({ name: 'AbortError' })
    expect(w.terminate).toHaveBeenCalledTimes(2)
  })

  it('validates options and graphs before dispatch without disabling healthy workers', async () => {
    for (const timeoutMs of [0, -1, 1.5, NaN, Infinity, 2 ** 31]) {
      expect(() => createWorkspaceLayoutRunner({ timeoutMs })).toThrow(RangeError)
    }
    expect(() => createWorkspaceLayoutRunner({ createWorker: 'url' as never })).toThrow(TypeError)
    const { runner, workers } = harness()
    const data = graph()
    data.nodes[0].parent = 'unknown'
    await expect(runner.run(data)).rejects.toThrow(TypeError)
    await expect(runner.run(graph(), { root: 'missing' })).rejects.toThrow(RangeError)
    await expect(runner.run(graph(), { gapY: -1 })).rejects.toThrow(RangeError)
    expect(workers).toHaveLength(0)
    const empty = runner.run({ version: 2, layers: [], nodes: [], relations: [] })
    await Promise.resolve()
    workers[0].deliver()
    await expect(empty).resolves.toEqual({ engine: 'worker', positions: new Map() })
    runner.dispose()
  })

  it('matches every position of the ten-thousand-node fixture with two integers per relation', async () => {
    const { data } = network(10000)
    const { runner, workers } = harness()
    const pending = runner.run(data)
    await Promise.resolve()
    expect(workers[0].messages[0].input.links.byteLength).toBe(30_000 * 2 * 4)
    workers[0].deliver()
    const result = await pending
    expect(result.engine).toBe('worker')
    expect(result.positions).toEqual(layoutWorkspace(data))
    runner.dispose()
  })
})
