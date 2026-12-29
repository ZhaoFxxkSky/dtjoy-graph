import { traceImpact, type ImpactQuery, type ImpactResult } from './impact.js'
import type { StrataData } from '@dtjoy-graph/model'

/** Portable impact evidence. Includes identifiers and traversal rules, but no labels or attributes. */
export interface ImpactReport {
  format: 1
  /** Caller-provided identifier of the graph snapshot. */
  revision: string
  query: ImpactQuery
  result: ImpactResult
  /** A returned hit to focus on when reopening the report. */
  selected?: string
}

/** Runs a query and captures an independent JSON-safe snapshot. A selection must be in the returned hits. */
export function createImpactReport(data: StrataData, query: ImpactQuery, revision: string, selected?: string): ImpactReport {
  if (typeof revision !== 'string' || !revision.trim()) throw new TypeError('Impact report revision must be a non-empty string')
  if (typeof query?.root !== 'string' || !Array.isArray(query.types)) throw new TypeError('Invalid impact report query')
  // 逐项复制，不让调用方附带的其他属性和可变数组进入报告。
  const { root, direction, types, maxHops, maxResults } = query
  const rules: ImpactQuery = { root, direction, types: [...types] }
  if (maxHops !== undefined) rules.maxHops = maxHops
  if (maxResults !== undefined) rules.maxResults = maxResults
  const result = traceImpact(data, rules)
  const report: ImpactReport = { format: 1, revision, query: rules, result }
  if (selected !== undefined) {
    if (!result.hits.some((hit) => hit.id === selected)) throw new RangeError('Selected node is not an impact hit')
    report.selected = selected
  }
  return report
}

// 严格读取 JSON 数据字段。拒绝额外属性、原型继承的字段和访问器，避免导入时执行 getter 或 toJSON。
function fields(value: unknown, required: string[], optional: string[] = []): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  if (proto !== null && proto !== Object.prototype) return false
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || (!required.includes(key) && !optional.includes(key))) return false
    const field = Object.getOwnPropertyDescriptor(value, key)
    if (!field?.enumerable || !('value' in field)) return false
  }
  return required.every((key) => Object.hasOwn(value, key))
}

function denseArray(value: unknown): value is unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || Reflect.ownKeys(value).length !== value.length + 1) return false
  for (let i = 0; i < value.length; i++) {
    const item = Object.getOwnPropertyDescriptor(value, i)
    if (!item?.enumerable || !('value' in item)) return false
  }
  return true
}

function isQuery(value: unknown): value is ImpactQuery {
  return fields(value, ['root', 'direction', 'types'], ['maxHops', 'maxResults'])
    && typeof value.root === 'string' && (value.direction === 'incoming' || value.direction === 'outgoing')
    && denseArray(value.types) && value.types.every((type) => typeof type === 'string')
    && (!Object.hasOwn(value, 'maxHops') || typeof value.maxHops === 'number')
    && (!Object.hasOwn(value, 'maxResults') || typeof value.maxResults === 'number')
}

function matchesResult(value: unknown, expected: ImpactResult): boolean {
  if (!fields(value, ['root', 'hits', 'truncated']) || value.root !== expected.root || value.truncated !== expected.truncated) return false
  const { hits } = value
  if (!Array.isArray(hits) || hits.length !== expected.hits.length || !denseArray(hits)) return false
  return expected.hits.every((hit, i) => {
    const item = hits[i]
    return fields(item, ['id', 'distance', 'via', 'relation']) && hit.id === item.id && hit.distance === item.distance
      && hit.via === item.via && hit.relation === item.relation
  })
}

/**
 * Verifies a parsed report against the expected revision and a fresh traversal of the supplied
 * graph. Returns the recomputed report. Throws if the schema, selection or evidence does not match.
 * This checks consistency only. It does not authenticate the report or its author.
 */
export function readImpactReport(input: unknown, data: StrataData, revision: string): ImpactReport {
  if (!fields(input, ['format', 'revision', 'query', 'result'], ['selected']) || input.format !== 1)
    throw new TypeError('Invalid impact report format')
  if (input.revision !== revision) throw new TypeError('Impact report revision mismatch')
  if (!isQuery(input.query)) throw new TypeError('Invalid impact report query')
  let selected: string | undefined
  if (Object.hasOwn(input, 'selected')) {
    if (typeof input.selected !== 'string') throw new TypeError('Invalid impact report selection')
    selected = input.selected
  }
  const report = createImpactReport(data, input.query, revision, selected)
  if (!matchesResult(input.result, report.result)) throw new TypeError('Impact report does not match the graph and query')
  return report
}
