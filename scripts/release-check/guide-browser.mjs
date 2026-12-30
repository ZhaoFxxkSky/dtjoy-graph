import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

// 只从内存中的构建产物响应。每个页面拥有独立的 IndexedDB 和缓存。
const origin = 'http://127.0.0.1:43472/'
export async function verifyGuideApp(browser, app) {
  const context = await browser.newContext({ viewport: { width: 1420, height: 852 }, serviceWorkers: 'block' })
  const issues = []
  try {
    await context.route('**/*', route => {
      const url = route.request().url()
      const file = url.startsWith(origin) ? url.slice(origin.length).split('?')[0] || 'index.html' : ''
      if (!file || !app.files.has(file)) {
        issues.push('Unexpected network request')
        return route.abort()
      }
      if (app.three.has(file)) issues.push('2D workspace loaded the 3D renderer')
      const contentType = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'text/html'
      return route.fulfill({ body: app.files.get(file), contentType })
    })
    const page = await context.newPage()
    page.on('pageerror', error => issues.push(error.message))
    page.on('console', event => { if (event.type() === 'error') issues.push(event.text().slice(0, 200)) })
    await page.goto(origin)
    const live = page.locator('#live'), preview = page.locator('#preview')
    const action = (host, name) => host.getByRole('button', { name, exact: true })
    const read = () => page.evaluate(() => window.readDocument())
    async function labels(current, old) {
      const name = '[data-node-id="a"] .ec-name'
      await expect(live.locator(name)).toHaveText(current, { timeout: 15_000 })
      await expect(preview.locator(name)).toHaveText(old)
      await expect(preview.locator('[data-node-id="b"]')).toHaveAttribute('data-locked', 'true')
    }

    await labels('After', 'Before')
    const before = await read()
    assert.equal(before.version, '"v2"')
    assert.deepEqual(before.history, ['"v1"'])
    await action(preview, '还原 "v1"').click()
    await expect(page.locator('#note')).toHaveText('restored')
    await labels('Before', 'Before')
    const restored = await read()
    assert.equal(restored.version, before.version)
    assert.deepEqual(restored.file.positions, [{ id: 'a', x: 30, y: 60 }, { id: 'b', x: 280, y: 50 }])

    await action(live, '撤销').click()
    await labels('After', 'Before')
    assert.deepEqual(await read(), before)
    // 即使撤销后文件相同，旧预览也不能确认第二次。
    await action(preview, '还原 "v1"').click()
    await expect(page.locator('#note')).toHaveText('stale')
    assert.deepEqual(await read(), before)
    await action(live, '重做').click()
    await labels('Before', 'Before')
    await action(live, '保存').click()
    await expect(live.locator('output').first()).toContainText('"v3"')
    await page.reload()
    await labels('Before', 'After')
    assert.deepEqual(await read(), { file: restored.file, version: '"v3"', history: ['"v2"', '"v1"'] })
    assert.deepEqual(issues, [])
  } finally {
    await context.close()
  }
}
