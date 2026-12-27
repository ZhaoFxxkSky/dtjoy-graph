import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const url = '/?view=explore&analysis=edit&lang=zh'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByRole('dialog').getByLabel(name, { exact: true })
const apply = (page: Page) => button(page, '应用更改').click()

async function download(page: Page) {
  await button(page, '保存图谱').click()
  const saved = page.waitForEvent('download')
  await button(page, '下载完整 JSON').click()
  return JSON.parse(await readFile(await (await saved).path(), 'utf8'))
}
async function load(page: Page, graph: unknown) {
  await button(page, '导入 JSON').click()
  await page.getByLabel('粘贴 JSON').fill(JSON.stringify(graph))
  await button(page, '导入并查看').click()
}
async function center(element: Locator) {
  const box = (await element.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('从端口拖动连线，分析即时使用新边，切换后仍能撤销重做', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(url)
  const source = page.locator('.ec-port[data-port-id="payment"]')
  // Wait for the port to settle after the responsive canvas fits to its container.
  await source.hover()
  const to = await center(page.locator('.ec-node[data-node-id="archive"]'))
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 9 })
  await expect(page.locator('.ec-preview')).toBeVisible()
  await page.mouse.up()
  await expect(page.getByRole('combobox', { name: '关系起点' })).toHaveValue('payment')
  await expect(page.getByRole('combobox', { name: '关系终点' })).toHaveValue('archive')
  await field(page, '关系类型').fill('sync')
  await apply(page)
  await expect(page.locator('.ed-info')).toContainText('payment|sync|archive')
  await button(page, '最短路径').click()
  await expect(page.locator('.an-proof')).toContainText('1 跳')
  await button(page, '图谱编辑').click()
  await page.keyboard.press('Control+z')
  await expect(page.locator('.ex-summary')).toContainText('13 条关系')
  await button(page, '最短路径').click()
  await expect(page.locator('.an-proof')).toContainText('4 跳')
  await button(page, '图谱编辑').click()
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('.ex-summary')).toContainText('14 条关系')
  await expect(button(page, '重做')).toBeDisabled()
  expect(errors).toEqual([])
})

test('保护原数据，属性校验后保存含分组和多语言的完整图，删除可撤回', async ({ page }) => {
  await page.goto(url)
  const graph = {
    version: 2, layers: [{ id: 'l', name: '层' }], groupings: [{ id: 'org', groups: [{ id: 'unit', name: '一组' }] }],
    nodes: [
      { id: 'a', label: { en: 'Warehouse', 'zh-CN': '仓储' }, layer: 'l', groups: { org: 'unit' } },
      { id: 'b', parent: 'a', layer: 'l', label: '库存' }, { id: 'c', layer: 'l', label: '对账' },
    ],
    relations: [{ source: 'a', target: 'c', type: 'calls', weight: 3, attrs: { confidence: 0.5 } }],
  }
  await load(page, graph)
  await button(page, '编辑节点').click()
  await field(page, '节点名称').fill('仓储服务')
  await field(page, '自定义属性 JSON').fill('[]')
  await apply(page)
  await expect(page.getByRole('alert')).toContainText('JSON 对象')
  await field(page, '自定义属性 JSON').fill('{"release":4}')
  await apply(page)
  await button(page, '删除节点').click()
  await expect(page.getByRole('dialog')).toContainText('删除 1 条相连关系')
  await button(page, '确认删除').click()
  await expect(page.locator('.ex-summary')).toContainText('2 个节点 · 0 条关系')
  await button(page, '撤销').click()
  const saved = await download(page)
  expect(saved).toEqual({ ...graph, nodes: [{ ...graph.nodes[0], attrs: { release: 4 },
    label: { en: 'Warehouse', 'zh-CN': '仓储服务' } }, ...graph.nodes.slice(1)] })
  await load(page, saved)
  await expect(page.locator('.ed-info h2')).toHaveText('仓储服务')
  await expect(button(page, '撤销')).toBeDisabled()
  await button(page, 'EN').click()
  await expect(page.locator('.ed-info h2')).toHaveText('Warehouse')
})

test('手机新建图谱和节点，表单添加、修改和删除边，重命名保留初始关系 ID', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto(url + '&theme=light')
  await button(page, '新建图谱').click()
  await field(page, '图谱名称').fill('发货')
  await field(page, '节点名称').fill('仓库')
  await field(page, '节点 ID').fill('a')
  await button(page, '创建图谱').click()
  await expect(button(page, '删除节点')).toBeDisabled()
  await button(page, '添加节点').click()
  await field(page, '节点名称').fill('配送')
  await field(page, '节点 ID').fill('a')
  await apply(page)
  await expect(page.getByRole('alert')).toContainText('已存在')
  await field(page, '节点 ID').fill('b')
  await apply(page)
  await button(page, '添加关系').click()
  await field(page, '关系类型').fill('call')
  await apply(page)
  await button(page, '编辑关系').click()
  await field(page, '关系类型').fill('dispatch')
  await apply(page)
  await expect(page.locator('.ed-info')).toContainText('dispatch')
  await expect(page.locator('.ed-info code').first()).toHaveText('b|call|a')
  await button(page, '删除关系').click()
  await button(page, '确认删除').click()
  await expect(page.locator('.ex-summary')).toContainText('0 条关系')
  await button(page, '撤销').click()
  const graph = await download(page)
  expect(graph.title).toBe('发货')
  expect(graph.relations).toEqual([{ id: 'b|call|a', source: 'b', target: 'a', type: 'dispatch' }])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('局部画布之外也可查找和编辑，下载保留全部节点与关系', async ({ page }) => {
  await page.goto(url)
  await load(page, {
    nodes: Array.from({ length: 100 }, (_, id) => ({ id })),
    edges: Array.from({ length: 99 }, (_, i) => ({ from: 0, to: i + 1 })),
  })
  await expect(page.locator('.ec-node')).toHaveCount(18)
  await page.keyboard.press('/')
  await page.getByRole('combobox', { name: '查找节点' }).fill('99')
  await page.getByRole('combobox', { name: '查找节点' }).press('Enter')
  await expect(page.locator('.ec-node[data-node-id="99"]')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '编辑节点').click()
  await field(page, '节点名称').fill('更新后')
  await apply(page)
  const result = await download(page)
  expect(result.nodes).toHaveLength(100)
  expect(result.relations).toHaveLength(99)
  expect(result.nodes.at(-1).label).toBe('更新后')
})
