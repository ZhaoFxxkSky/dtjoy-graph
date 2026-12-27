import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const url = '/?view=explore&analysis=edit&lang=zh'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true })
const node = (page: Page, id: string) => page.locator('.ec-node[data-node-id="' + id + '"]')
const edge = (page: Page, id: string) => page.locator('.ec-edge[data-edge-id="' + id + '"]')
const dialog = (page: Page) => page.getByRole('dialog')

async function save(page: Page) {
  await button(page, '保存图谱').click()
  const dl = page.waitForEvent('download')
  await button(page, '下载工作区').click()
  const file = await dl
  await dialog(page).waitFor({ state:'hidden' })
  return readFile(await file.path())
}
async function load(page: Page, buffer: Buffer) {
  await button(page, '工作区').click()
  await page.getByLabel('工作区文件').setInputFiles({ name:'sample.json', mimeType:'application/json', buffer })
}

test('预设中的四条边沿原路径播放粒子，减少动态偏好会立即停止并允许恢复', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await page.goto(url + '&studio=1')
  const particles = page.locator('.ec-particle')
  await expect(particles).toHaveCount(4)
  const pos = () => particles.first().evaluate(el => {
    const m = (el as SVGGraphicsElement).getScreenCTM()!
    return [m.e,m.f].map(Math.round)
  })
  const start = await pos()
  await expect.poll(pos).not.toEqual(start)
  await expect(page.locator('.ec-frame')).toHaveCount(2)
  await expect(page.locator('.ec-surface')).toHaveAttribute('data-theme', 'ocean')
  await expect(node(page, 'payment').locator('.ec-detail-id')).toHaveText('payment')
  await page.emulateMedia({ reducedMotion:'reduce' })
  await expect(particles).toHaveCount(0)
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await expect(particles).toHaveCount(4)
  await button(page, '最短路径').click()
  await expect(page.locator('.an-proof')).toContainText('4 跳')
})

test('批量设置卡片、创建并解散分组，撤销与下载读回恢复样式', async ({ page }) => {
  await page.goto(url)
  await node(page, 'billing').click({ modifiers:['Shift'] })
  await select(page, '节点模板').selectOption('detail')
  await select(page, '节点图标').selectOption('cloud')
  await select(page, '画布主题').selectOption('orchid')
  await button(page, '创建分组').click()
  await dialog(page).getByLabel('分组名称').fill('支付与对账')
  await button(page, '保存分组').click()
  const frame = page.locator('.ec-frame-title')
  await expect(frame).toHaveCount(1)
  await expect(frame).toHaveAttribute('data-count','2')
  await button(page, '取消多选').click()
  await frame.click()
  await expect(page.locator('.ws-group h2')).toHaveText('已选 2 个节点')
  await button(page, '管理分组').click()
  await button(page, '解散分组').click()
  await expect(frame).toHaveCount(0)
  await button(page, '撤销').click()
  await expect(frame).toHaveCount(1)
  const file = await save(page)
  expect(JSON.parse(file.toString()).frames[0].title).toBe('支付与对账')
  await page.goto(url + '&theme=light')
  await load(page,file)
  await expect(frame).toHaveCount(1)
  await expect(page.locator('.ec-surface')).toHaveAttribute('data-theme','orchid')
  for (const id of ['billing','payment']) {
    await expect(node(page,id)).toHaveAttribute('data-template','detail')
    await expect(node(page,id)).toHaveAttribute('data-icon','cloud')
  }
  await node(page,'billing').click()
  await button(page, '管理分组').click()
  await button(page, '移出分组').click()
  await expect(frame).toHaveAttribute('data-count','1')
})

test('连线、粒子与颜色能按关系 ID 单独调整，删除时同步清理，撤销时恢复', async ({ page }) => {
  await page.emulateMedia({ reducedMotion:'no-preference' })
  await page.goto(url)
  const id = 'payment|calls|billing'
  const link = edge(page,id)
  await link.press('Enter')
  await button(page, '颜色 #ff987a').click()
  await button(page, '点线').click()
  await select(page, '线宽').selectOption('4')
  await select(page, '粒子流速').selectOption('fast')
  await expect(link).toHaveAttribute('data-pattern','dotted')
  await expect(link).toHaveAttribute('data-width','4')
  await expect(link).toHaveAttribute('data-color','#ff987a')
  await expect(link.locator('.ec-particle')).toHaveCount(1)
  await select(page,'粒子流速').selectOption('off')
  await expect(link.locator('.ec-particle')).toHaveCount(0)
  await select(page,'粒子流速').selectOption('slow')
  await button(page,'删除关系').click()
  await button(page,'确认删除').click()
  await expect(link).toHaveCount(0)
  expect(JSON.parse((await save(page)).toString()).edgeStyles).toEqual([])
  await button(page,'撤销').click()
  await expect(link).toHaveAttribute('data-flow','slow')
  const restored = JSON.parse((await save(page)).toString())
  expect(restored.edgeStyles).toEqual([{ id, pattern:'dotted', color:'#ff987a', flow:'slow', width:4 }])
})

test('导入业务卡片后从命名端口连线，改接仅重置变更的一端并可撤销', async ({ page }) => {
  await page.goto(url)
  const style = { id:'pay', template:'business', statusKey:'health', metricKey:'p95', metricLabel:'延迟' }
  const workspace = {
    schema:'dtjoy-graph/workspace-v1', positions:[], nodeStyles:[style],
    data:{
      version:2, layers:[{ id:'trade', name:'交易' }], relations:[],
      nodes:[
        { id:'pay', layer:'trade', label:'支付服务', ports:{ outputs:['入账','退回'] }, attrs:{ health:'正常', p95:'382ms' } },
        { id:'ledger', layer:'trade', label:'支付流水', ports:{ inputs:['新增','冲正'] } },
        { id:'legacy', layer:'trade', label:'旧系统' },
      ],
    },
  }
  await load(page, Buffer.from(JSON.stringify(workspace)))
  await node(page,'pay').click()
  await expect(select(page,'节点模板')).toHaveValue('business')
  await expect(node(page,'pay').locator('.ec-business-value')).toHaveText('382ms')
  await select(page,'节点模板').selectOption('detail')
  await select(page,'节点模板').selectOption('business')
  await expect(node(page,'pay').locator('.ec-business-status')).toHaveText('正常')

  const output = page.locator('[data-port-id="pay"][data-port-name="退回"]')
  const input = page.locator('[data-input-id="ledger"][data-port-name="冲正"]')
  await output.dragTo(input)
  await expect(select(page,'输出端口')).toHaveValue('退回')
  await expect(select(page,'输入端口')).toHaveValue('冲正')
  await dialog(page).getByLabel('关系 ID').fill('refund')
  await button(page,'应用更改').click()
  const saved = JSON.parse((await save(page)).toString())
  const original = { id:'refund', source:'pay', target:'ledger', sourcePort:'退回', targetPort:'冲正' }
  expect(saved.data.relations).toEqual([original])
  expect(saved.nodeStyles).toEqual([style])

  await button(page,'编辑关系').click()
  await expect(select(page,'输入端口')).toHaveValue('冲正')
  await select(page,'关系终点').selectOption('legacy')
  await expect(select(page,'输入端口')).toHaveCount(0)
  await expect(select(page,'输出端口')).toHaveValue('退回')
  await select(page,'关系终点').selectOption('ledger')
  await expect(select(page,'输入端口')).toHaveValue('新增')
  await select(page,'输入端口').selectOption('冲正')
  await select(page,'关系起点').selectOption('legacy')
  await expect(select(page,'输出端口')).toHaveCount(0)
  await button(page,'应用更改').click()
  expect(JSON.parse((await save(page)).toString()).data.relations).toEqual([
    { id:'refund', source:'legacy', target:'ledger', targetPort:'冲正' },
  ])
  await button(page,'撤销').click()
  expect(JSON.parse((await save(page)).toString()).data.relations).toEqual([original])
})

test('手机窄屏读回 0.11 文件，损坏的连线引用不会替换有效的工作区', async ({ page }) => {
  await page.setViewportSize({ width:320, height:720 })
  await page.goto(url + '&studio=1')
  const old = { schema:'dtjoy-graph/workspace-v1',
    data:{ version:2,layers:[{ id:'l',name:'服务' }], nodes:[{ id:'x',layer:'l',label:'旧版卡片' }], relations:[] },
    positions:[{ id:'x', x:3, y:5 }], nodeStyles:[{ id:'x', color:'#ffaa00',shape:'pill' }],
  }
  await load(page, Buffer.from(JSON.stringify(old)))
  await expect(node(page,'x')).toHaveAttribute('data-shape','pill')
  await expect(page.locator('.ec-frame')).toHaveCount(0)
  await expect(page.locator('.ec-particle')).toHaveCount(0)
  await expect(select(page,'画布主题')).toHaveValue('default')
  expect(JSON.parse((await save(page)).toString())).toEqual(old)
  await load(page, Buffer.from(JSON.stringify({ ...old, edgeStyles:[{ id:'missing', width:5 }] })))
  await expect(dialog(page).getByRole('alert')).toContainText('无法打开工作区')
  await button(page,'关闭').click()
  await expect(node(page,'x')).toHaveAttribute('data-color','#ffaa00')
  expect(await page.evaluate(() => ['.ed-bar','.ex-tabs','.ed-side'].every(s => {
    const el = document.querySelector(s)!
    return el.scrollWidth <= el.clientWidth + 1
  }))).toBe(true)
})
