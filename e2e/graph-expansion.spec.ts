import { expect, test, type Page, type Route } from '@playwright/test'
import { openFixture } from './fixtures/open-graph'

async function open(page: Page, animate = false) {
  const { errors, requests } = await openFixture(page, animate ? 'expansion&animate' : 'expansion', 'graph-expansion')
  const pending: Route[] = []
  await page.route('**/api/neighbors/*', route => { pending.push(route) })
  const react = page.locator('#react .dg-graph')
  const vue = page.locator('#vue .dg-graph')
  for (const graph of [react, vue]) await expect(graph.locator('.dg-palette')).toBeVisible()
  const snapshot = () => page.evaluate(() => window.expansionTest.snapshot())
  async function request(index: number, id: string) {
    await expect.poll(() => pending[index]?.request().url()).toContain('/api/neighbors/' + id)
    return pending[index]
  }
  return { react, vue, root: page.locator('#root'), errors, requests, snapshot, request }
}

function neighbors(source: string, target: string) {
  return { json: { nodes: [{ id: target, label: target, layer: 'app' }], relations: [{ source, target }] } }
}

test('node menus load concurrently across frameworks and keep a shared neighbor until its last owner collapses', async ({ page }) => {
  const { react, vue, request, snapshot, errors, requests } = await open(page)
  const load = react.getByRole('button', { name: 'Load neighbors' })
  await load.click()
  const first = await request(0, 'pay')
  await expect(vue.getByRole('button', { name: '展开邻居' })).toBeDisabled()
  await vue.locator('[data-node-id="stock"]').press('Shift+F10')
  await vue.getByRole('menuitem', { name: '展开邻居' }).click()
  const second = await request(1, 'stock')
  expect(await snapshot()).toMatchObject({ revision: 0, selected: ['pay'], loading: ['pay', 'stock'] })
  await second.fulfill(neighbors('stock', 'shared'))
  await expect(react.locator('.ec-node')).toHaveCount(3)
  await expect(load).toHaveAttribute('aria-busy', 'true')
  await first.fulfill(neighbors('pay', 'shared'))
  for (const graph of [react, vue]) {
    await expect(graph.locator('.ec-node')).toHaveCount(3)
    await expect(graph.locator('.ec-edge')).toHaveCount(3)
  }
  await vue.getByRole('button', { name: '收起邻居' }).click()
  await expect(react.locator('.ec-node')).toHaveCount(3)
  await expect(react.locator('.ec-edge')).toHaveCount(2)
  await react.locator('.dg-palette').click()
  await react.getByRole('option', { name: 'Collapse all neighbors' }).click()
  await expect(vue.locator('.ec-node')).toHaveCount(2)
  expect(await snapshot()).toEqual({ revision: 4, selected: ['pay'], expanded: [], loading: [] })
  expect(requests.filter(url => /graph\/space\.ts|\/three[.\/]/.test(url))).toEqual([])
  expect(errors).toEqual([])
})

test('cancellation, failure and retry leave the other viewer usable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 860 })
  const { react, vue, request, snapshot, errors, root } = await open(page)
  const load = vue.getByRole('button', { name: '展开邻居' })
  await load.click()
  await request(0, 'pay')
  await react.getByRole('button', { name: 'Cancel load' }).click()
  await expect(root).toHaveAttribute('data-aborted', 'pay')
  await expect(load).toBeEnabled()
  await load.click()
  await (await request(1, 'pay')).fulfill({ status: 503 })
  await expect(root).toHaveAttribute('data-vue', 'Error: Request failed: 503')
  await expect(root).not.toHaveAttribute('data-react')
  expect(await page.evaluate(() => window.expansionTest.status('pay'))).toBe('error')
  expect((await snapshot()).revision).toBe(0)
  await react.getByRole('button', { name: 'Load neighbors' }).click()
  await (await request(2, 'pay')).fulfill(neighbors('pay', 'leaf'))
  await expect(vue.locator('.ec-node')).toHaveCount(3)
  await vue.locator('[data-node-id="leaf"]').click()
  await expect(load).toBeDisabled()
  await react.locator('[data-node-id="stock"]').click()
  await load.click()
  await request(3, 'stock')
  await page.evaluate(() => window.expansionTest.replace())
  await expect(root).toHaveAttribute('data-aborted', 'stock')
  await expect(react.locator('.ec-node')).toHaveCount(2)
  expect(await snapshot()).toMatchObject({ expanded: [], loading: [] })
  expect(errors).toEqual([])
})

test('new neighbors travel from the expanded node without moving existing centers or a manual camera', async ({ page }) => {
  const { react, vue, request, errors, snapshot } = await open(page, true)
  const frames = () => page.evaluate(() => window.expansionTest.frames())
  await page.evaluate(() => window.expansionTest.move())
  await expect.poll(async () => (await frames()).every(frame => !!frame.camera)).toBe(true)
  const before = await frames()
  expect(before[0].positions).toEqual(before[1].positions)
  await react.getByRole('button', { name: 'Load neighbors' }).click()
  await (await request(0, 'pay')).fulfill(neighbors('pay', 'shared'))
  await expect(page.locator('.ec-canvas[data-moving]')).toHaveCount(2)
  const targets = await frames()
  for (const [i, graph] of [react, vue].entries()) {
    expect(targets[i]).toMatchObject(before[i])
    const { pay, shared } = targets[i].positions
    const length = Math.hypot(shared.x - pay.x, shared.y - pay.y)
    const card = graph.locator('.ec-node[data-node-id="shared"]')
    await expect.poll(() => card.evaluate((el, { pay, length }) => {
      const group = (el.hasAttribute('transform') ? el : el.parentElement) as SVGGElement
      const { e, f } = group.transform.baseVal.getItem(0).matrix
      const distance = Math.hypot(e - pay.x, f - pay.y)
      return distance > 0 && distance < length
    }, { pay, length })).toBe(true)
  }
  expect(targets[0].positions).toEqual(targets[1].positions)
  await vue.getByRole('button', { name: '收起邻居' }).click()
  await expect(page.locator('[data-node-id="shared"]')).toHaveCount(0)
  await expect(page.locator('.ec-canvas[data-moving]')).toHaveCount(0)
  await expect(page.locator('.ec-exits > *')).toHaveCount(0)
  expect(await frames()).toEqual(before)
  expect((await snapshot()).selected).toEqual(['pay'])
  expect(errors).toEqual([])
})

test('reduced motion leaves incremental placement enabled without running the expansion timeline', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { vue, request, errors } = await open(page, true)
  const before = await page.evaluate(() => window.expansionTest.frames())
  await vue.getByRole('button', { name: '展开邻居' }).click()
  await (await request(0, 'pay')).fulfill(neighbors('pay', 'shared'))
  await expect(page.locator('.ec-node[data-node-id="shared"]')).toHaveCount(2)
  await expect(page.locator('.ec-canvas[data-moving]')).toHaveCount(0)
  expect(await page.evaluate(() => window.expansionTest.frames())).toMatchObject(before)
  expect(errors).toEqual([])
})

test('in-flight expansion survives a switch to 3D and can be collapsed before returning to 2D', async ({ page }) => {
  const { react, vue, request, snapshot, errors } = await open(page, true)
  const initial = await page.evaluate(() => window.expansionTest.frames())
  await react.getByRole('button', { name: 'Load neighbors' }).click()
  const pay = await request(0, 'pay')
  await react.getByRole('button', { name: '3D layers' }).click()
  for (const graph of [react, vue]) await expect(graph).toHaveAttribute('data-phase', '3d', { timeout: 15000 })
  await pay.fulfill(neighbors('pay', 'shared'))
  await expect(vue.locator('.ec-node')).toHaveCount(3)
  await vue.getByRole('button', { name: '收起邻居' }).click()
  await expect(react).toHaveAttribute('data-phase', '3d')
  await react.getByRole('button', { name: '2D topology' }).click()
  for (const graph of [react, vue]) {
    await expect(graph).toHaveAttribute('data-phase', '2d')
    await expect(graph.locator('.ec-node')).toHaveCount(2)
  }
  expect(await snapshot()).toEqual({ revision: 4, selected: ['pay'], expanded: [], loading: [] })
  expect(await page.evaluate(() => window.expansionTest.frames())).toEqual(initial)
  expect(errors).toEqual([])
})
