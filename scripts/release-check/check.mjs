import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { packageNames } from '../pack-packages.mjs'
import { readEvidence, stepEnvironment } from './evidence.mjs'
import { runTool } from '../run-tool.mjs'

export function releaseSteps(offline, allBrowsers = false, channel = 'chromium') {
  const browser = ['pnpm', 'exec', 'playwright', 'test', '--workers=2', '--reporter=line,json']
  const extra = allBrowsers ? ['chromium', 'firefox', 'webkit'].filter(engine => engine !== channel) : []
  const cache = offline ? ['--offline'] : []
  return [
    ['inventory', 'node', 'scripts/check-source.mjs', '--git'],
    ['install', 'pnpm', 'install', '--frozen-lockfile', ...cache],
    ['peers', 'pnpm', 'peers', 'check'],
    ['source-tests', 'pnpm', 'test:source'],
    ['package-types', 'pnpm', 'typecheck:packages'],
    ['build-and-test', 'pnpm', 'check'],
    ['consumers', 'pnpm', 'check:consumer', ...cache],
    ['packages', 'pnpm', 'check:packages', ...cache],
    ['guide-apps', 'pnpm', 'check:guide-apps', ...(allBrowsers ? ['--all-browsers'] : []), ...cache],
    ['declarations', 'pnpm', 'check:types-compat', '--strict', '--ts', '5.4,5.6,7.0', '--three', '0.187', ...cache],
    ['examples-data', 'node', 'docs/research/verify-roadmap.mjs'],
    // pnpm check already built all packages and the demo.
    ['docs-assets', 'node', 'scripts/docs-assets.mjs'],
    ['docs-build', 'pnpm', '--filter', '@dtjoy-graph/docs', 'build'],
    ['docs-links', 'node', 'scripts/docs-links.mjs'],
    ['browser', ...browser],
    ...extra.map(engine => ['browser-' + engine, ...browser, '--browser=' + engine]),
    ['docs-browser', 'pnpm', 'docs:check'],
  ]
}

export function packageInventory(cwd) {
  const list = ['.', ...packageNames.map(name => 'packages/' + name)].map(folder => {
    const { name, version, private: isPrivate } = JSON.parse(readFileSync(join(cwd, folder, 'package.json'), 'utf8'))
    return { name, version, private: isPrivate === true }
  })
  for (const pkg of list) {
    if (pkg.version !== list[0].version) throw new Error('Mismatched package version for ' + pkg.name)
  }
  return list
}

/** Record the failing stage before propagating its nonzero exit. Never copy
 * tool stdout, environment values, private URLs or local paths into the report. */
export function runChecks(report, persist, options, execute = runTool) {
  for (const [id, command, ...args] of releaseSteps(report.offline, report.allBrowsers, report.browser)) {
    const step = { id, status: 'failed' }
    report.steps.push(step)
    const started = performance.now()
    try {
      console.log('\n[verify:release] ' + id)
      const env = stepEnvironment(id, options.cwd, options.env)
      execute(command, args, { ...options, env, stdio: 'inherit' })
      const evidence = readEvidence(id, options.cwd)
      if (evidence) step.evidence = evidence
      step.status = 'passed'
    } finally {
      step.durationMs = Math.round(performance.now() - started)
      persist()
    }
  }
}
