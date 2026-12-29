import { expect } from '@playwright/test'

export async function home(page) {
  await expect(page.locator('.dt-hero h1')).toHaveText('多层关系图组件')
  await expect(page.locator('.dt-sample')).toHaveCount(4)
  await page.getByRole('button', { name: '搜索文档' }).click()
  const modal = page.locator('.VPLocalSearchBox')
  await modal.locator('input[type=search]').fill('吸附')
  await expect(modal.locator('a[href*="workspace-align.zh-CN"]').first()).toContainText('吸附', { timeout: 10_000 })
  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()
}

export async function choosing(page) {
  await expect(page.locator('.dt-choices a')).toHaveCount(4)
  await expect(page.locator('.VPSidebar')).toContainText('WorkspaceOverview')
  await expect(page.locator('.VPSidebar')).not.toContainText('分包安装与迁移')
  await page.locator('.dt-choices a').filter({ hasText:'WorkspaceCanvas' }).click()
  const code = page.locator('.vp-code-group').filter({ hasText:'dtjoy-graph/react/workspace' })
  await code.getByText('React', { exact:true }).click()
  await expect(code.locator('pre:visible')).toContainText('dtjoy-graph/react/workspace')
}

export async function layout(page) {
  const demo = page.locator('.layout-demo')
  const button = name => demo.getByRole('button', { name, exact:true })
  const nodes = demo.locator('.ec-node')
  const transforms = () => nodes.evaluateAll(items => Object.fromEntries(items.map(node =>
    [node.getAttribute('data-node-id'),node.getAttribute('transform')])))
  await expect(nodes).toHaveCount(5)
  const pay = demo.locator('[data-node-id="pay"]')
  await pay.scrollIntoViewIfNeeded()
  const initial = await pay.getAttribute('transform')
  const box = await pay.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 22, box.y + box.height / 2 + 10, {steps:5})
  await page.mouse.up()
  await expect(pay).not.toHaveAttribute('transform',initial)
  const edited = await transforms()
  await button('接入退款服务').click()
  await expect(nodes).toHaveCount(6)
  await expect(demo.getByRole('status')).toContainText('已保留 5 个节点位置')
  const next = await transforms()
  expect(next).toMatchObject(edited)
  expect(new Set(Object.values(next)).size).toBe(6)
  await button('重新排布').click()
  await expect(pay).not.toHaveAttribute('transform',edited.pay)
  await demo.getByLabel('根节点').selectOption('stock')
  await demo.getByLabel('方向').selectOption('BT')
  await button('力导向').click()
  await expect(button('力导向')).toHaveAttribute('aria-pressed','true')
  await button('移除退款服务').click()
  await expect(nodes).toHaveCount(5)
  const code = page.locator('.vp-code-group').filter({hasText:'dtjoy-graph/react/workspace'})
  await code.getByText('React', {exact:true}).click()
  await expect(code.locator('pre:visible')).toContainText('previous')
}

export async function graph(page) {
  const demo = page.locator('.graph-demo')
  await demo.getByRole('combobox').selectOption('1800')
  await demo.locator('[data-node-id="stock"]').click()
  await expect(demo.locator('.settings b')).toHaveText('库存服务')
  await switchScene(demo)
  await expect(demo.locator('.ec-node[data-path]')).toHaveCount(4)
  await expect(demo.locator('.settings b')).toHaveText('库存服务')
  const code = page.locator('.vp-code-group').filter({hasText:'dtjoy-graph/react/graph'})
  await code.getByText('React', {exact:true}).click()
  await expect(code.locator('pre:visible')).toContainText('onModeChange')
}

export async function switchScene(demo, in3D) {
  const stage = demo.locator('.dg-graph')
  const flat = demo.locator('.ec-surface')
  await expect(stage.locator('canvas')).toHaveCount(0)
  await stage.getByRole('button', {name:'3D 分层'}).click()
  await expect(stage.locator('.dg-reset, .dg-note[role="alert"]')).toBeVisible({timeout:12000})
  if (await stage.locator('.dg-reset').isVisible()) {
    await expect(stage.locator('canvas').first()).toBeVisible()
    await expect(flat).toHaveAttribute('inert','')
    await in3D?.()
    await stage.getByRole('button', {name:'2D 拓扑'}).click()
    await expect(stage.locator('canvas')).toHaveCount(0)
  } else {
    await expect(stage.getByRole('alert')).toContainText('WebGL')
  }
  await expect(stage.getByRole('button', {name:'2D 拓扑'})).toHaveAttribute('aria-pressed','true')
  await expect(flat).not.toHaveAttribute('inert','')
}

export async function exampleIndex(page) {
  const doc = page.locator('.vp-doc')
  await expect(doc.locator('.analysis-demo .ec-node')).toHaveCount(7)
  await doc.getByRole('button',{name:'多人冲突合并'}).click()
  await expect(doc.locator('.sync-demo .ec-node')).toHaveCount(7)
  await doc.getByRole('button',{name:'排列与布局'}).click()
  await expect(doc.locator('.example-tasks article:visible')).toHaveCount(4)
  await doc.getByRole('button',{name:'全部',exact:true}).click()
  await expect(doc.locator('.example-tasks article:visible')).toHaveCount(17)
  await expect(doc.locator('.example-tasks a[href$="guide/search.html"]')).toHaveCount(1)
  await expect(doc.locator('.example-tasks a[href$="guide/folding.html"]')).toHaveCount(1)
  for (const panel of ['layout','lock','overlap','routing','diagnostics']) {
    await expect(doc.locator('a[href$="playground.html?panel='+panel+'"]')).toHaveCount(1)
  }
  await expect(page.locator('.VPSidebar')).not.toContainText('安装组件')
}

export async function searchGuide(page) {
  const demo = page.locator('.search-demo')
  const input = demo.getByRole('combobox')
  const leaf = demo.locator('.ec-node[data-node-id="refund"]')
  await expect(demo.locator('.ec-node')).toHaveCount(6)
  await input.fill('退处')
  await expect(demo.getByRole('option')).toContainText('已折叠')
  await input.press('Enter')
  await expect(leaf).toHaveAttribute('aria-pressed','true')
  await expect(demo.locator('.ec-node[data-path]')).toHaveCount(4)
  await expect(demo.locator('.summary')).toContainText('收银台 → 支付服务 → 清结算 → 退款处理')
  await expect(demo.locator('[data-fold-id="notify"]')).toHaveAttribute('aria-expanded','false')
  await demo.getByRole('button',{name:'查看全图'}).click()
  await demo.getByRole('button',{name:'清除搜索'}).click()
  await expect(demo.locator('.ec-node[data-path]')).toHaveCount(0)
  await expect(leaf).toHaveCount(1)
  await expect(demo.locator('.summary')).toContainText('试搜')
  await demo.getByRole('button',{name:'3D 分层'}).click()
  await expect(demo.locator('[data-phase="3d"],[role="alert"]').first()).toBeVisible({timeout:10000})
  if (!await demo.getByRole('alert').count()) {
    await input.fill('短信')
    await expect(demo.getByRole('option')).toContainText('已折叠')
    await input.press('Enter')
    await expect(demo.locator('.summary')).toContainText('支付服务 → 消息中心 → 短信通知')
    await demo.getByRole('button',{name:'2D 拓扑'}).click()
    await expect(demo.locator('.dg-graph')).toHaveAttribute('data-phase','2d')
    const card = demo.locator('.ec-node[data-node-id="sms"] .ec-card')
    await expect.poll(() => card.evaluate(el => {
      const rect = el.getBoundingClientRect(), box = el.closest('svg').getBoundingClientRect()
      return Math.hypot(rect.x+rect.width/2-box.x-box.width/2,rect.y+rect.height/2-box.y-box.height/2)
    })).toBeLessThan(1)
  }
  await demo.getByRole('button',{name:'重置',exact:true}).click()
  await expect(leaf).toHaveCount(0)
  const code = page.locator('.vp-code-group').filter({hasText:'onLocate'})
  await expect(code.locator('pre:visible')).toContainText('@locate')
  await code.getByText('React',{exact:true}).click()
  await expect(code.locator('pre:visible')).toContainText('onLocate')
}

export async function folding(page) {
  const demo = page.locator('.fold-demo')
  const nodes = demo.locator('.ec-node')
  const parent = demo.locator('[data-fold-id="pay"]')
  const child = demo.locator('[data-fold-id="settle"]')
  const status = demo.getByRole('status')
  await expect(nodes).toHaveCount(6)
  await child.click()
  await expect(status).toContainText('清结算 → 交易流水')
  await parent.click()
  await expect(nodes).toHaveCount(3)
  await expect(status).toContainText('支付服务 → 交易流水')
  await parent.press('Enter')
  await expect(nodes).toHaveCount(5)
  await expect(child).toHaveAttribute('aria-expanded','false')
  await demo.getByRole('button',{name:'全部展开'}).click()
  await expect(nodes).toHaveCount(6)
  await expect(status).toContainText('退款处理 → 交易流水')
  await demo.getByRole('button',{name:'全部收起'}).click()
  await expect(nodes).toHaveCount(3)
  await demo.getByRole('button',{name:'重置',exact:true}).click()
  await expect(nodes).toHaveCount(6)
  const code = page.locator('.vp-code-group').filter({hasText:'onCollapsedChange'})
  await code.getByText('React', {exact:true}).click()
  await expect(code.locator('pre:visible')).toContainText('onCollapsedChange')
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
  const result = demo.locator('.path-result')
  await demo.locator('.hits').getByRole('button', { name: /商家后台/ }).click()
  await switchScene(demo, async () => {
    await expect(result).toContainText('商家后台 → 订单服务 → 库存服务 → 库存表')
    await expect(demo.locator('.case-focus')).toContainText('商家后台')
  })
  await expect(demo.locator('[data-node-id="admin"]')).toHaveAttribute('aria-pressed','true')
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
  await demo.getByRole('button',{name:'原始 v1'}).click()
  await expect(demo.locator('.case-stats')).toContainText('累计超时上限1 秒')
  await demo.getByRole('button',{name:'共享 v2'}).click()
  await expect(demo.locator('.case-focus')).toContainText('订单管理')
  await demo.getByRole('button', { name: /订单中心/ }).click()
  await expect(demo.locator('.case-stats')).toContainText('累计超时上限9 秒')
  await switchScene(demo)
  await expect(demo.locator('.case-focus')).toContainText('订单中心')
  await expect(save).toBeDisabled()
  await demo.getByRole('button', { name: /平台组/ }).click()
  const summary = demo.locator('.summary')
  await expect(summary).toContainText('合并预览 · 订单中心 · 平台组')
  await save.click()
  await expect(summary).toContainText('v3 已保存 · 订单中心 · 平台组')
  await expect(summary).toContainText('超时设置 3 秒 · B 的重试设置 2 次')
  await demo.getByRole('button', { name: '重新演示' }).click()
  await expect(demo.locator('.case-panel').getByRole('status')).toContainText('还需选择 2 项')
}
