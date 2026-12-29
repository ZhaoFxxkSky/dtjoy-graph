import { expect, type Page } from '@playwright/test'
import { resolve } from 'node:path'

export async function openFixture(page: Page, query: string, fixture: string) {
  const entry = '/@fs/' + resolve('e2e/fixtures/' + fixture + '.tsx').replaceAll('\\', '/')
  await page.route('**/src/main.tsx*', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'import ' + JSON.stringify(encodeURI(entry)),
  }))
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', req => requests.push(req.url()))
  await page.goto('/?' + query)
  return { errors, requests }
}

export async function openGraph(page: Page, query: string, fixture = 'graph') {
  const { errors, requests } = await openFixture(page,query,fixture)
  const graph = page.locator('.dg-graph')
  await expect(graph).toHaveAttribute('data-phase', '2d')
  expect(requests.filter(url => /graph\/space\.ts|\/three[.\/]/.test(url))).toEqual([])
  return {
    graph, errors, card: graph.locator('.ec-node[data-node-id="a"]'),
    flat: graph.getByRole('button', { name:'2D topology' }),
    space: graph.getByRole('button', { name:'3D layers' }),
    canvas: graph.locator('.dg-space canvas'),
  }
}
