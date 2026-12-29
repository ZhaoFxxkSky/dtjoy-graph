import { expect, test } from '@playwright/test'
import { openGraph } from './fixtures/open-graph'

for (const framework of ['react','vue']) {
  test(framework + ' keeps focus, geometry and active alerts through batches and late messages', async ({page}) => {
    const {graph,card,errors} = await openGraph(page,framework,'live-metrics')
    await graph.locator('.ec-zoom-in').click()
    await card.press('Enter')
    const input = graph.getByLabel('Note')
    await input.fill('unsubmitted')
    const before = await page.evaluate(() => window.live.state())
    const line = graph.locator('.ec-link')
    const d = await line.getAttribute('d')
    await page.evaluate(() => window.live.update([
      {id:'a',seq:1,value:83,tone:'success'},
      {id:'b',seq:1,value:4,tone:'success'},
      {id:'a',seq:2,label:'P95',value:235,tone:'warning'},
    ]))
    await expect(card.locator('.ec-business-value')).toHaveText('235')
    await expect(card.locator('.ec-badge')).toHaveText('v2')
    await expect(input).toHaveAttribute('placeholder','235')
    await expect(card).toHaveAccessibleName(/Warn.*P95 235/)
    const animations = () => card.locator('.ec-card').evaluate(el => el.getAnimations().map(a => a.startTime))
    await expect.poll(animations).toEqual([expect.any(Number)])
    const starts = await animations()
    await page.evaluate(() => {
      for (let i=3; i<=50; i++) window.live.update([{id:'a',seq:i,value:210+i,tone:'warning'}])
      window.live.update([{id:'a',seq:49,value:0,tone:'success'}])
    })
    await expect(card.locator('.ec-business-value')).toHaveText('260')
    expect(await animations()).toEqual(starts)
    await expect(line).toHaveAttribute('d',d!)
    await expect(input).toBeFocused()
    await expect(input).toHaveValue('unsubmitted')
    expect(await page.evaluate(() => window.live.state())).toEqual(before)
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.evaluate(() => window.live.update([{id:'a',seq:51,value:403,tone:'danger'}]))
    await expect(card).toHaveAttribute('data-metric-tone','danger')
    expect(await animations()).toEqual([])
    await page.evaluate(() => window.live.update([{id:'a',seq:52,value:null}]))
    await expect(card.locator('.ec-business')).toHaveCount(0)
    await expect(graph.locator('.ec-business-value')).toHaveText('4')
    expect(errors).toEqual([])
  })

  test(framework + ' uses live labels in WebGL without rebuilding layout or resetting the camera', async ({page}) => {
    await page.addInitScript(() => {
      window.labels = []
      const original = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (...args: Parameters<typeof original>) {
        if (args[0].includes('Order')) window.labels.push(args[0])
        return original.apply(this,args)
      }
    })
    const {graph,card,space,flat,errors} = await openGraph(page,framework,'live-metrics')
    await card.press('Enter')
    await space.click()
    await expect(graph).toHaveAttribute('data-phase','3d',{timeout:12000})
    const before = await page.evaluate(() => window.live.state())
    expect(before.view?.selectedIds).toEqual(['a'])
    expect(before.layouts).toBeGreaterThan(0)
    await page.evaluate(() => window.live.update([{id:'a',seq:5,value:378,label:'P95',tone:'danger'}]))
    await expect.poll(() => page.evaluate(() => window.labels)).toContain('Order · P95 378')
    const after = await page.evaluate(() => window.live.state())
    expect(after.layouts).toBe(before.layouts)
    for (const key of ['position','target'] as const) {
      for (let i=0; i<3; i++) {
        expect(after.view!.camera3d![key][i]).toBeCloseTo(before.view!.camera3d![key][i],10)
      }
    }
    await flat.click()
    await page.evaluate(() => window.live.update([{id:'a',seq:6,value:27,label:'P95',tone:'success'}]))
    await expect(graph).toHaveAttribute('data-phase','2d')
    await expect(card.locator('.ec-business-value')).toHaveText('27')
    await expect(card).toHaveAttribute('aria-pressed','true')
    expect((await page.evaluate(() => window.live.state())).positions).toEqual(before.positions)
    expect(errors).toEqual([])
  })
}
