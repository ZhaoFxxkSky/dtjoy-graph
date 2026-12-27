import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { compareImpact, createImpactReport } from '@dtjoy-graph/core/headless'

const usage = 'node impact.mjs before.json after.json rules.json [--report review.json] [--fail-on-change]'

function load(path) {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '')
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('Invalid JSON in ' + path)
  }
}

function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      report: { type: 'string' },
      'fail-on-change': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) {
    console.log(usage)
    return 0
  }
  if (positionals.length !== 3 || values.report === '') throw new Error(usage)

  const [beforePath, afterPath, rulesPath] = positionals
  const { beforeRevision, afterRevision, query } = load(rulesPath)
  const allowed = ['root', 'direction', 'types', 'maxHops', 'maxResults']
  if (!query || Object.keys(query).some(key => !allowed.includes(key))) throw new Error('Invalid query in rules file')

  const before = createImpactReport(load(beforePath), query, beforeRevision)
  const after = createImpactReport(load(afterPath), query, afterRevision)
  const diff = compareImpact(before.result, after.result)
  if (values.report !== undefined) {
    const review = { format: 'impact-review-v1', before, after, diff }
    // Exclusive creation also protects inputs if the output path aliases one of them.
    writeFileSync(values.report, JSON.stringify(review, null, 2) + '\n', { flag: 'wx' })
  }

  const { added, removed, changed, unchanged } = diff
  console.log(JSON.stringify({
    root: query.root,
    before: { revision: beforeRevision, count: before.result.hits.length },
    after: { revision: afterRevision, count: after.result.hits.length },
    added, removed, changed, unchangedCount: unchanged.length,
  }, null, 2))
  return values['fail-on-change'] && (added.length || removed.length || changed.length) ? 1 : 0
}

try {
  process.exitCode = main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
