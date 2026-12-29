// Canvas command submission on a fixed grid. No dev server, worker, network or layout randomness.
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { sourceAliases } from './source-entries.ts'

const bundle = await build({
  configFile: false, logLevel: 'silent',
  resolve: { alias: sourceAliases },
  build: {
    lib: { entry: resolve('packages/core/src/bindings/overview-scene.ts'), name: 'Overview', formats: ['iife'] },
    target: 'es2022', write: false, minify: true,
  },
})
const code = [bundle].flat()[0].output.find(file => file.type === 'chunk').code
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
try {
  const page = await browser.newPage({ offline: true, deviceScaleFactor: 1, viewport: { width: 1200, height: 800 } })
  await page.addScriptTag({ content: code })
  for (const count of [10000, 50000]) {
    const result = await page.evaluate(async count => {
      const { drawScene, fitScene, makeScene, nearest, updateNames } = globalThis.Overview
      const size = { width: 1200, height: 800 }
      const canvas = Object.assign(document.createElement('canvas'), size)
      document.body.replaceChildren(canvas)
      const ctx = canvas.getContext('2d')
      const width = count === 10000 ? 100 : 250
      const positions = new Map()
      const relations = []
      const nodes = Array.from({ length: count }, (_, i) => {
        const id = String(i), col = i % width, row = Math.floor(i / width)
        positions.set(id, { x: col * 60, y: row * 60 })
        const dx = col + 1 === width ? -1 : 1
        const dy = i + width >= count ? -width : width
        for (const offset of [dx, dy, dx + dy]) relations.push({ source: id, target: String(i + offset) })
        return { id, layer: 'l', label: 'Node ' + id }
      })
      const props = { data: { layers: [{ id: 'l' }], nodes, relations }, positions }
      const scene = makeScene(props)
      updateNames(scene, props)
      const fit = fitScene(scene, size)
      const median = values => +values.sort((a,b) => a - b)[Math.floor(values.length / 2)].toFixed(3)
      const runs = []
      for (const mode of ['fit', 'limited', 'pan', 'panNoLabels']) {
        const overview = mode === 'fit' || mode === 'limited'
        const settings = { ...props, showLabels: mode !== 'panNoLabels', lod: mode === 'limited' ? { maxEdges: 2000 } : undefined }
        const times = []
        let frame, camera
        for (let step = -3; step < (overview ? 7 : 21); step++) {
          await new Promise(resolve => requestAnimationFrame(resolve))
          camera = overview ? fit : { zoom: 1.2, x: 600 - width * 36 + step * 6, y: 400 - count / width * 36 + step * 3 }
          frame = drawScene(ctx, scene, size, camera, settings)
          if (step >= 0) times.push(frame.drawMs)
        }
        const { visibleNodes, drawnEdges, drawnLabels, nodeCandidates = count, edgeCandidates = relations.length } = frame
        runs.push({ mode, medianMs: median(times), visibleNodes, drawnEdges, drawnLabels, nodeCandidates, edgeCandidates })
      }
      const hits = []
      let checksum = 0
      for (let j = 0; j < 9; j++) {
        const start = performance.now()
        for (let i = 0; i < 500; i++) {
          const id = nearest(scene, { x: 600 - width * 36, y: 400 - count / width * 36, zoom: 1.2 }, i * 37 % 1200, i * 83 % 800, 10)
          if (id !== undefined) checksum += Number(id)
        }
        if (j) hits.push(performance.now() - start)
      }
      return { count, layoutMs: +scene.layoutMs.toFixed(2), runs, hit500MedianMs: median(hits), checksum }
    }, count)
    console.log(JSON.stringify({ browser: browser.version(), ...result }))
  }
} finally {
  await browser.close()
}
