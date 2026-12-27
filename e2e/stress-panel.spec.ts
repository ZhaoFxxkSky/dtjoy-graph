import { expect, test } from '@playwright/test'
import type { Strata } from 'dtjoy-graph'

test.use({ reducedMotion: 'reduce' })

test('连续更新按帧改名、追加表链并分别计时建索引和查询', async ({ page }) => {
  await page.goto('/?lang=zh&stress=300&worker=1&layout=force&bench=stream')
  const panel = page.getByRole('region', { name: '布局实测' })
  const action = (name: string) => panel.getByRole('button', { name, exact: true })
  const rows = panel.getByRole('listitem')
  await expect(action('连续改名 12 帧')).toBeEnabled()
  const history = await page.evaluateHandle(() => {
    const strata = (window as unknown as { strata: Strata }).strata
    const results = { layouts: 0, labels: [] as string[] }
    strata.on('layout', () => results.layouts++)
    strata.on('layers', () => results.labels.push(String(strata.data?.nodes.find(node => node.id === 't0')?.label)))
    return results
  })
  await action('连续改名 12 帧').click()
  await expect(rows.nth(0)).toContainText('更新 12')
  expect(await history.jsonValue()).toEqual({ layouts: 0, labels: Array.from({ length: 12 }, (_, i) => 'live_' + (i + 1)) })
  const schedule = panel.getByRole('checkbox', { name: /分阶段提交/ })
  await expect(schedule).toBeChecked()
  await action('追加 16 张表').click()
  await expect(rows.nth(1)).toContainText('局部插入')
  await panel.getByText('追加耗时明细').click()
  await expect(panel.locator('dd')).toHaveCount(5)
  await expect(panel.locator('dd').last()).toContainText('ms')
  for (const [width, height] of [[390, 844], [320, 600]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => {
      const { strata } = window as unknown as { strata: Strata }
      const { top, bottom } = strata.inset
      return top > 0 && bottom > 0 && top + bottom < innerHeight * 0.6 && document.documentElement.scrollWidth <= innerWidth
    })).toBe(true)
    await panel.locator('dd').last().scrollIntoViewIfNeeded()
    await expect(panel.locator('dd').last()).toBeInViewport()
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await panel.getByText('追加耗时明细').click()
  await expect(schedule).toBeDisabled()
  const snapshot = () => page.evaluate(() => {
    const graph = (window as unknown as { strata: Strata }).strata.data!
    return {
      nodes: graph.nodes.length,
      label: graph.nodes.find(node => node.id === 't0')?.label,
      targets: graph.relations.filter(edge => edge.source.startsWith('batch') && edge.type === 'fk').map(edge => edge.target),
    }
  })
  const after = await snapshot()
  expect(after).toEqual({ nodes: 376, label: 'live_12', targets: ['t0', ...Array.from({ length: 15 }, (_, i) => 'batch' + i)] })
  await action('建索引并查询 100 次').click()
  await expect(rows.nth(2)).toContainText(/\d+\.\d+ ms/)
  await expect(rows.nth(3)).toContainText(/\d+ 点.*ms/)
  expect(await snapshot()).toEqual(after)
  await action('重置数据').click()
  await expect(action('连续改名 12 帧')).toBeEnabled()
  expect(await snapshot()).toEqual({ nodes: 360, label: 'tbl_0', targets: [] })
  await panel.getByRole('link', { name: '单次更新' }).click()
  await expect(action('修改表名')).toBeEnabled()
})

test('在提交前取消追加，保留旧数据，再用同步方式重试', async ({ page }) => {
  await page.goto('/?lang=zh&stress=300&worker=1&layout=force&bench=stream')
  const panel = page.getByRole('region', { name: '布局实测' })
  const action = (name: string) => panel.getByRole('button', { name, exact: true })
  await action('连续改名 12 帧').click()
  await expect(action('追加 16 张表')).toBeEnabled()
  // Pause the next yield so even a fast browser has a deterministic cancellation window.
  const release = await page.evaluateHandle(() => {
    let resume!: () => void
    const waiting = new Promise<void>(resolve => { resume = resolve })
    Object.defineProperty(window, 'scheduler', { configurable: true, value: { yield: () => waiting } })
    return () => {
      Reflect.deleteProperty(window, 'scheduler')
      resume()
    }
  })
  await action('追加 16 张表').click()
  await action('取消更新').click()
  await release.evaluate(resume => resume())
  await expect(action('追加 16 张表')).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
  const state = () => page.evaluate(() => {
    const { strata } = window as unknown as { strata: Strata }
    return { size: strata.data!.nodes.length, label: strata.data!.nodes.find(n => n.id === 't0')!.label,
      error: strata.layoutInfo?.error ?? null, cooperative: strata.layoutInfo?.cooperative ?? false }
  })
  expect(await state()).toEqual({ size: 360, label: 'live_12', error: 'cancelled', cooperative: true })
  await panel.getByRole('checkbox', { name: /分阶段提交/ }).uncheck()
  await action('追加 16 张表').click()
  await expect(action('建索引并查询 100 次')).toBeEnabled()
  expect(await state()).toEqual({ size: 376, label: 'live_12', error: null, cooperative: false })
})

test('万级入口指向固定样本，布局实测逐次更新并能恢复原始数据', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/?lang=zh&data=dependency&theme=light')
  await expect(page.getByRole('link', { name: /10,000/ })).toHaveAttribute('href', /stress=8333&worker=1&layout=force&theme=light/)
  // Use a small sample for this UI test. The benchmark exercises the full sample.
  await page.goto('/?lang=zh&stress=300&worker=1&layout=force')
  const panel = page.getByRole('region', { name: '布局实测' })
  const action = (name: string) => panel.getByRole('button', { name, exact: true })
  const snapshot = () => page.evaluate(() => {
    const strata = (window as unknown as { strata: Strata }).strata
    return {
      size: strata.data?.nodes.length,
      label: strata.data?.nodes.find(n => n.id === 't0')?.label,
      extra: strata.data?.relations.filter(r => r.target === 'extra' || r.source === 'extra').length,
      strategy: strata.layoutInfo?.strategy,
    }
  })
  await expect(action('修改表名')).toBeEnabled()
  const old = await snapshot()
  expect(old).toEqual({ size: 360, label: 'tbl_0', extra: 0, strategy: 'full' })
  await action('修改表名').click()
  await expect(panel.getByRole('listitem').nth(1)).toContainText('复用')
  await expect.poll(snapshot).toEqual({ ...old, strategy: 'reuse', label: 'renamed' })
  await action('新增相邻表').click()
  await expect(panel.getByRole('listitem').nth(2)).toContainText('局部插入')
  await expect.poll(snapshot).toMatchObject({ size: 361, extra: 1, strategy: 'insert' })
  await page.getByRole('button', { name: '查找节点' }).click()
  await page.getByRole('combobox', { name: '查找节点' }).fill('extra')
  await expect(page.getByRole('option', { name: /New table/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await action('添加跨层映射').click()
  await expect(action('重新测试')).toBeEnabled()
  await expect.poll(snapshot).toMatchObject({ size: 361, extra: 2, strategy: 'full' })
  await action('重新测试').click()
  await expect(action('修改表名')).toBeEnabled()
  await expect.poll(snapshot).toEqual(old)
  await expect(action('重置数据')).toBeDisabled()
  await panel.getByRole('link', { name: '返回服务依赖图' }).click()
  await expect(page.getByRole('button', { name: '查看支付表影响' })).toBeEnabled()
  expect(errors).toEqual([])
})
