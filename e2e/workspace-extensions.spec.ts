import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { openGraph } from './fixtures/open-graph'

for (const framework of ['react', 'vue']) {
  test(framework + ' extensions preserve routing, keyboard selection and static SVG content', async ({page}) => {
    const { graph, card, errors } = await openGraph(page, framework, 'workspace-extensions')
    const root = page.locator('#root')
    const edge = graph.locator('.ec-edge[data-edge-id="call"]')
    const overlay = edge.locator('.ec-edge-overlay path')
    const label = edge.locator('.ec-edge-content text')
    await expect(card).toContainText('API Order')
    await expect(edge).toHaveAttribute('data-color', '#126859')
    await expect(edge.locator('.ec-link')).toHaveAttribute('stroke-dasharray', '10 7')
    await expect(overlay).toHaveAttribute('stroke-width', '2')
    await expect(overlay).toHaveCSS('pointer-events', 'none')
    await expect(overlay).toHaveAttribute('d', (await edge.locator('.ec-link').getAttribute('d'))!)
    await expect(label).toHaveText('GET info')
    await card.click()
    await expect(card).toHaveAttribute('aria-pressed', 'false')
    await label.click()
    await expect(edge).toHaveAttribute('aria-pressed', 'false')
    await expect(root).toHaveAttribute('data-events', 'a/false/false call/false/false ')

    await root.evaluate(el => { el.dataset.allow = 'yes' })
    await card.press('Enter')
    await expect(card).toHaveAttribute('aria-pressed', 'true')
    await edge.press('Space')
    await expect(edge).toHaveAttribute('aria-pressed', 'true')
    await expect(label).toHaveText('GET open')
    await expect(label).toHaveCSS('fill', 'rgb(150, 67, 18)')
    await label.click()
    await expect(root).toHaveAttribute('data-events', 'a/false/false call/false/false a/false/false call/false/false call/true/false ')
    const svg = await graph.evaluate(async (host, entry) => {
      const { exportWorkspaceImage } = await import(entry) as typeof import('../packages/workspace-image/src/index')
      return (await exportWorkspaceImage(host as HTMLElement, { format:'svg' })).blob.text()
    }, encodeURI('/@fs/' + resolve('packages/workspace-image/src/index.ts').replaceAll('\\','/')))
    expect(svg).toContain('API Order')
    expect(svg).toContain('GET open')
    expect(svg).toMatch(/#834491|rgb\(131, 68, 145\)/i)
    expect(svg).toMatch(/#964312|rgb\(150, 67, 18\)/i)
    expect(errors).toEqual([])
  })

  test(framework + ' read-only extensions may intercept activation without affecting other types', async ({page}) => {
    const { graph, card, errors } = await openGraph(page, framework + '&readonly', 'workspace-extensions')
    const stock = graph.locator('.ec-node[data-node-id="b"]')
    await stock.click()
    await expect(stock).toHaveAttribute('aria-pressed', 'true')
    await card.press('Enter')
    await graph.locator('.ec-edge').press('Enter')
    await expect(page.locator('#root')).toHaveAttribute('data-events', 'a/false/true call/false/true ')
    await expect(stock).toHaveAttribute('aria-pressed', 'true')
    expect(errors).toEqual([])
  })
}
