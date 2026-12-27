import { expect, test, type Page } from '@playwright/test'
import type { Strata } from 'dtjoy-graph'

test.use({ reducedMotion: 'reduce' })

const state = (page: Page) => page.evaluate(() => {
  const { strata } = window as unknown as { strata: Strata }
  return { selected: strata.selected, hidden: strata.view.hidden, expanded: strata.expanded, collapsed: strata.collapsedGroups }
})

test('查找隐藏层中折叠的字段，键盘定位，重置与取消', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('/?lang=zh&data=shop&hidden=table&worker=1')
  await expect(page.getByRole('button', { name: '显示物理表' })).toBeVisible()
  await page.getByRole('button', { name: '订单', exact: true }).click()
  await expect.poll(() => state(page)).toMatchObject({ collapsed: ['domain/order'], hidden: ['table'] })
  await page.keyboard.press('/')
  const query = page.getByRole('combobox', { name: '查找节点' })
  await expect(query).toBeFocused()
  await query.fill('ORDERS.')
  await page.getByLabel('图层筛选').selectOption('table')
  await page.getByLabel('类型筛选').selectOption('field')
  const items = page.getByRole('listbox').getByRole('option')
  await expect(items).toHaveCount(16)
  await query.press('ArrowDown')
  await expect(items.nth(1)).toHaveAttribute('aria-selected', 'true')
  await query.press('Enter')
  await expect.poll(() => state(page)).toMatchObject({ selected: 'fld:orders.order_no', collapsed: [], hidden: [], expanded: ['tbl:orders'] })
  const trigger = page.getByRole('button', { name: '查找节点' })
  await expect(trigger).toContainText('order_no')
  await page.evaluate(() => {
    const { strata } = window as unknown as { strata: Strata }
    strata.updateNodeLabels({ 'fld:orders.order_no': 'renamed_order_no' })
  })
  await expect(trigger).toContainText('renamed_order_no')
  await expect.poll(() => state(page)).toMatchObject({ selected: 'fld:orders.order_no' })
  await page.evaluate(() => {
    const { strata } = window as unknown as { strata: Strata }
    strata.expand('tbl:orders', false)
  })
  await expect.poll(() => state(page)).toMatchObject({ selected: 'tbl:orders', expanded: [] })
  await expect(trigger).toHaveText('orders')
  await page.getByRole('button', { name: '清除定位' }).click()
  await expect.poll(() => state(page)).toMatchObject({ selected: null })
  await expect(page.getByRole('button', { name: '清除定位' })).toHaveCount(0)
  await trigger.click()
  await query.fill('renamed_order_no')
  await query.press('Enter')
  await expect(trigger).toContainText('renamed_order_no')
  await trigger.click()
  await query.fill('no-such-node')
  await expect(page.getByRole('status')).toContainText('未找到节点')
  await page.getByRole('button', { name: '重置' }).click()
  await expect(query).toHaveValue('')
  await expect(page.getByLabel('图层筛选')).toHaveValue('')
  await expect(page.getByLabel('类型筛选')).toHaveValue('')
  await expect(items).toHaveCount(20)
  await page.getByRole('button', { name: '显示更多' }).click()
  await expect(items).toHaveCount(40)
  await query.press('Escape')
  await expect(trigger).toBeFocused()
  await expect.poll(() => state(page)).toMatchObject({ selected: null })
  expect(errors).toEqual([])
})

test.describe('mobile search', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  test('opening a nested group leaves unrelated folds intact and restores the controls', async ({ page }) => {
    await page.goto('/?lang=en&data=dependency&theme=light')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Data & analytics').tap()
    await expect(button('Data & analytics')).toHaveAttribute('aria-pressed', 'true')
    await button('Commerce').tap()
    await button('Business flows').tap()
    await button('Find nodes').tap()
    await page.getByRole('combobox', { name: 'Find nodes' }).fill('payment')
    await page.getByLabel('Layer filter').selectOption('service')
    const results = page.getByRole('listbox')
    await expect(results.getByRole('option')).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await results.getByRole('option').tap()
    await expect.poll(() => state(page)).toMatchObject({ selected: 'payment', collapsed: ['domain/data'] })
    await button('Clear selection').tap()
    await button('Layout and layers').tap()
    await expect(button('Hierarchy')).toBeVisible()
  })
})
