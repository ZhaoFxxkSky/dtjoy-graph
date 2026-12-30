// Exercise the production documentation without starting Vite or a public server.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { chromium, expect } from '@playwright/test'
import { recordEvidence } from './release-check/evidence.mjs'
import { base, dist } from './docs-smoke/paths.mjs'
import {
  home, choosing, exampleIndex, reference, strata, canvas, graph, overview, analysis, sync, layout, folding,
  searchGuide, filterGuide, bookmarkGuide, selectionGuide, edgeEditingGuide, nodeActionsGuide,
  liveMetricsGuide,
} from './docs-smoke/pages.mjs'
import { directory, dataGuide, fields, problems, importJson } from './docs-smoke/navigation.mjs'
import { playground } from './docs-smoke/playground.mjs'
import {
  businessGuide, portsGuide, packageGuide, installation, quickStart, workspaceGuide, sharingGuide, designGuide, pluginGuide, expansionGuide, containerGuide, sessionGuide, versionGuide,
} from './docs-smoke/guides.mjs'

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
  '.png': 'image/png',
}
// Only serve regular files from the build. No request path is passed to the filesystem.
const files = new Map()
async function inventory(folder) {
  for (const entry of await readdir(join(dist, folder), { withFileTypes: true })) {
    const file = folder + entry.name
    if (entry.isDirectory()) await inventory(file + '/')
    else if (entry.isFile()) files.set(base + file, join(dist, file))
  }
}
await inventory('')
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
    const file = files.get(path.endsWith('/') ? path + 'index.html' : path)
    if (!file || req.method !== 'GET') return res.writeHead(404).end()
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(400).end()
  }
})

const checks = {
  '': home, 'playground': playground, 'components/strata': strata,
  'components/canvas': canvas, 'components/overview': overview, 'components/graph': graph,
  'guide/index': directory, 'data.zh-CN': dataGuide, 'guide/import-json': importJson,
  'reference/fields': fields, 'reference/issues': problems,
  'guide/choosing': choosing, 'examples/index': exampleIndex, 'reference/index': reference,
  'examples/analysis': analysis, 'examples/sync': sync,
  'guide/layout': layout, 'guide/folding': folding, 'guide/search': searchGuide, 'guide/filtering': filterGuide,
  'guide/bookmarks': bookmarkGuide, 'guide/business-cards': businessGuide,
  'guide/ports': portsGuide,
  'guide/graph-plugins': pluginGuide,
  'guide/graph-expansion': expansionGuide,
  'guide/graph-containers': containerGuide,
  'guide/canvas-design': designGuide,
  'guide/selection': selectionGuide,
  'guide/edge-editing': edgeEditingGuide,
  'guide/node-actions': nodeActionsGuide,
  'guide/live-metrics': liveMetricsGuide,
  'guide/sharing': sharingGuide,
  'guide/workspaces': workspaceGuide,
  'guide/workspace-session': sessionGuide,
  'guide/workspace-versions': versionGuide,
  'guide/packages': packageGuide,
  'guide/installation': installation,
  'guide/quick-start': quickStart,
}
let browser
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
  const page = await browser.newPage({ acceptDownloads: true })
  page.setDefaultTimeout(10_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
  })
  const widths = [1366, 375]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 850 })
    for (const [path, check] of Object.entries(checks)) {
      const url = origin + base + (path ? path + '.html' : '')
      console.log('Checking', width, url)
      assert.equal((await page.goto(url)).status(), 200, url)
      await page.evaluate(() => document.fonts.ready.then(() => {}))
      await check(page)
      if (width === 375) {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        assert.ok(overflow <= 1, url + ' overflows by ' + overflow + 'px')
      }
      assert.deepEqual(errors, [], url)
    }
  }
  // A device without WebGL should still have access to the demo source and guide.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...options) {
      return type.includes('webgl') ? null : getContext.call(this, type, ...options)
    }
  })
  await page.goto(origin + base + 'components/strata.html')
  const fallback = page.locator('.strata-demo .fallback')
  await expect(fallback).toContainText('WebGL 2')
  await expect(page.locator('.strata-demo button').first()).toBeDisabled()
  const source = page.locator('.vp-doc details').first()
  await source.locator('summary').click()
  await expect(source.locator('pre').first()).toBeVisible()
  await page.goto(origin + base + 'examples/analysis.html')
  const scene = page.locator('.dg-graph')
  await scene.getByRole('button', {name:'3D 分层'}).click()
  await expect(scene.getByRole('alert')).toContainText('WebGL')
  await expect(scene.getByRole('button', {name:'2D 拓扑'})).toHaveAttribute('aria-pressed','true')
  await page.locator('.case-stage [data-node-id="price"]').click()
  await expect(page.locator('.case-focus')).toContainText('计价服务')
  assert.deepEqual(errors, [], 'WebGL fallback')
  recordEvidence('docs-browser', {
    base, browserVersion: browser.version(), widths, pagesPerWidth: Object.keys(checks).length, webglFallback: true,
  })
  console.log('Documentation smoke checks passed at desktop and mobile widths, including WebGL fallback')
} finally {
  try {
    await browser?.close()
  } finally {
    server.closeAllConnections()
    server.close()
  }
}
