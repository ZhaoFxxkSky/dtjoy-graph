// Research fixture only. Run with Node 24 after building the library.
// The traversal below is an independent reference answer, not a public API.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { layered, diffAfter } from '../../demo/src/dependency.ts'
import { panorama, stress } from '../../demo/src/data.ts'
import { compareImpact, groupImpact, traceImpact, impactPath, auditMappings, layoutStrata, resolve, validate } from '../../dist/headless.js'

function potentialDependents(data, start) {
  // In this fixture alone, each of these types points from consumer to dependency.
  const incoming = new Map()
  for (const { source, target, type } of data.relations) {
    if (!['maps-to', 'depends', 'reads'].includes(type)) continue
    if (!incoming.has(target)) incoming.set(target, [])
    incoming.get(target).push(source)
  }
  const distance = new Map([[start, 0]])
  const queue = [start]
  for (const current of queue) {
    for (const id of incoming.get(current) ?? []) {
      if (distance.has(id)) continue
      distance.set(id, distance.get(current) + 1)
      queue.push(id)
    }
  }
  distance.delete(start)
  return Object.fromEntries(distance)
}

const revisions = []
const before = layered(3)
const after = diffAfter(before)
const expected = { payment: 1, billing: 1, order: 2, sales_dashboard: 2, gateway: 3 }
for (const [name, data, wanted] of [
  ['before', before, expected],
  ['after', after, { ...expected, invoice: 1 }],
]) {
  assert.deepEqual(validate(data), [])
  const { resolved } = resolve(data)
  const layout = layoutStrata(resolved, {
    spec: { scope: 'layers', algorithm: 'hierarchy', arrangement: 'side-by-side', alignment: 'none' },
  })
  assert.equal(layout.nodes.size, data.nodes.length)
  assert.equal(layout.hierarchy.reversed.length, 2)
  const actual = potentialDependents(data, 'payments')
  assert.deepEqual(actual, wanted)
  const impact = traceImpact(data, { root: 'payments', direction: 'incoming', types: ['maps-to', 'depends', 'reads'] })
  assert.deepEqual(Object.fromEntries(impact.hits.map(h => [h.id, h.distance])), actual)
  assert.deepEqual(impactPath(impact, 'sales_dashboard'), ['payments', 'billing', 'sales_dashboard'])
  revisions.push(impact)
  const groups = groupImpact(data, impact, 'domain')
  assert.equal(groups.find(g => g.id === 'commerce').hits.length, name === 'before' ? 3 : 4)
  assert.equal(groups.find(g => g.id === 'all').hits.length, impact.hits.length)
  console.log(name, data.nodes.length, data.relations.length, actual)
}

const delta = compareImpact(revisions[0], revisions[1])
assert.deepEqual(delta.added, ['invoice'])
assert.deepEqual(delta.removed, [])
assert.deepEqual(delta.changed, [])
assert.equal(delta.unchanged.length, 5)

const shop = panorama()
const fixed = structuredClone(shop)
fixed.relations.push({ source: 'c:promotion', target: 'tbl:coupons', type: 'maps-to', weight: 2 })
for (const [data, totals, statuses] of [
  [shop, [39, 2, 7], ['unmapped', 'unmapped']],
  [fixed, [40, 3, 5], ['joined', 'unreachable']],
]) {
  assert.deepEqual(validate(data), [])
  const { relations } = auditMappings(data, { upper: 'onto', lower: 'table' })
  const counts = ['joined', 'unreachable', 'unmapped'].map(s => relations.filter(r => r.status === s).length)
  const promotion = target => relations.find(r => r.source === 'c:promotion' && r.target === target)
  assert.deepEqual(counts, totals)
  assert.deepEqual(['c:coupon', 'c:product'].map(id => promotion(id).status), statuses)
  if (data === fixed) assert.equal(promotion('c:coupon').paths[0].hops, 0)
  console.log('joined / unreachable / unmapped', counts, 'promotion → coupon / product', statuses)
}

if (process.argv.includes('--bench')) {
  console.log(process.version, cpus()[0].model)
  for (const n of [300, 1000, 3000]) {
    const data = stress(n)
    const { resolved } = resolve(data)
    for (const mode of ['grid', 'force']) {
      const measure = () => {
        const t = performance.now()
        const layout = layoutStrata(resolved, { mode })
        const elapsed = performance.now() - t
        assert.equal(layout.nodes.size, data.nodes.length)
        return Math.round(elapsed * 10) / 10
      }
      measure()
      const ms = Array.from({ length: 5 }, measure).sort((a, b) => a - b)
      console.log({ nodes: data.nodes.length, edges: data.relations.length, mode, ms, median: ms[2] })
    }
  }
}
