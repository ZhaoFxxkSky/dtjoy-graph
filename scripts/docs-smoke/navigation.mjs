import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

export async function directory(page) {
  const groups = page.locator('.dt-topic-list section')
  await expect(groups).toHaveCount(6)
  const entries = page.locator('.dt-topic-list a')
  const paths = await entries.evaluateAll(items => items.map(item => item.pathname))
  assert.equal(paths.length, new Set(paths).size)
  assert.ok(paths.every(path => path.endsWith('.html')))
  await expect(page.locator('.dt-start a').first()).toHaveAttribute('href', /\/guide\/quick-start\.html$/)
  const sidebar = page.locator('.VPSidebar')
  if (page.viewportSize().width < 960) await page.getByRole('button', { name: '文档目录' }).click()
  const history = sidebar.getByRole('link', { name: '历史版本与还原' })
  await expect(history).toBeHidden()
  await sidebar.getByText('保存与分享', { exact: true }).click()
  await expect(history).toBeVisible()
  await history.click()
  await expect(page.locator('.dt-trail')).toContainText('保存与分享')
  await page.locator('.dt-trail a').click()
  await expect(page.locator('.dt-start')).toBeVisible()
  await page.locator('.dt-topic-list').getByText('图数据格式', { exact: true }).click()
  await expect(page.locator('.vp-doc h1')).toHaveText(/图数据格式/)
}

export async function dataGuide(page) {
  const doc = page.locator('.vp-doc')
  await expect(doc.locator('pre').first()).toContainText('version: 2')
  const group = doc.locator('.vp-code-group').first()
  for (const framework of ['React', 'Vue']) {
    await group.getByText(framework, { exact: true }).click()
    await expect(group.locator('pre:visible')).toContainText('dtjoy-graph/' + framework.toLowerCase() + '/workspace')
  }
  await doc.getByRole('link', { name: 'NodeSpec', exact: true }).click()
  await expect(page.locator('h2#nodespec')).toBeVisible()
}

async function tableLayout(page) {
  const table = page.locator('table.dt-fields').first()
  await expect(table).toBeVisible()
  const stacked = page.viewportSize().width === 375
  const result = await table.evaluate(table => {
    const cells = [...table.tBodies[0].rows[0].cells]
    return {
      headers: [...table.tHead.rows[0].cells].map(th => th.textContent.trim()),
      labels: cells.map(td => td.dataset.label),
      vertical: cells[1].getBoundingClientRect().top >= cells[0].getBoundingClientRect().bottom,
      clipped: [...table.querySelectorAll('td')].some(cell => cell.scrollWidth > cell.clientWidth + 1),
    }
  })
  assert.deepEqual(result.labels, result.headers)
  assert.equal(result.vertical, stacked)
  assert.equal(result.clipped, false)
}

export async function fields(page) {
  await tableLayout(page)
  await expect(page.locator('#nodespec + table')).toContainText('ports?')
  await expect(page.locator('#relationspec + table')).toContainText('targetPort?')
}

export async function problems(page) {
  await tableLayout(page)
  for (const code of ['dangling-relation', 'bad-ports', 'bad-port-reference']) {
    await expect(page.locator('table.dt-fields')).toContainText(code)
  }
}

export async function importJson(page) {
  const article = page.locator('.vp-doc')
  await expect(article.locator('a[href*="data.zh-CN.html"]').first()).toHaveAttribute('href', /data.zh-CN\.html$/)
  await expect(article.locator('a[href*="import-graph.ts.txt"]')).toHaveCount(1)
  await expect(article.locator('pre').first()).toContainText('"edges"')
}
