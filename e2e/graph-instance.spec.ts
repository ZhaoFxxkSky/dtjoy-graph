import { expect, test, type Page } from '@playwright/test'
import { openFixture } from './fixtures/open-graph'

async function pair(page: Page, query = 'shared') {
  const { errors, requests } = await openFixture(page,query,'graph-instance')
  const log = () => page.evaluate(() => window.graphTest.log())
  await expect.poll(async () => (await log()).subscriptions).toBe(2)
  expect(requests.some(url => /graph\/space\.ts|\/three[.\/]/.test(url))).toBe(false)
  const react = page.locator('#react .dg-graph')
  const vue = page.locator('#vue .dg-graph')
  return { react,vue,errors,log }
}

test('one instance links Vue and React without echoing actions or sharing cameras', async ({page}) => {
  const { react,vue,errors,log } = await pair(page)
  await react.locator('.ec-zoom-in').click()
  await react.locator('[data-node-id="a"]').press('Enter')
  await expect(vue.locator('[data-node-id="a"]')).toHaveAttribute('aria-pressed','true')
  await vue.locator('.ec-edge[data-edge-id="writes"]').press('Enter')
  await expect(react.locator('.ec-edge[data-edge-id="writes"]')).toHaveAttribute('aria-pressed','true')
  expect((await log()).commits).toEqual([
    {source:'canvas',changed:['selectedIds']},
    {source:'canvas',changed:['selectedIds','edgeId']},
  ])
  await expect(vue.getByText('100%',{exact:true})).toBeVisible()
  await expect(react.getByText('100%',{exact:true})).toHaveCount(0)
  const search = vue.getByRole('combobox')
  await search.fill('Refund')
  await search.press('Enter')
  await expect(react.locator('[data-node-id="refund"]')).toHaveAttribute('aria-pressed','true')
  expect((await log()).commits.slice(2)).toEqual([
    {source:'canvas',changed:['selectedIds','edgeId','collapsedIds']},
  ])
  await page.evaluate(() => window.graphTest.update({mode:'3d',selectedIds:['b']}))
  for (const graph of [react,vue]) await expect(graph).toHaveAttribute('data-phase','3d',{timeout:12000})
  await vue.getByRole('button',{name:'2D topology'}).click()
  for (const graph of [react,vue]) await expect(graph).toHaveAttribute('data-phase','2d')
  expect((await log()).commits.slice(3)).toEqual([
    {source:'api',changed:['mode','selectedIds']},
    {source:'canvas',changed:['mode']},
  ])
  expect(errors).toEqual([])
})

test('restore, graph replacement and subscription cleanup work across frameworks', async ({page}) => {
  const { react,vue,errors,log } = await pair(page)
  expect(await page.evaluate(() => window.graphTest.restore())).toBe(true)
  expect((await log()).commits).toEqual([{source:'canvas',changed:['selectedIds','filter','collapsedIds']}])
  for (const graph of [react,vue]) {
    await expect(graph.locator('.ec-node')).toHaveCount(1)
    await expect(graph.locator('[data-node-id="b"]')).toHaveAttribute('aria-pressed','true')
  }
  await page.evaluate(() => window.graphTest.swap())
  await expect(vue.locator('[data-node-id="refund"]')).toHaveAttribute('aria-pressed','true')
  expect((await log()).subscriptions).toBe(1)
  await page.evaluate(() => {
    const {data} = window.graphTest.snapshot()
    window.graphTest.update({data:{...data,nodes:data.nodes.slice(0,1),relations:[]},filter:null})
  })
  await expect(react.locator('[data-node-id="a"]')).toBeVisible()
  await expect(vue.locator('.ec-node')).toHaveCount(3)
  expect((await log()).commits.at(-1)).toEqual({source:'api',changed:['data','selectedIds','filter']})
  await page.evaluate(() => window.graphTest.unmount())
  expect((await log()).subscriptions).toBe(0)
  expect(errors).toEqual([])
})

test('a shared editor publishes one change per batch, undo and redo in both adapters', async ({page}) => {
  const { react,vue,errors,log } = await pair(page)
  await vue.locator('[data-node-id="b"]').press('Enter')
  await expect(react.locator('[data-node-id="b"]')).toHaveAttribute('aria-pressed','true')
  await page.evaluate(() => window.graphTest.add())
  for (const canvas of [react,vue]) {
    await expect(canvas.locator('[data-node-id="log"]')).toHaveAttribute('aria-pressed','true')
    await expect(canvas.locator('.ec-edge[data-edge-id="track"]')).toHaveCount(1)
  }
  await page.evaluate(() => window.graphTest.undo())
  for (const canvas of [react,vue]) {
    await expect(canvas.locator('[data-node-id="log"]')).toHaveCount(0)
    await expect(canvas.locator('[data-node-id="b"]')).toHaveAttribute('aria-pressed','true')
  }
  await page.evaluate(() => window.graphTest.redo())
  for (const canvas of [react,vue]) await expect(canvas.locator('[data-node-id="log"]')).toHaveAttribute('aria-pressed','true')
  expect((await log()).commits.slice(1)).toEqual(Array(3).fill({source:'api',changed:['data','selectedIds']}))
  expect(errors).toEqual([])
})

test('controlled fields stay local to their host while other fields follow the instance', async ({page}) => {
  const { react,vue,errors,log } = await pair(page,'controlled')
  await vue.locator('[data-node-id="b"]').press('Enter')
  await vue.getByRole('button',{name:'3D layers'}).click()
  expect((await log()).commits).toEqual([])
  await page.evaluate(() => window.graphTest.update({mode:'3d',selectedIds:['b'],collapsedIds:[]}))
  await expect(react).toHaveAttribute('data-phase','3d',{timeout:12000})
  await expect(vue).toHaveAttribute('data-phase','2d')
  await expect(vue.locator('[data-node-id="a"]')).toHaveAttribute('aria-pressed','true')
  await expect(vue.locator('[data-node-id="refund"]')).toBeVisible()
  expect((await log()).commits).toHaveLength(1)
  expect(errors).toEqual([])
})
