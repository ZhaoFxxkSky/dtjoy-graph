import { expect, test, type Page } from '@playwright/test'
import type { GraphWorkspace } from 'dtjoy-graph/headless'
import { openGraph } from './fixtures/open-graph'

const endpoint = '**/workspace/session'
const read = (page: Page) => page.evaluate(() => window.sessionTest.editor.snapshot())
const refresh = (page: Page) => page.evaluate(() => window.sessionTest.refresh())
const status = (page: Page) => page.locator('output').first()
const palette = (page: Page) => page.locator('.ec-surface').evaluate(el =>
  getComputedStyle(el).getPropertyValue('--ec-base').trim())
const open = (page: Page, query: string) => openGraph(page, query, 'workspace-session')

for (const framework of ['vue', 'react']) {
  test(framework + ' saves the submitted revision while undo and mode changes stay local', async ({ page }) => {
    const { graph, card, flat, space, errors } = await open(page, framework)
    const save = graph.getByRole('button', { name: 'Save', exact: true })
    const submitted: { version: string | undefined, file: GraphWorkspace }[] = []
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    await page.route(endpoint, async route => {
      const request = route.request()
      submitted.push({ version: request.headers()['if-match'], file: request.postDataJSON() })
      if (submitted.length === 1) await gate
      await route.fulfill({ status: 204, headers: { ETag: '"v' + (submitted.length + 1) + '"' } })
    })
    const initial = await read(page)
    await expect(save).toBeDisabled()
    await expect(graph.locator('.dg-palette')).toBeVisible()
    await card.click()
    await card.press('ArrowRight')
    await expect(save).toBeEnabled()
    const moved = await read(page)
    expect(moved.positions).not.toEqual(initial.positions)
    await card.press('ControlOrMeta+s')
    await expect(status(page)).toHaveText('"v1" saving dirty 1')
    await expect(save).toBeDisabled()
    await card.press('ControlOrMeta+z')
    await expect(status(page)).toHaveText('"v1" saving clean 2')
    release()
    await expect(status(page)).toHaveText('"v2" ready dirty 2')
    await expect(save).toBeEnabled()
    await space.click()
    await expect(graph).toHaveAttribute('data-phase', '3d', { timeout: 15000 })
    await flat.click()
    await expect(graph).toHaveAttribute('data-phase', '2d')
    await expect(status(page)).toHaveText('"v2" ready dirty 2')
    await save.click()
    await expect(status(page)).toHaveText('"v3" ready clean 2')
    expect(submitted).toEqual([{ version: '"v1"', file: moved }, { version: '"v2"', file: initial }])
    expect(errors).toEqual([])
  })

  test(framework + ' keeps local positions on HTTP 412 and writes an explicit merge against the fresh ETag', async ({ page }) => {
    const { graph, card, errors } = await open(page, framework)
    const remote = await read(page)
    remote.data.nodes[0].label = 'Billing'
    remote.theme = 'orchid'
    remote.canvas = { light: false, showLabels: false, showEdges: false }
    const calls: string[] = []
    let saved: GraphWorkspace | undefined
    await page.route(endpoint, async route => {
      const req = route.request()
      const tag = req.headers()['if-match']
      calls.push([req.method(), tag].filter(Boolean).join(' '))
      if (req.method() === 'GET') return route.fulfill({ json: remote, headers: { ETag: '"v2"' } })
      if (tag === '"v1"') return route.fulfill({ status: 412 })
      saved = req.postDataJSON()
      return route.fulfill({ status: 204, headers: { ETag: '"v3"' } })
    })
    const save = graph.getByRole('button', { name: 'Save', exact: true })
    await card.click()
    await card.press('ArrowRight')
    const local = await read(page)
    await save.click()
    await expect(status(page)).toHaveText('"v1" conflict dirty 1')
    await expect(save).toBeDisabled()
    expect(await read(page)).toEqual(local)
    await page.evaluate(() => {
      const s = window.sessionTest
      const current = s.getSnapshot()
      const plan = s.previewMerge(current)
      if (!plan.workspace) throw Error(plan.invalid || 'Expected a clean merge')
      s.resolve(current, plan.workspace)
    })
    await expect(status(page)).toHaveText('"v2" ready dirty 2')
    await expect(card.locator('.ec-name')).toHaveText('Billing')
    await expect(graph).toHaveAttribute('data-light', 'false')
    await expect(graph.locator('.ec-edge')).toHaveCount(0)
    await expect(graph.locator('.ec-layer')).toHaveCount(0)
    await expect(graph.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
    expect(await palette(page)).toBe('#1d1436')
    expect(calls).toEqual(['PUT "v1"', 'GET'])
    await save.click()
    await expect(status(page)).toHaveText('"v3" ready clean 2')
    expect(calls).toEqual(['PUT "v1"', 'GET', 'PUT "v2"'])
    expect(saved).toEqual({ ...remote, positions: local.positions })
    expect(errors).toEqual([])
  })

  test(framework + ' restores workspace appearance and routing on refresh without a graph edit', async ({ page }) => {
    const { graph, card, errors } = await open(page, framework)
    const edge = graph.locator('.ec-edge')
    const remote = await read(page)
    await expect(graph).toHaveAttribute('data-light', 'true')
    await expect(edge).toHaveAttribute('data-routing', 'smart')
    await expect(graph.locator('.ec-edge-label')).toHaveCount(1)
    expect(await palette(page)).toBe('#e7f6ff')
    remote.theme = 'sunset'
    remote.routing = 'orthogonal'
    remote.canvas = { mode: 'grid', direction: 'LR', light: false, showLabels: false, snap: true }
    await page.route(endpoint, route => route.fulfill({ json: remote, headers: { ETag: '"v2"' } }))
    expect(await refresh(page)).toMatchObject({ status: 'ready', dirty: false, version: '"v2"' })
    await expect(edge).toHaveAttribute('data-routing', 'orthogonal')
    await expect(graph.locator('.ec-edge-label')).toHaveCount(0)
    await expect(card.locator('.ec-name')).toHaveText('Checkout')
    await expect(graph).toHaveAttribute('data-light', 'false')
    expect(await palette(page)).toBe('#261724')
    expect(await read(page)).toEqual(remote)
    expect(errors).toEqual([])
  })

  test(framework + ' abandons a pointer preview when a new version replaces its positions', async ({ page }) => {
    const { graph, card, errors } = await open(page, framework)
    const remote = await read(page)
    remote.positions = [{ id: 'a', x: -100, y: -20 }, { id: 'b', x: 120, y: 100 }]
    await page.route(endpoint, route => route.fulfill({ json: remote, headers: { ETag: '"v2"' } }))
    const box = (await card.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 56, y + 20, { steps: 4 })
    await expect(card).toHaveAttribute('data-drag', 'true')
    expect(await refresh(page)).toMatchObject({ status: 'ready', version: '"v2"' })
    await page.mouse.move(x + 70, y + 24)
    await page.mouse.up()
    await expect(status(page)).toHaveText('"v2" ready clean 1')
    expect(await read(page)).toEqual(remote)
    await expect(graph.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()
    expect(errors).toEqual([])
  })

  test(framework + ' keeps a live pointer operation across a version-only refresh', async ({ page }) => {
    const { card, errors } = await open(page, framework)
    const remote = await read(page)
    await page.route(endpoint, route => route.fulfill({ json: remote, headers: { ETag: '"v2"' } }))
    const box = (await card.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 52, y + 10, { steps: 4 })
    await expect(card).toHaveAttribute('data-drag', 'true')
    expect(await refresh(page)).toMatchObject({ status: 'ready', version: '"v2"' })
    await page.mouse.up()
    await expect(status(page)).toHaveText('"v2" ready dirty 1')
    expect((await read(page)).positions).not.toEqual(remote.positions)
    expect(errors).toEqual([])
  })

  test(framework + ' restores a historical document as one edit and saves against the live ETag', async ({ page }) => {
    const { graph, card, errors } = await open(page, framework)
    const live = await read(page), historical = await read(page)
    historical.data.nodes[0].label = 'Earlier checkout'
    historical.lockedIds = ['a']
    historical.positions = [{ id: 'a', x: 10, y: 0 }, { id: 'b', x: 280, y: 40 }]
    historical.theme = 'sunset'
    historical.routing = 'orthogonal'
    const writes: { version?: string, file: GraphWorkspace }[] = []
    await page.route(endpoint, async route => {
      const request = route.request()
      writes.push({ version: request.headers()['if-match'], file: request.postDataJSON() })
      await route.fulfill({ status: 204, headers: { ETag: '"v2"' } })
    })
    const button = (name: string) => graph.getByRole('button', { name, exact: true })
    await page.evaluate(json => {
      const session = window.sessionTest
      session.restore(session.getSnapshot(), JSON.parse(json))
    }, JSON.stringify(historical))
    await expect(status(page)).toHaveText('"v1" ready dirty 1')
    await expect(card).toHaveAttribute('data-locked', 'true')
    await expect(card).toHaveAccessibleName(/Earlier checkout/)
    await expect(graph.locator('.ec-edge')).toHaveAttribute('data-routing', 'orthogonal')
    expect(await read(page)).toEqual(historical)
    await button('Undo').click()
    await expect(status(page)).toHaveText('"v1" ready clean 2')
    await expect(card.locator('.ec-name')).toHaveText('Checkout')
    await expect(button('Save')).toBeDisabled()
    expect(await read(page)).toEqual(live)
    await button('Redo').click()
    await expect(status(page)).toHaveText('"v1" ready dirty 3')
    expect(writes).toEqual([])
    await button('Save').click()
    await expect(status(page)).toHaveText('"v2" ready clean 3')
    expect(writes).toEqual([{ version: '"v1"', file: historical }])
    await button('Undo').click()
    await expect(status(page)).toHaveText('"v2" ready dirty 4')
    expect(await read(page)).toEqual(live)
    expect(errors).toEqual([])
  })

  test(framework + ' applies explicit display overrides without changing the portable file', async ({ page }) => {
    const { graph, errors } = await open(page, framework + '&override')
    const remote = await read(page)
    remote.canvas = { light: true, showEdges: false, showLabels: true }
    await page.route(endpoint, route => route.fulfill({ json: remote, headers: { ETag: '"v2"' } }))
    await refresh(page)
    await expect(graph).toHaveAttribute('data-light', 'false')
    await expect(graph.locator('.ec-edge')).toHaveAttribute('data-routing', 'curve')
    await expect(graph.locator('.ec-edge-label')).toHaveCount(0)
    expect(await palette(page)).toBe('#121314')
    expect(await read(page)).toEqual(remote)
    expect(errors).toEqual([])
  })
}
