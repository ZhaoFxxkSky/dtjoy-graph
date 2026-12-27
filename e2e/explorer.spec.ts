import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ reducedMotion: 'reduce' })
const url = '/?view=explore&lang=zh'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const upload = (page: Page, text: string) => page.locator('input[type=file]').setInputFiles({
  name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(text),
})

test('从演示进入局部探索，按方向、类型和跳数查询，键盘可以选中范围外的节点', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/?data=dependency&lang=zh')
  await page.getByRole('link', { name: '导入数据与局部探索' }).click()
  const count = page.locator('.ex-status')
  await expect(count).toContainText('11 个节点 · 11 条关系')
  await button(page, '入向').click()
  await expect(count).toContainText('5 个节点 · 4 条关系')
  await expect(count).not.toContainText('范围外')
  await button(page, '1 跳').click()
  await expect(count).toContainText('3 个节点 · 2 条关系')
  await expect(count).toContainText('范围外')
  await button(page, '出向').click()
  await expect(count).toContainText('4 个节点 · 4 条关系')
  await page.getByLabel('关系类型').selectOption('writes')
  await button(page, '关系列表').click()
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(1)
  await expect(page.getByRole('table')).toContainText('payment|writes|payments')
  await page.getByRole('table').getByRole('button', { name: /支付表/ }).click()
  await expect(count).toContainText('1 个节点 · 0 条关系')
  await button(page, '上一步').click()
  await expect(count).toContainText('2 个节点 · 1 条关系')
  await page.keyboard.press('/')
  const field = page.getByRole('combobox', { name: '查找节点' })
  await expect(field).toBeFocused()
  await field.fill('archive')
  await field.press('Enter')
  await expect(page.locator('.ex-center h2')).toHaveText('归档表')
  await button(page, '关系图').click()
  await button(page, '切换浅色主题').click()
  await button(page, 'EN').click()
  await expect(page.locator('.ex-center h2')).toHaveText('Archive')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('.ngc-host canvas')).toBeVisible()
  expect(errors).toEqual([])
})

test('粘贴和文件导入出错保留旧图，下载只带局部结构且可重新导入', async ({ page }) => {
  const requests: string[] = []
  await page.goto(url)
  await button(page, '导入 JSON').click()
  page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
  const text = page.getByLabel('粘贴 JSON')
  const apply = button(page, '导入并查看')
  await upload(page, 'x'.repeat(2 * 1024 * 1024 + 1))
  await expect(page.getByRole('alert')).toContainText('2 MiB')
  await text.fill('{"nodes":[{"id":1}],"edges":[{"from":1,"to":2}]}')
  await apply.click()
  await expect(page.getByRole('alert')).toContainText('2')
  await expect(page.locator('.ex-center h2')).toHaveText('支付服务')
  const data = {
    version: 2, title: 'private-source', layers: [{ id: 'L', name: '服务' }],
    nodes: [
      { id: 'r', layer: 'L', label: { 'zh-CN': '客户', en: 'private-alt' }, attrs: { private: true }, extra: 'private-extra' },
      { id: 'a', layer: 'L', label: '账务', parent: 'r' }, { id: 'private-hidden', layer: 'L' },
    ],
    groupings: [{ id: 'private-domain', groups: [] }],
    relations: [{ id: 'link', source: 'r', target: 'a', type: 'uses', attrs: { private: true } }],
  }
  await upload(page, JSON.stringify(data))
  await expect(text).toHaveValue(JSON.stringify(data))
  await apply.click()
  await expect(page.locator('.ex-status')).toContainText('2 个节点 · 1 条关系')
  await button(page, '导出子图').click()
  const download = page.waitForEvent('download')
  await button(page, '下载 JSON').click()
  const saved = await readFile(await (await download).path(), 'utf8')
  expect(saved).not.toContain('private')
  expect(JSON.parse(saved).nodes).toEqual([{ id: 'r', layer: 'L', label: '客户' }, { id: 'a', layer: 'L', label: '账务', parent: 'r' }])
  await button(page, '导入 JSON').click()
  await text.fill(saved)
  await apply.click()
  await expect(page.locator('.ex-summary')).toContainText('StrataData v2')
  await expect(page.locator('.ex-center h2')).toHaveText('客户')
  await expect(page.locator('.ex-status')).toContainText('2 个节点 · 1 条关系')
  expect(requests).toEqual([])
})

test('大分组图可以只看 3 个点，重复名称可区分，告警可以复查', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error' && /shader|uniform|WebGLProgram/i.test(msg.text())) errors.push(msg.text()) })
  await page.goto(url)
  const groups = Array.from({ length: 5000 }, (_, i) => ({ id: 'store' + i }))
  const data = {
    version: 2, layers: [{ id: 'L' }], groupings: [{ id: 'region', groups }],
    nodes: ['a', '01', '1'].map((id, i) => ({ id, label: i ? 'Sales' : ' ', layer: 'L', groups: { region: groups[i].id, team: 'unknown', sector: 'unknown' } })),
    relations: [{ source: 'a', target: '01' }, { source: 'a', target: '1' }, { source: 'a', target: 'a' }],
  }
  await button(page, '导入 JSON').click()
  await upload(page, JSON.stringify(data))
  await button(page, '导入并查看').click()
  await page.getByRole('button', { name: /显示更多提示/ }).click()
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(7)
  await button(page, '确认导入').click()
  await expect(page.locator('.ex-center h2')).toHaveText('a')
  await page.locator('.ex-neighbors').getByRole('button', { name: /Sales · 01/ }).click()
  await expect(page.locator('.ex-center code')).toHaveText('01')
  await button(page, '导入提示 (7)').click()
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveCount(4)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('禁用 WebGL 后仍可导入简表、用文本切换中心并在窄屏浏览', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
      return /webgl/i.test(kind) ? null : Reflect.apply(original, this, [kind, ...args])
    } as typeof original
  })
  await page.goto('/?view=explore&lang=en&theme=light')
  await button(page, 'Import JSON').click()
  await page.getByLabel('Paste JSON').fill('{"nodes":[{"id":0,"name":"Origin"},{"id":1,"name":"Sink"}],"edges":[{"from":0,"to":1}]}')
  await button(page, 'Import and view').click()
  await expect(page.locator('.ngc-fallback')).toContainText('WebGL is unavailable')
  await button(page, 'Sink').click()
  await expect(page.locator('.ex-center code')).toHaveText('1')
  await button(page, 'Edges').click()
  await expect(page.getByRole('table')).toContainText('0||1')
  await button(page, 'Import JSON').click()
  await button(page, 'Restore sample').click()
  await expect(page.locator('.ex-center h2')).toHaveText('Payments')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('关系密集时自动切换到分页列表，缩小范围后可继续用图', async ({ page }) => {
  await page.goto(url)
  await button(page, '导入 JSON').click()
  await upload(page, JSON.stringify({
    nodes: [{ id: 0 }, { id: 1 }], edges: Array.from({ length: 801 }, (_, id) => ({ id, from: 0, to: 1, type: id ? 'writes' : 'calls' })),
  }))
  await button(page, '导入并查看').click()
  await expect(button(page, '关系图')).toBeDisabled()
  await expect(page.locator('tbody tr')).toHaveCount(80)
  await button(page, '显示更多').click()
  await expect(page.locator('tbody tr')).toHaveCount(160)
  await page.getByLabel('关系类型').selectOption('calls')
  await expect(button(page, '关系图')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.ex-status')).toContainText('2 个节点 · 1 条关系')
})
