import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import type { Strata } from 'dtjoy-graph'
import type { PathApi } from 'dtjoy-graph/path'

test.use({ reducedMotion: 'reduce' })

const state = (page: Page) => page.evaluate(() => {
  const { strata, strataPath } = window as unknown as { strata: Strata; strataPath: PathApi }
  const { core } = strata as unknown as { core: { looks?: { nodes: { badge: string | null }[] } } }
  return {
    groups: strata.collapsedGroups, hidden: strata.view.hidden, selected: strata.selected,
    path: strataPath.ids, drawn: strataPath.progress.ids,
    badges: core.looks?.nodes.map(n => n.badge).filter(Boolean),
  }
})

test('保留嵌套折叠和隐藏层，逐个定位路径后关闭恢复原图', async ({ page }) => {
  await page.goto('/?lang=zh&data=dependency&worker=1&hidden=dashboard')
  await page.getByRole('button', { name: '核心服务', exact: true }).click()
  await page.getByRole('button', { name: '交易链路', exact: true }).click()
  await page.getByRole('button', { name: '业务链路', exact: true }).click()
  await expect.poll(() => state(page)).toMatchObject({ badges: [] })
  const snapshot = await state(page)
  await page.getByRole('button', { name: '查看支付表影响' }).click()
  const panel = page.getByRole('region', { name: '支付表影响' })
  await expect(panel.getByRole('button', { name: '展开业务链路，命中 5 项' })).toBeVisible()
  await expect.poll(() => state(page)).toMatchObject({
    groups: snapshot.groups, hidden: ['dashboard'], badges: ['命中 5'], path: ['invoice', 'payments'],
  })
  await panel.getByRole('button', { name: '展开业务链路，命中 5 项' }).click()
  await expect(panel.getByRole('button', { name: '展开交易链路，命中 4 项' })).toBeVisible()
  await panel.getByRole('button', { name: /发票/ }).click()
  await expect.poll(() => state(page)).toMatchObject({
    groups: ['domain/core'], hidden: ['dashboard'], badges: ['命中 1'], drawn: ['invoice', 'payments'],
  })
  await panel.getByRole('button', { name: /销售看板.*层已隐藏/ }).click()
  await expect.poll(() => state(page)).toMatchObject({
    groups: ['domain/core'], hidden: [], drawn: ['sales_dashboard', 'billing', 'payments'],
  })
  await panel.getByRole('button', { name: '关闭' }).click()
  await expect.poll(() => state(page)).toEqual(snapshot)
})

test('版本切换更新命中徽标，只看变化时保留完整报告证据', async ({ page }) => {
  await page.goto('/?lang=zh&data=dependency&layers=3&worker=1')
  await page.getByRole('button', { name: '查看支付表影响' }).click()
  const panel = page.getByRole('region', { name: '支付表影响' })
  await panel.getByRole('button', { name: '收起交易链路，命中 4 项' }).click()
  await expect.poll(() => state(page)).toMatchObject({ badges: ['命中 4'] })
  await panel.getByRole('button', { name: /变更前/ }).click()
  await expect.poll(() => state(page)).toMatchObject({ badges: ['命中 3'] })
  const filter = panel.getByRole('button', { name: /只看变化/ })
  await filter.click()
  await expect(filter).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.getByRole('button', { name: /变更前/ })).toBeDisabled()
  await expect(panel.locator('.impact-hits button')).toHaveCount(1)
  await expect(panel).toContainText('变更后 · 发票 → payments')
  await expect.poll(() => state(page)).toMatchObject({ groups: ['domain/commerce'], badges: ['命中 1'] })
  const download = page.waitForEvent('download')
  await panel.getByRole('button', { name: '导出报告' }).click()
  const file = await download
  const report = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(report.selected).toBe('invoice')
  expect(report.result.hits).toHaveLength(6)
  await filter.click()
  await expect(panel.locator('.impact-hits button')).toHaveCount(6)
  await expect.poll(() => state(page)).toMatchObject({ badges: ['命中 4'] })
})

test('手机上折叠路径两端均位于工具栏与结果面板之间', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?lang=zh&data=dependency&worker=1')
  await page.getByRole('button', { name: '交易链路', exact: true }).click()
  await page.getByRole('button', { name: '查看支付表影响' }).click()
  await expect.poll(() => state(page)).toMatchObject({ badges: ['命中 4'] })
  await expect.poll(() => page.evaluate(() => {
    const { strata, strataPath } = window as any
    const { renderer: r, model } = strata.core
    const top = document.querySelector('.cams')!.getBoundingClientRect().bottom
    const bottom = document.querySelector('.chapter[data-active=true] .chapter-card')!.getBoundingClientRect().top
    const ids: string[] = strataPath.progress.ids
    return ids.length === 2 && ids.every(id => {
      const i = model.index.get(id) * 3
      const point = r.rig.camera.position.clone().set(r.world[i], r.world[i + 1], r.world[i + 2]).project(r.rig.camera)
      const y = (1 - point.y) * r.height / 2
      return Math.abs(point.x) < 1 && y > top + 16 && y < bottom - 16
    })
  })).toBe(true)
})
