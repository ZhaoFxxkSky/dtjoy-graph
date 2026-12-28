import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const url = '/?view=explore&analysis=edit&lang=zh&studio=1'
const button = (page:Page, name:string) => page.getByRole('button', {name,exact:true})
const node = (page:Page,id:string) => page.locator('.ec-node[data-node-id="'+id+'"]')
const position = (page:Page,id:string) => node(page,id).evaluate(el =>
  el.parentElement!.getAttribute('transform')!.slice(10,-1).split(' ').map(Number))

test('整理可见节点保留锁定项，报告仍重叠的节点对，重复整理不增加撤销步骤', async ({ page }) => {
  const ids = ['a', 'b', 'c', 'd']
  const sample = {
    schema: 'dtjoy-graph/workspace-v1', nodeStyles: [], lockedIds: ['a', 'b'],
    data: { version: 2, layers: [{ id: 's', name: '服务' }], relations: [],
      nodes: ids.map(id => ({ id, label: id, layer: 's' })) },
    positions: ids.map(id => ({ id, x: 0, y: 0 })),
  }
  await page.goto(url)
  await button(page, '工作区').click()
  await page.getByLabel('工作区文件').setInputFiles({
    name: 'stack.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sample)),
  })
  await expect(node(page, 'a')).toHaveAttribute('data-locked', 'true')
  const resolve = button(page, '整理重叠节点'), feedback = page.locator('.ex-status')
  const positions = () => Promise.all(ids.map(id => position(page, id)))
  await resolve.click()
  await expect(feedback).toContainText('已移动 2 个节点 · 仍有 1 对锁定节点重叠')
  const arranged = await positions()
  expect(arranged.slice(0, 2)).toEqual([[0, 0], [0, 0]])
  expect(new Set(arranged.map(p => p.join(','))).size).toBe(3)
  await resolve.click()
  await expect(feedback).toContainText('仍有 1 对锁定节点重叠')
  await expect(feedback).not.toContainText('已移动')
  await button(page, '撤销').click()
  expect(await positions()).toEqual(ids.map(() => [0, 0]))
  await button(page, '重做').click()
  expect(await positions()).toEqual(arranged)
})

test('复制交易处理组只带走内部关系，一步撤销重做，工作区保存路由及样式', async ({page}) => {
  await page.goto(url)
  const edges = page.locator('.ec-edge')
  const line = edges.first().locator('.ec-link')
  await expect(edges).toHaveCount(13)
  await expect(line).toHaveAttribute('d',/L/)
  await button(page,'正交连线').click()
  await expect(line).toHaveAttribute('d',/C/)
  await page.keyboard.press('Control+z')
  await expect(edges.first()).toHaveAttribute('data-routing','orthogonal')
  await node(page,'billing').click({modifiers:['Shift']})
  await expect(button(page,'水平等间距')).toBeDisabled()
  await page.keyboard.press('Control+d')
  await expect(node(page,'payment-copy')).toBeVisible()
  await expect(edges).toHaveCount(14)
  await expect(page.locator('.ec-frame')).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(node(page,'payment-copy')).toHaveCount(0)
  await expect(page.locator('.ec-frame')).toHaveCount(2)
  await expect(edges).toHaveCount(13)
  await page.keyboard.press('Control+Shift+z')
  await expect(node(page,'billing-copy')).toBeVisible()
  await page.keyboard.press('Control+s')
  const download = page.waitForEvent('download')
  await button(page,'下载工作区').click()
  const snapshot = JSON.parse(await readFile(await (await download).path(),'utf8'))
  expect(snapshot.routing).toBe('orthogonal')
  expect(snapshot.data.nodes).toHaveLength(15)
  expect(snapshot.data.relations.at(-1)).toMatchObject({source:'payment-copy',target:'billing-copy'})
  expect(snapshot.edgeStyles.at(-1)).toMatchObject({id:'payment|calls|billing-copy',flow:'normal'})
  expect(snapshot.frames.at(-1).members).toEqual(['billing-copy','payment-copy'])
})

test('节点库预填业务属性，输入框保留原生快捷键，撤销模板插入', async ({page}) => {
  await page.goto(url)
  const dialog = page.getByRole('dialog')
  await button(page,'节点库').click()
  await expect(dialog.locator('.ed-library button')).toHaveCount(8)
  await button(page,'数据库').click()
  await expect(dialog.getByLabel('节点类型')).toHaveValue('database')
  await expect(dialog.getByLabel('自定义属性 JSON')).toHaveValue(/PostgreSQL/)
  const label = dialog.getByLabel('节点名称')
  await label.focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('nl?/')
  await expect(label).toHaveValue('nl?/')
  await label.fill('交易主库')
  await button(page,'应用更改').click()
  await expect(node(page,'database-1')).toContainText('交易主库')
  await expect(page.getByRole('combobox',{name:'节点图标'})).toHaveValue('database')
  await button(page,'撤销').click()
  await expect(node(page,'database-1')).toHaveCount(0)
  await page.keyboard.press('?')
  await expect(dialog).toContainText('Ctrl + D')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await node(page,'payment').focus()
  await page.keyboard.press('F2')
  await expect(dialog.getByLabel('节点名称')).toBeVisible()
})

test('绕过中间节点，拖动出现参考线，Alt 自由放置，支持微移和批量对齐', async ({page}) => {
  const ids = ['a','b','c']
  const sample = { schema:'dtjoy-graph/workspace-v1',nodeStyles:[],routing:'orthogonal',
    data:{version:2,title:'对齐',layers:[{id:'s',name:'服务'}], nodes:ids.map(id=>({id,layer:'s',label:id})),
      relations:[{source:'a',target:'c',type:'calls'}]},
    positions:ids.map((id,i)=>({id,x:i*240,y:0})) }
  await page.goto(url)
  await button(page,'工作区').click()
  await page.getByLabel('工作区文件').setInputFiles({name:'guide.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sample))})
  const a=node(page,'a')
  await expect(a).toBeVisible()
  await expect(page.locator('.ec-edge')).not.toHaveAttribute('data-blocked','true')
  const line = await page.locator('.ec-link').getAttribute('d')
  expect(line!.split('L').length).toBeGreaterThan(3)
  await button(page, '智能避障').click()
  await expect(page.locator('.ec-edge')).toHaveAttribute('data-routing', 'smart')
  await expect(page.locator('.ed-feedback')).toContainText('绕行 1 条 · 受阻 0 条')
  await button(page, '撤销').click()
  await expect(page.locator('.ec-edge')).toHaveAttribute('data-routing', 'orthogonal')
  await expect(button(page, '智能避障')).toHaveAttribute('aria-pressed', 'false')
  const bounds = (await a.boundingBox())!
  const x=bounds.x+bounds.width/2, y=bounds.y+bounds.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+27,y+4,{steps:4})
  await expect(page.locator('.ec-guide[data-axis="y"]')).toHaveCount(1)
  expect((await position(page,'a'))[1]).toBe(0)
  await page.keyboard.down('Alt')
  await page.mouse.move(x+30,y+4)
  await expect(page.locator('.ec-guide')).toHaveCount(0)
  await page.mouse.up()
  await page.keyboard.up('Alt')
  const [,base] = await position(page,'a')
  expect(base).toBeGreaterThan(0)
  await a.focus()
  await page.keyboard.press('Shift+ArrowDown')
  await expect.poll(async ()=>(await position(page,'a'))[1]).toBeCloseTo(base+10)
  await page.keyboard.press('ArrowUp')
  await expect.poll(async ()=>(await position(page,'a'))[1]).toBeCloseTo(base+9)
  await page.keyboard.press('Control+a')
  await button(page,'垂直居中').click()
  await button(page,'水平等间距').click()
  const [pa,pb,pc]=await Promise.all(ids.map(id=>position(page,id)))
  expect(pa[1]).toBeCloseTo(pb[1])
  expect(pb[1]).toBeCloseTo(pc[1])
  expect(pb[0]-pa[0]).toBeCloseTo(pc[0]-pb[0])
})

test('中英文工具栏在手机和窄桌面均可完整访问',async ({page})=>{
  for(const lang of ['zh','en']){
    await page.goto(url.replace('lang=zh','lang='+lang))
    const bar=page.locator('.ed-bar')
    await expect(bar).toBeVisible()
    const resolve = button(page, lang === 'zh' ? '整理重叠节点' : 'Resolve overlaps')
    const smart = button(page, lang === 'zh' ? '智能避障' : 'Smart routing')
    for(const width of [320,446,912,1024,1152,1312,1440]){
      await page.setViewportSize({width,height:820})
      await expect(resolve).toBeVisible()
      await expect(smart).toBeVisible()
      await expect.poll(() => page.locator('.ex-status').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      await expect.poll(()=>bar.evaluate(el=>Math.max(el.scrollWidth-el.clientWidth,el.clientHeight-96,
        document.documentElement.scrollWidth-window.innerWidth))).toBeLessThanOrEqual(1)
    }
  }
})
