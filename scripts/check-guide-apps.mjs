import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { chromium, firefox, webkit } from '@playwright/test'
import { packageArchives, packPackages } from './pack-packages.mjs'
import { recordEvidence } from './release-check/evidence.mjs'
import { buildGuideApp } from './release-check/guide-app.mjs'
import { verifyGuideApp } from './release-check/guide-browser.mjs'

const args = process.argv.slice(2)
if (args.some(arg => !['--offline', '--all-browsers'].includes(arg))) {
  throw new Error('Usage: pnpm check:guide-apps [--offline] [--all-browsers]')
}
const channel = process.env.PLAYWRIGHT_CHANNEL || undefined
const engines = new Map([[channel || 'chromium', chromium]])
if (args.includes('--all-browsers')) {
  for (const engine of [chromium, firefox, webkit]) engines.set(engine.name(), engine)
}
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const { devDependencies: deps, version } = read('package.json')
const consumers = [
  { vue: deps.vue },
  { react: '18.3.1', 'react-dom': '18.3.1' },
  { react: deps.react, 'react-dom': deps['react-dom'] },
]
const parent = realpathSync(tmpdir())
const dir = mkdtempSync(join(parent, 'dtjoy-guide-apps-'))
try {
  const archives = new Map()
  const dest = join(dir, 'archives')
  await packPackages(dest, true)
  for (const { folder, archive } of await packageArchives(true)) {
    const { name } = read(join(folder, 'package.json'))
    archives.set(name, join(dest, archive))
  }
  const options = { dir, version, archives, offline: args.includes('--offline') }
  const apps = []
  for (const peers of consumers) {
    for (const split of [false, true]) {
      apps.push(await buildGuideApp(options, { ...peers, three: deps.three }, split))
    }
  }
  assert.equal(new Set(apps.map(app => app.name)).size, 6)
  const browsers = []
  for (const [name, engine] of engines) {
    const browser = await engine.launch(name === channel ? { channel } : {})
    try {
      let passed = 0
      for (const app of apps) {
        console.log('Checking guide app', app.name, name)
        await verifyGuideApp(browser, app)
        passed++
      }
      browsers.push({ engine: name === channel ? 'primary' : name, version: browser.version(), passed })
    } finally {
      await browser.close()
    }
  }
  const passed = browsers.reduce((total, row) => total + row.passed, 0)
  recordEvidence('guide-apps', { apps: apps.map(app => app.name), browsers, passed })
  console.log('Installed guide applications passed', passed)
} finally {
  if (dirname(realpathSync(dir)) !== parent) throw new Error('Unexpected guide application directory')
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
}
