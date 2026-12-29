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
  test(framework + ' keeps nested folds, external links and edited coordinates through a spatial round trip', async ({page}) => {
    await page.emulateMedia({ reducedMotion:'no-preference' })
    const { graph, errors, card, flat, space } = await open(page,framework + '&fold&ms=0')
    const parent = graph.locator('[data-fold-id="a"]')
    const child = graph.locator('[data-fold-id="c"]')
    const leaf = graph.locator('.ec-node[data-node-id="d"]')
    const nodes = graph.locator('.ec-node')
    const debit = graph.locator('.ec-edge[data-edge-id="debit"]')
    const point = () => leaf.evaluate(el => (el.getAttribute('transform') ?? el.parentElement!.getAttribute('transform')))
    await expect(parent).toHaveAccessibleName('Collapse Order, 2 descendants')
    await expect(nodes).toHaveCount(4)
    const original = await point()
    await leaf.press('Shift+ArrowDown')
    const moved = await point()
    expect(moved).not.toEqual(original)
    await child.press('Enter')
    await expect(nodes).toHaveCount(3)
    await expect(debit).toHaveAttribute('aria-label',/Payment.*Debit.*Stock/)
    await parent.click()
    await expect(parent).toHaveAttribute('aria-expanded','false')
    await expect(nodes).toHaveCount(2)
    await expect(graph.locator('.ec-edge')).toHaveCount(2)
    await expect(debit).toHaveAttribute('aria-label',/Order.*Debit.*Stock/)
    const image = await graph.evaluate(async (host,entry) => {
      const { exportWorkspaceImage } = await import(entry) as typeof import('../packages/workspace-image/src/index')
      const { blob } = await exportWorkspaceImage(host as HTMLElement,{format:'svg'})
      return blob.text()
    },encodeURI('/@fs/' + resolve('packages/workspace-image/src/index.ts').replaceAll('\\','/')))
    expect(image).toContain('Debit')
    expect(image).not.toMatch(/ec-fold|Refund|Payment|\+2/)
    await card.press('ArrowLeft')
    await space.click()
    await expect(graph).toHaveAttribute('data-phase','3d',{timeout:12000})
    await flat.click()
    await expect(graph).toHaveAttribute('data-phase','2d')
    await expect(nodes).toHaveCount(2)
    await parent.press('Space')
    await expect(nodes).toHaveCount(3)
    await expect(child).toHaveAttribute('aria-expanded','false')
    await child.click()
    await expect(nodes).toHaveCount(4)
    expect(await leaf.evaluate(el => el.getAnimations().length)).toBeGreaterThan(0)
    await expect(debit).toHaveAttribute('aria-label',/Refund.*Debit.*Stock/)
    expect(await point()).toEqual(moved)
    await page.emulateMedia({reducedMotion:'reduce'})
    await parent.click()
    await expect(nodes).toHaveCount(2)
    await parent.click()
    await expect(nodes).toHaveCount(4)
    expect(await leaf.evaluate(el => el.getAnimations().length)).toBe(0)
    await space.click()
    await expect(graph).toHaveAttribute('data-phase','3d',{timeout:12000})
    await flat.click()
    await expect(graph).toHaveAttribute('data-phase','2d')
    expect(await point()).toEqual(moved)
    expect(errors).toEqual([])
  })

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
