import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { compareImpact, readImpactReport } from '@dtjoy-graph/core/headless'

const dir = import.meta.dirname
const load = name => JSON.parse(readFileSync(join(dir, name), 'utf8'))
const sample = ['before.json', 'after.json', 'rules.json']
const run = (...args) => spawnSync(process.execPath, ['impact.mjs', ...args], { cwd: dir, encoding: 'utf8' })

function temporary(t) {
  const folder = mkdtempSync(join(tmpdir(), 'headless-review-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return name => join(folder, name)
}

test('a changed relation also changes the evidence for the dashboard', () => {
  const cli = run(...sample)
  assert.equal(cli.status, 0, cli.stderr)
  assert.deepEqual(JSON.parse(cli.stdout), {
    root: 'payments',
    before: { revision: 'catalog-42', count: 2 },
    after: { revision: 'catalog-43', count: 2 },
    added: [], removed: [], changed: ['billing', 'sales_dashboard'], unchangedCount: 0,
  })
})

test('CI receives a review file even when the evidence change fails the check', t => {
  const file = temporary(t)('review.json')
  const cli = run(...sample, '--report', file, '--fail-on-change')
  assert.equal(cli.status, 1, cli.stderr)
  const review = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(review.format, 'impact-review-v1')
  const rules = load('rules.json')
  const before = readImpactReport(review.before, load('before.json'), rules.beforeRevision)
  const after = readImpactReport(review.after, load('after.json'), rules.afterRevision)
  assert.deepEqual(before.query, rules.query)
  assert.deepEqual(after.query, rules.query)
  assert.deepEqual(review.diff, compareImpact(before.result, after.result))
  assert.deepEqual(review.diff.changed, JSON.parse(cli.stdout).changed)
  assert.doesNotMatch(JSON.stringify(review), /Payment records|Billing service|Sales dashboard/)
})

test('identical inputs pass the gate', () => {
  const cli = run('before.json', 'before.json', 'rules.json', '--fail-on-change')
  assert.equal(cli.status, 0, cli.stderr)
  assert.equal(JSON.parse(cli.stdout).unchangedCount, 2)
})

test('detects additions and removals even if the total stays constant', t => {
  const graph = load('before.json')
  graph.nodes.find(n => n.id === 'sales_dashboard').id = 'other_dashboard'
  graph.relations.find(r => r.source === 'sales_dashboard').source = 'other_dashboard'
  const file = temporary(t)('new.json')
  writeFileSync(file, JSON.stringify(graph))
  const cli = run('before.json', file, 'rules.json', '--fail-on-change')
  assert.equal(cli.status, 1, cli.stderr)
  const summary = JSON.parse(cli.stdout)
  assert.deepEqual(summary.added, ['other_dashboard'])
  assert.deepEqual(summary.removed, ['sales_dashboard'])
  assert.deepEqual(summary.changed, [])
})

test('truncated evidence fails without emitting a partial review', t => {
  const file = temporary(t)
  const rules = load('rules.json')
  rules.query.maxHops = 1
  writeFileSync(file('limited.json'), JSON.stringify(rules))
  const cli = run('before.json', 'after.json', file('limited.json'), '--report', file('review.json'))
  assert.equal(cli.status, 2, cli.stderr)
  assert.match(cli.stderr, /truncated/)
  assert.equal(cli.stdout, '')
  assert.equal(existsSync(file('review.json')), false)
})

test('an output path pointing at an input leaves it intact', t => {
  const file = temporary(t)('input.json')
  const original = JSON.stringify(load('before.json'))
  writeFileSync(file, original)
  const cli = run(file, 'after.json', 'rules.json', '--report', file)
  assert.equal(cli.status, 2, cli.stderr)
  assert.equal(cli.stdout, '')
  assert.equal(readFileSync(file, 'utf8'), original)
})
