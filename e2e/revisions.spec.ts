import { expect, test, type Page } from '@playwright/test'
import type { Strata } from 'dtjoy-graph'

test.use({ reducedMotion: 'reduce' })

type Demo = typeof window & { strata: Strata }

async function openGraph(page: Page) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/?lang=zh&data=dependency&layers=2&worker=1&layout=force')
  await page.waitForFunction(() => (window as Demo).strata?.layoutInfo?.pending === false)
  expect(await page.evaluate(() => (window as Demo).strata.layoutInfo)).toMatchObject({ worker: true, strategy: 'full' })
  return errors
}

test('快速换版只提交最新图，快照视图随同一输入重试，普通 setView 可跨版本恢复', async ({ page }) => {
  const errors = await openGraph(page)
  const result = await page.evaluate(async () => {
    const s = (window as Demo).strata
    const base = s.data!
    // Changing a cross-layer mapping forces a real worker layout even for this small sample.
    const revision = (source: string) => {
      const graph = structuredClone(base)
      graph.relations.push({ source, target: 'payments', type: 'maps-to' })
      return graph
    }
    const a = revision('gateway')
    const b = revision('auth')
    const c = revision('inventory')
    const inputs = [base, a, b, c]
    const original = JSON.stringify(inputs)
    const commits: number[] = []
    const off = s.on('layout', info => {
      if (!info.pending && !info.error) commits.push(inputs.indexOf(s.data!))
    })
    const snapshot = () => ({
      revision: inputs.indexOf(s.data!), selected: s.selected, spread: s.spread, follow: s.follow,
      layout: s.layoutInfo,
    })
    s.setView({ selected: 'order', spread: 1.1, follow: false })
    s.setData(a, { view: { selected: 'payment', spread: 1.8 } })
    s.setView({ follow: true })
    const first = s.ready().then(snapshot)
    s.setData(b)
    const switching = snapshot()
    await s.ready()
    const latest = snapshot()

    // Changing layout restarts the same input. Both the bound view and the subsequent patch survive.
    s.setData(c, { view: { selected: 'billing', spread: 1.5 } })
    s.setView({ follow: true })
    s.setLayoutMode('grid')
    s.setView({ selected: 'payments' })
    await s.ready()
    const restored = snapshot()

    // The legacy queue is unbound and follows the next successful submission.
    s.setData(a)
    s.setView({ selected: 'user', spread: 1.3 })
    s.setData(b)
    await s.ready()
    off()
    return { switching, first: await first, latest, restored, legacy: snapshot(), commits, unchanged: original === JSON.stringify(inputs) }
  })
  const worker = { pending: false, worker: true, strategy: 'full' }
  expect(result.switching).toMatchObject({ revision: 0, selected: 'order', spread: 1.1, follow: false, layout: { ...worker, pending: true } })
  expect(result.first).toEqual(result.latest)
  expect(result.latest).toMatchObject({ revision: 2, selected: null, spread: 1.1, follow: false, layout: worker })
  expect(result.restored).toMatchObject({ revision: 3, selected: 'payments', spread: 1.5, follow: true, layout: worker })
  expect(result.legacy).toMatchObject({ revision: 2, selected: 'user', spread: 1.3, layout: worker })
  expect(result.commits).toEqual([2, 3, 2])
  expect(result.unchanged).toBe(true)
  expect(errors).toEqual([])
})

test('取消 Worker 和分阶段更新时保留已提交图，释放等待并丢弃待恢复视图', async ({ page }) => {
  const errors = await openGraph(page)
  const result = await page.evaluate(async () => {
    const s = (window as Demo).strata
    const base = s.data!
    const next = structuredClone(base)
    next.relations.push({ source: 'gateway', target: 'payments', type: 'maps-to' })
    const local = structuredClone(next)
    local.nodes[0].label = 'Updated gateway'
    const inputs = [base, next, local]
    const original = JSON.stringify(inputs)
    const snapshot = () => ({
      revision: inputs.indexOf(s.data!), selected: s.selected, spread: s.spread, follow: s.follow,
      layout: s.layoutInfo,
    })
    const cancel = async () => {
      const pending = s.layoutInfo
      const waiting = s.ready()
      const cancelled = s.cancelLayout()
      const again = s.cancelLayout()
      await waiting
      return { pending, cancelled, again, state: snapshot() }
    }
    const idle = s.cancelLayout()
    s.setView({ selected: 'order', spread: 1.2 })
    s.setData(next, { view: { selected: 'payment', spread: 1.8 } })
    s.setView({ follow: true })
    const worker = await cancel()
    s.setData(next)
    await s.ready()
    const retried = snapshot()

    s.select('user')
    s.setData(local, { cooperative: true, view: { selected: 'payments', spread: 1.9 } })
    s.setView({ follow: true })
    const cooperative = await cancel()
    s.setData(local, { cooperative: true, view: { selected: 'billing' } })
    await s.ready()
    const completed = snapshot()
    s.setData(next)
    return { idle, worker, retried, cooperative, completed, sync: snapshot(), unchanged: original === JSON.stringify(inputs) }
  })
  expect(result.idle).toBe(false)
  for (const attempt of [result.worker, result.cooperative]) {
    expect(attempt).toMatchObject({ pending: { pending: true }, cancelled: true, again: false })
    expect(attempt.state).toMatchObject({ spread: 1.2, follow: false, layout: { pending: false, error: 'cancelled' } })
  }
  expect(result.worker.pending).toMatchObject({ strategy: 'full', worker: true })
  expect(result.worker.state).toMatchObject({ revision: 0, selected: 'order' })
  expect(result.retried).toMatchObject({ revision: 1, selected: null, spread: 1.2, follow: false, layout: { pending: false, worker: true } })
  expect(result.cooperative.pending).toMatchObject({ cooperative: true, worker: false, strategy: 'reuse' })
  expect(result.cooperative.state).toMatchObject({ revision: 1, selected: 'user' })
  const reused = { pending: false, worker: false, strategy: 'reuse' }
  expect(result.completed).toMatchObject({ revision: 2, selected: 'billing', spread: 1.2, follow: false, layout: { ...reused, cooperative: true } })
  expect(result.sync).toMatchObject({ revision: 1, layout: reused })
  for (const state of [result.retried, result.completed, result.sync]) expect(state.layout?.error).toBeUndefined()
  expect(result.unchanged).toBe(true)
  expect(errors).toEqual([])
})
