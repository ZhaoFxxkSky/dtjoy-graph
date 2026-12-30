import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { base } from './paths.mjs'

export async function sessionGuide(page) {
  const demo = page.locator('.session-demo')
  const status = demo.getByRole('status').first()
  const button = name => demo.getByRole('button', { name, exact: true })
  const payment = demo.locator('.ec-node[data-node-id="pay"]')
  const version = demo.locator('header code')
  const settle = () => expect(demo.locator('.ec-canvas[data-moving]')).toHaveCount(0)
  await expect(payment).toContainText('支付服务')
  await expect(status).toHaveText('已保存')
  await expect(button('保存')).toBeDisabled()
  await settle()
  const size = await payment.boundingBox()
  assert.ok(size && size.width >= 90, 'The mobile payment card must remain readable')
  const before = await payment.getAttribute('transform')
  await button('调整位置').click()
  await expect(status).toHaveText('有未保存的修改')
  await settle()
  const moved = await payment.getAttribute('transform')
  assert.notEqual(before, moved)
  await button('同事改名').click()
  await expect(demo.getByRole('alert')).toContainText('v2')
  await expect(payment).toContainText('支付服务')
  await expect(button('保存')).toBeDisabled()
  await button('合并修改').click()
  await expect(payment).toContainText('支付中心')
  await expect(version).toHaveText('v2')
  await expect(status).toHaveText('有未保存的修改')
  await settle()
  await expect(payment).toHaveAttribute('transform', moved)
  await button('保存').click()
  await expect(version).toHaveText('v3')
  await expect(status).toHaveText('已保存')
  await button('调整位置').click()
  await button('同事改名').click()
  await button('使用远端').click()
  await expect(payment).toContainText('支付服务')
  await expect(version).toHaveText('v4')
  await expect(status).toHaveText('已保存')
  await expect(button('撤销')).toBeDisabled()
  const code = page.locator('.vp-code-group').first()
  for (const name of ['React', 'Vue']) {
    await code.locator('label').filter({ hasText: name }).click()
    await expect(code.locator('pre:visible')).toContainText('dtjoy-graph/' + name.toLowerCase() + '/graph')
  }
}

export async function containerGuide(page) {
  const demo = page.locator('.container-demo')
  const status = demo.getByRole('status').first()
  const button = name => demo.getByRole('button', { name, exact: true })
  const toggle = demo.locator('[data-fold-id="container-1"]')
  const settle = () => expect(demo.locator('.ec-canvas[data-moving]')).toHaveCount(0)
  await expect(status).toContainText('1 个容器 · 已选 2 项')
  await expect(button('撤销')).toBeDisabled()
  await expect(status).not.toContainText('已修改')
  await button('创建容器').click()
  await expect(status).toContainText('已修改')
  await expect(demo.locator('.ec-container')).toHaveCount(2)
  await settle()
  const outer = await demo.locator('[data-container-id="flow"]').boundingBox()
  const inner = await demo.locator('[data-container-id="container-1"]').boundingBox()
  assert.ok(outer && inner && inner.y > outer.y && inner.y + inner.height < outer.y + outer.height)
  const card = await demo.locator('[data-node-id="container-1"]').boundingBox()
  assert.ok(card && card.width >= 90, 'container should remain readable')
  expect(await demo.locator('.dg-commands').evaluate(bar => bar.scrollWidth <= bar.clientWidth)).toBe(true)
  await toggle.click()
  await expect(demo.locator('.ec-node')).toHaveCount(4)
  await expect(demo.locator('.ec-edge')).toHaveCount(4)
  await button('解散容器').click()
  await expect(status).toContainText('1 个容器 · 已选 2 项')
  await button('撤销').click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(demo.locator('.ec-container')).toHaveCount(2)
  await button('重做').click()
  await expect(status).toContainText('1 个容器 · 已选 2 项')
  await settle()
  const start = await demo.locator('.ec-node[data-node-id="pay"]').boundingBox()
  await button('排列成员').click()
  await settle()
  const pay = await demo.locator('.ec-node[data-node-id="pay"]').boundingBox()
  const stock = await demo.locator('.ec-node[data-node-id="stock"]').boundingBox()
  assert.ok(pay && stock)
  if (await demo.evaluate(el => el.clientWidth < 510)) {
    assert.ok(Math.abs(pay.x - stock.x) < 1 && pay.y + pay.height < stock.y)
  } else {
    assert.ok(Math.abs(pay.y - stock.y) < 1 && pay.x + pay.width < stock.x)
  }
  await button('撤销').click()
  await settle()
  const restored = await demo.locator('.ec-node[data-node-id="pay"]').boundingBox()
  assert.ok(start && restored && Math.abs(start.x - restored.x) < 1 && Math.abs(start.y - restored.y) < 1)
  await button('重做').click()
  await settle()
}

export async function expansionGuide(page) {
  const demo = page.locator('.expansion-demo')
  const nodes = demo.locator('.ec-node')
  const button = name => demo.getByRole('button', { name, exact: true })
  const node = id => demo.locator('.ec-node[data-node-id="' + id + '"]')
  async function expand(id) {
    await node(id).press('Shift+F10')
    await demo.getByRole('menuitem', { name: '展开邻居' }).click()
  }
  await expect(nodes).toHaveCount(3)
  await button('展开邻居').click()
  await expect(nodes).toHaveCount(5)
  await expand('stock')
  await expect(nodes).toHaveCount(6)
  await expand('risk')
  await expect(nodes).toHaveCount(7)
  await expect(demo.locator('.ec-canvas[data-moving]')).toHaveCount(0)
  const card = await node('risk').boundingBox()
  assert.ok(card && card.width >= 90, 'expanded cards should remain readable')
  const last = await node('rules').boundingBox()
  const controls = await demo.locator('.ec-controls').boundingBox()
  assert.ok(last && controls && last.y + last.height <= controls.y, 'zoom controls should not cover the last card')
  expect(await demo.locator('.dg-commands').evaluate(bar => bar.scrollWidth <= bar.clientWidth)).toBe(true)
  await expect(node('pay')).toHaveAttribute('aria-pressed', 'true')
  await button('收起邻居').click()
  await expect(nodes).toHaveCount(6)
  await expect(node('rules')).toHaveCount(1)
  await button('命令').click()
  await demo.getByRole('option', { name: '收起全部邻居' }).click()
  await expect(nodes).toHaveCount(3)
  await expect(demo.locator('.ec-canvas[data-moving]')).toHaveCount(0)
  await expect(demo.locator('header [role=status]')).toHaveText('3 个节点 · 2 条连线')
}

export async function pluginGuide(page) {
  const demo = page.locator('.plugin-demo')
  const nodes = demo.locator('.ec-node')
  const button = name => demo.getByRole('button', { name, exact: true })
  await expect(nodes).toHaveCount(5)
  await expect(button('后退')).toBeDisabled()
  await button('只看下游').click()
  await expect(nodes).toHaveCount(3)
  await button('后退').click()
  await expect(nodes).toHaveCount(5)
  await button('前进').click()
  await expect(nodes).toHaveCount(3)
  const toggle = demo.getByRole('checkbox', { name: '下游筛选插件' })
  await toggle.uncheck()
  await expect(button('只看下游')).toHaveCount(0)
  await expect(button('后退')).toBeEnabled()
  await toggle.check()
  await button('清除筛选').click()
  await expect(nodes).toHaveCount(5)
  await expect(demo.locator('.dg-commands button')).toHaveCount(5)
  expect(await demo.locator('.dg-commands').evaluate(bar => bar.scrollWidth <= bar.clientWidth)).toBe(true)
  await button('命令').click()
  const input = demo.getByRole('combobox')
  await input.fill('下游')
  await input.press('Enter')
  await expect(nodes).toHaveCount(3)
  await button('后退').click()
  const stock = demo.locator('.ec-node[data-node-id="stock"]')
  await stock.press('Shift+F10')
  await demo.getByRole('menuitem', { name: '只看下游' }).click()
  await expect(nodes).toHaveCount(2)
  await button('清除筛选').click()
  await expect(nodes).toHaveCount(5)
  await demo.locator('.ec-edge').first().press('Shift+F10')
  await demo.getByRole('menuitem', { name: '选中连线两端' }).click()
  await expect(demo.locator('.ec-node[aria-pressed=true]')).toHaveCount(2)
}

export async function businessGuide(page) {
  const doc = page.locator('.vp-doc')
  await expect(doc.locator('a[href*="panel=business"]').first()).toHaveAttribute('href',base+'playground.html?panel=business')
  await expect(doc).toContainText('workspaceBusinessCard')
}

export async function portsGuide(page) {
  const doc = page.locator('.vp-doc')
  await expect(doc.locator('a[href*="panel=ports"]').first()).toHaveAttribute('href', base+'playground.html?panel=ports')
  await expect(doc).toContainText('reconnectWorkspaceRelation')
  await expect(doc).toContainText('nodeRenderers')
}

async function verifyInstallPage(page) {
  const doc = page.locator('.vp-doc')
  await expect(doc.locator('a[download]')).toHaveCount(0)
  await expect(doc).not.toContainText('.tgz')
  return doc.locator('.vp-code-group').first()
}

export async function packageGuide(page) {
  const group = await verifyInstallPage(page)
  const doc = page.locator('.vp-doc')
  for (const name of ['model', 'algorithm', 'layout', 'layout/workspace', 'interaction', 'interaction/gestures', 'editor',
    'vue/overview', 'react/overview']) {
    await expect(doc).toContainText("from '@dtjoy-graph/" + name + "'")
  }
  const compute = doc.locator('.vp-code-group').nth(2)
  for (const manager of ['pnpm', 'npm']) {
    await compute.locator('label[data-title="' + manager + '"]').click()
    const command = manager === 'pnpm' ? 'pnpm add' : 'npm install'
    const lines = ['model', 'algorithm', 'layout'].map(name => command + ' @dtjoy-graph/' + name)
    await expect(compute.locator('pre:visible')).toHaveText(lines.join('\n'))
  }
  for (const manager of ['pnpm', 'npm']) {
    for (const framework of ['Vue','React']) {
      await group.getByText(manager+' · '+framework, { exact:true }).click()
      const command = manager === 'pnpm' ? 'pnpm add' : 'npm install'
      await expect(group.locator('pre:visible')).toHaveText(
        command+' @dtjoy-graph/core @dtjoy-graph/'+framework.toLowerCase())
    }
  }
}

export async function installation(page) {
  const group = await verifyInstallPage(page)
  const active = group.locator('pre:visible')
  await expect(active).toContainText('pnpm add dtjoy-graph three@')
  await group.locator('label[data-title="npm"]').click()
  await expect(active).toContainText('npm install dtjoy-graph three@')
  await expect(page.locator('.VPSidebar')).not.toContainText('Strata 引擎')
  await page.locator('.vp-doc').getByRole('link', {name:'试用第一张图'}).click()
  await expect(page).toHaveURL(new URL(base+'guide/quick-start.html',page.url()).href)
}

export async function quickStart(page) {
  const demo = page.locator('.dt-first-graph')
  await expect(demo.locator('p[role="status"]')).toHaveText('已选节点 pay')
  await demo.locator('[data-node-id="order"]').click()
  await expect(demo.locator('p[role="status"]')).toHaveText('已选节点 order')
  await demo.locator('[data-node-id="pay"]').click({ modifiers:['Shift'] })
  await expect(demo.locator('p[role="status"]')).toHaveText('已选节点 order、pay')
  const group = page.locator('.vp-code-group').first()
  const active = group.locator('pre:visible')
  await expect(active).toContainText('dtjoy-graph/vue/workspace')
  await group.locator('label').filter({ hasText: 'React' }).click()
  await expect(active).toContainText('dtjoy-graph/react/workspace')
  await group.locator('label').filter({ hasText: 'Vue' }).click()
  await expect(active).toContainText('dtjoy-graph/vue/workspace')
}

export async function workspaceGuide(page) {
  const link = page.locator('.vp-doc a[download="支付链路.dtjoy.json"]')
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  assert.equal(download.suggestedFilename(), '支付链路.dtjoy.json')
  const sample = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(sample.schema, 'dtjoy-graph/workspace-v1')
  assert.equal(sample.data.nodes.length, 2)
  const listing = page.locator('.vp-doc .language-json pre')
  assert.deepEqual(JSON.parse(await listing.textContent()), sample)
}

export async function sharingGuide(page) {
  const doc = page.locator('.vp-doc')
  await expect(doc.locator('.warning')).toContainText('视窗外')
  await expect(doc.locator('pre').first()).toContainText('dtjoy-graph/workspace-image')
  const example = doc.locator('.share-demo')
  const canvas = example.locator('svg.ec-canvas')
  await expect(example.locator('.ec-map-node')).toHaveCount(6)
  const initial = await canvas.getAttribute('viewBox')
  await example.getByRole('button', { name:'定位支付服务' }).click()
  await expect(canvas).not.toHaveAttribute('viewBox',initial)
  await example.getByRole('button', { name:'导出图片' }).click()
  const dialog = example.getByRole('dialog')
  await dialog.getByRole('button', { name:'当前视窗' }).click()
  await expect(dialog.locator('img')).toBeVisible()
  const { width, height } = await canvas.boundingBox()
  await expect(dialog.getByRole('status')).toContainText(Math.round(2*width)+' × '+Math.round(2*height)+' px')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await example.getByRole('button', { name:'返回全图' }).click()
  await expect(canvas).toHaveAttribute('viewBox', initial)
  const map = doc.getByRole('link', { name:'打开交易流向和小地图' })
  const demo = doc.getByRole('link', { name:'直接进入演示' })
  await expect(map).toHaveAttribute('href', base+'playground.html?panel=edge&map=1')
  await expect(demo).toHaveAttribute('href', base+'playground.html?panel=edge&mode=present')
  await demo.click()
  const show = page.locator('.pg-show')
  await expect(show).toBeVisible()
  await expect(show.locator('header')).toContainText('交易流向')
  await page.keyboard.press('Escape')
  await expect(show).toBeHidden()
  await page.goBack()
  await expect(map).toBeVisible()
  await map.click()
  await expect(page.locator('.pg-stage .ec-map-node')).toHaveCount(6)
}

export async function designGuide(page) {
  const demo = page.locator('.flow-demo')
  const link = demo.locator('.ec-edge[data-edge-id="charge"]')
  await expect(demo.locator('.ec-frame')).toHaveCount(2)
  await demo.getByRole('button', {name:'快速'}).click()
  await expect(link).toHaveAttribute('data-flow','fast')
  await expect(demo.locator('.ec-edge[data-edge-id="deduct"]')).toHaveAttribute('data-flow','slow')
  await demo.getByRole('switch',{name:'分组框'}).click()
  await expect(demo.locator('.ec-frame')).toHaveCount(0)
  const [file] = await Promise.all([page.waitForEvent('download'),demo.getByRole('button',{name:'下载当前工作区'}).click()])
  const saved = JSON.parse(await readFile(await file.path(),'utf8'))
  assert.equal(saved.edgeStyles.find(s => s.id==='charge').flow,'fast')
  assert.equal(saved.frames?.length ?? 0,0)
  assert.equal(saved.canvas.direction, page.viewportSize().width === 375 ? 'TB' : 'LR')
}
