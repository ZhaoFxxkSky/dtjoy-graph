// Run against the built public entry. Generate edits and verify snapshots outside the timed regions.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { cpus, platform } from 'node:os'
import { parseArgs } from 'node:util'
import { createGraphEditor, createWorkspacePatchStore } from 'dtjoy-graph/headless'

const { values } = parseArgs({ options: { runs: { type: 'string', default: '5' } } })
const runs = Number(values.runs)
if (!Number.isInteger(runs) || runs < 1 || runs > 30) throw new RangeError('Expected 1 to 30 runs')
const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const tag = version.split('.').slice(0, 2).join('.')
const target = new URL('../artifacts/patch-' + tag + '.json', import.meta.url)
const nodeCount = 10_000, batchSize = 25, warmup = 10, measured = 100
const data = {
  version: 2, layers: [{ id: 'S', name: 'Services' }],
  nodes: Array.from({ length: nodeCount }, (_, i) => ({
    id: String(i), label: 'Service' + i, layer: 'S', attrs: { state: 'ok' },
  })),
  relations: Array.from({ length: nodeCount * 3 }, (_, i) => {
    const source = Math.floor(i / 3)
    return { id: 'e' + i, source: String(source), target: String((source + i % 3 + 1) % nodeCount) }
  }),
}
const batches = Array.from({ length: warmup + measured }, (_, i) =>
  Array.from({ length: batchSize }, (_, j) => ({
    type: 'updateNode', id: String((i * 187 + j * 51) % nodeCount),
    changes: { label: 'batch' + i, attrs: { p95: 1 + i } },
  })))
const latest = new Map(batches.flat().map(({ id, changes }) => [id, changes]))
const untouched = data.nodes.findIndex(n => !latest.has(n.id))
assert.ok(untouched >= 0)

function measure(method, run) {
  const patch = method === 'patch'
  const store = patch ? createWorkspacePatchStore(data) : createGraphEditor(data, { historyLimit: 0 })
  const start = store.data
  const metadataMs = []
  function commit(edit, revision) {
    const t = performance.now()
    const result = patch ? store.apply(edit, revision) : store.apply(edit)
    const ms = performance.now() - t
    if (patch) {
      assert.equal(result.revision, revision + 1)
      assert.equal(result.stats.nodesUpdated, Array.isArray(edit) ? batchSize : 0)
      assert.equal(result.stats.nodesAdded, Array.isArray(edit) ? 0 : 1)
      assert.equal(result.data, store.snapshot())
    }
    assert.equal(store.data.nodes[untouched], start.nodes[untouched])
    assert.equal(store.data.relations, start.relations)
    return ms
  }
  for (const [i, batch] of batches.entries()) {
    const before = store.data
    const ms = commit(batch, i)
    if (i >= warmup) metadataMs.push(ms)
    for (const { id, changes } of batch) {
      const row = store.data.nodes[Number(id)]
      assert.notEqual(row, before.nodes[Number(id)])
      assert.equal(row.label, changes.label)
      assert.equal(row.attrs.p95, changes.attrs.p95)
      if (patch) assert.equal(store.getNode(id), row)
    }
  }

  const updated = store.data
  const add = id => ({ type: 'addNode', node: { id, layer: 'S', label: id } })
  const firstInsertMs = commit(add('first'), batches.length)
  const first = store.data
  const nextInsertMs = commit(add('next'), batches.length + 1)
  assert.equal(first.nodes.length, nodeCount + 1)
  assert.equal(store.data.nodes.length, nodeCount + 2)
  assert.equal(first.nodes.at(-1).id, 'first')
  assert.equal(store.data.nodes.at(-1).id, 'next')
  assert.equal(store.data.nodes.at(-2), first.nodes.at(-1))
  for (const [id, changes] of latest) {
    const i = Number(id)
    assert.equal(start.nodes[i].label, data.nodes[i].label)
    assert.equal(first.nodes[i], updated.nodes[i])
    assert.equal(store.data.nodes[i], updated.nodes[i])
    assert.equal(store.data.nodes[i].label, changes.label)
    assert.deepEqual(store.data.nodes[i].attrs, changes.attrs)
  }
  return { run, method, metadataMs, firstInsertMs, nextInsertMs }
}

const results = []
for (let run = 1; run <= runs; run++) {
  for (const method of run % 2 ? ['patch', 'editor'] : ['editor', 'patch']) results.push(measure(method, run))
}
function percentile(values, p) {
  const sorted = values.sort((a, b) => a - b)
  const i = (sorted.length - 1) * p
  const lo = sorted[Math.floor(i)], hi = sorted[Math.ceil(i)]
  return Number((lo + (hi - lo) * (i % 1)).toFixed(4))
}
const summary = ['patch', 'editor'].map(method => {
  const rows = results.filter(r => r.method === method)
  const samples = rows.flatMap(r => r.metadataMs)
  return {
    method, metadataMedianMs: percentile(samples, 0.5), metadataP95Ms: percentile(samples, 0.95),
    firstInsertMedianMs: percentile(rows.map(r => r.firstInsertMs), 0.5),
    nextInsertMedianMs: percentile(rows.map(r => r.nextInsertMs), 0.5),
  }
})
const report = {
  package: version, node: process.version, platform: platform(), cpu: cpus()[0]?.model, runs,
  nodes: nodeCount, relations: data.relations.length, batchSize, warmup, measured, uniqueUpdatedNodes: latest.size,
  note: 'Wall time in ms for synchronous apply only. Each run uses fresh stores and alternates method order. Metadata updates replace label and attrs. Two single node insertions follow all batches. The first merges pending updates. The editor has history disabled. Quantiles use linear interpolation.',
  summary, results,
}
await mkdir(new URL('./', target), { recursive: true })
await writeFile(target, JSON.stringify(report, null, 2) + '\n')
console.table(summary)
console.log('Saved artifacts/patch-' + tag + '.json')
