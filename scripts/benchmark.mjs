// Run the same browser scenario as CI, with 8,333 concepts and 1,667 tables.
import { spawnSync } from 'node:child_process'
import { cpus, platform } from 'node:os'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium, firefox, webkit } from '@playwright/test'

const { values } = parseArgs({
  options: {
    runs: { type: 'string', default: '5' },
    stream: { type: 'boolean', default: false },
    sync: { type: 'boolean', default: false },
    browser: { type: 'string', default: 'chromium' },
  },
})
const runs = Number(values.runs)
if (!Number.isSafeInteger(runs) || runs < 1 || runs > 30) throw new Error('Use --runs with a number from 1 to 30.')
if (values.sync && !values.stream) throw new Error('Use --sync with --stream.')
const browser = values.browser
if (!['chromium', 'firefox', 'webkit'].includes(browser)) throw new Error('Use --browser chromium, firefox or webkit.')
const root = fileURLToPath(new URL('../', import.meta.url))
const channel = browser === 'chromium' ? process.env.PLAYWRIGHT_CHANNEL : undefined
const instance = await ({ chromium, firefox, webkit })[browser].launch({ channel })
const version = instance.version()
await instance.close()
console.log(`Running ${runs} × 10,000 nodes with ${channel || browser} ${version}`)
const run = spawnSync(process.execPath, [
  fileURLToPath(import.meta.resolve('@playwright/test/cli')), 'test', values.stream ? 'e2e/stream.spec.ts' : 'e2e/incremental.spec.ts',
  '--browser', browser, '--repeat-each', String(runs), '--reporter=json',
  '--output=node_modules/.cache/benchmark-results' + (values.stream ? '-stream' : ''),
], {
  cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  env: { ...process.env, PLAYWRIGHT_CHANNEL: channel ?? '', DTJOY_BENCHMARK: '10000', DTJOY_STREAM_SYNC: values.sync ? '1' : '0', PLAYWRIGHT_JSON_OUTPUT_FILE: '' },
})
if (run.error) throw run.error
if (run.status !== 0) {
  console.error(run.stderr, run.stdout.slice(-3000))
  throw new Error('Benchmark failed. Check the browser installation, port and layout assertions.')
}

const report = JSON.parse(run.stdout)
const samples = report.suites.flatMap(s => s.specs).flatMap(s => s.tests).map(test => {
  const attachment = test.results.at(-1)?.attachments.find(file => file.name === 'layout.json')
  if (!attachment?.body) throw new Error('Missing layout measurement')
  return JSON.parse(Buffer.from(attachment.body, 'base64').toString('utf8'))
})
if (samples.length !== runs) throw new Error(`Expected ${runs} browser runs, got ${samples.length}`)
const medianMs = {}
const metrics = values.stream ? {
  replace: s => s.replace.ms, replaceP95: s => s.replace.p95, patch: s => s.patch.ms, patchP95: s => s.patch.p95,
  singleQueries: s => s.single.ms, buildIndex: s => s.lookup.buildMs, indexedQueries: s => s.lookup.ms,
  insertChain: s => s.chain.ms, verifyReport: s => s.restore.ms,
  normalize: s => s.chain.timings.normalize, project: s => s.chain.timings.project,
  layout: s => s.chain.timings.layout, model: s => s.chain.timings.model, render: s => s.chain.timings.render,
} : {
  initial: s => s.initial.ms, rename: s => s.rename.ms, insert: s => s.insert.ms, mapping: s => s.mapping.ms,
}
for (const [key, get] of Object.entries(metrics)) {
  const times = samples.map(get).sort((a, b) => a - b)
  if (!times.every(Number.isFinite)) throw new Error('Invalid measurement: ' + key)
  medianMs[key] = Number(((times[Math.floor((runs - 1) / 2)] + times[Math.floor(runs / 2)]) / 2).toFixed(1))
}
const file = values.sync ? 'benchmark-stream-sync-10000.json' : values.stream ? 'benchmark-stream-10000.json' : 'benchmark-10000.json'
const insertions = values.stream ? samples.filter(s => s.chain.longTasksMs !== null) : []
const summary = values.stream ? {
  cooperative: !values.sync,
  observedRuns: insertions.length,
  runsWithoutLongTasks: insertions.filter(s => !s.chain.longTasksMs.length).length,
  longestTaskMs: insertions.length ? Math.max(0, ...insertions.flatMap(s => s.chain.longTasksMs)) : null,
} : undefined
const output = new URL('../artifacts/' + file, import.meta.url)
mkdirSync(new URL('./', output), { recursive: true })
const result = { browser: channel || browser, version, platform: platform(), cpu: cpus()[0]?.model, runs, medianMs, summary, samples }
writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
console.table(medianMs)
if (summary) console.log('Insertions', summary)
console.log('Saved artifacts/' + file)
