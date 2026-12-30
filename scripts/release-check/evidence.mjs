import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// All intermediate files stay in the temporary checkout. Only summary
// fields belong in the final report, never test logs, source or stack traces.
const summaries = new Set(['consumers', 'guide-apps', 'declarations', 'docs-links', 'docs-browser'])

export function recordEvidence(id, summary) {
  if (!summaries.has(id) || process.env.DTJOY_RELEASE_STEP !== id) return
  mkdirSync('artifacts', { recursive: true })
  writeFileSync(join('artifacts', id + '.json'), JSON.stringify(summary))
}

export function stepEnvironment(id, cwd, env) {
  const result = { ...env, DTJOY_RELEASE_STEP: id }
  if (id === 'browser' || id.startsWith('browser-')) {
    result.PLAYWRIGHT_JSON_OUTPUT_FILE = join(cwd, 'artifacts', id + '.json')
    // A local Chrome/Edge channel applies only to the primary browser and docs.
    if (id !== 'browser') delete result.PLAYWRIGHT_CHANNEL
  }
  return result
}

export function readEvidence(id, cwd) {
  const read = () => JSON.parse(readFileSync(join(cwd, 'artifacts', id + '.json'), 'utf8'))
  if (summaries.has(id)) return read()
  if (id === 'build-and-test') {
    const result = read()
    return testCounts(result.numPassedTests, result.numFailedTests, result.numPendingTests, result.numTodoTests)
  }
  if (id === 'browser' || id.startsWith('browser-')) {
    const report = read()
    const { expected, unexpected, skipped, flaky } = report.stats
    const counts = testCounts(expected, unexpected, skipped, flaky)
    if (id !== 'browser') {
      const primary = JSON.parse(readFileSync(join(cwd, 'artifacts/browser.json'), 'utf8'))
      const names = cases(primary)
      const extra = cases(report, id.slice('browser-'.length))
      if (names.length !== extra.length || names.some((name, index) => name !== extra[index])) {
        throw new Error('Browser engines must run the same test cases')
      }
    }
    return counts
  }
}

// Playwright spec ids vary by project. Compare source locations and title
// paths in memory, and keep only the counts in the portable release report.
function cases(report, engine) {
  const names = []
  function visit(suite, parents) {
    const path = [...parents, suite.title]
    for (const spec of suite.specs) {
      for (const test of spec.tests) {
        if ((engine && test.projectName !== engine) || test.status !== 'expected' ||
            test.results.length !== 1 || test.results[0].status !== 'passed') {
          throw new Error('Expected one successful run on the requested browser engine')
        }
        names.push(JSON.stringify([spec.file, spec.line, spec.column, ...path, spec.title]))
      }
    }
    for (const nested of suite.suites ?? []) visit(nested, path)
  }
  for (const suite of report.suites) visit(suite, [])
  if (names.length !== report.stats.expected) throw new Error('Browser case count does not match the summary')
  return names.sort()
}

function testCounts(passed, failed, skipped, other) {
  if (!Number.isSafeInteger(passed) || passed < 1 || failed !== 0 || skipped !== 0 || other !== 0) {
    throw new Error('Expected a non-empty suite with no failures, skips, pending or flaky tests')
  }
  return { passed }
}
