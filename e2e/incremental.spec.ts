import { expect, test } from '@playwright/test'
import type { Strata, StrataData } from 'dtjoy-graph'

test.use({ reducedMotion: 'reduce' })

const large = process.env.DTJOY_BENCHMARK === '10000'
const concepts = large ? 8333 : 3000
const total = concepts + Math.round(concepts / 5)

test(`${total} 个节点复用坐标、插入相邻表，映射变化时回到 Worker 全量布局`, async ({ page }, testInfo) => {
  if (large) test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`/?lang=zh&stress=${concepts}&worker=1&layout=force`)
  await page.waitForFunction(() => (window as unknown as { strata?: Strata }).strata?.layoutInfo?.pending === false)
  const result = await page.evaluate(async () => {
    const { strata } = window as unknown as { strata: Strata }
    const positions = () => (strata as unknown as {
      core: { model: { layout: { nodes: Map<string, { x: number; z: number }> } } }
    }).core.model.layout.nodes
    const initial = strata.layoutInfo
    const old = Array.from(positions(), ([id, { x, z }]) => ({ id, x, z }))
    const update = async (data: StrataData) => {
      const issues = strata.setData(data)
      await strata.ready()
      const nodes = positions()
      const moved = old.filter(p => nodes.get(p.id)?.x !== p.x || nodes.get(p.id)?.z !== p.z).length
      return { ...strata.layoutInfo, moved, issues: issues.length }
    }
    const data = structuredClone(strata.data!)
    const table = data.nodes.find(n => n.id === 't0')!
    table.label = 'renamed'
    const rename = await update(data)
    const more = structuredClone(data)
    more.nodes.push({ ...table, id: 'extra', label: 'New table' })
    more.relations.push({ source: 'extra', target: 't0', type: 'fk' })
    const insert = await update(more)
    const changed = structuredClone(more)
    changed.relations.push({ source: 'n0', target: 'extra', type: 'maps-to' })
    const mapping = await update(changed)
    return { initial, rename, insert, mapping }
  })
  await testInfo.attach('layout.json', { body: JSON.stringify(result), contentType: 'application/json' })
  console.log('layout', JSON.stringify(result))
  expect(result.initial).toMatchObject({ nodes: total, strategy: 'full', worker: true })
  expect(result.rename).toMatchObject({ nodes: total, strategy: 'reuse', worker: false, moved: 0, issues: 0 })
  expect(result.insert).toMatchObject({ nodes: total + 1, strategy: 'insert', worker: false, moved: 0, issues: 0 })
  expect(result.mapping).toMatchObject({ nodes: total + 1, strategy: 'full', reason: 'mappings', worker: true, issues: 0 })
  for (const info of Object.values(result)) expect(info?.error).toBeUndefined()
  expect(errors).toEqual([])
})
