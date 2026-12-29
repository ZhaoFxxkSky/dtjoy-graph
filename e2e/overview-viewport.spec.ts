import { expect, test } from '@playwright/test'
import type { WorkspaceOverviewMetrics } from 'dtjoy-graph/react/overview'
import { openFixture } from './fixtures/open-graph'

for (const framework of ['react', 'vue']) {
  test(framework + ' changes overview detail at runtime without resetting the camera or selection', async ({ page }) => {
    const { errors } = await openFixture(page, framework, 'overview-viewport')
    const root = page.locator('#root')
    const canvas = root.locator('canvas')
    const budget = root.getByRole('button', { name: 'Budget' })
    const metrics = async (): Promise<WorkspaceOverviewMetrics> => JSON.parse(await root.getAttribute('data-frame') ?? '{}')
    await expect.poll(metrics).toMatchObject({ level: 'overview', drawnEdges: 2499, visibleNodes: 2500 })
    const fit = await metrics()
    await budget.click()
    await expect.poll(metrics).toMatchObject({ drawnEdges: 12, drawnLabels: 1, zoom: fit.zoom })
    await root.getByRole('button', { name: 'Focus' }).click()
    await expect.poll(metrics).toMatchObject({ level: 'detail', drawnLabels: 3 })
    const close = await metrics()
    expect(close.nodeCandidates).toBeLessThan(2500)
    expect(close.edgeCandidates).toBeLessThan(2499)
    expect(close.drawnEdges).toBeGreaterThan(12)
    await canvas.click()
    await expect(root).toHaveAttribute('data-selected', '1275')
    await budget.click()
    await expect.poll(async () => (await metrics()).drawnLabels).toBeGreaterThan(3)
    expect(await metrics()).toMatchObject({ zoom: close.zoom, visibleNodes: close.visibleNodes, drawnEdges: close.drawnEdges })
    await canvas.press('Home')
    await expect.poll(metrics).toMatchObject({ level: 'overview', drawnEdges: 2499, zoom: fit.zoom })
    expect(errors).toEqual([])
  })
}
