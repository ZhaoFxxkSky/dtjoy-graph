import { expect } from '@playwright/test'

export async function home(page) {
  await expect(page.locator('.dt-hero h1')).toHaveText('多层关系图组件')
  await expect(page.locator('.dt-sample')).toHaveCount(3)
  await page.getByRole('button', { name: '搜索文档' }).click()
  const modal = page.locator('.VPLocalSearchBox')
  await modal.locator('input[type=search]').fill('吸附')
  await expect(modal.locator('a[href*="workspace-align.zh-CN"]').first()).toContainText('吸附', { timeout: 10_000 })
  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()
}

export async function choosing(page) {
  await expect(page.locator('.dt-choices a')).toHaveCount(3)
  await expect(page.locator('.VPSidebar')).toContainText('WorkspaceOverview')
  await expect(page.locator('.VPSidebar')).not.toContainText('分包安装与迁移')
  await page.locator('.dt-choices a').filter({ hasText:'WorkspaceCanvas' }).click()
  const code = page.locator('.vp-code-group').filter({ hasText:'dtjoy-graph/react/workspace' })
  await code.getByText('React', { exact:true }).click()
  await expect(code.locator('pre:visible')).toContainText('dtjoy-graph/react/workspace')
}

export async function exampleIndex(page) {
  const doc = page.locator('.vp-doc')
  for (const panel of ['lock','overlap','routing','diagnostics']) {
    await expect(doc.locator('a[href$="playground.html?panel='+panel+'"]')).toHaveCount(1)
  }
  await expect(page.locator('.VPSidebar')).not.toContainText('安装组件')
}

export async function reference(page) {
  await expect(page.locator('.VPSidebar')).toContainText('Strata 引擎')
  await expect(page.locator('.vp-doc')).toContainText('getRoutingReport()')
  await page.locator('.vp-doc').getByRole('link', {name:'智能避障', exact:true}).click()
  await expect(page.getByRole('heading', {name:'智能避障'})).toBeVisible()
}

export async function strata(page) {
  const demo = page.locator('.strata-demo')
  await expect(demo.locator('canvas, .fallback').first()).toBeVisible({ timeout: 10_000 })
  if (await demo.locator('.fallback').isVisible()) {
    await expect(demo.locator('.fallback')).toContainText('WebGL')
    return
  }
  await demo.getByRole('button', { name: '数据层' }).click()
  await demo.getByRole('button', { name: '重置视角' }).click()
  await demo.getByRole('button', { name: '重播入场' }).click()
}

export async function canvas(page) {
  const demo = page.locator('.canvas-demo')
  const link = demo.locator('.ec-link').first()
  const curve = await link.getAttribute('d')
  await demo.getByRole('button', { name: '正交' }).click()
  await expect(demo.locator('.ec-surface')).toHaveAttribute('data-routing', 'orthogonal')
  await expect(link).not.toHaveAttribute('d', curve)
  await demo.getByRole('button', { name:'智能', exact:true }).click()
  await expect(demo.locator('.ec-surface')).toHaveAttribute('data-routing','smart')
  const stock = demo.locator('[data-node-id="stock"]')
  await stock.click()
  await expect(demo.locator('[role="status"]')).toContainText('库存服务 · stock')
  await demo.locator('[data-node-id="pay"]').click({ modifiers: ['Shift'] })
  await expect(demo.locator('.ec-node[aria-pressed="true"]')).toHaveCount(2)
  const start = await stock.getAttribute('transform')
  await stock.press('ArrowDown')
  await expect(stock).not.toHaveAttribute('transform', start)
  await demo.getByRole('button', { name: '自动布局' }).click()
  await expect(stock).toHaveAttribute('transform', start)
  await page.getByRole('link', { name: /打开节点设计面板/ }).click()
  await expect(page.locator('.pg-inspector').getByLabel('节点名称')).toHaveValue('支付服务')
}

export async function overview(page) {
  const demo = page.locator('.overview-demo')
  const visible = demo.locator('.stats b').nth(0)
  const edges = demo.locator('.stats b').nth(1)
  await expect(demo.locator('canvas')).toBeVisible()
  await expect(visible).toHaveText('426')
  await expect(edges).toHaveText('847')
  await demo.getByRole('searchbox').fill('库存服务 12')
  await demo.getByRole('button', { name: '定位' }).click()
  await expect(demo.locator('[role="status"]')).toContainText('库存服务 12')
  await expect.poll(async () => Number(await visible.textContent())).toBeLessThan(426)
  await demo.getByRole('button', { name: '连线' }).click()
  await expect(edges).toHaveText('0')
  await demo.getByRole('button', { name: '适应画布' }).click()
  await expect(visible).toHaveText('426')
  await demo.getByRole('button', { name: '连线' }).click()
  await expect(edges).toHaveText('847')
}

export async function analysis(page) {
  const demo = page.locator('.analysis-demo')
  const result = demo.getByRole('status')
  await demo.getByRole('button', { name: /商家后台/ }).click()
  await expect(result).toContainText('商家后台 → 订单服务 → 库存服务 → 库存表')
  await demo.getByLabel('影响分析的最大跳数').selectOption('1')
  await expect(demo.locator('.hits button')).toHaveCount(1)
  await expect(demo.locator('.hits')).toContainText('库存服务')
  await demo.getByRole('checkbox').check()
  await expect(result).toContainText('没有可达路径')
  await demo.getByRole('combobox', { name: '终点', exact: true }).selectOption('stock')
  await expect(result).toContainText('最短路径 · 2 跳')
}

export async function sync(page) {
  const demo = page.locator('.sync-demo')
  const save = demo.getByRole('button', { name: '确认合并并保存' })
  await demo.getByRole('button', { name: /订单中心/ }).click()
  await expect(save).toBeDisabled()
  await demo.getByRole('button', { name: /平台组/ }).click()
  const summary = demo.locator('.summary')
  await expect(summary).toContainText('合并预览 · 订单中心 · 平台组')
  await save.click()
  await expect(summary).toContainText('v3 已保存 · 订单中心 · 平台组')
  await expect(summary).toContainText('超时设置 3 秒 · B 的重试设置 2 次')
  await demo.getByRole('button', { name: '重新演示' }).click()
  await expect(demo.getByRole('status')).toContainText('还需选择 2 项')
}
