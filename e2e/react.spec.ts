import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'

// 沿用真实 Vite 服务器和浏览器的 WebGL，仅替换测试页面的入口，不把测试控件带入演示。
async function openHarness(page: Page, query: string) {
  const entry = '/@fs/' + resolve('e2e/fixtures/react.tsx').replaceAll('\\', '/')
  await page.route('**/src/main.tsx*', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: 'import ' + JSON.stringify(encodeURI(entry)),
  }))
  await page.goto('/?' + query, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('canvas')).toHaveCount(1)
  return page.locator('output')
}

for (const callback of [false, true]) {
  test(`StrictMode 空图 → A → B，同引用重渲染只提交一次（onIssues=${callback}）`, async ({ page }) => {
    const log = await openHarness(page, callback ? 'strict&issues' : 'strict')
    const issues = callback ? ' issues=0' : ''
    await expect(log).toHaveText('ready ready')
    await page.getByText('A', { exact: true }).click()
    await expect(page.locator('.kgs-layer-name')).toHaveText('Alpha')
    await page.getByText('B', { exact: true }).click()
    await expect(page.locator('.kgs-layer-name')).toHaveText('Beta')
    await page.getByText('Render', { exact: true }).click()
    await expect(log).toHaveText(`ready ready Alpha sync${issues} Beta sync${issues} render`)
    await page.getByText('Unmount', { exact: true }).click()
    await expect(page.locator('canvas')).toHaveCount(0)
  })
}

test('首次挂载的同步提交先收到图层与布局完成回调', async ({ page }) => {
  const log = await openHarness(page, 'initial&issues')
  await expect(log).toHaveText('Alpha sync issues=0 ready')
})

for (const unmount of [false, true]) {
  test(`首次挂载 Worker 期间${unmount ? '卸载' : '换图'}，旧数据不回写`, async ({ page }) => {
    let resume!: () => void
    const paused = new Promise<void>((resolve) => { resume = resolve })
    await page.context().route(/\/layout\/worker\.ts(?:\?|$)/, async (route) => {
      await paused
      await route.continue()
    })
    const log = await openHarness(page, 'initial&worker')
    try {
      await expect(log).toHaveText('pending ready')
      await page.getByText(unmount ? 'Unmount' : 'B', { exact: true }).click()
      if (unmount) await expect(page.locator('canvas')).toHaveCount(0)
      else await expect(log).toHaveText('pending ready pending')
    } finally {
      resume()
    }
    if (unmount) {
      await page.getByText('Render', { exact: true }).click()
      await expect(log).toHaveText('pending ready render')
    } else {
      await expect(log).toHaveText('pending ready pending Beta worker')
      await expect(page.locator('.kgs-layer-name')).toHaveText('Beta')
    }
  })
}
