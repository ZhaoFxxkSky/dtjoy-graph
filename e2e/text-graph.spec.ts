import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
      if (/^(experimental-)?webgl/i.test(kind)) return null
      return Reflect.apply(getContext, this, [kind, ...args])
    } as typeof getContext
  })
})

test('WebGL 不可用时可沿关系浏览，导入报告能恢复正确版本和节点', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/?data=dependency&lang=zh')
  await expect(page.getByText(/WebGL 不可用/)).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  const details = page.getByRole('region', { name: '节点关系' })
  const name = details.getByRole('heading')
  await expect(name).toHaveText('payments')
  await details.getByRole('button', { name: /账单/ }).click()
  await expect(name).toHaveText('账单')
  await page.getByRole('button', { name: '查看支付表影响' }).click()
  const panel = page.getByRole('region', { name: '支付表影响' })
  await expect(panel).toContainText('5 → 6')
  await expect(name).toHaveText('发票')
  const download = page.waitForEvent('download')
  await panel.getByRole('button', { name: '导出报告' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('payments-after.json')
  await panel.getByRole('button', { name: /变更前/ }).click()
  await expect(details).toContainText('变更前')
  await expect(name).not.toHaveText('发票')
  await panel.locator('input[type=file]').setInputFiles(await file.path())
  await expect(panel.getByRole('status')).toContainText('已核对数据并恢复路径')
  await expect(details).toContainText('变更后')
  await expect(name).toHaveText('发票')
  await panel.getByRole('button', { name: '关闭', exact: true }).click()
  await expect(name).toHaveText('payments')
  expect(errors).toEqual([])
})

test.describe('text view on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('search a folded field and follow its parent without a WebGL context', async ({ page }) => {
    await page.goto('/?data=shop&lang=en&theme=light')
    await expect(page.getByText(/WebGL is unavailable/)).toBeVisible()
    await page.getByRole('combobox', { name: 'Find nodes' }).fill('fld:orders.order_no')
    await page.getByRole('listbox').getByRole('option').tap()
    const details = page.getByRole('region', { name: 'Node connections' })
    await expect(details.getByRole('heading')).toHaveText('order_no')
    await details.getByRole('button', { name: /tbl:orders/ }).tap()
    await expect(details.getByRole('heading')).toHaveText('orders')
    await expect(page.getByRole('button', { name: 'Explore payments table impact' })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})
