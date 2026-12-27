import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import type { Strata, StrataData } from 'dtjoy-graph'

test.use({ reducedMotion: 'reduce' })
const large = process.env.DTJOY_BENCHMARK === '10000'
const size = large ? 8333 : 300
const cooperative = process.env.DTJOY_STREAM_SYNC !== '1'

test('连续改名、链式批量新增与索引查询保持每一版的名称、位置及路径证据', async ({ page }, testInfo) => {
  if (large) test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  const entry = encodeURI('/@fs/' + resolve('packages/core/src/headless.ts').replaceAll('\\', '/'))
  await page.goto('/?lang=zh&stress=' + size + '&worker=1&layout=force&bench=stream')
  await page.waitForFunction(() => (window as unknown as { strata?: Strata }).strata?.layoutInfo?.pending === false)
  const result = await page.evaluate(async ({ entry, large, cooperative }) => {
    const { createNeighborhoodIndex, extractNeighborhood, createImpactReport, readImpactReport, impactPath } =
      await import(entry) as typeof import('dtjoy-graph/headless')
    const { strata: s } = window as unknown as { strata: Strata }
    const model = () => (s as unknown as { core: { model: import('dtjoy-graph/internals').Model } }).core.model
    const initial = s.data!
    const old = Array.from(model().layout.nodes, ([id, { x, z }]) => ({ id, x, z }))
    const moved = () => {
      const points = model().layout.nodes
      return old.filter(p => points.get(p.id)?.x !== p.x || points.get(p.id)?.z !== p.z).length
    }
    const tableAt = initial.nodes.findIndex(node => node.id === 't0')
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    const pause = () => new Promise<void>(resolve => setTimeout(resolve, 100))
    const heap = () => (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null
    const tasks: PerformanceEntry[] = []
    const observer = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes.includes('longtask')
      ? new PerformanceObserver(list => tasks.push(...list.getEntries())) : null
    observer?.observe({ entryTypes: ['longtask'] })
    // The observer reports whole main-thread tasks including rendering and assertions. Keep
    // synchronous API timings separate. Unsupported memory and task counters stay null.
    async function measure<T>(work: () => Promise<T>) {
      await frame()
      const before = heap()
      const start = performance.now()
      const value = await work()
      const end = performance.now()
      const after = heap()
      await pause()
      if (observer) tasks.push(...observer.takeRecords())
      const durations = tasks.filter(t => t.startTime < end && t.startTime + t.duration > start).map(t => t.duration)
      return { ...value, heapBytes: { before, after }, longTasksMs: observer ? durations : null }
    }
    const distribution = (times: number[]) => {
      const sorted = [...times].sort((a, b) => a - b)
      const middle = Math.floor(sorted.length / 2)
      return { times, ms: (sorted[middle] + sorted[middle - 1]) / 2, p95: sorted[Math.ceil(sorted.length * 0.95) - 1] }
    }
    const labels = async (patch: boolean) => {
      const times: number[] = []
      const versions: string[] = []
      let changedPositions = 0
      for (let i = 0; i < 12; i++) {
        await frame()
        const data = s.data!
        const label = (patch ? 'live_' : 'replace_') + i
        const start = performance.now()
        if (patch) {
          if (s.updateNodeLabels({ t0: label }) !== 1) throw new Error('Label patch was not committed')
        } else {
          s.setData({ ...data, nodes: data.nodes.map(n => n.id === 't0' ? { ...n, label } : n) })
          await s.ready()
        }
        times.push(performance.now() - start)
        const m = model()
        if (s.data === data || s.data?.nodes[tableAt].label !== label || m.specs[m.index.get('t0')!].label !== label) {
          throw new Error('Wrong graph revision ' + label)
        }
        changedPositions += moved()
        versions.push(label)
      }
      return { ...distribution(times), versions, moved: changedPositions }
    }

    await pause()
    const replace = await measure(() => labels(false))
    s.select('t0')
    const beforePatch = s.data!
    const patch = await measure(() => labels(true))
    if (s.selected !== 't0' || beforePatch.nodes[tableAt].label !== 'replace_11') throw new Error('Patch lost selection or mutated old data')
    const snapshot = s.data!
    const queries = Array.from({ length: large ? 100 : 12 }, (_, i) => ({
      root: 'n' + i, direction: 'both' as const, maxHops: 2, maxNodes: 60,
    }))
    const direct = await measure(async () => {
      const start = performance.now()
      const results = queries.map(query => extractNeighborhood(snapshot, query))
      return { ms: performance.now() - start, results }
    })
    const indexed = await measure(async () => {
      const start = performance.now()
      const index = createNeighborhoodIndex(snapshot)
      const built = performance.now()
      const results = queries.map(query => index.query(query))
      return { buildMs: built - start, ms: performance.now() - built, results }
    })
    const { results: expected, ...single } = direct
    const { results: found, ...lookup } = indexed
    if (JSON.stringify(found) !== JSON.stringify(expected)) throw new Error('Different indexed result')
    const newNodes = Array.from({ length: 16 }, (_, i) => ({ ...snapshot.nodes[tableAt], id: 'batch' + i, label: 'batch' + i }))
    const edges = newNodes.map(({ id }, i) => ({ source: id, target: i ? 'batch' + (i - 1) : 't0', type: 'fk' }))
    const next: StrataData = { ...snapshot, nodes: snapshot.nodes.concat(newNodes), relations: snapshot.relations.concat(edges) }
    const chain = await measure(async () => {
      const issues = s.setData(next, { cooperative })
      if (cooperative && (!s.layoutInfo?.pending || s.data !== snapshot || s.selected !== 't0')) throw new Error('Partial update before commit')
      await s.ready()
      if (s.data !== next || s.layoutInfo?.error) throw new Error('Batch was not committed')
      return { ...s.layoutInfo!, moved: moved(), issues: issues.length }
    })
    const report = JSON.stringify(createImpactReport(next, { root: 't0', direction: 'incoming', types: ['fk'] }, 'batch-v1', 'batch15'))
    const restore = await measure(async () => {
      const start = performance.now()
      const verified = readImpactReport(JSON.parse(report), next, 'batch-v1')
      return { ms: performance.now() - start, path: impactPath(verified.result, verified.selected!) }
    })
    observer?.disconnect()
    return { original: initial.nodes.length, queries: queries.length, replace, patch, single, lookup, chain, restore }
  }, { entry, large, cooperative })
  await testInfo.attach('layout.json', { body: JSON.stringify(result), contentType: 'application/json' })
  expect(result.original).toBe(size + Math.round(size / 5))
  expect(result.patch.versions).toEqual(Array.from({ length: 12 }, (_, i) => 'live_' + i))
  expect(result.replace.moved).toBe(0)
  expect(result.patch.moved).toBe(0)
  expect(result.chain).toMatchObject({ strategy: 'insert', worker: false, moved: 0, nodes: result.original + 16, issues: 0 })
  expect(result.chain.cooperative ?? false).toBe(cooperative)
  const times = result.chain.timings!
  expect(Object.keys(times).sort()).toEqual(['layout', 'model', 'normalize', 'project', 'render'])
  for (const elapsed of Object.values(times)) expect(elapsed).toBeGreaterThanOrEqual(0)
  expect(result.restore.path).toEqual(['t0', ...Array.from({ length: 16 }, (_, i) => 'batch' + i)])
  expect(errors).toEqual([])
})
