import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ reducedMotion: 'reduce' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const upload = (page: Page, data: unknown) => page.locator('.ex-import input[type=file]').setInputFiles({
  name: 'business.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
})

async function mapFields(page: Page, names: Record<string, string>) {
  const dialog = page.getByRole('dialog')
  for (const [name, value] of Object.entries(names)) {
    await dialog.getByRole('combobox', { name, exact: true }).selectOption(value)
  }
}

async function roundTrip(page: Page, zh: boolean, root: string) {
  await button(page, zh ? '导出子图' : 'Export subgraph').click()
  const download = page.waitForEvent('download')
  await button(page, zh ? '下载 JSON' : 'Download JSON').click()
  const saved = await readFile(await (await download).path(), 'utf8')
  expect(saved).not.toContain('private')
  await button(page, zh ? '导入 JSON' : 'Import JSON').click()
  await page.getByLabel(zh ? '粘贴 JSON' : 'Paste JSON').fill(saved)
  await button(page, zh ? '导入并查看' : 'Import and view').click()
  await expect(page.locator('.ex-summary')).toContainText('StrataData v2')
  await expect(page.locator('.ex-center h2')).toHaveText(root)
  return JSON.parse(saved)
}

test('商品库存数据预览后确认，坏端点定位到原列，重新映射后导出回读', async ({ page }) => {
  await page.goto('/?view=explore&lang=zh')
  await button(page, '导入 JSON').click()
  await page.getByLabel('粘贴 JSON').fill(JSON.stringify({
    nodes: [
      { sku: 0, 品名: '茉莉花茶', 区域: '商品', 类别: '茶', 成本: 'private' },
      { sku: 'A01', 品名: '西仓', 区域: '仓储', 类别: '仓库' },
    ],
    edges: [{ 单据: 12, 商品: '0', 库位: 'A01', 旧仓: '废弃', 操作: '入库' }],
  }))
  await button(page, '字段映射').click()
  await mapFields(page, {
    '节点 ID': 'sku', 节点名称: '品名', 节点图层: '区域', 节点类型: '类别',
    关系起点: '商品', 关系终点: '旧仓', '关系 ID': '单据', 关系类型: '操作',
  })
  await button(page, '预览映射').click()
  await expect(page.getByRole('alert')).toContainText('edges[0].旧仓')
  await expect(page.locator('.ex-center h2')).toHaveText('支付服务')
  await mapFields(page, { 关系终点: '库位' })
  await button(page, '预览映射').click()
  const preview = page.locator('.im-preview')
  await expect(preview).toContainText('茉莉花茶')
  await expect(preview).toContainText('0 → A01')
  await expect(preview).not.toContainText('private')
  await expect(page.locator('.ex-center h2')).toHaveText('支付服务')
  await mapFields(page, { 节点类型: '' })
  await expect(preview).toHaveCount(0)
  await button(page, '预览映射').click()
  await button(page, '确认导入').click()
  await expect(page.locator('.ex-center h2')).toHaveText('茉莉花茶')
  const saved = await roundTrip(page, true, '茉莉花茶')
  expect(saved.nodes).toEqual([{ id: '0', label: '茉莉花茶', layer: '商品' }, { id: 'A01', label: '西仓', layer: '仓储' }])
  expect(saved.relations).toEqual([{ id: '12', source: '0', target: 'A01', type: '入库' }])
})

test('窄屏导入工厂设备大文件，取消后台解析后重试并导出回读', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const Base = window.Worker
    window.Worker = class extends Base {
      private readonly importer: boolean
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        this.importer = options?.name === 'graph-import'
        if (this.importer) document.documentElement.dataset.importStarted = 'true'
      }
      terminate() {
        super.terminate()
        if (this.importer) document.documentElement.dataset.importStopped = 'true'
      }
    }
  })
  await page.goto('/?view=explore&lang=en&theme=light')
  await button(page, 'Import JSON').click()
  await upload(page, {
    nodes: [
      { serial: 'P01', caption: 'Feed pump', category: 'pump', metadata: 'private'.repeat(22_000) },
      { serial: 'M07', caption: 'Motor', category: 'motor' },
    ],
    edges: [{ upstream: 'P01', downstream: 'M07', link: 'uses' }],
  })
  // 在同一轮事件内取消，既不延迟真实 Worker 也不依赖测试机上的解析速度。
  await button(page, 'Map fields').evaluate(async element => {
    if (!(element instanceof HTMLButtonElement)) throw new Error('Missing field mapping button')
    element.click()
    await Promise.resolve()
    const cancel = Array.from(document.querySelectorAll<HTMLButtonElement>('.ex-foot button')).find(b => b.textContent === 'Cancel parsing')
    if (!cancel) throw new Error('No cancel action during parsing')
    cancel.click()
  })
  await expect(page.locator('html')).toHaveAttribute('data-import-started', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-import-stopped', 'true')
  await expect(page.getByRole('dialog')).toContainText('Cancelled')
  await expect(page.locator('.ex-center h2')).toHaveText('Payments')
  await button(page, 'Map fields').click()
  await mapFields(page, {
    'Node ID': 'serial', 'Node name': 'caption', 'Node type': 'category',
    'Edge source': 'upstream', 'Edge target': 'downstream', 'Edge type': 'link',
  })
  await button(page, 'Preview mapping').click()
  await expect(page.locator('.im-preview')).toContainText('P01 → M07')
  expect(await page.getByRole('dialog').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await button(page, 'Confirm import').click()
  await expect(page.locator('.ex-center h2')).toHaveText('Feed pump')
  const saved = await roundTrip(page, false, 'Feed pump')
  expect(saved.nodes[0]).toEqual({ id: 'P01', label: 'Feed pump', type: 'pump', layer: 'default' })
  expect(saved.relations).toEqual([{ source: 'P01', target: 'M07', type: 'uses' }])
})
