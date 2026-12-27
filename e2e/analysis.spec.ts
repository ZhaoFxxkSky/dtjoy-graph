import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ reducedMotion: 'reduce' })
const url = '/?view=explore&lang=zh'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function select(page: Page, field: string, id: string) {
  await button(page, field).click()
  const input = page.getByRole('dialog').getByRole('combobox', { name: '查找节点' })
  await input.fill(id)
  await input.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
async function save(page: Page, label: string) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: label }).click()
  const file = await download
  expect(await file.failure()).toBeNull()
  return readFile(await file.path())
}

test('最短路径跨出邻域、切换方向与同节点路径，PNG 有图像内容', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url + '&analysis=path')
  const evidence = page.locator('.an-proof')
  await expect(evidence.getByRole('listitem')).toHaveCount(5)
  await expect(evidence).toContainText('events|writes|archive')
  await button(page, '重播路径').click()
  const png = await save(page, '下载图片')
  expect(png.subarray(0, 8)).toEqual(Buffer.from([137,80,78,71,13,10,26,10]))
  expect(png.readUInt32BE(16)).toBeGreaterThan(256)
  expect(png.length).toBeGreaterThan(10000)
  await button(page, '交换起点和终点').click()
  await expect(page.locator('.an-outcome')).toContainText('不可达')
  await button(page, '入向').click()
  await expect(evidence.locator('[data-reverse="true"]')).toHaveCount(4)
  await button(page, '上一步').click()
  await expect(button(page, '选择终点')).toContainText('归档表')
  await button(page, '出向').click()
  await select(page, '选择终点', 'payment')
  await expect(page.locator('.an-outcome')).toContainText('0 跳')
  await select(page, '选择起点', 'mobile')
  await expect(evidence).toContainText('2 跳')
  expect(errors).toEqual([])
})

test('导入后的关系证据可回查，分析 HTML 和 JSON 及证据子图下载后可以核对', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(url)
  await button(page, '导入 JSON').click()
  const original = {
    nodes: [{ id: 'a', name: '业务入口', private: true }, { id: 'b', name: '支付' }, { id: 'c', name: '库存 <b>测试</b>' }, { id: 'd' }],
    edges: [{ id: 'ab', from: 'a', to: 'b', type: 'calls' }, { id: 'bc', from: 'b', to: 'c', type: 'calls' },
      { id: 'ca', from: 'c', to: 'a', type: 'reads' }, { id: 'cd', from: 'c', to: 'd' }],
  }
  await page.getByLabel('粘贴 JSON').fill(JSON.stringify(original))
  await button(page, '导入并查看').click()
  await button(page, '最短路径').click()
  await expect(page.locator('.an-proof')).toContainText('ab')
  await button(page, '影响分析').click()
  await button(page, '出向').click()
  await expect(page.locator('.an-stats strong')).toHaveText(['3', '1', '2'])
  await page.getByLabel('影响深度').selectOption('1')
  await expect(page.locator('.an-stats strong')).toHaveText(['1', '1', '0'])
  await expect(page.locator('.an-hint')).toContainText('范围外')
  await page.getByLabel('影响深度').selectOption('0')
  await page.locator('.an-results button').last().click()
  await expect(page.locator('.an-proof')).toContainText('3 跳')
  await expect(page.locator('.an-proof')).toContainText('cd')
  await button(page, '环路检测').click()
  await expect(page.locator('.an-proof li')).toHaveCount(4)
  await page.getByLabel('关系类型').selectOption('calls')
  await expect(page.locator('.an-outcome')).toContainText('没有有向环')
  await page.getByLabel('关系类型').selectOption('')
  await button(page, '导出分析').click()
  const report = JSON.parse((await save(page, '分析报告 JSON')).toString())
  expect(report.result).toEqual([{ members: ['a', 'b', 'c'], witness: { nodes: ['a', 'b', 'c', 'a'], relations: ['ab', 'bc', 'ca'] } }])
  expect(JSON.stringify(report)).not.toContain('private')
  const html = (await save(page, '可打印报告 HTML')).toString()
  expect(html).toContain('&lt;b&gt;测试&lt;/b&gt;')
  const evidence = (await save(page, '证据子图 JSON')).toString()
  expect(JSON.parse(evidence).relations.map((e: { id: string }) => e.id)).toEqual(['ab','bc','ca'])
  await button(page, '关闭').click()
  await button(page, '导入 JSON').click()
  await page.getByLabel('粘贴 JSON').fill(evidence)
  await button(page, '导入并查看').click()
  await expect(page.locator('.ex-summary')).toContainText('3 个节点 · 3 条关系')
  await expect(page.locator('.an-proof li')).toHaveCount(4)
  expect(errors).toEqual([])
})

test('使用键盘逐跳展开与回退，每个循环组可以查到独立闭环', async ({ page }) => {
  await page.goto(url)
  await button(page, '1 跳').click()
  await button(page, '再展开一跳').press('Enter')
  await expect(button(page, '2 跳')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '上一步').click()
  await expect(button(page, '1 跳')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '环路检测').click()
  await button(page, '载入环路示例').click()
  await expect(page.locator('.an-results button')).toHaveCount(3)
  await page.locator('.an-results button').last().press('Enter')
  await expect(page.locator('.an-proof')).toContainText('risk|calls|payment')
  await button(page, '关系列表').click()
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(2)
  await button(page, 'EN').click()
  await expect(page.locator('.an-proof')).toContainText('risk|calls|payment')
  await button(page, 'Original sample').click()
  await expect(page.locator('.an-empty')).toBeVisible()
})

test('手机无 WebGL 时可以核对全图证据并导出，图形边界不截断结果', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
      return /webgl/i.test(kind) ? null : Reflect.apply(get, this, [kind, ...args])
    }
  })
  await page.goto('/?view=explore&lang=en&theme=light&analysis=impact')
  await expect(page.locator('.ngc-fallback')).toBeVisible()
  await button(page, 'Import JSON').click()
  await page.getByLabel('Paste JSON').fill(JSON.stringify({
    nodes: Array.from({ length: 80 }, (_, i) => ({ id: i })),
    edges: Array.from({ length: 79 }, (_, i) => ({ from: i + 1, to: i })),
  }))
  await button(page, 'Import and view').click()
  await expect(page.locator('.an-stats strong')).toHaveText(['79', '1', '78'])
  await page.locator('.an-results .ex-link').click()
  await page.locator('.an-results button').last().click()
  await expect(page.locator('.an-proof')).toContainText('79 hops')
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(79)
  await expect(button(page, 'Graph')).toBeDisabled()
  await button(page, 'Export analysis').click()
  const report = JSON.parse((await save(page, 'Analysis JSON')).toString())
  expect(report.result.hits).toHaveLength(79)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
