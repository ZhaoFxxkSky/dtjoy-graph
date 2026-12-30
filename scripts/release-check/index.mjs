import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runTool } from '../run-tool.mjs'
import { packageInventory, runChecks } from './check.mjs'
import { withCleanSource } from './source.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const args = process.argv.slice(2)
if (args.some(arg => !['--offline', '--all-browsers'].includes(arg))) {
  throw new Error('Usage: pnpm verify:release [--offline] [--all-browsers]')
}
const channel = process.env.PLAYWRIGHT_CHANNEL || 'chromium'
const report = {
  schema: 'dtjoy-graph/release-check-v1',
  status: 'running', startedAt: new Date().toISOString(), offline: args.includes('--offline'),
  allBrowsers: args.includes('--all-browsers'),
  platform: process.platform, architecture: process.arch, node: process.version,
  browser: /^(chromium|msedge|chrome)(-(beta|dev|canary))?$/.test(channel) ? channel : 'custom', steps: [],
}
const output = join(root, 'artifacts', 'release-check.json')
mkdirSync(join(root, 'artifacts'), { recursive: true })
function persist() {
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
}

persist()
try {
  withCleanSource(root, ({ cwd, tree, env }) => {
    report.tree = tree
    report.packages = packageInventory(cwd)
    report.pnpm = runTool('pnpm', ['--version'], { cwd, env, encoding: 'utf8' }).trim()
    runChecks(report, persist, { cwd, env })
  })
  report.status = 'passed'
} catch (error) {
  report.status = 'failed'
  console.error(error.message)
  process.exitCode = 1
} finally {
  report.finishedAt = new Date().toISOString()
  persist()
  console.log('Release check ' + report.status + ' · artifacts/release-check.json')
}
