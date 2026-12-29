import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'

async function open(page: Page, query: string) {
  const entry = '/@fs/' + resolve('e2e/fixtures/graph.tsx').replaceAll('\\', '/')
  await page.route('**/src/main.tsx*', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'import ' + JSON.stringify(encodeURI(entry)),
  }))
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', req => requests.push(req.url()))
  await page.goto('/?' + query)
  const graph = page.locator('.dg-graph')
  await expect(graph).toHaveAttribute('data-phase', '2d')
  expect(requests.filter(url => /graph-space\.ts|\/three[.\/]/.test(url))).toEqual([])
  return {
    graph, errors, card: graph.locator('.ec-node[data-node-id="a"]'),
    flat: graph.getByRole('button', { name:'2D topology' }),
    space: graph.getByRole('button', { name:'3D layers' }),
    canvas: graph.locator('.dg-space canvas'),
  }
}

for (const framework of ['react', 'vue']) {
  test(framework + ' preserves an edited layout, zoom, path and selection through a mid-flight reversal', async ({page}) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const { graph, errors, card, flat, space, canvas } = await open(page, framework + '&controlled&ms=2600')
    await card.click()
    await expect(card).toHaveAttribute('aria-pressed', 'true')
    await card.press('Shift+ArrowDown')
    const svg = graph.locator('.ec-canvas')
    await svg.hover()
    await page.mouse.wheel(0, -120)
    const center = () => card.evaluate(node => {
      const m = (node as SVGGElement).getScreenCTM()!
      return [m.e, m.f, m.a]
    })
    await expect(graph.locator('.ec-edge[data-path]')).toHaveCount(1)
    await space.click()
    await expect(graph).toHaveAttribute('data-phase', 'opening', {timeout: 15000})
    const before = await center()
    await expect(graph.locator('.dg-space')).toHaveCSS('opacity','1')
    await flat.click()
    await expect(graph).toHaveAttribute('data-phase', 'closing')
    await space.click()
    await expect(graph).toHaveAttribute('data-phase', '3d', {timeout: 12000})
    await expect(canvas).toHaveCount(1)
    await expect(graph.locator('.ec-surface')).toHaveAttribute('inert', '')
    await flat.click()
    await expect(graph).toHaveAttribute('data-phase', '2d', {timeout: 10000})
    await expect(canvas).toHaveCount(0)
    await expect(card).toHaveAttribute('aria-pressed', 'true')
    await expect(graph.locator('.ec-node[data-path]')).toHaveCount(2)
    expect(await center()).toEqual(before)
    expect(errors).toEqual([])
  })
  test(framework + ' respects reduced motion, handles context loss and retries without a stale renderer', async ({page}) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const { graph, errors, card, space, canvas } = await open(page, framework + '&ms=60000')
    await card.click()
    await space.click()
    await expect(graph).toHaveAttribute('data-phase', '3d', {timeout: 12000})
    await canvas.evaluate(el => el.dispatchEvent(new Event('webglcontextlost', {cancelable:true})))
    await expect(graph.getByRole('alert')).toContainText('WebGL')
    await expect(canvas).toHaveCount(0)
    await expect(card).toHaveAttribute('aria-pressed', 'true')
    await expect(space).toHaveAttribute('aria-pressed','false')
    await space.click()
    await expect(graph).toHaveAttribute('data-phase', '3d', {timeout: 12000})
    await expect(canvas).toHaveCount(1)
    await expect(graph.getByRole('alert')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}
