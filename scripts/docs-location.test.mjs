import assert from 'node:assert/strict'
import { test } from 'node:test'
import { locateJson, syntaxOffset } from '../docs/.vitepress/demos/json-location.ts'

test('syntax fallback finds the first broken token without matching characters inside strings', () => {
  const prefix = '\uFEFF{\r\n"a":[-1.5e+2,"\\u0030}]\\\"",true,false,null,{}], "b": '
  assert.equal(syntaxOffset(prefix + ']}'), prefix.length)
  assert.equal(syntaxOffset(prefix + '[] }'), undefined)
  assert.equal(syntaxOffset('{"a": [1,]}'), 9)
  assert.equal(syntaxOffset('{"a" 1}'), 5)
  assert.equal(syntaxOffset('"x\\uXX00"'), 2)
  assert.equal(syntaxOffset('false\ntrue'), 6)
  assert.equal(syntaxOffset('[1'), 2)
  assert.equal(syntaxOffset('['.repeat(20000)), 65)
})

function selection(text, path) {
  const range = locateJson(text, path)
  assert.ok(range, path)
  return text.slice(range.start, range.end)
}

test('UTF-16 selections preserve BOM, line endings and escaped source characters', () => {
  const text = '\uFEFF{\r\n  "nodes": [{"layer":"服务"},\r\n    {"id":"图🌏","layer": "bad\\\"id"}]\n}'
  const start = text.indexOf('"bad')
  assert.deepEqual(locateJson(text, 'nodes[1].layer'), {
    start, end: start + '"bad\\\"id"'.length, line: 3, column: 26,
  })
  assert.equal(selection(text, '$.nodes[1].layer'), '"bad\\\"id"')
  assert.deepEqual(locateJson('{\r "v": -12.3e+4 }', 'v'), { start: 8, end: 16, line: 2, column: 7 })
  assert.deepEqual(locateJson('\uFEFF  false  ', '$'), { start: 3, end: 8, line: 1, column: 4 })
})

test('matches nested arrays, records and primitive values, never text inside strings', () => {
  const text = JSON.stringify({
    note: '"relations":[{"source":"decoy"}] } ]',
    unrelated: { relations: [{ source: 'nested' }] },
    relations: [{ source: 'A', target: 'B' }, { source: 'B', target: 'C' }],
    groupings: [{}, {}, { groups: [{ parent: null }, { parent: 'g' }] }],
    values: [[true, false, 0, ''], []],
  })
  assert.equal(selection(text, 'relations[0]'), '{"source":"A","target":"B"}')
  assert.equal(selection(text, '$.relations[1].target'), '"C"')
  assert.equal(selection(text, 'groupings[2].groups[1].parent'), '"g"')
  assert.equal(selection(text, 'groupings[2].groups[0].parent'), 'null')
  assert.equal(selection(text, 'values[0]'), '[true,false,0,""]')
  assert.equal(selection(text, 'values[1]'), '[]')
  assert.equal(selection(text, '$'), text)
  assert.equal(selection('[false, 0]', '$[1]'), '0')
})

test('quoted keys allow punctuation, escaped names and prototype-like own properties', () => {
  const key = '引号".k[1]\\\n'
  const text = JSON.stringify({ nodes: [{ attrs: {
    [key]: 1, 'foo.bar': 2, 中文: 3, ['__proto__']: { constructor: 4 }, '': 5,
  } }] })
  assert.equal(selection(text, 'nodes[0].attrs[' + JSON.stringify(key) + ']'), '1')
  assert.equal(selection(text, 'nodes[0].attrs["foo.bar"]'), '2')
  assert.equal(selection(text, 'nodes[0].attrs.中文'), '3')
  assert.equal(selection(text, 'nodes[0].attrs["__proto__"].constructor'), '4')
  assert.equal(selection(text, 'nodes[0].attrs[""]'), '5')
  assert.equal(selection('{"g\\u0072oups":{"a.b":42}}', 'groups["a\\u002eb"]'), '42')
})

test('the final duplicate key wins even if it removes a descendant', () => {
  const repeated = '{"nodes":[{"id":"dup"},{"id":"dup"}]}'
  assert.equal(locateJson(repeated, 'nodes[1].id').start, repeated.lastIndexOf('"dup"'))
  assert.equal(selection('{"id":"old","\\u0069d":"new"}', 'id'), '"new"')
  const text = '{"nodes":[{"layer":"old"}],"nodes":[{ "id": "new" }]}'
  assert.equal(selection(text, 'nodes[0].layer'), '{ "id": "new" }')
  assert.equal(selection(text, 'nodes[0].id'), '"new"')
  assert.equal(selection(text, 'nodes[12].id'), '[{ "id": "new" }]')
  assert.equal(selection('{"a":null}', 'a.b'), 'null')
  assert.equal(selection('{}', 'constructor'), '{}')
})

test('invalid JSON and unsupported path expressions have no selection', () => {
  for (const text of ['', 'null null', '[1,]', '{"x":"', '{"x":}']) {
    assert.equal(locateJson(text, 'x'), undefined)
  }
  for (const path of ['', '$x', '$.', '.a', 'a..b', 'a[0]b', 'a[-1]', 'a[01]', 'a[*]', 'a["\\q"]', 'a[fn()]']) {
    assert.equal(locateJson('{"a":1}', path), undefined, path)
  }
})

test('deep unrelated subtrees do not use the JavaScript call stack', () => {
  const text = '{"attrs":' + '['.repeat(12000) + '1' + ']'.repeat(12000) + ',"id":"ok"}'
  assert.equal(selection(text, 'id'), '"ok"')
})
