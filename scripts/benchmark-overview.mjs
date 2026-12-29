// Benchmark the packaged, offline consumer without a dev server or React development overhead.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { cpus, platform } from 'node:os'
import { parseArgs } from 'node:util'
import { chromium, firefox, webkit } from '@playwright/test'

const {values} = parseArgs({options:{
  runs:{type:'string',default:'5'}, browser:{type:'string',default:'chromium'},
}})
const runs = Number(values.runs)
if (!Number.isInteger(runs) || runs < 1 || runs > 30) throw new RangeError('Expected 1 to 30 runs')
if (!['chromium','firefox','webkit'].includes(values.browser)) throw new Error('Unknown browser')
const {version} = JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'))
const tag = version.split('.').slice(0,2).join('.')
const pageURL = new URL('../artifacts/dtjoy-components-'+tag+'.html#scale',import.meta.url)
const target = new URL('../artifacts/overview-'+values.browser+'-'+tag+'.json',import.meta.url)
const channel = values.browser === 'chromium' ? process.env.PLAYWRIGHT_CHANNEL : undefined
const browser = await ({chromium,firefox,webkit})[values.browser].launch({channel})
const viewport = {width:1440,height:900}
const results = []
const modes = ['domain','layered','grid','tree','force','radial']
try {
  for (let i=0; i<runs; i++) {
    const page = await browser.newPage({offline:true,viewport,deviceScaleFactor:1})
    const problems = []
    page.on('pageerror',e=>problems.push(e.message))
    page.on('request',req=>{ if (!/^(file|blob|data):/.test(req.url())) problems.push(req.url()) })
    await page.goto(pageURL.href)
    const panel = page.locator('.lg-metrics[data-metrics]')
    for (const mode of modes) {
      if(mode!=='domain') await page.getByLabel('全图布局').selectOption(mode)
      await panel.waitFor()
      const metrics = JSON.parse(await panel.getAttribute('data-metrics'))
      assert.equal(metrics.engine, mode==='domain'?'preset':'worker')
      assert.ok(metrics.elapsed>=0)
      assert.equal(metrics.visibleNodes,10000)
      assert.equal(metrics.drawnEdges,30000)
      assert.ok(metrics.zoom > 0 && metrics.layoutMs >= 0 && metrics.drawMs >= 0)
      assert.equal(await page.locator('.eco-surface canvas').count(),1)
      results.push({run:i+1,mode,...metrics})
    }
    await page.getByRole('button',{name:'定位节点'}).click()
    await page.waitForFunction(() => {
      const stats = document.querySelector('.lg-metrics')?.dataset.metrics
      return stats && JSON.parse(stats).visibleNodes < 10000
    })
    const closeup = JSON.parse(await panel.getAttribute('data-metrics'))
    assert.ok(closeup.visibleNodes > 0)
    results.push({run:i+1,mode:'radial-focus',...closeup})
    assert.deepEqual(problems,[])
    await page.close()
  }
  const median = values => {
    const sorted = values.sort((a,b)=>a-b)
    return +((sorted[Math.floor((runs-1)/2)] + sorted[Math.floor(runs/2)])/2).toFixed(2)
  }
  const summary = [...modes,'radial-focus'].map(mode=>{
    const rows = results.filter(r=>r.mode===mode)
    return {mode,visible:median(rows.map(r=>r.visibleNodes)),edges:median(rows.map(r=>r.drawnEdges)),
      engine:rows[0].engine,workerWallMs:median(rows.map(r=>r.elapsed)),sceneMs:median(rows.map(r=>r.layoutMs)),drawMs:median(rows.map(r=>r.drawMs))}
  })
  const report = {
    package:version,engine:channel||values.browser,browser:browser.version(),platform:platform(),
    cpu:cpus()[0]?.model,viewport,runs,deviceScaleFactor:1,
    note:'Median times in ms. Worker wall time includes input indexing, worker creation and communication. Scene preparation and draw report CPU time. Domain uses preset positions. Focus reuses the prior radial layout. No input generation, React mount, GPU presentation or FPS is measured.',
    summary,results,
  }
  await writeFile(target,JSON.stringify(report,null,2)+'\n')
  console.table(summary)
  console.log(target.href)
} finally {await browser.close()}
