import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import { base, dist } from './paths.mjs'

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

export async function packageGuide(page) {
  const cards = page.locator('.dt-packages')
  await expect(cards.locator('a[download]')).toHaveCount(4)
  const snippets = await page.locator('.vp-doc pre').allTextContents()
  assert.ok(snippets.every(s => !s.includes('{{')))
  for (const name of ['core','vue','react','workspace-image']) {
    const link = cards.locator('a[download^="dtjoy-graph-'+name+'-"]')
    const filename = await link.getAttribute('download')
    assert.equal(await link.getAttribute('href'),base+'downloads/'+filename)
    assert.ok(snippets.some(s => s.includes(filename)), filename+' missing from install guide')
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
    assert.equal(download.suggestedFilename(), filename)
    assert.deepEqual(await readFile(await download.path()),await readFile(join(dist,'downloads',filename)))
  }
}

export async function installation(page) {
  const link = page.locator('a[download$=".tgz"]')
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()])
  assert.equal(download.suggestedFilename(), await link.getAttribute('download'))
  assert.ok((await stat(await download.path())).size > 0, 'Empty package download')
}

export async function quickStart(page) {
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
