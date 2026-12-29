import { expect, test, type Locator, type Page } from '@playwright/test'
import { openGraph } from './fixtures/open-graph'

async function drag(page: Page, card: Locator) {
  const box = (await card.boundingBox())!
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 43, y + 26, { steps: 6 })
  await page.mouse.up()
}

for (const framework of ['vue', 'react']) {
  test(framework + ' groups, reparents, folds and undoes through one toolbar and contextual commands', async ({ page }) => {
    const { graph, errors, space, flat } = await openGraph(page, framework, 'graph-containers')
    const state = () => page.evaluate(() => window.containerState())
    const node = (id: string) => graph.locator('.ec-node[data-node-id="' + id + '"]')
    const toggle = graph.locator('[data-fold-id="container-1"]')
    await graph.getByRole('button', { name: 'Group nodes' }).click()
    await expect(graph.locator('.ec-container')).toHaveCount(1)
    expect(await state()).toMatchObject({ revision: 1, selectedIds: ['container-1'] })
    await node('note').click()
    await node('container-1').press('Shift+F10')
    await graph.getByRole('menuitem', { name: 'Move selection here' }).click()
    await expect(toggle).toHaveAccessibleName(/3 descendants/)
    await toggle.click()
    await expect(graph.locator('.ec-node')).toHaveCount(2)
    await expect(graph.locator('.ec-edge')).toHaveCount(2)
    await expect(graph.locator('.ec-container')).toHaveCount(0)
    await space.click()
    await expect(graph).toHaveAttribute('data-phase', '3d', { timeout: 15000 })
    await expect(graph.getByRole('button', { name: 'Undo' })).toBeDisabled()
    await flat.click()
    await expect(graph).toHaveAttribute('data-phase', '2d')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await node('container-1').press('Control+Shift+g')
    // The shortcut acts on the selection, even after a context action on another node.
    await expect(toggle).toHaveCount(1)
    await node('container-1').click()
    await node('container-1').press('Control+Shift+g')
    await expect(toggle).toHaveCount(0)
    await expect(graph.locator('.ec-node')).toHaveCount(4)
    await graph.getByRole('button', {name:'Undo'}).click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect((await state()).data.relations).toHaveLength(3)
    await expect(page.locator('#root')).not.toHaveAttribute('data-error')
    expect(errors).toEqual([])
  })

  test(framework + ' moves nested descendants once while visible and while folded', async ({ page }) => {
    const { graph, errors } = await openGraph(page, framework + '&nested', 'graph-containers')
    const state = () => page.evaluate(() => window.containerState())
    const outer = graph.locator('.ec-node[data-node-id="outer"]')
    const inner = graph.locator('.ec-node[data-node-id="inner"]')
    const toggle = graph.locator('[data-fold-id="outer"]')
    await expect(graph.locator('.ec-container')).toHaveCount(2)
    await inner.click({ modifiers: ['Shift'] })
    const before = await state()
    expect(before.selectedIds).toEqual(['outer','inner'])
    await drag(page, outer)
    const moved = await state()
    expect(moved.moves).toBe(1)
    const dx = moved.points.outer.x - before.points.outer.x
    expect(dx).toBeGreaterThan(0)
    for (const id of ['pay','stock','note','inner']) expect(moved.points[id].x - before.points[id].x).toBeCloseTo(dx)
    await toggle.click()
    await expect(inner).toHaveCount(0)
    await drag(page, outer)
    const last = await state()
    expect(last.moves).toBe(2)
    const dy = last.points.outer.y - moved.points.outer.y
    expect(dy).toBeGreaterThan(0)
    for (const id of ['pay','stock','note','inner']) expect(last.points[id].y - moved.points[id].y).toBeCloseTo(dy)
    expect(last.points.api).toEqual(before.points.api)
    await toggle.click()
    await expect(graph.locator('.ec-container')).toHaveCount(2)
    expect(errors).toEqual([])
  })

  test(framework + ' keeps locked branches stationary when nudging a folded parent', async ({ page }) => {
    const { graph, errors } = await openGraph(page, framework + '&nested&locked', 'graph-containers')
    const before = await page.evaluate(() => window.containerState())
    await graph.locator('[data-fold-id="outer"]').click()
    await graph.locator('.ec-node[data-node-id="outer"]').press('ArrowRight')
    const after = await page.evaluate(() => window.containerState())
    expect(after.moves).toBe(1)
    expect(after.points.note.x).toBeGreaterThan(before.points.note.x)
    for (const id of ['inner','pay','stock','api']) expect(after.points[id]).toEqual(before.points[id])
    expect(errors).toEqual([])
  })
}
