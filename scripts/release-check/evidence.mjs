import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// All intermediate files stay in the temporary checkout. Only summary
// fields belong in the final report, never test logs, source or stack traces.
const summaries = new Set(['consumers', 'declarations', 'docs-links', 'docs-browser'])

export function recordEvidence(id, summary) {
  if (!summaries.has(id) || process.env.DTJOY_RELEASE_STEP !== id) return
  mkdirSync('artifacts', { recursive: true })
  writeFileSync(join('artifacts', id + '.json'), JSON.stringify(summary))
}

export function stepEnvironment(id, cwd, env) {
  const result = { ...env, DTJOY_RELEASE_STEP: id }
  if (id === 'browser') result.PLAYWRIGHT_JSON_OUTPUT_FILE = join(cwd, 'artifacts', 'browser.json')
  return result
}

export function readEvidence(id, cwd) {
  const read = () => JSON.parse(readFileSync(join(cwd, 'artifacts', id + '.json'), 'utf8'))
  if (summaries.has(id)) return read()
  if (id === 'build-and-test') {
    const result = read()
    return testCounts(result.numPassedTests, result.numFailedTests, result.numPendingTests, result.numTodoTests)
  }
  if (id === 'browser') {
    const { expected, unexpected, skipped, flaky } = read().stats
    return testCounts(expected, unexpected, skipped, flaky)
  }
}

function testCounts(passed, failed, skipped, other) {
  if (!Number.isSafeInteger(passed) || passed < 1 || failed !== 0 || skipped !== 0 || other !== 0) {
    throw new Error('Expected a non-empty suite with no failures, skips, pending or flaky tests')
  }
  return { passed }
}
